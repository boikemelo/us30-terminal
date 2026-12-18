const fs = require('node:fs');
const path = require('node:path');

async function refresh() {
  const response = await fetch('https://www.bls.gov/schedule/news_release/bls.ics', {
    headers: {'User-Agent':'Mozilla/5.0'}, signal:AbortSignal.timeout(30000)
  });
  if (!response.ok) throw Error('BLS returned ' + response.status);
  const text = (await response.text()).replace(/\r?\n[ \t]/g,'');
  const fmt = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  function dateFromEastern(raw) {
    const m=/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(raw||'');
    if(!m)return null;
    const wall=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6]);
    let instant=wall;
    for(let i=0;i<3;i++){
      const p=Object.fromEntries(fmt.formatToParts(instant).map(x=>[x.type,x.value]));
      instant=wall-(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-instant);
    }
    return new Date(instant).toISOString();
  }
  const events=[];
  for(const block of text.split('BEGIN:VEVENT').slice(1)){
    const title=/^SUMMARY:(.+)$/m.exec(block)?.[1]?.trim().replace(/\\,/g,',');
    const date=dateFromEastern(/^DTSTART[^:]*:(.+)$/m.exec(block)?.[1]?.trim());
    if(!title||!date||Date.parse(date)<Date.now()-86400000)continue;
    events.push({title,country:'USD',date,impact:/employment situation|consumer price index|producer price index/i.test(title)?'High':'Medium',forecast:'',previous:'',actual:''});
  }
  for(const url of ['https://www.bea.gov/news/schedule','https://www.bea.gov/news/schedule/next-year']){
    try {
      const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(20000)});
      if(!r.ok)continue;
      const html=await r.text();
      for(const table of html.match(/<table\b[\s\S]*?<\/table>/gi)||[]){
        const year=Number(/Year\s+(\d{4})/i.exec(table)?.[1]);
        if(!year)continue;
        for(const row of table.match(/<tr\b[\s\S]*?<\/tr>/gi)||[]){
          const day=/<div class="release-date">([^<]+)<\/div>/.exec(row)?.[1];
          const time=/<small class="text-muted">([^<]+)<\/small>/.exec(row)?.[1];
          const title=/<td class="release-title[^"]*"[^>]*>([^<]+)<\/td>/.exec(row)?.[1]?.trim();
          if(!day||!time||!title)continue;
          const wall=Date.parse(day+' '+year+' '+time+' UTC');
          if(!Number.isFinite(wall))continue;
          const raw=new Date(wall).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'');
          const date=dateFromEastern(raw);
          if(!date||Date.parse(date)<Date.now()-86400000)continue;
          events.push({title:title.replace(/&amp;/g,'&').replace(/&#039;/g,"'"),country:'USD',date,
            impact:/GDP \((?:Advance|Second|Third) Estimate|Personal Income and Outlays/i.test(title)?'High':'Medium',
            forecast:'',previous:'',actual:''});
        }
      }
    } catch {}
  }
  if(!events.length)throw Error('No upcoming releases');
  events.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  fs.writeFileSync(path.join(__dirname,'calendar-snapshot.json'),JSON.stringify({fetchedAt:Date.now(),source:'US agency schedules · impact estimated',events},null,2)+'\n');
  console.log('Saved '+events.length+' upcoming BLS releases');
}
refresh().catch(e=>{console.error(e.message);process.exitCode=1;});
