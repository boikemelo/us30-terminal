const feeds = [
  ['Federal Reserve','https://www.federalreserve.gov/feeds/press_monetary.xml','policy'],
  ['BLS','https://www.bls.gov/feed/bls_latest.rss','economy'],
  ['EIA','https://www.eia.gov/rss/todayinenergy.xml','energy'],
  ['Market headlines','https://news.google.com/rss/search?q='+encodeURIComponent('(US stocks OR Dow Jones OR Federal Reserve OR Treasury yields) when:2d')+'&hl=en-US&gl=US&ceid=US:en','markets'],
  ['Gold headlines','https://news.google.com/rss/search?q='+encodeURIComponent('(gold prices OR gold bullion OR central bank gold OR real yields) when:2d')+'&hl=en-US&gl=US&ceid=US:en','gold'],
  ['Global risk','https://news.google.com/rss/search?q='+encodeURIComponent('(geopolitical risk OR oil supply OR trade tariffs) markets when:2d')+'&hl=en-US&gl=US&ceid=US:en','risk'],
  ['Dow earnings','https://news.google.com/rss/search?q='+encodeURIComponent('(Dow Jones earnings OR Microsoft earnings OR Goldman Sachs earnings OR UnitedHealth earnings) when:2d')+'&hl=en-US&gl=US&ceid=US:en','equities'],
  ['US economy','https://news.google.com/rss/search?q='+encodeURIComponent('(US CPI OR US payrolls OR US GDP OR US PCE inflation) when:2d')+'&hl=en-US&gl=US&ceid=US:en','economy']
];
function decode(s='') {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1')
    .replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(Math.min(parseInt(n,16),0x10ffff)))
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Math.min(Number(n),0x10ffff)))
    .replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'").replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
}
function classify(title, topic='') {
  const t=title.toLowerCase();
  let category='Market risk', us30='Direction depends on equity futures and risk appetite.', gold='Direction depends on the dollar and real yields.', signal=null;
  if(/\b(fed|fomc|powell|rate decision|monetary policy|interest rates|central bank)\b/.test(t)||topic==='policy'){
    category='Central banks';us30='Hawkish surprises can pressure equities. Dovish surprises can support them.';
    gold='Higher expected real rates can weigh on gold. Lower real rates can support it.';
    if(/\b(fed|fomc) (raises rates|hikes rates|signals higher rates)\b/.test(t))signal=[-1,-1];
    if(/\b(fed|fomc) (cuts rates|lowers rates|signals rate cuts)\b/.test(t))signal=[1,1];
  }else if(/\b(cpi|pce|inflation|consumer price|producer price|prices rose)\b/.test(t)){
    category='Inflation';us30='Hotter than expected inflation can lift yields and pressure the Dow. Cooler readings can help.';
    gold='Hot inflation can pressure gold through real yields or support inflation hedging. Watch yields and the dollar.';
    if(/\b(hotter than expected|above expectations)\b/.test(t))signal=[-1,0];
    if(/\b(cooler than expected|below expectations)\b/.test(t))signal=[1,0];
  }else if(/\b(payrolls|jobs|employment|unemployment|jobless|wages|labor market)\b/.test(t)){
    category='Jobs';us30='Strong jobs can support growth or lift yields. Weak jobs can raise recession concerns.';
    gold='Weak jobs can support gold if yields and the dollar fall. Strong jobs can have the opposite effect.';
  }else if(/\b(gdp|growth|recession|retail sales|consumer spending|pmi|ism)\b/.test(t)){
    category='Growth';us30='Stronger growth can support earnings. Weak growth can pressure cyclicals.';
    gold='Growth shocks affect gold through rates, the dollar and defensive demand.';
  }else if(/\b(treasury|bond yields|real yields|10-year|10 year|2-year|2 year|dollar|dxy)\b/.test(t)){
    category='Rates and dollar';us30='Rising yields can pressure valuations. Falling yields can support them if growth holds.';
    gold='A rising dollar or real yields can weigh on gold. Falling readings can support it.';
    if(/\b(yields rise|yields climb|yields surge|dollar rises|dollar gains)\b/.test(t))signal=[-1,-1];
    if(/\b(yields fall|yields slip|dollar falls|dollar drops)\b/.test(t))signal=[1,1];
  }else if(/\b(war|conflict|geopolitical|sanctions|tariffs|trade tensions|risk-off|crisis)\b/.test(t)||topic==='risk'){
    category='Global risk';us30='Escalation can hurt risk appetite. De-escalation can support equities.';
    gold='Defensive demand can support gold during stress. A stronger dollar can offset it.';
    if(/\b(conflict escalates|war escalates|markets turn risk-off)\b/.test(t))signal=[-1,1];
  }else if(/\b(oil|crude|opec|energy|gasoline)\b/.test(t)){
    category='Energy';us30='Oil shocks can lift energy shares while weighing on consumers and inflation expectations.';
    gold='Oil shocks can affect inflation and risk demand. Watch real yields and the dollar.';
  }else if(/\b(gold|bullion|central bank buying)\b/.test(t)||topic==='gold'){
    category='Gold demand';us30='Usually an indirect signal for equities. Check risk appetite.';
    gold='Central bank buying can support demand. Price and dollar confirmation matter.';
  }else if(/\b(earnings|profits|revenue|guidance|stocks|dow|s&p|equities)\b/.test(t)){
    category='Equities';us30='Stronger earnings or broad equity gains can support the Dow. Weakness can weigh on it.';
    gold='Equity risk appetite can change defensive demand for gold.';
  }
  let signalGroup=category;
  if(/\b(us|u\.s\.) stocks (fall|fell|drop|dropped|slide|slid|decline|declined)\b/.test(t)){
    signal=[-1,0];signalGroup='US equity price action';
  }else if(/\b(us|u\.s\.) stocks (rise|rose|gain|gained|rally|rallied)\b/.test(t)){
    signal=[1,0];signalGroup='US equity price action';
  }else if(/\bgold (prices? )?(falls|fell|drops|dropped|slides|slid|declines|declined)\b|\bgold posts [^.;]{0,55}\bloss\b/.test(t)){
    signal=[0,-1];signalGroup='Gold price action';
  }else if(/\bgold (prices? )?(rises|rose|gains|gained|rallies|rallied)\b/.test(t)){
    signal=[0,1];signalGroup='Gold price action';
  }
  if(/\b(may|might|could|expected to|expects|ahead of|unlikely|no rate|not|denies|forecast|outlook)\b/.test(t))signal=null;
  return {category,us30,gold,signal,signalGroup};
}
async function readFeed([source,url,topic]) {
  const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0','Accept':'application/rss+xml, application/xml, text/xml'},signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Feed unavailable');
  const xml=await r.text();
  return (xml.match(/<item\b[\s\S]*?<\/item>/gi)||[]).slice(0,25).flatMap(item=>{
    const field=tag=>decode(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>','i').exec(item)?.[1]||'');
    const title=field('title'),link=field('link'),published=Date.parse(field('pubDate'));
    if(!title||!/^https?:\/\//i.test(link)||!Number.isFinite(published))return [];
    return [{title:title.slice(0,250),link,source,published,...classify(title,topic)}];
  });
}
let newsCache;
async function marketNews() {
  if(newsCache&&Date.now()-newsCache.at<300000)return newsCache.promise;
  const promise=(async()=>{
    const results=await Promise.allSettled(feeds.map(readFeed));
    const seen=new Set(),items=[];
    for(const result of results)if(result.status==='fulfilled')for(const item of result.value){
      const key=item.title.toLowerCase().replace(/\W/g,'');
      if(!seen.has(key)){seen.add(key);items.push(item);}
    }
    items.sort((a,b)=>b.published-a.published);
    const available=results.filter(r=>r.status==='fulfilled').length;
    if(!available)throw Error('News feeds unavailable');
    return {checkedAt:Date.now(),available,total:feeds.length,items:items.slice(0,100)};
  })();
  newsCache={at:Date.now(),promise};
  try{return await promise;}catch(e){newsCache=null;throw e;}
}
module.exports={marketNews,classify};
