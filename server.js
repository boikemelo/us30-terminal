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
  const marketSymbols=instrument==='bitcoin'?[...symbols,'BTC-USD']:symbols;
  const main=instrument==='bitcoin'?'BTC-USD':instrument==='gold'?'GC=F':'^DJI';
  const promise = Promise.all(marketSymbols.map(async s => {
    try {
      if(s==='BTC-USD'){
        try{return await require('./bitcoin').krakenQuote(range);}catch{}
      }
      return await quote(s, s === main ? range : '1D');
    } catch { return {symbol:s, unavailable:true}; }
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
let researchCache;
let calendarCache;
function easternCalendarDate(raw) {
  const m=/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(raw||'');
  if(!m)return null;
  const wall=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6]);
  let instant=wall;
  const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  for(let i=0;i<3;i++){
    const p=Object.fromEntries(fmt.formatToParts(instant).map(x=>[x.type,x.value]));
    instant=wall-(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-instant);
  }
  return new Date(instant).toISOString();
}
async function blsCalendar() {
  const r=await fetch('https://www.bls.gov/schedule/news_release/bls.ics',{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('BLS unavailable');
  const text=(await r.text()).replace(/\r?\n[ \t]/g,'');
  const events=[];
  for(const block of text.split('BEGIN:VEVENT').slice(1)){
    const title=/^SUMMARY:(.+)$/m.exec(block)?.[1]?.trim().replace(/\\,/g,',');
    const date=easternCalendarDate(/^DTSTART[^:]*:(.+)$/m.exec(block)?.[1]?.trim());
    if(!title||!date||Date.parse(date)<Date.now()-86400000||Date.parse(date)>Date.now()+8*86400000)continue;
    const impact=/employment situation|consumer price index|producer price index/i.test(title)?'High':'Medium';
    events.push({title,country:'USD',date,impact,forecast:'',previous:'',actual:''});
  }
  if(!events.length)throw Error('No upcoming BLS releases');
  return {fetchedAt:Date.now(),source:'BLS official schedule · impact estimated',events};
}
function savedCalendar() {
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,'calendar-snapshot.json'),'utf8'));
  const now=Date.now();
  const events=data.events.filter(e=>Date.parse(e.date)>=now-86400000&&Date.parse(e.date)<=now+8*86400000);
  if(!events.length)throw Error('No recent saved releases');
  return {...data,source:'Saved US agency schedules · impact estimated',events,snapshot:true};
}
async function economicCalendar() {
  if(calendarCache && Date.now()-calendarCache.at<600000)return calendarCache.promise;
  const promise=(async()=>{
    try {
    const response=await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json',{headers:{'User-Agent':'Mozilla/5.0','Accept':'application/json'},signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('Calendar feed unavailable');
    const data=await response.json();
    if(!Array.isArray(data))throw Error('Invalid calendar');
    return {fetchedAt:Date.now(),source:'Forex Factory',events:data.filter(e=>e.title&&Number.isFinite(Date.parse(e.date))).map(e=>({
      title:String(e.title).slice(0,180),country:String(e.country||'').slice(0,8),date:e.date,
      impact:String(e.impact||''),forecast:String(e.forecast||'').slice(0,40),
      previous:String(e.previous||'').slice(0,40),actual:String(e.actual||'').slice(0,40)
    }))};
    } catch {
      try {
        const live=await blsCalendar();
        try {
          const saved=savedCalendar();
          const keys=new Set(live.events.map(e=>e.date+'|'+e.title));
          const extra=saved.events.filter(e=>!keys.has(e.date+'|'+e.title));
          return {...saved,events:[...live.events,...extra].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))};
        } catch { return live; }
      } catch { return savedCalendar(); }
    }
  })();
  calendarCache={at:Date.now(),promise};
  try{return await promise;}catch(error){calendarCache=null;throw error;}
}
// Constituent snapshot checked against DIA holdings on 2026-12-18.
const dowStocks = ['MMM','AXP','AMGN','AMZN','AAPL','BA','CAT','CVX','CSCO','KO','DIS','GS','HD','HON','IBM','JNJ','JPM','MCD','MRK','MSFT','NKE','NVDA','CRM','SHW','TRV','UNH','V','WMT','PG','GOOGL'];
async function dailySnapshot(symbol) {
  const endpoint = '/v8/finance/chart/' + encodeURIComponent(symbol) + '?interval=1d&range=5d';
  let response;
  for (const host of ['query1','query2']) {
    try {
      response = await fetch('https://' + host + '.finance.yahoo.com' + endpoint,{signal:AbortSignal.timeout(6000),headers:{'User-Agent':'Mozilla/5.0'}});
      if (response.ok) break;
    } catch {}
  }
  if (!response?.ok) throw Error('Quote unavailable');
  const data=(await response.json()).chart.result[0], meta=data.meta;
  const closes=data.indicators.quote[0].close.filter(Number.isFinite);
  const price=meta.regularMarketPrice, previous=closes.at(-2) || meta.previousClose;
  if (!Number.isFinite(price) || !Number.isFinite(previous) || previous<=0) throw Error('Invalid quote');
  return {symbol,price,previous,time:meta.regularMarketTime*1000};
}
let dowResearchCache;
async function dowPositioning() {
  const url=new URL('https://publicreporting.cftc.gov/resource/gpe5-46if.json');
  url.searchParams.set('$where',"cftc_contract_market_code='124603'");
  url.searchParams.set('$order','report_date_as_yyyy_mm_dd DESC');
  url.searchParams.set('$limit','2');
  const r=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('CFTC unavailable');
  const rows=await r.json();
  if(rows.length<2)throw Error('No reports');
  const parse=x=>({date:x.report_date_as_yyyy_mm_dd.slice(0,10),long:Number(x.lev_money_positions_long),short:Number(x.lev_money_positions_short),interest:Number(x.open_interest_all)});
  const a=parse(rows[0]),b=parse(rows[1]);
  if(![a.long,a.short,a.interest,b.long,b.short].every(Number.isFinite))throw Error('Invalid report');
  return {...a,net:a.long-a.short,change:a.long-a.short-b.long+b.short};
}
async function dowResearch() {
  if (dowResearchCache && Date.now()-dowResearchCache.at < 600000) return dowResearchCache.promise;
  const sectors=['XLB','XLE','XLF','XLI','XLV','XLK','XLY','XLP','XLC','SPY','RSP','IWM','QQQ','HYG','LQD'];
  const all=[...dowStocks,...sectors];
  const promise=(async()=>{
    const positioning=dowPositioning().catch(()=>null);
    const macroPromise=Promise.all(['DGS2','DGS10','T10Y2Y','BAMLH0A0HYM2','NFCI','ICSA'].map(id=>fredSeries(id).catch(()=>({id,unavailable:true}))));
    const quotes=[];
    for(let i=0;i<all.length;i+=8){
      const batch=await Promise.all(all.slice(i,i+8).map(s=>dailySnapshot(s).catch(()=>({symbol:s,unavailable:true}))));
      quotes.push(...batch);
    }
    return {stocks:quotes.slice(0,dowStocks.length),markets:quotes.slice(dowStocks.length),macro:await macroPromise,positioning:await positioning};
  })();
  dowResearchCache={at:Date.now(),promise};
  return promise;
}
async function fredSeries(id) {
  const response = await fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + id, {signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error('FRED unavailable');
  const rows = (await response.text()).trim().split(/\r?\n/).slice(1)
    .map(line => line.split(',')).filter(([date,value]) => /^\d{4}-\d\d-\d\d$/.test(date) && value !== '.' && value !== '' && Number.isFinite(Number(value)));
  if (rows.length < 2) throw Error('No observations');
  const [date,value] = rows.at(-1), [,previous] = rows.at(-2);
  return {id,date,value:Number(value),previous:Number(previous)};
}
async function goldPositioning() {
  const url = new URL('https://publicreporting.cftc.gov/resource/72hh-3qpy.json');
  url.searchParams.set('$where',"contract_market_name='GOLD'");
  url.searchParams.set('$order','report_date_as_yyyy_mm_dd DESC');
  url.searchParams.set('$limit','2');
  const response = await fetch(url,{signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error('CFTC unavailable');
  const rows = await response.json();
  if (rows.length < 2) throw Error('No positioning');
  const parse = r => ({date:r.report_date_as_yyyy_mm_dd.slice(0,10),long:Number(r.m_money_positions_long_all),short:Number(r.m_money_positions_short_all),interest:Number(r.open_interest_all)});
  const latest = parse(rows[0]), prior = parse(rows[1]);
  if (![latest.long,latest.short,latest.interest,prior.long,prior.short].every(Number.isFinite)) throw Error('Invalid positioning');
  return {...latest,net:latest.long-latest.short,change:latest.long-latest.short-(prior.long-prior.short)};
}
async function goldResearch() {
  if (researchCache && Date.now()-researchCache.at < 900000) return researchCache.promise;
  const ids = ['DFII10','DFII5','T10YIE','DGS2'];
  const symbols = ['GLD','GDX','SI=F','HG=F'];
  const safe = (fn,id) => fn(id).catch(() => ({id,unavailable:true}));
  const promise = Promise.all([
    Promise.all(ids.map(id=>safe(fredSeries,id))),
    Promise.all(symbols.map(s=>safe(()=>quote(s,'1D'),s))),
    goldPositioning().catch(()=>null)
  ]).then(([macro,markets,positioning])=>({macro,markets,positioning}));
  researchCache = {at:Date.now(),promise};
  return promise;
}
const files = {'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.js':'app.js','/macro-ui.js':'macro-ui.js','/bitcoin-ui.js':'bitcoin-ui.js','/signals-ui.js':'signals-ui.js'};
http.createServer(async (req,res) => {
  const url = new URL(req.url,'http://localhost');
  if(url.pathname==='/api/signals'){
    try{
      const signals=require('./signals'),market=url.searchParams.get('market'),tf=url.searchParams.get('timeframe');
      const data=tf?{market,checkedAt:Date.now(),result:await signals.signalFor(market,tf)}:await signals.signalBoard(market);
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    }catch{
      res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:'Signal feeds unavailable'}));
    }
    return;
  }
  if (url.pathname === '/api/bitcoin' || url.pathname === '/api/bitcoin-events') {
    try {
      const btc=require('./bitcoin');
      const data=url.pathname==='/api/bitcoin'?await btc.research(dailySnapshot,quote):await btc.events();
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    } catch {
      res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:'Bitcoin data unavailable'}));
    }
    return;
  }
  if (url.pathname === '/api/macro') {
    try {
      const data=await require('./macro').macroDesk();
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    } catch {
      res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:'Release analysis unavailable'}));
    }
    return;
  }
  if (url.pathname === '/api/news') {
    try {
      const data=await require('./news').marketNews();
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    } catch {
      res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:'News feeds unavailable'}));
    }
    return;
  }
  if (url.pathname === '/robots.txt') {
    res.writeHead(200,{'Content-Type':'text/plain'});
    res.end('User-agent: *\nAllow: /\n'); return;
  }
  if (url.pathname === '/api/market') {
    const range = Object.hasOwn(ranges,url.searchParams.get('range')) ? url.searchParams.get('range') : '1D';
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    const selected=url.searchParams.get('instrument');
    res.end(JSON.stringify(await market(range,['gold','bitcoin'].includes(selected)?selected:'us30'))); return;
  }
  if (url.pathname === '/api/gold-research') {
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify(await goldResearch())); return;
  }
  if (url.pathname === '/api/dow-research') {
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify(await dowResearch())); return;
  }
  if (url.pathname === '/api/calendar') {
    try{
      const data=await economicCalendar();
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    }catch{
      res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:'Calendar feed unavailable'}));
    }
    return;
  }
  const file = files[url.pathname];
  if (!file) {res.writeHead(404);res.end();return;}
  const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'text/html';
  res.writeHead(200,{'Content-Type':type + '; charset=utf-8'});
  fs.createReadStream(path.join(__dirname,file)).pipe(res);
}).listen(process.env.PORT || 3000,process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1'),() => console.log('US30 Terminal listening on port ' + (process.env.PORT || 3000)));
