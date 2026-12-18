const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const symbols = ['^DJI','ES=F','NQ=F','YM=F','^VIX','DX-Y.NYB','^TNX','CL=F','GC=F','DIA','XLF','XLI','XLK'];
const ranges = { '1m':['1m','1d'], '5m':['5m','1d'], '15m':['15m','5d'], '1h':['1h','1mo'], '1D':['5m','1d'], '1W':['15m','5d'], '1M':['1h','1mo'], '6M':['1d','6mo'] };
const cache = new Map();
async function quote(symbol, range) {
  const [interval, period] = ranges[range];
  const endpoint = '/v8/finance/chart/' + encodeURIComponent(symbol) + '?interval=' + interval + '&range=' + period;
  const options = () => ({signal: AbortSignal.timeout(8000), headers:{'User-Agent':'Mozilla/5.0'}});
  let response;
  try {
    response = await fetch('https://query1.finance.yahoo.com' + endpoint, options());
    if (!response.ok) throw Error('Feed unavailable');
  } catch {
    response = await fetch('https://query2.finance.yahoo.com' + endpoint, options());
  }
  if (!response.ok) throw Error('Feed unavailable');
  const data = (await response.json()).chart.result[0];
  const meta = data.meta;
  const points = (data.timestamp || []).map((t,i) => [t * 1000, data.indicators.quote[0].close[i]]).filter(p => Number.isFinite(p[1]));
  if (!points.length || !Number.isFinite(meta.regularMarketPrice)) throw Error('Empty feed');
  const previous = meta.chartPreviousClose || meta.previousClose || points[0][1];
  return {symbol, price:meta.regularMarketPrice, previous, time:meta.regularMarketTime * 1000, points};
}
async function market(range, instrument) {
  const key = instrument + ':' + range;
  const existing = cache.get(key);
  if (existing && Date.now() - existing.at < 60000) return existing.promise;
  const promise = Promise.all(symbols.map(async s => {
    try { return await quote(s, s === (instrument === 'gold' ? 'GC=F' : '^DJI') ? range : '1D'); } catch { return {symbol:s, unavailable:true}; }
  })).then(async quotes => {
    let goldDaily = quotes.find(q => q.symbol === 'GC=F');
    if (instrument === 'gold' && range !== '1D') {
      try { goldDaily = await quote('GC=F', '1D'); } catch { goldDaily = null; }
    }
    return {quotes, goldDaily, fetchedAt:Date.now()};
  });
  cache.set(key,{at:Date.now(),promise});
  return promise;
}
const files = {'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.js':'app.js'};
http.createServer(async (req,res) => {
  const url = new URL(req.url,'http://localhost');
  if (url.pathname === '/robots.txt') {
    res.writeHead(200,{'Content-Type':'text/plain'});
    res.end('User-agent: *\nAllow: /\n'); return;
  }
  if (url.pathname === '/api/market') {
    const range = Object.hasOwn(ranges,url.searchParams.get('range')) ? url.searchParams.get('range') : '1D';
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify(await market(range,url.searchParams.get('instrument') === 'gold' ? 'gold' : 'us30'))); return;
  }
  const file = files[url.pathname];
  if (!file) {res.writeHead(404);res.end();return;}
  const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'text/html';
  res.writeHead(200,{'Content-Type':type + '; charset=utf-8'});
  fs.createReadStream(path.join(__dirname,file)).pipe(res);
}).listen(process.env.PORT || 3000,process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1'),() => console.log('US30 Terminal listening on port ' + (process.env.PORT || 3000)));
