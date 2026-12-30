import {parseEnv} from 'node:util';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
mkdirSync('raw',{recursive:true});
const env=parseEnv(readFileSync('.env','utf8'));
const week=process.argv[2];
if(!/^\d{4}-\d\d-\d\d$/.test(week)||!env.GENRANK_API_KEY)throw Error('주차 또는 로컬 GenRank 키 확인');
for(let offset=0;offset<=10000;offset+=100){
  const file='raw/rank-'+week+'-'+offset+'.json';
  if(!existsSync(file)){
    const url='https://www.genrank.com/api/v2/categories/content-books/rankings?language=ko&limit=100&week='+week+'&offset='+offset;
    const r=await fetch(url,{headers:{Authorization:'Bearer '+env.GENRANK_API_KEY},redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw Error('HTTP '+r.status+' retry after '+r.headers.get('retry-after'));
    const d=await r.json();
    if(d.week_start!==week||d.offset!==offset||!d.rankings?.length)throw Error('응답 확인 필요');
    writeFileSync(file,JSON.stringify(d));
    console.log(offset,d.total,r.headers.get('x-quota-remaining'));
    if(offset+100<d.total)await new Promise(res=>setTimeout(res,Number(r.headers.get('x-ratelimit-limit'))>=30?2150:6200));
  }
  if(offset+100>=JSON.parse(readFileSync(file)).total)break;
}
