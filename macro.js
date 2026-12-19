const fs=require('node:fs');
const path=require('node:path');
const groups={
  NFP:[
    ['CES0000000001','Nonfarm payrolls','Payroll growth','levelChange',1],
    ['CES0500000001','Private payrolls','Payroll growth','levelChange',1],
    ['LNS14000000','Unemployment rate','Labour slack','difference',-1],
    ['CES6056132001','Temporary help jobs','Labour slack','levelChange',1],
    ['CES0500000003','Hourly earnings','Wages and hours','percent',1],
    ['CES0500000002','Weekly hours','Wages and hours','difference',1],
    ['JTS000000000000000JOL','Job openings','Hiring demand','levelChange',1],
    ['JTS000000000000000HIR','Hires rate','Hiring demand','difference',1],
    ['JTS000000000000000QUR','Quits rate','Hiring demand','difference',1],
    ['CES3000000001','Manufacturing jobs','Sector hiring','levelChange',1],
    ['CES2000000001','Construction jobs','Sector hiring','levelChange',1],
    ['CES6500000001','Health care jobs','Sector hiring','levelChange',1],
    ['CES7000000001','Leisure and hospitality jobs','Sector hiring','levelChange',1],
    ['CES9000000001','Government jobs','Sector hiring','levelChange',1],
    ['CES4300000001','Transport and warehousing jobs','Sector hiring','levelChange',1]
  ],
  CPI:[
    ['CUSR0000SA0','Headline CPI','Broad prices','percent',1],
    ['CUSR0000SA0L1E','Core CPI','Broad prices','percent',1],
    ['CUSR0000SAH1','Shelter','Housing','percent',1],
    ['CUSR0000SEHA','Rent','Housing','percent',1],
    ['CUSR0000SAF1','Food','Food and energy','percent',1],
    ['CUSR0000SA0E','Energy','Food and energy','percent',1],
    ['CUSR0000SETA02','Used vehicles','Core components','percent',1],
    ['CUSR0000SAM','Medical care','Core components','percent',1],
    ['CUSR0000SAS4','Transportation services','Core components','percent',1],
    ['CUSR0000SAF11','Food at home','Food and energy','percent',1],
    ['CUSR0000SETB01','Gasoline','Food and energy','percent',1],
    ['CUSR0000SETA01','New vehicles','Core components','percent',1],
    ['CUSR0000SAA','Apparel','Core components','percent',1],
    ['CUSR0000SAR','Recreation','Core components','percent',1],
    ['CUSR0000SEEB','Education','Core components','percent',1]
  ],
  PPI:[
    ['WPSFD4','Final demand PPI','Broad prices','percent',1],
    ['WPSFD49116','Less food, energy and trade','Broad prices','percent',1],
    ['WPSFD41','Final demand goods','Goods','percent',1],
    ['WPSFD49111','Goods less energy','Goods','percent',1],
    ['WPSFD42','Final demand services','Services','percent',1],
    ['WPSFD43','Final demand construction','Construction','percent',1],
    ['WPSFD412','Final demand energy','Goods','percent',1],
    ['WPSFD411','Final demand food','Goods','percent',1],
    ['WPSFD413','Goods less food and energy','Goods','percent',1],
    ['WPSFD423','Trade services','Services','percent',1],
    ['WPSFD422','Transportation and warehousing','Services','percent',1],
    ['WPSID51','Stage 1 intermediate demand','Pipeline prices','percent',1],
    ['WPSID52','Stage 2 intermediate demand','Pipeline prices','percent',1]
  ]
};
async function request(url,options={}){
  const r=await fetch(url,{...options,headers:{'User-Agent':'Mozilla/5.0',...(options.headers||{})},signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('Source returned '+r.status);
  return r;
}
function change(rows,mode){
  const out=[];
  for(let i=1;i<rows.length;i++){
    const a=rows[i].value,b=rows[i-1].value;
    out.push({date:rows[i].date,value:mode==='percent'?(a/b-1)*100:a-b});
  }
  return out;
}
async function indicators(){
  const ids=[...new Set(Object.values(groups).flat().map(x=>x[0]))];
  const year=new Date().getUTCFullYear();
  const batches=[];
  for(let i=0;i<ids.length;i+=20)batches.push(ids.slice(i,i+20));
  const results=await Promise.all(batches.map(async seriesid=>{
    const r=await request('https://api.bls.gov/publicAPI/v2/timeseries/data/',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({seriesid,startyear:String(year-2),endyear:String(year)})
    });
    const json=await r.json();
    if(json.status!=='REQUEST_SUCCEEDED'||!json.Results?.series)throw Error('BLS data unavailable');
    return json.Results.series;
  }));
  const series=new Map(results.flat().map(s=>[s.seriesID,s.data.filter(d=>/^M(0[1-9]|1[0-2])$/.test(d.period)&&Number.isFinite(Number(d.value)))
    .map(d=>({date:d.year+'-'+d.period.slice(1),value:Number(d.value)})).sort((a,b)=>a.date.localeCompare(b.date))]));
  const result={};
  for(const [type,defs] of Object.entries(groups)){
    result[type]=defs.map(([id,name,group,mode,sign])=>{
      const changes=change(series.get(id)||[],mode);
      if(changes.length<8)return {id,name,group,mode,unavailable:true};
      const last=changes.at(-1),prior=changes.slice(-4,-1),history=changes.slice(-13,-1).map(x=>x.value);
      const avg=prior.reduce((s,x)=>s+x.value,0)/prior.length;
      const mean=history.reduce((s,x)=>s+x,0)/history.length;
      const sd=Math.sqrt(history.reduce((s,x)=>s+(x-mean)**2,0)/history.length);
      const score=sd>0?Math.max(-1,Math.min(1,sign*(last.value-avg)/sd)):0;
      return {id,name,group,mode,date:last.date,value:last.value,priorAverage:avg,score};
    });
  }
  return result;
}
function eastern(raw){
  const m=/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(raw||'');
  if(!m)return null;
  const wall=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6]);
  const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  let n=wall;
  for(let i=0;i<3;i++){
    const p=Object.fromEntries(fmt.formatToParts(n).map(x=>[x.type,x.value]));
    n=wall-(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-n);
  }
  return new Date(n).toISOString();
}
async function schedule(){
  const pages=await Promise.all([['NFP','empsit'],['CPI','cpi'],['PPI','ppi']].map(async ([type,slug])=>{
    const html=await (await request('https://www.bls.gov/schedule/news_release/'+slug+'.htm')).text();
    const table=/<table class="release-list">([\s\S]*?)<\/table>/.exec(html)?.[1]||'';
    return (table.match(/<tr\b[\s\S]*?<\/tr>/g)||[]).flatMap(row=>{
      const cells=[...row.matchAll(/<td[^>]*>\s*([^<]+?)\s*<\/td>/g)].map(m=>m[1].trim());
      if(cells.length!==3)return [];
      const wall=Date.parse(cells[1].replace(/\./g,'')+' '+cells[2]+' UTC');
      if(!Number.isFinite(wall))return [];
      const raw=new Date(wall).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'');
      const date=eastern(raw);
      return date?[{type,date}]:[];
    });
  }));
  return pages.flat().sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
}
function archiveUrl(type,date){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(date)).map(x=>[x.type,x.value]));
  return 'https://www.bls.gov/news.release/archives/'+({NFP:'empsit',CPI:'cpi',PPI:'ppi'}[type])+'_'+p.month+p.day+p.year+'.htm';
}
async function releaseActual(e){
  const url=archiveUrl(e.type,e.date);
  const html=await (await request(url)).text();
  const t=html.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&minus;/g,'-').replace(/\s+/g,' ');
  const start=t.indexOf('Transmission of material');
  if(start<0)throw Error('Release archive unavailable');
  const section=t.slice(start,start+3500);
  let value=null;
  if(e.type==='NFP'){
    const m=/Total nonfarm payroll employment[^.]{0,180}?\(\s*([+\-−]?[\d,]+)\s*\)/i.exec(section);
    if(m)value=Number(m[1].replace(/,/g,'').replace('−','-'))/1000;
    else {
      const n=/Total nonfarm payroll employment (increased|decreased|rose|fell|grew|changed|edged up|edged down) (?:by )?([\d,]+)/i.exec(section);
      if(n)value=Number(n[2].replace(/,/g,''))/1000*(/decreased|fell|down/i.test(n[1])?-1:1);
    }
  }else{
    const intro=e.type==='CPI'?'The Consumer Price Index for All Urban Consumers':'The Producer Price Index for final demand';
    const i=section.indexOf(intro);
    if(i>=0){
      const n=/(increased|rose|advanced|decreased|declined|fell|was unchanged|remained unchanged)\s*(?:by\s*)?(\d+(?:\.\d+)?)?\s*(?:percent)?/i.exec(section.slice(i,i+330));
      if(n)value=/unchanged/i.test(n[1])?0:Number(n[2])*(/decreased|declined|fell/i.test(n[1])?-1:1);
    }
  }
  return {...e,url,actual:Number.isFinite(value)?value:null};
}
async function chart(symbol,interval,range){
  const suffix='/v8/finance/chart/'+encodeURIComponent(symbol)+'?interval='+interval+'&range='+range;
  let error;
  for(const host of ['query1','query2']){
    try{
      const data=(await (await request('https://'+host+'.finance.yahoo.com'+suffix)).json()).chart.result[0];
      const q=data.indicators.quote[0];
      return data.timestamp.map((t,i)=>({time:t*1000,open:q.open[i],close:q.close[i]}))
        .filter(p=>Number.isFinite(p.open)&&Number.isFinite(p.close)&&p.open>0&&p.close>0);
    }catch(e){error=e;}
  }
  throw error;
}
function etDay(time){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(time);
}
function dailyReaction(points,date){
  const day=etDay(Date.parse(date));
  const i=points.findIndex(p=>etDay(p.time)===day);
  if(i<1||!points[i-1].close)return null;
  return (points[i].close/points[i-1].close-1)*100;
}
function hourlyReaction(points,date){
  const t=Date.parse(date),p=points.find(p=>p.time<=t&&t<p.time+3600000);
  return p?(p.close/p.open-1)*100:null;
}
async function reactions(events){
  const safe=(s,i,r)=>chart(s,i,r).catch(()=>[]);
  const [d,g,ymh,gh]=await Promise.all([safe('^DJI','1d','2y'),safe('GC=F','1d','2y'),safe('YM=F','1h','1y'),safe('GC=F','1h','1y')]);
  return events.map(e=>({...e,us30Day:dailyReaction(d,e.date),goldDay:dailyReaction(g,e.date),
    ymHour:hourlyReaction(ymh,e.date),goldHour:hourlyReaction(gh,e.date)}));
}
function addPrior(events){
  const last={}, recent={};
  return [...events].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).map(e=>{
    const prior=last[e.type]??null;
    const prev=recent[e.type]||[];
    const priorMean=prev.length>=3?prev.slice(-3).reduce((a,b)=>a+b,0)/3:null;
    if(e.actual!==null&&Number.isFinite(e.actual)){
      last[e.type]=e.actual;recent[e.type]=[...prev,e.actual].slice(-3);
    }
    return {...e,prior,priorMean};
  });
}
function outlook(inputs,history){
  const result={};
  for(const type of ['NFP','CPI','PPI']){
    const groups=new Map();
    for(const x of inputs[type]||[])if(!x.unavailable&&Number.isFinite(x.score)){
      if(!groups.has(x.group))groups.set(x.group,[]);
      groups.get(x.group).push(x.score);
    }
    const means=[...groups.values()].map(a=>a.reduce((s,n)=>s+n,0)/a.length);
    const score=means.length?means.reduce((s,n)=>s+n,0)/means.length:0;
    const lean=means.length<2||Math.abs(score)<0.2?'Mixed':score>0?'Firmer':'Softer';
    const matches=lean==='Mixed'?[]:history.filter(e=>e.type===type&&Number.isFinite(e.actual)&&Number.isFinite(e.priorMean)
      &&(lean==='Firmer'?e.actual>e.priorMean:e.actual<e.priorMean));
    const market=(hour,day)=>{
      let values=matches.map(e=>e[hour]).filter(Number.isFinite),window='Release hour · futures';
      if(values.length<3){values=matches.map(e=>e[day]).filter(Number.isFinite);window='Daily close · prior close';}
      const sorted=[...values].sort((a,b)=>a-b),n=sorted.length;
      const median=n?(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2:null;
      const up=n?values.filter(v=>v>0).length/n:null;
      const threshold=window.startsWith('Release')?0.02:0.05;
      const bias=n<3||median===null?'Insufficient data':median>threshold&&up>=0.6?'Bullish':median< -threshold&&up<=0.4?'Bearish':'Mixed';
      return {bias,n,median,up,window};
    };
    result[type]={lean,score,groups:means.length,matches:matches.length,
      us30:market('ymHour','us30Day'),gold:market('goldHour','goldDay')};
  }
  return result;
}
function readSnapshot(){
  return JSON.parse(fs.readFileSync(path.join(__dirname,'macro-snapshot.json'),'utf8'));
}
let cached;
async function macroDesk(){
  if(cached&&Date.now()-cached.at<21600000)return cached.promise;
  const promise=(async()=>{
    const snap=readSnapshot();
    let inputs=snap.inputs,inputsAt=snap.inputsAt,inputSource='Saved BLS data';
    try{inputs=await indicators();inputsAt=Date.now();inputSource='BLS updated';}catch{}
    let upcoming=snap.upcoming,history=snap.history,scheduleSource='Saved BLS schedule';
    try{
      const dates=await schedule();
      if(dates.length){
        upcoming=dates.filter(e=>Date.parse(e.date)>Date.now()).slice(0,30);
        scheduleSource='BLS schedule';
        const known=new Set(history.map(e=>e.type+'|'+e.date));
        const missing=dates.filter(e=>Date.parse(e.date)<Date.now()-86400000&&Date.parse(e.date)>Date.now()-65*86400000&&!known.has(e.type+'|'+e.date));
        if(missing.length){
          const fresh=[];
          for(const e of missing)try{fresh.push(await releaseActual(e));}catch{}
          if(fresh.length)history=addPrior([...history,...await reactions(fresh)]);
        }
      }
    }catch{}
    history=addPrior(history);
    return {checkedAt:Date.now(),inputs,inputsAt,inputSource,upcoming:upcoming.filter(e=>Date.parse(e.date)>Date.now()),
      history,outlook:outlook(inputs,history),scheduleSource,historyAt:snap.historyAt};
  })();
  cached={at:Date.now(),promise};
  try{return await promise;}catch(e){cached=null;throw e;}
}
module.exports={indicators,schedule,releaseActual,reactions,addPrior,macroDesk,chart,hourlyReaction};
