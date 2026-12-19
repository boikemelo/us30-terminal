const $ = id => document.getElementById(id);
const specs = [
  ['ES=F','S&P 500 futures','ES','Equity risk appetite',1],
  ['NQ=F','Nasdaq futures','NQ','Growth sector momentum',1],
  ['YM=F','Dow futures','YM','Closest futures proxy',1],
  ['^VIX','Volatility index','VIX','Fear and risk pressure',-1],
  ['DX-Y.NYB','US Dollar index','DXY','Dollar strength',-1],
  ['^TNX','US 10Y yield','10Y','Interest rate pressure',-1],
  ['CL=F','Crude oil','CL','Energy sector context',0],
  ['GC=F','Gold futures','GC','Defensive asset context',0],
  ['DIA','Dow ETF','DIA','Cash index proxy',0],
  ['XLF','Financials ETF','XLF','Banking sector context',0],
  ['XLI','Industrials ETF','XLI','Industrial sector context',0],
  ['XLK','Technology ETF','XLK','Technology sector context',0]
];
const fmt = (n,d=2) => Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const signed = n => (n >= 0 ? '+' : '−') + fmt(Math.abs(n)) + '%';
let range = '1D', instrument = 'us30', current = [], goldDaily = null, demo = true, requestId = 0, plotted = [], zone = localStorage.getItem('us30-zone') || 'auto';
let research = null, researchAt = 0, researchLoading = false;
let dowData = null, dowAt = 0, dowLoading = false, dowAll = false, dowSort = 'impact';
let calendarData = null, calendarLoading = false;
$('timezone').value = zone;
function sample() {
  const duration = {'1m':23400000,'5m':23400000,'15m':432000000,'1h':2592000000,'1D':23400000,'1W':432000000,'1M':2592000000,'6M':15552000000}[range];
  const now = Date.now(), bases = [43872.64,6082.25,21864.5,43895,17.42,104.38,4.32,71.26,2684.3,438.72,48.25,137.42,231.18];
  const moves = [.72,.61,.88,.75,-3.24,-.26,-.92,1.14,.48,.71,.52,.86,.94];
  const syms = ['^DJI',...specs.map(s=>s[0])];
  syms.push('BTC-USD');bases.push(48000);moves.push(2.1);
  return syms.map((symbol,j) => {
    const price=bases[j], previous=price/(1+moves[j]/100), points=[];
    for(let i=0;i<84;i++){
      const t=i/83, noise=(Math.sin(i*1.73+j)*.13+Math.sin(i*.47+j)*.21+Math.sin(i*.18+j)*.27)*Math.sin(Math.PI*t);
      points.push([now-duration+duration*t,previous+(price-previous)*(t+noise)]);
    }
    return {symbol,price,previous,time:now,points};
  });
}
function pct(q){return (q.price/q.previous-1)*100}
function drawChart(q) {
  const pts=q.points, W=760,H=250,L=4,R=70,T=14,B=28, pw=W-L-R,ph=H-T-B;
  let lo=Math.min(...pts.map(p=>p[1])),hi=Math.max(...pts.map(p=>p[1]));
  const pad=(hi-lo)*.15 || 1;lo-=pad;hi+=pad;
  const xy=pts.map((p,i)=>[L+i/(pts.length-1||1)*pw,T+(hi-p[1])/(hi-lo)*ph]);
  plotted=pts;
  const line=xy.map((p,i)=>(i?'L':'M')+p[0].toFixed(2)+' '+p[1].toFixed(2)).join(' ');
  let svg='<defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#4cdbab" stop-opacity=".29"/><stop offset="1" stop-color="#4cdbab" stop-opacity=".015"/></linearGradient></defs>';
  for(let i=0;i<5;i++){
    const y=T+i*ph/4, value=hi-i*(hi-lo)/4;
    svg+='<line x1="0" x2="'+pw+'" y1="'+y+'" y2="'+y+'" stroke="#263240" stroke-dasharray="3 5"/><text x="'+(pw+9)+'" y="'+(y+4)+'" fill="#8291a4" font-size="11">'+fmt(value,0)+'</text>';
  }
  for(let i=0;i<6;i++){
    const x=L+i*pw/5, p=pts[Math.round(i*(pts.length-1)/5)];
    const label=new Intl.DateTimeFormat('en-US',['1m','5m','1D'].includes(range)?{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:zone==='auto'?undefined:zone}:{month:'short',day:'numeric',timeZone:zone==='auto'?undefined:zone}).format(p[0]);
    svg+='<line x1="'+x+'" x2="'+x+'" y1="'+T+'" y2="'+(T+ph)+'" stroke="#263240" stroke-dasharray="3 5"/><text x="'+x+'" y="246" text-anchor="'+(i===0?'start':i===5?'end':'middle')+'" fill="#8291a4" font-size="11">'+label+'</text>';
  }
  svg+='<path d="'+line+' L'+xy.at(-1)[0]+' '+(T+ph)+' L'+L+' '+(T+ph)+'Z" fill="url(#fill)"/><path d="'+line+'" stroke="#4cdbab" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" fill="none"/>';
  const last=xy.at(-1);
  svg+='<circle cx="'+last[0]+'" cy="'+last[1]+'" r="6" fill="#4cdbab" opacity=".2"/><circle cx="'+last[0]+'" cy="'+last[1]+'" r="3.5" fill="#4cdbab"/>';
  $('chart').innerHTML=svg;
}
function spark(q,positive){
  const vals=q.points.map(p=>p[1]), low=Math.min(...vals), high=Math.max(...vals);
  const points=vals.map((v,i)=>[i/(vals.length-1||1)*180,28-(v-low)/(high-low||1)*24]);
  const d=points.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
  return '<svg class="spark" viewBox="0 0 180 32" preserveAspectRatio="none" aria-hidden="true"><path d="'+d+'" fill="none" stroke="'+(positive?'#4cdbab':'#f17879')+'" stroke-width="1.7" stroke-linejoin="round"/></svg>';
}
function researchCard(name,value,detail){
  return '<div class="researchitem"><strong>'+name+'</strong><b>'+value+'</b><small>'+detail+'</small></div>';
}
function renderResearch(){
  const gold=instrument==='gold';
  $('goldresearch').hidden=!gold;
  if(!gold)return;
  const labels={DFII10:'US 10Y real yield',DFII5:'US 5Y real yield',T10YIE:'10Y breakeven inflation',DGS2:'US 2Y Treasury yield'};
  if(research){
    $('macrocards').innerHTML=research.macro.map(v=>{
      if(v.unavailable)return researchCard(labels[v.id],'—','FRED unavailable');
      const bp=(v.value-v.previous)*100;
      return researchCard(labels[v.id],fmt(v.value)+'%',(bp>=0?'+':'−')+fmt(Math.abs(bp),1)+' bp · '+v.date+' · FRED');
    }).join('');
    const names={'GLD':'Gold ETF · GLD','GDX':'Gold miners · GDX','SI=F':'Silver futures','HG=F':'Copper futures'};
    $('crosscards').innerHTML=research.markets.map(v=>{
      const id=v.symbol||v.id;
      return v.unavailable?researchCard(names[id]||id,'—','Feed unavailable'):researchCard(names[id]||id,fmt(v.price),signed(pct(v))+' · delayed');
    }).join('');
  }else{
    $('macrocards').textContent='Loading daily data…';
    $('crosscards').textContent='Loading related markets…';
  }
  const p=research?.positioning;
  const position=p ? researchCard('Managed money net',fmt(p.net,0),(p.change>=0?'+':'−')+fmt(Math.abs(p.change),0)+' contracts since prior report · '+p.date)
    +researchCard('Gold open interest',fmt(p.interest,0),'CFTC futures only · '+p.date)
    :researchCard('Managed money net','—',research?'CFTC unavailable':'Loading CFTC data');
  const q=current.find(x=>x.symbol==='GC=F'&&!x.unavailable);
  let levels='';
  if(q){
    const values=q.points.map(p=>p[1]), avg=n=>values.length>=n?fmt(values.slice(-n).reduce((a,b)=>a+b,0)/n):'—';
    levels=researchCard('Selected range low',fmt(Math.min(...values)),'Lowest observed close')
      +researchCard('Selected range high',fmt(Math.max(...values)),'Highest observed close')
      +researchCard('20 bar average',avg(20),'Selected chart interval')
      +researchCard('50 bar average',avg(50),'Selected chart interval');
  }
  $('positioncards').innerHTML=position+levels;
}
async function loadResearch(){
  if(instrument!=='gold'||researchLoading||Date.now()-researchAt<900000)return;
  researchLoading=true;
  try{
    const r=await fetch('/api/gold-research');
    if(!r.ok)throw Error();
    research=await r.json();researchAt=Date.now();
  }catch{research={macro:Object.keys({DFII10:1,DFII5:1,T10YIE:1,DGS2:1}).map(id=>({id,unavailable:true})),markets:[],positioning:null};}
  finally{researchLoading=false;render();}
}
function renderDow(){
  const active=instrument==='us30';
  $('dowresearch').hidden=!active;
  if(!active)return;
  if(!dowData)return;
  const stocks=dowData.stocks.filter(s=>!s.unavailable), complete=stocks.length===dowData.stocks.length;
  const base=stocks.reduce((a,s)=>a+s.previous,0);
  const index=current.find(x=>x.symbol==='^DJI'&&!x.unavailable);
  const up=stocks.filter(s=>s.price>s.previous).length, down=stocks.filter(s=>s.price<s.previous).length;
  $('dowbreadth').innerHTML=researchCard('Advancing',up,'Of '+stocks.length+' quoted stocks')
    +researchCard('Declining',down,'Flat '+(stocks.length-up-down))
    +researchCard('Quote coverage',stocks.length+' / '+dowData.stocks.length,complete?'Full constituent set':'Partial data');
  const rows=stocks.map(s=>({...s,change:pct(s),weight:complete?s.previous/base*100:null,impact:complete&&index&&!demo?(s.price-s.previous)/base*index.previous:null}));
  rows.sort((a,b)=>dowSort==='weight'?(b.weight||0)-(a.weight||0):dowSort==='change'?b.change-a.change:Math.abs(b.impact||0)-Math.abs(a.impact||0));
  const visible=dowAll?rows:rows.slice(0,10);
  const signedNum=n=>(n>=0?'+':'−')+fmt(Math.abs(n),1);
  $('dowrows').innerHTML=visible.map(s=>'<tr><td><strong>'+s.symbol+'</strong></td><td>'+fmt(s.price)+'</td><td class="'+(s.change>=0?'uptext':'downtext')+'">'+signed(s.change)+'</td><td>'+(s.weight===null?'—':fmt(s.weight,2)+'%')+'</td><td>'+(s.impact===null?'—':signedNum(s.impact))+'</td></tr>').join('');
  $('showdow').textContent=dowAll?'Show top 10':'Show all '+stocks.length;
  $('sortdow').textContent='Sort by '+(dowSort==='impact'?'absolute impact':dowSort==='weight'?'weight':'daily change')+' ↻';
  const p=dowData.positioning;
  const markets=Object.fromEntries(dowData.markets.map(m=>[m.symbol,m]));
  const fundNames={SPY:'S&P 500 · SPY',RSP:'Equal weight S&P · RSP',IWM:'Small caps · IWM',QQQ:'Nasdaq 100 · QQQ'};
  $('dowposition').innerHTML=Object.entries(fundNames).map(([s,n])=>markets[s]&&!markets[s].unavailable
    ?researchCard(n,signed(pct(markets[s])),'Daily price change') : researchCard(n,'—','Feed unavailable')).join('')
    +(p?researchCard('Leveraged funds net',fmt(p.net,0),signedNum(p.change)+' contracts since prior report · '+p.date)
      +researchCard('YM open interest',fmt(p.interest,0),'CFTC · '+p.date):researchCard('YM positioning','—','CFTC unavailable'));
  const sectors={XLB:'Materials',XLE:'Energy',XLF:'Financials',XLI:'Industrials',XLV:'Health care',XLK:'Technology',XLY:'Consumer discretionary',XLP:'Consumer staples',XLC:'Communication services',HYG:'High yield bonds',LQD:'Investment grade bonds'};
  $('dowsectors').innerHTML=Object.entries(sectors).map(([s,n])=>markets[s]&&!markets[s].unavailable
    ?researchCard(n,signed(pct(markets[s])),s+' · daily change'):researchCard(n,'—','Feed unavailable')).join('');
  const macroNames={DGS2:'US 2Y yield',DGS10:'US 10Y yield',T10Y2Y:'10Y minus 2Y yield',BAMLH0A0HYM2:'High yield spread',NFCI:'Financial conditions',ICSA:'Initial jobless claims'};
  $('dowmacro').innerHTML=dowData.macro.map(v=>v.unavailable?researchCard(macroNames[v.id],'—','FRED unavailable')
    :researchCard(macroNames[v.id],v.id==='ICSA'?fmt(v.value,0):v.id==='NFCI'?fmt(v.value):fmt(v.value)+'%',v.date+' · FRED')).join('');
  const q=current.find(x=>x.symbol==='^DJI'&&!x.unavailable);
  if(q){
    const v=q.points.map(p=>p[1]), avg=n=>v.length<n?'—':fmt(v.slice(-n).reduce((a,b)=>a+b,0)/n,1);
    $('dowlevels').innerHTML=researchCard('Range low',fmt(Math.min(...v),1),'Selected closing prices')
      +researchCard('Range high',fmt(Math.max(...v),1),'Selected closing prices')
      +researchCard('20 bar average',avg(20),'Selected interval')
      +researchCard('50 bar average',avg(50),'Selected interval');
  }
}
async function loadDow(){
  if(instrument!=='us30'||dowLoading||Date.now()-dowAt<600000)return;
  dowLoading=true;
  try{
    const r=await fetch('/api/dow-research');if(!r.ok)throw Error();
    dowData=await r.json();dowAt=Date.now();
  }catch{
    $('dowbreadth').textContent='Dow research feeds unavailable. Refresh to try again.';
  }finally{dowLoading=false;render();}
}
function renderCalendar(){
  renderNewsEvents();
  const body=$('calendarrows');
  body.replaceChildren();
  if(!calendarData)return;
  const tz=zone==='auto'?undefined:zone;
  const dayKey=ms=>new Intl.DateTimeFormat('en-GB',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:tz}).format(ms);
  const timeLabel=ms=>new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:tz}).format(ms);
  const now=Date.now(), region=$('calendarregion').value, impact=$('calendarimpact').value, period=$('calendarperiod').value;
  const events=calendarData.events.filter(e=>{
    const t=Date.parse(e.date);
    return (region==='all'||e.country===region) && (impact==='all'||e.impact===impact)
      && (period==='week'||(period==='today'?dayKey(t)===dayKey(now):t>=now));
  }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  if(!events.length){
    const tr=document.createElement('tr'),td=document.createElement('td');
    td.colSpan=7;td.textContent='No events match these filters.';tr.append(td);body.append(tr);return;
  }
  for(const e of events){
    const tr=document.createElement('tr'), t=Date.parse(e.date);
    if(t<now)tr.className='past';
    for(const [i,value] of [timeLabel(t),e.country,e.title,e.impact||'—',e.forecast||'—',e.previous||'—',e.actual||'—'].entries()){
      const td=document.createElement('td');td.textContent=value;
      if(i===3)td.className='impact-'+(['High','Medium','Low'].includes(e.impact)?e.impact.toLowerCase():'low');
      tr.append(td);
    }
    body.append(tr);
  }
}
async function loadCalendar(){
  if(calendarLoading)return;
  calendarLoading=true;$('calendarrefresh').disabled=true;
  $('calendarfresh').textContent='Updating calendar…';
  try{
    const r=await fetch('/api/calendar');if(!r.ok)throw Error();
    calendarData=await r.json();
    $('calendarfresh').textContent=(calendarData.source||'Calendar')+(calendarData.snapshot
      ?' · saved '+new Date(calendarData.fetchedAt).toLocaleDateString('en-GB')
      :' · checked '+localTime(calendarData.fetchedAt));
    renderCalendar();
  }catch{
    $('calendarfresh').textContent='Calendar feed unavailable';
    if(!calendarData){
      $('calendarrows').innerHTML='<tr><td colspan="7">The calendar provider is unavailable. Use Refresh to retry.</td></tr>';
    }else $('calendarfresh').textContent='Showing cached events · refresh failed';
  }finally{calendarLoading=false;$('calendarrefresh').disabled=false;}
}
['calendarregion','calendarimpact','calendarperiod'].forEach(id=>$(id).onchange=renderCalendar);
$('calendarrefresh').onclick=loadCalendar;
let newsData=null,newsLoading=false,newsLimit=20;
function eventScenario(title){
  const t=title.toLowerCase();
  if(/cpi|pce|inflation|price index|income and outlays/.test(t))return ['Hot inflation can lift yields and pressure US30. Cooler inflation can support it.','Gold depends on the response of real yields and the dollar.'];
  if(/fomc|fed|rate decision|interest rate|powell/.test(t))return ['A hawkish surprise can pressure US30. A dovish surprise can support it.','Rising real yields and a stronger dollar can weigh on gold. The reverse can help.'];
  if(/payroll|employment|jobless|jobs|labor|labour|wages|claims/.test(t))return ['Strong jobs can support growth or lift yields. Weak jobs can raise recession concerns.','Weak jobs can support gold if yields and the dollar fall.'];
  if(/gdp|retail|pmi|ism|growth|confidence|spending/.test(t))return ['Growth above expectations can support earnings. Weak growth can pressure equities.','Watch the dollar and real yields after the growth release.'];
  if(/oil|crude|energy|opec/.test(t))return ['Oil shocks can help energy shares and pressure consumers.','Oil shocks may change inflation expectations and defensive demand.'];
  return ['Watch equity futures and yields for confirmation.','Watch the dollar and real yields for confirmation.'];
}
function newsElement(tag,cls,text){
  const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;
}
function renderNewsEvents(){
  const box=$('newsevents');box.replaceChildren();
  if(!calendarData){box.append(newsElement('p','','Calendar data unavailable.'));return;}
  const events=calendarData.events.filter(e=>e.impact==='High'&&Date.parse(e.date)>=Date.now()&&Date.parse(e.date)<=Date.now()+7*86400000)
    .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,8);
  if(!events.length){box.append(newsElement('p','','No high-impact events are available in the current feed for the next seven days.'));return;}
  for(const e of events){
    const row=newsElement('article','newsrow'), scenarios=eventScenario(e.title);
    row.append(newsElement('small','newsmat',new Date(e.date).toLocaleString('en-GB',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:zone==='auto'?undefined:zone})+' · '+e.country+' · High impact'));
    row.append(newsElement('strong','',e.title));
    row.append(newsElement('p','','US30 · '+scenarios[0]),newsElement('p','','Gold · '+scenarios[1]));
    box.append(row);
  }
}
function renderNews(){
  if(!newsData)return;
  const recent=newsData.items.filter(x=>x.published<=Date.now()+300000&&x.published>=Date.now()-86400000&&x.signal);
  for(const [i,id,detail] of [[0,'newsus','newsusdetail'],[1,'newsgold','newsgolddetail']]){
    const byCategory=new Map();
    for(const x of recent){
      const group=x.signalGroup||x.category;
      if(x.signal[i]&&!byCategory.has(group))byCategory.set(group,x.signal[i]);
    }
    const vals=[...byCategory.values()], score=vals.reduce((a,b)=>a+b,0);
    const label=!vals.length?'Unclear':score>0?'Bullish':score<0?'Bearish':'Mixed';
    $(id).textContent=label;$(id).className=score>0?'uptext':score<0?'downtext':'';
    $(detail).textContent=vals.length?vals.length+' distinct topic signals · headline estimate':'No clear headline signals in the last 24 hours';
  }
  $('overviewnews').textContent=$(instrument==='gold'?'newsgold':'newsus').textContent;
  const box=$('newsitems');box.replaceChildren();
  const topic=$('newstopic').value,items=newsData.items.filter(x=>topic==='all'||x.category===topic);
  if(!items.length)box.append(newsElement('p','','No headlines match this topic.'));
  for(const x of items.slice(0,newsLimit)){
    const row=newsElement('article','newsrow'),link=newsElement('a','newstitle',x.title);
    link.href=x.link;link.target='_blank';link.rel='noreferrer';
    row.append(newsElement('small','newsmat',x.category+' · '+x.source+' · '+new Date(x.published).toLocaleString('en-GB',{timeZone:zone==='auto'?undefined:zone})),link);
    row.append(newsElement('p','','US30 · '+x.us30),newsElement('p','','Gold · '+x.gold));box.append(row);
  }
  if(items.length>newsLimit){
    const more=newsElement('button','newsmore','Show more headlines');
    more.onclick=()=>{newsLimit+=20;renderNews();};box.append(more);
  }
}
async function loadNews(){
  if(newsLoading)return;
  newsLoading=true;$('newsrefresh').disabled=true;$('newsfresh').textContent='Checking news feeds…';
  try{
    const r=await fetch('/api/news');if(!r.ok)throw Error();
    newsData=await r.json();
    $('newsfresh').textContent=newsData.available+'/'+newsData.total+' feeds · checked '+localTime(newsData.checkedAt);
    renderNews();
  }catch{
    $('newsfresh').textContent=newsData?'Showing cached news · refresh failed':'News feeds unavailable';
    if(!newsData)$('newsitems').replaceChildren(newsElement('p','','News feeds are unavailable. Try Refresh news.'));
  }finally{newsLoading=false;$('newsrefresh').disabled=false;}
}
$('newsrefresh').onclick=loadNews;
$('newsjump').onclick=()=>$('news').scrollIntoView({behavior:'smooth'});
$('newstopic').onchange=()=>{newsLimit=20;renderNews();};
function render(){
  const gold = instrument === 'gold';
  const btc=instrument==='bitcoin';
  $('bitcoinresearch').hidden=!btc;
  $('researchnav').dataset.target=btc?'bitcoinresearch':gold?'goldresearch':'dowresearch';
  const q=current.find(x=>x.symbol===(btc?'BTC-USD':gold?'GC=F':'^DJI'));
  $('overviewtitle').textContent=(btc?'Bitcoin':gold?'Gold':'US30')+' market overview';
  $('subtitle').textContent=btc?'Track Bitcoin spot, liquidity, leverage and macro drivers around the clock.':gold?'Track gold futures, the dollar, yields and the US session outlook.':'Track the Dow, its key market drivers, and the US open outlook.';
  $('tickericon').textContent=btc?'₿':gold?'Au':'D';
  $('tickername').textContent=btc?'Bitcoin':gold?'Gold':'US30';
  $('tickerdesc').textContent=btc?'BTC / USD · spot':gold?'Gold futures · USD / troy oz':'Dow Jones Industrial Average';
  $('chart').setAttribute('aria-label',btc?'Bitcoin price chart':gold?'Gold price chart':'US30 price chart');
  document.querySelector('.biashead h2').textContent=btc?'Bitcoin directional bias':gold?'Gold US session bias':'US open bias';
  if(!q||q.unavailable){
    $('price').textContent='—';$('change').textContent='—';$('chart').replaceChildren();plotted=[];
    $('status').className='status demo';$('status').innerHTML='<i></i> Waiting for feed';
    $('feedlabel').textContent='Market data unavailable';$('updated').textContent='—';
    $('bias').textContent='Unavailable';$('score').textContent='Waiting for data';
    $('biasdesc').textContent='A current market feed is required.';
    $('needle').style.transform='rotate(0deg)';$('drivergrid').replaceChildren();
    renderResearch();renderDow();return;
  }
  const change=(q.price/q.points[0][1]-1)*100;
  $('price').textContent=fmt(q.price);
  $('change').textContent=signed(change)+' · '+range;
  $('change').classList.toggle('negative',change<0);
  drawChart(q);
  $('status').className='status'+(demo?' demo':'');
  $('status').innerHTML='<i></i> '+(demo?'Demo data':'Delayed feed');
  $('feedlabel').textContent=demo?'Illustrative prices':btc?(q.source||'Yahoo Finance')+' · BTC/USD':gold?'Yahoo Finance · gold futures':'Yahoo Finance · cash index';
  $('updated').textContent=demo?'Sample session':'As of '+localTime(q.time);
  const driverSpecs=btc?[
    ['BTC-USD','Bitcoin spot','BTC','Price and momentum'],
    ['DX-Y.NYB','US Dollar index','DXY','Dollar liquidity context'],
    ['^TNX','US 10Y yield','10Y','Rate expectations'],
    ['ES=F','S&P 500 futures','ES','Risk appetite'],
    ['NQ=F','Nasdaq futures','NQ','Growth and risk appetite'],
    ['^VIX','Volatility index','VIX','Market stress'],
    ['GC=F','Gold futures','GC','Defensive asset context']
  ]:gold?[
    ['GC=F','Gold futures','GC','Gold momentum'],
    ['DX-Y.NYB','US Dollar index','DXY','Dollar strength'],
    ['^TNX','US 10Y yield','10Y','Nominal yield context'],
    ['^VIX','Volatility index','VIX','Defensive demand'],
    ['CL=F','Crude oil','CL','Inflation context'],
    ['ES=F','S&P 500 futures','ES','Risk appetite']
  ]:specs;
  $('drivergrid').innerHTML=driverSpecs.map(([s,name,short,role])=>{
    const v=current.find(x=>x.symbol===s);
    if(!v||v.unavailable)return '<article class="driver"><div class="drivername">'+name+'</div><div class="drivervalue">—</div><div class="driverrole">Feed unavailable</div></article>';
    const c=pct(v);
    return '<article class="driver"><div class="driverhead"><span class="drivericon">'+short+'</span><div><div class="drivername">'+name+'</div><div class="driversymbol">'+s+'</div></div></div><div class="drivervalue">'+fmt(v.price)+'</div><div class="driverchange '+(c<0?'negative':'')+'">'+signed(c)+'</div>'+spark(v,c>=0)+'<div class="driverrole">'+role+'</div></article>';
  }).join('');
  if(btc){
    renderResearch();renderDow();
    if(typeof renderBitcoinBias==='function')renderBitcoinBias(q,current,demo);
    else {$('bias').textContent='Loading';$('score').textContent='Bitcoin inputs';}
    return;
  }
  let sum=0, weight=0;
  const real = !demo && gold ? research?.macro.find(v=>v.id==='DFII10'&&!v.unavailable && Date.now()-Date.parse(v.date)<7*86400000) : null;
  const inputs = gold ? [['GC=F',1],['DX-Y.NYB',-1],...(real?[]:[['^TNX',-1]]),['^VIX',1]] : specs.map(([s,,,,dir])=>[s,dir]);
  inputs.forEach(([s,dir])=>{
    const v=gold && s==='GC=F' ? (demo?current.find(x=>x.symbol===s):goldDaily) : current.find(x=>x.symbol===s);
    if(!dir||!v||v.unavailable)return;
    // Limit each input to prevent one volatile series dominating the score.
    const scale={'^VIX':4,'DX-Y.NYB':.6,'^TNX':2}[s] || 1;
    sum+=Math.max(-1,Math.min(1,pct(v)/scale))*dir; weight++;
  });
  if(real){sum+=Math.max(-1,Math.min(1,-(real.value-real.previous)/.05));weight++;}
  if(!gold&&!demo&&dowData){
    const fresh=dowData.stocks.filter(s=>!s.unavailable&&Date.now()-s.time>=0&&Date.now()-s.time<8*3600000);
    if(fresh.length>=20){
      sum+=fresh.reduce((a,s)=>a+Math.sign(s.price-s.previous),0)/fresh.length;weight++;
    }
  }
  const score=weight?Math.round(50+45*sum/weight):50;
  const label=score>=60?'Bullish':score<=40?'Bearish':'Neutral';
  const color=label==='Bullish'?'#4cdbab':label==='Bearish'?'#f17879':'#e9b965';
  $('bias').textContent=weight<3?'Unavailable':label;
  $('bias').style.color=color;
  $('score').textContent=weight<3?'Insufficient inputs':'Score '+score+' / 100';
  $('needle').style.transform='rotate('+((score-50)*1.65)+'deg)';
  $('biasdesc').textContent=weight<3?'More cross market inputs are needed.':(demo?'Illustrative model: ':'Indicative model: ')+(label==='Bullish'?'risk signals lean upward.':label==='Bearish'?'risk signals lean downward.':'cross market signals are mixed.')+' Based on '+weight+' inputs.';
  renderResearch();
  renderDow();
}
async function load(){
  const id=++requestId;
  try{
    const res=await fetch('/api/market?range='+range+'&instrument='+instrument);
    if(!res.ok)throw Error();
    const data=await res.json();
    if(id!==requestId)return;
    if(!data.quotes.find(x=>x.symbol===(instrument==='bitcoin'?'BTC-USD':instrument==='gold'?'GC=F':'^DJI')&&!x.unavailable))throw Error();
    current=data.quotes;goldDaily=data.goldDaily;demo=false;
  }catch{
    if(id!==requestId)return;
    current=[];demo=false;
  }
  render();
}
function localTime(ms){
  return new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:zone==='auto'?undefined:zone}).format(ms);
}
function nyParts(ms){
  return Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));
}
function dateKey(d){return d.toISOString().slice(0,10)}
function observed(y,m,d){
  const x=new Date(Date.UTC(y,m-1,d));
  if(x.getUTCDay()===6)x.setUTCDate(x.getUTCDate()-1);
  if(x.getUTCDay()===0)x.setUTCDate(x.getUTCDate()+1);
  return dateKey(x);
}
function nth(y,m,weekday,n){
  const d=new Date(Date.UTC(y,m-1,1));
  d.setUTCDate(1+(weekday-d.getUTCDay()+7)%7+7*(n-1));return dateKey(d);
}
function holidays(y){
  const may=new Date(Date.UTC(y,4,31));may.setUTCDate(31-(may.getUTCDay()+6)%7);
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
  const em=Math.floor((h+l-7*m+114)/31),ed=(h+l-7*m+114)%31+1;
  const good=new Date(Date.UTC(y,em-1,ed-2));
  return new Set([observed(y,1,1),observed(y+1,1,1),nth(y,1,1,3),nth(y,2,1,3),dateKey(good),dateKey(may),observed(y,6,19),observed(y,7,4),nth(y,9,1,1),nth(y,11,4,4),observed(y,12,25)]);
}
function openAt(y,m,d){
  const target=Date.UTC(y,m-1,d,9,30);
  let guess=target+5*3600000;
  for(let j=0;j<2;j++){
    const p=nyParts(guess), represented=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute);
    guess+=target-represented;
  }
  return guess;
}
function nextOpen(now){
  const p=nyParts(now), base=Date.UTC(p.year,p.month-1,p.day);
  for(let i=0;i<15;i++){
    const d=new Date(base+i*86400000), y=d.getUTCFullYear(), m=d.getUTCMonth()+1, day=d.getUTCDate();
    if([0,6].includes(d.getUTCDay())||holidays(y).has(dateKey(d)))continue;
    const open=openAt(y,m,day);if(open>now)return open;
  }
  return now;
}
function tick(){
  const now=Date.now(), next=nextOpen(now), mins=Math.max(0,Math.floor((next-now)/60000));
  $('clock').textContent=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:zone==='auto'?undefined:zone}).format(now);
  const day=new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:zone==='auto'?undefined:zone}).format(next);
  $('nextopen').textContent=day+' · '+localTime(next);
  $('localopen').textContent=localTime(next);
  $('countdown').textContent=Math.floor(mins/60)+'h '+mins%60+'m';
}
$('ranges').addEventListener('click',e=>{
  const b=e.target.closest('[data-range]');if(!b)return;
  range=b.dataset.range;
  document.querySelectorAll('[data-range]').forEach(x=>x.classList.toggle('selected',x===b));
  if(demo){current=sample();render()}load();
});
document.querySelector('.marketpicker').addEventListener('click',e=>{
  const b=e.target.closest('[data-market]');if(!b||b.dataset.market===instrument)return;
  instrument=b.dataset.market;
  document.querySelectorAll('[data-market]').forEach(x=>x.classList.toggle('selected',x===b));
  demo=false;current=[];render();renderNews();load();loadResearch();loadDow();
});
$('sortdow').onclick=()=>{dowSort=dowSort==='impact'?'weight':dowSort==='weight'?'change':'impact';renderDow()};
$('showdow').onclick=()=>{dowAll=!dowAll;renderDow()};
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x===b));
  $(b.dataset.target).scrollIntoView({behavior:'smooth'});
}));
let navFrame=0;
function syncDashboardNav(){
  navFrame=0;
  const buttons=[...document.querySelectorAll('.nav')];
  const offset=document.querySelector('.topbar').getBoundingClientRect().height+25;
  let active=buttons[0];
  for(const b of buttons){
    const section=$(b.dataset.target);
    if(section&&!section.hidden&&section.getBoundingClientRect().top<=offset)active=b;
  }
  if(window.scrollY+window.innerHeight>=document.documentElement.scrollHeight-5)active=buttons.at(-1);
  for(const b of buttons){
    b.classList.toggle('active',b===active);
    if(b===active)b.setAttribute('aria-current','location');else b.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll',()=>{if(!navFrame)navFrame=requestAnimationFrame(syncDashboardNav);},{passive:true});
$('settings').onclick=()=>$('settingsdialog').showModal();
const originalMethod = $('methoddialog').querySelector('form').innerHTML.replace(
  'Each input is capped and equally weighted after scaling.',
  'Each input is capped and equally weighted after scaling. Recent Dow constituent breadth adds one input when at least 20 quotes are available.'
);
$('method').onclick=()=>{
  const form=$('methoddialog').querySelector('form');
  form.innerHTML=instrument==='bitcoin'
    ? '<div class="dialoghead"><h2>Bitcoin bias methodology</h2><button class="iconbtn" aria-label="Close">×</button></div><p>The score combines recent BTC momentum, dollar and yield changes, equity risk appetite and perpetual funding. Each available input is capped.</p><p>Funding is treated as a crowding signal. Scores of 60 or above are bullish and 40 or below bearish. At least three inputs are required.</p><p>Signals can reverse quickly. Historical release comparisons appear in Bitcoin research.</p><button class="save">Close</button></form>'
    : instrument==='gold'
    ? '<div class="dialoghead"><h2>Gold bias methodology</h2><button class="iconbtn" aria-label="Close">×</button></div><p>The score combines daily gold futures momentum with the US dollar, 10 year real yield and VIX. When recent real yield data is unavailable, the nominal 10 year yield is used. A rising dollar or yield reduces the score. Rising gold or VIX increases it.</p><p>Each input is scaled and capped. Scores of 60 or above are bullish and 40 or below are bearish. At least three inputs are required. Weekly positioning and longer term demand are context only.</p><p>These relationships can change. The score is an indicative model and does not predict the US session with certainty.</p><button class="save">Close</button>'
    : originalMethod;
  $('methoddialog').showModal();
};
$('timezone').onchange=()=>{
  zone=$('timezone').value;localStorage.setItem('us30-zone',zone);tick();render();renderCalendar();renderNews();renderNewsEvents();
};
$('chartwrap').addEventListener('pointermove',e=>{
  if(!plotted.length)return;
  const rect=$('chart').getBoundingClientRect(), fraction=Math.max(0,Math.min(1,((e.clientX-rect.left)/rect.width*760-4)/686));
  const p=plotted[Math.round(fraction*(plotted.length-1))], tip=$('tooltip');
  tip.textContent=localTime(p[0])+' · '+fmt(p[1]);tip.hidden=false;
  tip.style.left=Math.max(0,Math.min(rect.width-125,e.clientX-rect.left-55))+'px';tip.style.top='4px';
});
$('chartwrap').addEventListener('pointerleave',()=>$('tooltip').hidden=true);
current=[];demo=false;render();tick();load();loadDow();loadCalendar();loadNews();
setInterval(tick,1000);setInterval(load,60000);setInterval(loadResearch,900000);setInterval(loadDow,600000);setInterval(loadCalendar,600000);setInterval(loadNews,300000);
