(()=>{
  const get=id=>document.getElementById(id);
  const names={us30:'US30',gold:'Gold',bitcoin:'Bitcoin'};
  let generation=0,selected='us30',loading=false;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const percent=n=>Number.isFinite(n)?(n*100).toFixed(1)+'%':'—';
  const stamp=t=>Number.isFinite(t)?new Date(t).toLocaleString('en-GB',{
    day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',
    timeZone:typeof zone!=='undefined'&&zone!=='auto'?zone:undefined
  }):'—';
  function draw(data){
    const grid=get('signal-grid'),best=get('signal-best');
    grid.replaceChildren();
    const top=data.results.find(r=>r.tf===data.best);
    best.className='signal-best'+(top?' signal-best-active':'');
    best.textContent=top?'Best supported · '+top.tf+' · '+top.side+' · '+percent(top.hitRate)+' historical hit rate'
      :'No qualifying best signal. Recent data and sufficient historical evidence are required.';
    for(const r of data.results){
      const card=el('article',undefined,'signal-card'+(r.tf===data.best?' signal-selected':''));
      const head=el('div',undefined,'signal-card-head');
      head.append(el('strong',r.tf));
      if(r.tf===data.best)head.append(el('span','Best supported','signal-tag'));
      card.append(head);
      if(r.unavailable){card.append(el('b','Unavailable'),el('small','No usable candle feed'));grid.append(card);continue;}
      const side=el('b',r.side,r.side==='Bullish'?'uptext':r.side==='Bearish'?'downtext':'');
      card.append(side,el('div','Historical hit rate · '+percent(r.hitRate),'signal-metric'),
        el('div','95% lower bound · '+percent(r.lower),'signal-metric'),
        el('small',r.n+' matching tests · next 3 candles'));
      if(Number.isFinite(r.price))card.append(el('small','Quote '+r.price.toLocaleString('en-US',{maximumFractionDigits:2})));
      const state=r.stale||!r.recent?'Older quote / session closed':r.delay>0?'Feed delay '+r.delay+' min':'Recent quote';
      card.append(el('small',state+' · '+r.source,'signal-source'),
        el('small','Quote time '+stamp(r.quoteTime)+' · candle start '+stamp(r.lastBar)));
      grid.append(card);
    }
    get('signal-fresh').textContent='Checked '+stamp(data.checkedAt)+' · auto refresh 60s';
  }
  async function load(force=false){
    if(loading&&!force)return;
    const id=++generation,market=selected;
    loading=true;
    get('signal-refresh').disabled=true;
    get('signal-title').textContent=names[market]+' timeframe signals';
    get('signal-fresh').textContent='Checking feeds…';
    try{
      const r=await fetch('/api/signals?market='+market,{cache:'no-store',signal:AbortSignal.timeout(90000)});
      if(!r.ok)throw Error('Feed unavailable');
      const d=await r.json();if(id!==generation)return;
      draw(d);
    }catch{
      if(id!==generation)return;
      get('signal-fresh').textContent='Feed unavailable';
      get('signal-best').textContent='Unable to verify a signal. Refresh to retry.';
      get('signal-best').className='signal-best';get('signal-grid').replaceChildren();
    }finally{
      if(id===generation){loading=false;get('signal-refresh').disabled=false;}
    }
  }
  document.querySelector('.marketpicker').addEventListener('click',e=>{
    const b=e.target.closest('[data-market]');if(!b||b.dataset.market===selected)return;
    selected=b.dataset.market;get('signal-grid').replaceChildren();
    get('signal-best').textContent='Checking '+names[selected]+' timeframes…';get('signal-best').className='signal-best';
    load(true);
  });
  get('signal-refresh').onclick=()=>load(true);
  load();setInterval(()=>load(),60000);
})();
