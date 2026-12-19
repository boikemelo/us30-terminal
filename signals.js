const intervals=[
  ['1m','1m','1d',60000],['5m','5m','5d',300000],['15m','15m','1mo',900000],
  ['1h','1h','3mo',3600000],['4h','1h','6mo',14400000],
  ['1D','1d','2y',86400000],['1W','1wk','5y',604800000]
];
const symbols={us30:'^DJI',gold:'GC=F',bitcoin:'BTC-USD'};
const clamp=x=>Math.max(-1,Math.min(1,x));
function wilson(hits,n){
  if(!n)return null;
  const z=1.96,p=hits/n,d=1+z*z/n;
  return Math.max(0,(p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/d);
}
function signalDetail(values,i){
  if(i<21)return {side:0,strength:0,fast:null,slow:null,momentum:null};
  const mean=n=>values.slice(i-n+1,i+1).reduce((a,b)=>a+b,0)/n;
  let travel=0;
  for(let j=i-13;j<=i;j++)travel+=Math.abs(values[j]-values[j-1]);
  const scale=travel/14;
  const fast=mean(8),slow=mean(21),momentum=values[i-3]?(values[i]/values[i-3]-1)*100:0;
  if(!scale)return {side:0,strength:0,fast,slow,momentum};
  const strength=(clamp((fast-slow)/(2*scale))+clamp((values[i]-values[i-3])/(2*scale)))/2;
  return {side:strength>=0.3?1:strength<=-0.3?-1:0,strength,fast,slow,momentum};
}
function direction(values,i){return signalDetail(values,i).side;}
function nyParts(t){
  return Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(t).map(p=>[p.type,p.value]));
}
function fourHour(rows,market){
  const groups=new Map();
  for(const row of rows){
    let key;
    if(market==='us30'){
      const p=nyParts(row.time),minutes=Number(p.hour)*60+Number(p.minute);
      if(minutes<570||minutes>=960)continue;
      key=p.year+p.month+p.day+'-'+Math.floor((minutes-570)/240);
    }else key=Math.floor(row.time/14400000);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  return [...groups.values()].filter(g=>g.length===4&&g.at(-1).time-g[0].time===10800000)
    .map(g=>({time:g[0].time,close:g.at(-1).close}));
}
async function yahoo(symbol,interval,range){
  const suffix='/v8/finance/chart/'+encodeURIComponent(symbol)+'?interval='+interval+'&range='+range;
  for(const host of ['query1','query2']){
    try{
      const r=await fetch('https://'+host+'.finance.yahoo.com'+suffix,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(10000)});
      if(!r.ok)continue;
      const d=(await r.json()).chart.result[0],q=d.indicators.quote[0];
      const rows=(d.timestamp||[]).map((t,i)=>({time:t*1000,close:q.close[i]})).filter(x=>Number.isFinite(x.close)&&x.close>0);
      if(rows.length>=25)return {rows,price:d.meta.regularMarketPrice,quoteTime:d.meta.regularMarketTime*1000,
        delay:d.meta.exchangeDataDelayedBy,source:'Yahoo Finance'};
    }catch{}
  }
  throw Error('Feed unavailable');
}
async function kraken(interval){
  const r=await fetch('https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval='+interval,
    {headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Kraken unavailable');
  const d=await r.json(),a=Object.values(d.result||{}).find(Array.isArray);
  if(!a||a.length<25)throw Error('No candles');
  const rows=a.map(x=>({time:Number(x[0])*1000,close:Number(x[4])})).filter(x=>x.close>0);
  return {rows,price:rows.at(-1).close,quoteTime:null,delay:0,source:'Kraken'};
}
function evaluate(data,tf,market,ms){
  const now=Date.now();
  let rows=data.rows;
  // Exclude the forming bar. Daily and weekly bars are conservatively excluded too.
  if(rows.length)rows=rows.slice(0,-1);
  if(tf==='4h')rows=fourHour(rows,market);
  const values=rows.map(x=>x.close),i=values.length-1;
  if(i<24)return {tf,unavailable:true};
  const detail=signalDetail(values,i),side=detail.side;
  let n=0,hits=0;
  for(let j=21;j+3<values.length;j+=3){
    if(ms<86400000&&rows[j+3].time-rows[j].time>ms*4.5)continue;
    const s=direction(values,j);
    if(!s||s!==side)continue;
    const move=Math.sign(values[j+3]-values[j]);
    n++;if(move===s)hits++;
  }
  const last=rows.at(-1),quoteTime=Number.isFinite(data.quoteTime)?data.quoteTime:null;
  const age=quoteTime?now-quoteTime:now-(data.rows.at(-1).time);
  const barAge=now-data.rows.at(-1).time;
  const stale=age>Math.max(1200000,ms*2)||barAge>Math.max(1200000,ms*2);
  const recent=!stale&&(quoteTime?now-quoteTime<=1200000:market==='bitcoin'&&barAge<=Math.max(ms,3600000));
  return {tf,side:side===1?'Bullish':side===-1?'Bearish':'Neutral',n,hits,
    hitRate:n?hits/n:null,lower:wilson(hits,n),lastBar:last.time,quoteTime,price:data.price,
    source:data.source,delay:Number.isFinite(data.delay)?data.delay:null,stale,recent,
    detail:{strength:detail.strength,fast:detail.fast,slow:detail.slow,momentum:detail.momentum},
    series:rows.slice(-60).map(x=>[x.time,x.close])};
}
const caches=new Map();
async function signalFor(market,tf){
  if(!Object.hasOwn(symbols,market))market='us30';
  const config=intervals.find(x=>x[0]===tf);
  if(!config)throw Error('Unknown timeframe');
  const key=market+':'+tf,old=caches.get(key);
  if(old&&Date.now()-old.at<45000)return old.promise;
  const promise=(async()=>{
    const [,interval,range,ms]=config;
    let data;
    try{data=await yahoo(symbols[market],interval,range);}catch{
      if(market==='bitcoin'){
        const k={'1m':1,'5m':5,'15m':15,'1h':60,'4h':240,'1D':1440,'1W':10080}[tf];
        try{data=await kraken(k);}catch{}
      }
    }
    try{return data?evaluate(data,tf,market,ms):{tf,unavailable:true};}
    catch{return {tf,unavailable:true};}
  })();
  caches.set(key,{at:Date.now(),promise});
  return promise;
}
async function signalBoard(market){
  if(!Object.hasOwn(symbols,market))market='us30';
  const results=await Promise.all(intervals.map(([tf])=>signalFor(market,tf)));
  const eligible=results.filter(x=>!x.unavailable&&!x.stale&&x.recent&&x.side!=='Neutral'&&x.n>=20&&x.lower>0.5)
    .sort((a,b)=>b.lower-a.lower||b.n-a.n);
  return {market,checkedAt:Date.now(),results,best:eligible[0]?.tf||null};
}
module.exports={signalBoard,signalFor,direction,wilson,evaluate,fourHour};
