(()=>{
  const get=id=>document.getElementById(id);
  const names={us30:'US30',gold:'Gold',bitcoin:'Bitcoin'};
  const frames=['1m','5m','15m','1h','4h','1D','1W'];
  let market='us30',board=null,focus=null,boardRequest=0,focusRequest=0;
  const preferences={us30:'15m',gold:'15m',bitcoin:'15m'};
  try{
    const saved=JSON.parse(localStorage.getItem('terminal-bias-timeframes')||'{}');
    for(const m of Object.keys(preferences))if(frames.includes(saved[m]))preferences[m]=saved[m];
  }catch{}
  const tf=()=>preferences[market];
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const pct=n=>Number.isFinite(n)?(n*100).toFixed(1)+'%':'—';
  const num=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:2}):'—';
  const stamp=t=>Number.isFinite(t)?new Date(t).toLocaleString('en-GB',{
    day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',
    timeZone:typeof zone!=='undefined'&&zone!=='auto'?zone:undefined
  }):'—';
  const freshness=r=>r.stale||!r.recent?'Older data / session closed':r.delay>0?'Delayed '+r.delay+' min':'Recent data';
  function chart(points){
    const svg=get('signal-chart');svg.replaceChildren();
    if(!points?.length)return;
    const ns='http://www.w3.org/2000/svg';
    const add=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));svg.append(n);};
    const vals=points.map(p=>p[1]),lo=Math.min(...vals),hi=Math.max(...vals),span=hi-lo||1;
    for(let i=1;i<4;i++)add('line',{x1:0,x2:600,y1:i*37.5,y2:i*37.5,stroke:'#263240','stroke-dasharray':'4 5'});
    const path=vals.map((v,i)=>(i?'L':'M')+(i*596/(vals.length-1||1)+2).toFixed(1)+' '+(140-(v-lo)/span*130).toFixed(1)).join(' ');
    add('path',{d:path,fill:'none',stroke:'#4cdbab','stroke-width':2.5,'stroke-linejoin':'round'});
  }
  function paintFocus(){
    const frame=tf(),r=focus&&focus.market===market&&focus.result.tf===frame?focus.result:null;
    document.querySelectorAll('[data-bias-tf]').forEach(b=>{
      const active=b.dataset.biasTf===frame;b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active));
    });
    const panel=document.querySelector('.biashead h2');
    panel.textContent=frame+' directional bias';
    get('signal-detail-title').textContent=names[market]+' · '+frame+' analysis';
    const metrics=get('signal-detail-metrics');metrics.replaceChildren();
    if(!r||r.unavailable){
      get('bias').textContent=r?'Unavailable':'Loading';
      get('bias').style.color='#e9b965';get('score').textContent=frame;
      get('needle').style.transform='rotate(0deg)';
      get('biasdesc').textContent=r?'This timeframe has no usable candle feed.':'Checking this timeframe’s candles.';
      get('signal-detail-status').textContent=r?'Feed unavailable':'Checking this timeframe';
      chart([]);return;
    }
    const d=r.detail;
    get('bias').textContent=r.side;
    get('bias').style.color=r.side==='Bullish'?'#4cdbab':r.side==='Bearish'?'#f17879':'#e9b965';
    get('score').textContent=frame+' · '+(r.n?pct(r.hitRate):'No sample');
    get('needle').style.transform='rotate('+((d.strength||0)*75)+'deg)';
    const trend=d.fast>d.slow?'8-candle average above 21':d.fast<d.slow?'8-candle average below 21':'Averages aligned';
    get('biasdesc').textContent=trend+' · 3-candle move '+(Number.isFinite(d.momentum)?d.momentum.toFixed(2)+'%':'—')+'. '+freshness(r)+'.';
    get('signal-detail-status').textContent=freshness(r)+' · '+r.source+' · candle '+stamp(r.lastBar);
    chart(r.series);
    for(const [label,value] of [
      ['8-candle average',num(d.fast)],['21-candle average',num(d.slow)],
      ['3-candle momentum',Number.isFinite(d.momentum)?d.momentum.toFixed(2)+'%':'—'],
      ['Trend strength',Number.isFinite(d.strength)?d.strength.toFixed(2):'—'],
      ['Historical hit rate',pct(r.hitRate)],['Matching tests',String(r.n)],
      ['95% lower bound',pct(r.lower)],['Quote time',stamp(r.quoteTime)]
    ]){
      const item=el('div',undefined,'researchitem');item.append(el('strong',label),el('b',value));metrics.append(item);
    }
  }
  window.renderTimeframeBias=paintFocus;
  function paintBoard(){
    const grid=get('signal-grid'),best=get('signal-best');
    grid.replaceChildren();
    if(!board||board.market!==market)return;
    const top=board.results.find(r=>r.tf===board.best);
    best.className='signal-best'+(top?' signal-best-active':'');
    best.textContent=top?'Best supported · '+top.tf+' · '+top.side+' · '+pct(top.hitRate)+' historical hit rate'
      :'No qualifying best signal. Recent data and sufficient historical evidence are required.';
    for(const r of board.results){
      const card=el('button',undefined,'signal-card'+(r.tf===tf()?' signal-selected':''));
      card.type='button';card.setAttribute('aria-pressed',String(r.tf===tf()));
      const head=el('div',undefined,'signal-card-head');head.append(el('strong',r.tf));
      if(r.tf===board.best)head.append(el('span','Best supported','signal-tag'));
      card.append(head);
      if(r.unavailable)card.append(el('b','Unavailable'),el('small','No usable candle feed'));
      else{
        card.append(el('b',r.side,r.side==='Bullish'?'uptext':r.side==='Bearish'?'downtext':''),
          el('div','Historical hit rate · '+pct(r.hitRate),'signal-metric'),
          el('small',r.n+' matching tests · next 3 candles'),
          el('small',freshness(r)+' · '+r.source,'signal-source'));
      }
      card.addEventListener('click',()=>choose(r.tf,true));grid.append(card);
    }
    get('signal-fresh').textContent='Checked '+stamp(board.checkedAt)+' · auto refresh 60s';
  }
  async function loadFocus(){
    const id=++focusRequest,m=market,t=tf();
    try{
      const r=await fetch('/api/signals?market='+m+'&timeframe='+t,{cache:'no-store',signal:AbortSignal.timeout(90000)});
      if(!r.ok)throw Error();const d=await r.json();
      if(id!==focusRequest||m!==market||t!==tf())return;
      focus=d;paintFocus();
    }catch{
      if(id!==focusRequest)return;
      focus={market:m,result:{tf:t,unavailable:true}};paintFocus();
    }
  }
  async function loadBoard(){
    const id=++boardRequest,m=market;
    get('signal-title').textContent=names[m]+' timeframe signals';
    get('signal-fresh').textContent='Checking feeds…';
    try{
      const r=await fetch('/api/signals?market='+m,{cache:'no-store',signal:AbortSignal.timeout(90000)});
      if(!r.ok)throw Error();const d=await r.json();
      if(id!==boardRequest||m!==market)return;
      board=d;paintBoard();
    }catch{
      if(id!==boardRequest)return;
      get('signal-fresh').textContent='Feed unavailable';
      get('signal-best').textContent='Unable to verify signals. Refresh to retry.';
      get('signal-grid').replaceChildren();
    }
  }
  function choose(t,scroll=false){
    if(!frames.includes(t))return;
    preferences[market]=t;
    try{localStorage.setItem('terminal-bias-timeframes',JSON.stringify(preferences));}catch{}
    focus=null;paintFocus();paintBoard();loadFocus();
    if(scroll)get('signal-detail-title').scrollIntoView({behavior:'smooth',block:'center'});
  }
  document.querySelectorAll('[data-bias-tf]').forEach(b=>b.addEventListener('click',()=>choose(b.dataset.biasTf)));
  document.querySelector('.marketpicker').addEventListener('click',e=>{
    const b=e.target.closest('[data-market]');if(!b||b.dataset.market===market)return;
    market=b.dataset.market;board=null;focus=null;
    get('signal-grid').replaceChildren();get('signal-best').textContent='Checking '+names[market]+' timeframes…';
    get('signal-best').className='signal-best';paintFocus();loadFocus();loadBoard();
  });
  get('signal-refresh').onclick=()=>{loadFocus();loadBoard();};
  get('timezone').addEventListener('change',()=>{paintFocus();paintBoard();});
  paintFocus();loadFocus();loadBoard();
  setInterval(()=>{loadFocus();loadBoard();},60000);
})();

