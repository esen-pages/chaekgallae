import {readFileSync} from 'node:fs';
import {embed} from './embedding.mjs';
const read=file=>JSON.parse(readFileSync('raw/'+file+'.json','utf8'));
const active=read('questions').questions.filter(x=>x.status==='active');
const questions=active.flatMap((_,i)=>i%28?[]:read('batch'+i).results);
export const week=questions.find(q=>q.week_start).week_start;
const exclusions=new Set();
const clean=s=>s.toLowerCase().normalize('NFKC').replace(/\([^()]*\)/g,'').replace(/[^\p{L}\p{N}]/gu,'');
function keys(s){return [...new Set([s,s.split(/[:：–—]/)[0],...(s.match(/\(([^)]+)\)/g)||[]).filter(x=>/[a-z]/i.test(x)).map(x=>x.slice(1,-1))].map(clean).filter(Boolean))]}
function add(e){for(const k of keys(e.name))exclusions.add(k)}
let total=1,loaded=0;
for(let i=0;i<total;i+=100){
 const r=read('rank-'+week+'-'+i);
 if(r.week_start!==week||r.offset!==i||i&&total!==r.total)throw Error('주차/응답 확인');
 total=r.total;loaded+=r.rankings.length;r.rankings.forEach(add);
}
if(loaded!==total||questions.length!==active.length)throw Error('불완전한 순위');
for(const q of questions)for(const r of q.responses){
 if(r.week_start!==week)throw Error('다른 주차');
 r.entities.forEach(add);
}
export function excluded(b){return [b.title,b.en].filter(Boolean).some(t=>keys(t).some(k=>exclusions.has(k)))}
const mem=new Map();
async function query(params){
 const key=JSON.stringify(params);
 if(mem.has(key))return mem.get(key);
 const p=(async()=>{
 const url=new URL('https://ko.wikipedia.org/w/api.php');
 url.search=new URLSearchParams({format:'json',formatversion:'2',action:'query',prop:'categories|extracts|langlinks',clshow:'!hidden',cllimit:'max',lllang:'en',lllimit:50,exintro:1,explaintext:1,exlimit:20,exchars:400,...params});
 const r=await fetch(url,{headers:{'user-agent':'Chaekgallae/0.1 (https://github.com/esen-pages/chaekgallae)'},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('wiki '+r.status);
 const data=await r.json();if(data.error)throw Error(data.error.code);
 return (data.query?.pages||[]).filter(b=>!b.missing).map(b=>({
 id:b.pageid,title:b.title,en:b.langlinks?.[0]?.title||'',intro:(b.extract||'').replace(/\s+/g,' ').slice(0,260),
 tags:(b.categories||[]).map(c=>c.title.slice(3))
 })).filter(isBook);
 })();
 if(mem.size>=80)mem.delete(mem.keys().next().value);
 mem.set(key,p);try{return await p}catch(e){mem.delete(key);throw e}
}
export function isBook(b){
 return !!b.intro && b.tags.some(t=>/소설|문학 작품|동화|책$|수필집|시집/.test(t))
   && !b.tags.some(t=>/동음이의|영화$|드라마$|만화가$|소설가$|등장인물 목록/.test(t)||(/소설$/.test(t)&&clean(t)===clean(b.title)))
   && !/목록$/.test(b.title)
   && (/^[《〈「『]/.test(b.intro)||b.tags.some(t=>/^\d+년 .*?(소설|책)$/.test(t)));
}
export async function search(title){
 const exact=(await query({titles:[title,title+' (소설)',title+' (책)',title+' (장편소설)'].join('|'),redirects:1})).filter(b=>b.tags.some(t=>/소설|작품|동화|책$|수필집|시집/.test(t)));
 if(exact.length)return exact;
 return query({generator:'search',gsrsearch:title+' 소설',gsrlimit:10,gsrnamespace:0});
}
const usable=t=>/소설|동화|과학 판타지|문학 작품|수필집|시집/.test(t)&&!/^\d+년|영화화|드라마화|텔레비전|번역|분류|수상|데뷔|연재|단편집|웹사이트/.test(t);
const features=b=>b.tags.filter(usable).sort((a,b)=>priority(a)-priority(b));
function priority(t){return /의 소설$/.test(t)?2:/장편소설|중편소설|단편소설|대한민국|미국|일본|독일|프랑스|영국|스페인|러시아/.test(t)?1:0}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export async function recommend(id,why,seen=[],likes=[]){
 const [base]=await query({pageids:id});
 if(!base)throw Error('missing book');
 let tags=features(base);
 const requested=tags.find(t=>why.includes(t));
 if(requested)tags=[requested,...tags.filter(t=>t!==requested)];
 const authorTag=t=>/의 소설$/.test(t);
 if(tags.every(authorTag))tags.push(...base.tags.filter(t=>/^\d+년 소설$/.test(t)));
 const pool=new Map(),removed=new Set();
 const blocked=new Set(seen.map(Number));
 for(const t of tags.slice(0,4)){
  const matches=await query({generator:'categorymembers',gcmtitle:'분류:'+t,gcmnamespace:0,gcmlimit:20,gcmtype:'page'});
  for(const b of matches){
   if(b.id===base.id||blocked.has(b.id)||clean(b.title)===clean(base.title))continue;
   if(excluded(b)){removed.add(b.id);continue}
   if(!b.tags.some(t=>/소설|동화|시집|수필집|문학 작품|책$/.test(t)))continue;
   pool.set(b.id,b);
  }
  if(pool.size>=12&&t!==tags[0])break;
 }
 const books=[...pool.values()];
 if(!books.length)return {books,removed:removed.size,week};
 const describe=b=>features(b).join(' ')+' '+b.intro;
 const texts=[why,describe(base),likes.join(' ')||why,...books.map(describe)];
 const vectors=[];
 for(let i=0;i<texts.length;i+=6)vectors.push(...await embed(texts.slice(i,i+6)));
 const [interest,origin,profile,...vs]=vectors;
 const scored=books.map((b,i)=>{
   const same=b.tags.filter(t=>tags.includes(t));
  const rest=features(b).filter(t=>!same.includes(t));
  const score=.55*dot(interest,vs[i])+.3*dot(origin,vs[i])+.15*dot(profile,vs[i]);
  return {...b,same,rest,score,vec:vs[i]};
 });
 const picked=[];
 while(scored.length&&picked.length<3){
  const different=scored.filter(b=>!picked.some(x=>b.tags.some(t=>authorTag(t)&&x.tags.includes(t))));
  const choices=different.length?different:scored;
  const rank=b=>b.score-.18*Math.max(0,...picked.map(x=>dot(b.vec,x.vec)));
  choices.sort((a,b)=>rank(b)-rank(a));
  const choice=choices[0];picked.push(choice);scored.splice(scored.indexOf(choice),1);
 }
 return {books:picked.map(({vec,score,...book})=>publicBook(book)),removed:removed.size,available:pool.size,week};
}
export function publicBook(b){return {...b,topics:features(b).slice(0,5),observed:excluded(b)}}
