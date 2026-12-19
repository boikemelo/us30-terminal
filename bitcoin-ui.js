let btcData=null,btcEvents=null,btcLoading=false,btcEventsLoading=false,btcAt=0,btcEventsAt=0;
const btcNum=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const btcPct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'%':'—';
function btcCard(root,name,value,detail){
  const card=document.createElement('div');card.className='researchitem';
  for(const [tag,txt] of [['strong',name],['b',value],['small',detail]]){
    const e=document.createElement(tag);e.textContent=txt;card.append(e);
  }
  $(root).append(card);
}
function btcClear(id){$(id).replaceChildren();}
function renderBitcoinBias(q,current,illustrative){
  const score=illustrative?null:btcData?.score;
  const label=Number.isFinite(score)?btcData.bias:'Unavailable';
  $('bias').textContent=label;
  $('bias').style.color=label==='Bullish'?'#4cdbab':label==='Bearish'?'#f17879':'#e9b965';
  $('score').textContent=Number.isFinite(score)?'Score '+score+' / 100':'Waiting for inputs';
  $('needle').style.transform='rotate('+((Number.isFinite(score)?score-50:0)*1.65)+'deg)';
  $('biasdesc').textContent=illustrative?'Illustrative chart data. Bias is paused.':btcData
    ?'Indicative score from '+btcData.inputs.length+' available signals. Bitcoin trades 24 hours a day.'
    :'Connecting Bitcoin market signals.';
  $('overviewnews').textContent='See market headlines';
}
function renderBitcoin(){
  if(!btcData)return;
  const d=btcData,s=d.spot,f=d.derivatives,l=d.liquidity;
  $('btc-fresh').textContent='Checked '+new Date(d.at).toLocaleTimeString();
  btcClear('btc-spot');
  btcCard('btc-spot','Kraken BTC / USD',s?'$'+btcNum(s.price):'—',s?'24h '+btcPct(s.change):'Feed unavailable');
  btcCard('btc-spot','24h spot volume',s?btcNum(s.volume,1)+' BTC':'—','Kraken spot only');
  btcCard('btc-spot','24h range',s?'$'+btcNum(s.low,0)+' – $'+btcNum(s.high,0):'—','Kraken spot');
  btcCard('btc-spot','Book imbalance',l?' '+btcNum(l.imbalance*100,1)+'%':'—','Within 0.5% of last price');
  btcClear('btc-derivatives');
  btcCard('btc-derivatives','Relative funding',f&&Number.isFinite(f.funding)?btcNum(f.funding*100,5)+'%':'—','Kraken perpetual · current rate');
  btcCard('btc-derivatives','Open interest',f?btcNum(f.openInterest,2):'—','Kraken reported contract units');
  btcCard('btc-derivatives','Perpetual basis',f&&f.index?btcPct((f.mark/f.index-1)*100):'—','Mark vs index');
  btcCard('btc-derivatives','Fear & greed',d.sentiment?d.sentiment.value+' / 100':'—',d.sentiment?d.sentiment.label+' · daily':'Feed unavailable');
  btcCard('btc-derivatives','BTC dominance',d.market?btcNum(d.market.dominance,1)+'%':'—','CoinGecko market share');
  btcClear('btc-macro');
  const names={'SPY':'S&P 500 ETF','QQQ':'Nasdaq 100 ETF','DX-Y.NYB':'US dollar','^TNX':'US 10Y yield','IBIT':'iShares Bitcoin ETF','FBTC':'Fidelity Bitcoin ETF','MSTR':'Strategy','COIN':'Coinbase','MARA':'MARA','ETH-USD':'Ethereum'};
  for(const [id,name] of Object.entries(names)){
    const q=d.cross.find(x=>x.symbol===id);
    const delta=q?(q.price/q.previous-1)*100:null;
    btcCard('btc-macro',name,q?(id==='^TNX'?btcNum(q.price)+'%':btcNum(q.price)):'—',q?btcPct(delta)+' · latest session':'Feed unavailable');
  }
  btcClear('btc-levels');
  const v=d.levels;
  for(const [name,key] of [['30-day low','low'],['30-day high','high'],['7-day average','ma7'],['30-day average','ma30'],['90-day average','ma90']])
    btcCard('btc-levels',name,v&&Number.isFinite(v[key])?'$'+btcNum(v[key]):'—','Daily closing prices');
  for(const x of d.inputs)btcCard('btc-levels',x.name,btcNum(x.score,2),x.detail+' · score −1 to +1');
  btcClear('btc-network');
  const n=d.network||{};
  for(const [name,key,unit] of [['Fast fee','fee',' sat/vB'],['Economy fee','economyFee',' sat/vB'],['Difficulty adjustment','difficultyChange','%'],['Hash rate','hashEH',' EH/s']])
    btcCard('btc-network',name,Number.isFinite(n[key])?btcNum(n[key])+unit:'—',Number.isFinite(n[key])?'Mempool.space':'Feed unavailable');
}
function renderBitcoinEvents(){
  if(!btcEvents)return;
  btcClear('btc-events');btcClear('btc-history');
  const row=(root,values)=>{const tr=document.createElement('tr');for(const v of values){const td=document.createElement('td');td.textContent=v;tr.append(td);}$(root).append(tr);};
  for(const [type,o] of Object.entries(btcEvents.outlook))row('btc-events',[type,o.bias,o.n,btcPct(o.median),o.window+' · '+o.lean]);
  for(const e of [...btcEvents.history].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,18))
    row('btc-history',[e.type,new Date(e.date).toLocaleDateString('en-GB'),Number.isFinite(e.actual)?btcNum(e.actual)+(e.type==='NFP'?'k':'%'):'—',btcPct(e.btcHour),btcPct(e.btcDay)]);
}
async function loadBitcoin(){
  if(instrument!=='bitcoin')return;
  if(!btcLoading&&Date.now()-btcAt>180000){
    btcLoading=true;
    fetch('/api/bitcoin').then(r=>{if(!r.ok)throw Error();return r.json();}).then(d=>{
      btcData=d;btcAt=Date.now();renderBitcoin();if(instrument==='bitcoin')render();
    }).catch(()=>{$('btc-fresh').textContent='Bitcoin feed unavailable';}).finally(()=>{btcLoading=false;});
  }
  if(!btcEventsLoading&&Date.now()-btcEventsAt>21600000){
    btcEventsLoading=true;
    fetch('/api/bitcoin-events').then(r=>{if(!r.ok)throw Error();return r.json();}).then(d=>{
      btcEvents=d;btcEventsAt=Date.now();renderBitcoinEvents();
    }).catch(()=>{const tr=document.createElement('tr'),td=document.createElement('td');td.textContent='Historical feed unavailable';tr.append(td);$('btc-events').replaceChildren(tr);})
      .finally(()=>{btcEventsLoading=false;});
  }
}
document.querySelector('.marketpicker').addEventListener('click',loadBitcoin);
setInterval(loadBitcoin,180000);
