(()=>{
  const el=id=>document.getElementById(id);
  const names={NFP:'Nonfarm payrolls',CPI:'Consumer price inflation',PPI:'Producer price inflation'};
  const context={
    NFP:'Stronger hiring can lift yields and support the dollar. US30 may benefit from growth or fall on higher rate expectations. Gold often responds to real yields and the dollar.',
    CPI:'Higher inflation can push expected policy rates and real yields higher. The impact on US30 and Gold depends on what markets already priced in.',
    PPI:'Producer prices can signal pipeline inflation, especially in services. Pass-through to CPI and PCE is uneven, and revisions can change the picture.'
  };
  const extra={
    NFP:[['Weekly jobless claims','https://www.dol.gov/ui/data.pdf'],['ADP private employment','https://adpemploymentreport.com/'],['ISM employment surveys','https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/']],
    CPI:[['Producer prices','https://www.bls.gov/ppi/'],['Energy prices','https://www.eia.gov/'],['Import prices','https://www.bls.gov/mxp/'],['Inflation expectations','https://www.newyorkfed.org/microeconomics/sce']],
    PPI:[['ISM prices paid','https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/'],['Energy prices','https://www.eia.gov/'],['Import prices','https://www.bls.gov/mxp/'],['Commodity prices','https://www.bls.gov/ppi/']]
  };
  let type='NFP',data=null;
  const node=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
  const tz=()=>typeof zone!=='undefined'&&zone!=='auto'?zone:undefined;
  const date=(v,withTime=false)=>new Date(v).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',...(withTime?{hour:'2-digit',minute:'2-digit'}:{}),timeZone:tz()});
  const num=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
  const pct=v=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(2)+'%':'—';
  const tint=v=>v>0?'uptext':v<0?'downtext':'';
  const units=(v,mode)=>!Number.isFinite(v)?'—':mode==='percent'?v.toFixed(2)+'%':mode==='levelChange'?v.toFixed(1)+'k':v.toFixed(2);
  const actual=v=>!Number.isFinite(v)?'—':type==='NFP'?v.toFixed(0)+'k':v.toFixed(1)+'%';
  function cells(row,values){
    for(const v of values){const td=node('td');if(v instanceof Node)td.append(v);else td.textContent=v;row.append(td);}
    return row;
  }
  function render(){
    document.querySelectorAll('[data-macro]').forEach(b=>{b.classList.toggle('selected',b.dataset.macro===type);b.setAttribute('aria-pressed',String(b.dataset.macro===type));});
    el('macro-title').textContent=names[type];
    el('macro-scenario').textContent=context[type];
    const ex=el('macro-extra');ex.replaceChildren(node('p','Additional signals to watch manually · not included in the score'));
    const links=node('div',undefined,'links');
    for(const [label,url] of extra[type]){const a=node('a',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';links.append(a);}
    ex.append(links);
    if(!data)return;
    const next=data.upcoming.find(e=>e.type===type);
    el('macro-next').textContent=next?'Next scheduled release · '+date(next.date,true)+' (selected time zone)':'No upcoming date in the saved schedule.';
    const o=data.outlook[type];
    el('macro-pressure').replaceChildren(node('strong',o.lean+' indicator pressure'),node('span',' · score '+num(o.score)+' / 1 · '+o.groups+' groups'));
    const cards=el('macro-bias');cards.replaceChildren();
    for(const [label,m] of [['US30',o.us30],['Gold',o.gold]]){
      const card=node('div',undefined,'researchitem');
      card.append(node('strong',label+' directional bias'),node('b',m.bias,m.bias==='Bullish'?'uptext':m.bias==='Bearish'?'downtext':''));
      card.append(node('small',m.window+' · '+m.n+' matching events'));
      card.append(node('p','Median '+pct(m.median)+' · '+(Number.isFinite(m.up)?Math.round(m.up*100)+'% rose':'No sample')));
      cards.append(card);
    }
    const inputs=el('macro-inputs');inputs.replaceChildren();
    for(const x of data.inputs[type]||[]){
      const a=node('a',x.name);a.href='https://data.bls.gov/timeseries/'+x.id;a.target='_blank';a.rel='noopener noreferrer';
      const pressure=x.unavailable?'Unavailable':x.score>0.2?'Firmer':x.score< -0.2?'Softer':'Steady';
      const p=node('span',pressure,pressure==='Firmer'?'uptext':pressure==='Softer'?'downtext':'');
      inputs.append(cells(node('tr'),[a,x.date||'—',units(x.value,x.mode),units(x.priorAverage,x.mode),p]));
    }
    const hist=el('macro-history');hist.replaceChildren();
    for(const e of data.history.filter(e=>e.type===type).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,14)){
      const a=node('a',date(e.date));if(e.url){a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';}
      const move=v=>node('span',pct(v),tint(v));
      hist.append(cells(node('tr'),[a,actual(e.actual),actual(e.priorMean),move(e.ymHour),move(e.goldHour),move(e.us30Day),move(e.goldDay)]));
    }
    el('macro-fresh').textContent=data.inputSource+' · checked '+date(data.checkedAt,true);
  }
  async function load(){
    try{
      const r=await fetch('/api/macro');if(!r.ok)throw Error('Unavailable');
      data=await r.json();render();
    }catch{
      el('macro-fresh').textContent='Release feed unavailable';
      el('macro-next').textContent='Unable to load the release analysis. Try refreshing later.';
    }
  }
  document.querySelectorAll('[data-macro]').forEach(b=>b.addEventListener('click',()=>{type=b.dataset.macro;render();}));
  el('timezone').addEventListener('change',render);
  render();load();setInterval(load,21600000);
})();
