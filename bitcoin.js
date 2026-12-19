const {chart,hourlyReaction,macroDesk}=require('./macro');
async function json(url){
  const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Feed unavailable');
  return r.json();
}
const safe=p=>p.catch(()=>null);
async function krakenQuote(range){
  const config={'1m':[1,720],'5m':[5,288],'15m':[15,288],'1h':[60,720],
    '1D':[5,288],'1W':[15,672],'1M':[60,720],'6M':[1440,180]};
  const [interval,count]=config[range]||config['1D'];
  const result=await json('https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval='+interval);
  const rows=Object.values(result.result||{}).find(Array.isArray);
  if(!rows?.length)throw Error('No Kraken candles');
  const points=rows.slice(-count).map(r=>[Number(r[0])*1000,Number(r[4])]).filter(p=>Number.isFinite(p[1])&&p[1]>0);
  if(!points.length)throw Error('No valid candles');
  return {symbol:'BTC-USD',price:points.at(-1)[1],previous:points[0][1],time:points.at(-1)[0],points,source:'Kraken'};
}
let cache,eventsCache;
async function research(dailySnapshot,quote){
  if(cache&&Date.now()-cache.at<180000)return cache.promise;
  const promise=(async()=>{
    const tasks=[
      safe(json('https://api.kraken.com/0/public/Ticker?pair=XBTUSD')),
      safe(json('https://api.kraken.com/0/public/Depth?pair=XBTUSD&count=100')),
      safe(json('https://futures.kraken.com/derivatives/api/v3/tickers/PF_XBTUSD')),
      safe(json('https://api.alternative.me/fng/?limit=2')),
      safe(json('https://api.coingecko.com/api/v3/global')),
      safe(krakenQuote('6M')).then(async x=>x||await safe(quote('BTC-USD','6M'))),
      Promise.all(['SPY','QQQ','DX-Y.NYB','^TNX','IBIT','FBTC','MSTR','COIN','MARA','ETH-USD'].map(s=>safe(dailySnapshot(s)))),
      safe(json('https://mempool.space/api/v1/fees/recommended')),
      safe(json('https://mempool.space/api/v1/difficulty-adjustment')),
      safe(json('https://mempool.space/api/v1/mining/hashrate/1m'))
    ];
    const [ticker,depth,future,fear,global,bars,cross,fees,difficulty,hash]=await Promise.all(tasks);
    const t=Object.values(ticker?.result||{})[0],book=Object.values(depth?.result||{})[0],f=future?.ticker;
    const price=t?Number(t.c[0]):null;
    let liquidity=null;
    if(book&&price>0){
      const value=(levels,side)=>levels.reduce((sum,[p,v])=>Math.abs(Number(p)/price-1)<=0.005?sum+Number(p)*Number(v):sum,0);
      const bids=value(book.bids,'bid'),asks=value(book.asks,'ask');
      liquidity={bids,asks,imbalance:bids+asks>0?(bids-asks)/(bids+asks):null};
    }
    const spot=t?{price,change:(price/Number(t.o)-1)*100,volume:Number(t.v[1]),high:Number(t.h[1]),low:Number(t.l[1]),bid:Number(t.b[0]),ask:Number(t.a[0])}:null;
    const derivatives=f&&!f.suspended?{funding:f.relativeFundingRate,openInterest:f.openInterest,mark:f.markPrice,index:f.indexPrice,volume:f.vol24h,at:Date.parse(f.lastTime)}:null;
    const sentiment=fear?.data?.[0]?{value:Number(fear.data[0].value),previous:Number(fear.data[1]?.value),label:fear.data[0].value_classification,at:Number(fear.data[0].timestamp)*1000}:null;
    const dominance=Number(global?.data?.market_cap_percentage?.btc);
    const market=Number.isFinite(dominance)?{dominance,change24h:global.data.market_cap_change_percentage_24h_usd}:null;
    const closes=bars?.points?.map(p=>p[1])||[];
    const avg=n=>closes.length>=n?closes.slice(-n).reduce((a,b)=>a+b,0)/n:null;
    const levels=closes.length?{low:Math.min(...closes.slice(-30)),high:Math.max(...closes.slice(-30)),ma7:avg(7),ma30:avg(30),ma90:avg(90),price:bars.price,at:bars.time}:null;
    const inputs=[];
    const add=(name,score,detail)=>{if(Number.isFinite(score))inputs.push({name,score:Math.max(-1,Math.min(1,score)),detail});};
    if(levels?.ma7&&levels?.ma30)add('BTC 7 / 30 day trend',(levels.ma7/levels.ma30-1)/0.04,'7-day vs 30-day closing average');
    if(spot&&Number.isFinite(spot.change))add('Spot momentum',spot.change/4,'Kraken rolling 24h price change');
    if(liquidity&&Number.isFinite(liquidity.imbalance))add('Order book pressure',liquidity.imbalance/0.5,'Kraken depth within 0.5% · short lived');
    for(const [s,name,dir,scale] of [['SPY','US equities',1,1.5],['DX-Y.NYB','US dollar',-1,0.6],['^TNX','US 10Y yield',-1,0.15]]){
      const q=cross.find(v=>v?.symbol===s);
      if(q&&Date.now()-q.time<5*86400000){
        const delta=s==='^TNX'?q.price-q.previous:(q.price/q.previous-1)*100;
        add(name,dir*delta/scale,(delta>=0?'+':'')+delta.toFixed(2)+(s==='^TNX'?' pp':'%')+' · latest session');
      }
    }
    if(derivatives&&Number.isFinite(derivatives.funding)&&Date.now()-derivatives.at<86400000)
      add('Funding crowding',-derivatives.funding/0.0001,'Kraken relative funding rate · contrarian');
    const score=inputs.length>=3?Math.round(50+45*inputs.reduce((a,b)=>a+b.score,0)/inputs.length):null;
    const lastHash=hash?.hashrates?.at(-1)?.avgHashrate;
    const network={fee:Number.isFinite(fees?.fastestFee)?fees.fastestFee:null,
      economyFee:Number.isFinite(fees?.economyFee)?fees.economyFee:null,
      difficultyChange:Number.isFinite(difficulty?.difficultyChange)?difficulty.difficultyChange:null,
      hashEH:Number.isFinite(lastHash)?lastHash/1e18:null};
    return {at:Date.now(),spot,liquidity,derivatives,sentiment,market,network,levels,cross:cross.filter(Boolean),inputs,score,
      bias:score===null?'Unavailable':score>=60?'Bullish':score<=40?'Bearish':'Neutral'};
  })();
  cache={at:Date.now(),promise};return promise;
}
function utcDaily(points,date){
  const day=new Date(date).toISOString().slice(0,10);
  const i=points.findIndex(p=>new Date(p.time).toISOString().slice(0,10)===day);
  return i>0?(points[i].close/points[i-1].close-1)*100:null;
}
async function events(){
  if(eventsCache&&Date.now()-eventsCache.at<21600000)return eventsCache.promise;
  const promise=(async()=>{
    const [macro,hour,day]=await Promise.all([macroDesk(),safe(chart('BTC-USD','1h','1y')),safe(chart('BTC-USD','1d','2y'))]);
    const history=macro.history.map(e=>({...e,btcHour:hour?hourlyReaction(hour,e.date):null,btcDay:day?utcDaily(day,e.date):null}));
    const outlook={};
    for(const type of ['NFP','CPI','PPI']){
      const lean=macro.outlook[type].lean;
      const matches=history.filter(e=>e.type===type&&Number.isFinite(e.actual)&&Number.isFinite(e.priorMean)
        &&(lean==='Firmer'?e.actual>e.priorMean:lean==='Softer'?e.actual<e.priorMean:false));
      let values=matches.map(e=>e.btcHour).filter(Number.isFinite),window='Release hour · BTC spot';
      if(values.length<3){values=matches.map(e=>e.btcDay).filter(Number.isFinite);window='UTC daily close';}
      const a=values.sort((x,y)=>x-y),n=a.length,median=n?(a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2:null;
      const up=n?a.filter(v=>v>0).length/n:null,threshold=window.startsWith('Release')?0.02:0.05;
      const bias=n<3?'Insufficient data':median>threshold&&up>=0.6?'Bullish':median< -threshold&&up<=0.4?'Bearish':'Mixed';
      outlook[type]={lean,bias,n,median,window};
    }
    return {at:Date.now(),history,outlook};
  })();
  eventsCache={at:Date.now(),promise};return promise;
}
module.exports={research,events,krakenQuote};