(()=>{
  const names={us30:'US30',gold:'Gold',bitcoin:'Bitcoin'};
  const buttons=[...document.querySelectorAll('[data-overview-tf]')];
  const markets=[...document.querySelectorAll('[data-signal-market]')];
  const grid=document.getElementById('overview-signals');
  const status=document.getElementById('overview-fresh');
  let market='us30',frame='15m',request=0;
  const make=(tag,cls,text)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!==undefined)node.textContent=text;
    return node;
  };
  function openDetail(){
    const detail=document.getElementById('signal-expanded');
    detail.open=true;detail.scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function refresh(){
    const id=++request,t=frame,m=market;
    buttons.forEach(b=>{
      const selected=b.dataset.overviewTf===t;
      b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));
    });
    markets.forEach(b=>{
      const selected=b.dataset.signalMarket===m;
      b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));
    });
    const card=make('article','overview-signal-card');
    card.append(make('strong','overview-market-name',names[m]+' · '+t),make('b','overview-side','Loading…'));
    grid.replaceChildren(card);status.textContent='Checking '+t+' feed…';
    try{
      const response=await fetch('/api/signals?market='+m+'&timeframe='+t,{cache:'no-store',signal:AbortSignal.timeout(90000)});
      if(!response.ok)throw Error();
      const result=(await response.json()).result;
      if(id!==request)return;
      card.replaceChildren(make('strong','overview-market-name',names[m]+' · '+t));
      if(!result||result.unavailable){card.append(make('b','overview-side','Unavailable'),make('small','', 'Feed unavailable'));status.textContent='Feed unavailable';return;}
      const side=make('b','overview-side',result.side);
      if(result.side==='Bullish')side.classList.add('uptext');
      if(result.side==='Bearish')side.classList.add('downtext');
      const rate=Number.isFinite(result.hitRate)?(result.hitRate*100).toFixed(0)+'%':'—';
      card.append(side,make('div','overview-rate',rate),make('small','', 'Historical hit rate · '+result.n+' matches'));
      card.append(make('small','overview-freshness',result.stale||!result.recent?'Older data / session closed':result.delay>0?'Delayed '+result.delay+' min':'Recent data'));
      const button=make('button','overview-detail','View analysis');button.type='button';
      button.addEventListener('click',openDetail);card.append(button);
      status.textContent=t+' · Checked '+new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
    }catch{
      if(id!==request)return;
      card.replaceChildren(make('strong','overview-market-name',names[m]+' · '+t),make('b','overview-side','Unavailable'));
      status.textContent='Feed unavailable';
    }
  }
  buttons.forEach(b=>b.addEventListener('click',()=>document.querySelector('[data-bias-tf="'+b.dataset.overviewTf+'"]')?.click()));
  markets.forEach(b=>b.addEventListener('click',()=>document.querySelector('.marketpicker [data-market="'+b.dataset.signalMarket+'"]')?.click()));
  document.querySelector('.marketpicker').addEventListener('click',e=>{
    const b=e.target.closest('[data-market]');if(!b||b.dataset.market===market)return;
    market=b.dataset.market;
    frame=document.querySelector('[data-bias-tf].selected')?.dataset.biasTf||'15m';refresh();
  });
  document.querySelectorAll('[data-bias-tf]').forEach(b=>b.addEventListener('click',()=>{frame=b.dataset.biasTf;refresh();}));
  refresh();setInterval(refresh,60000);
})();
