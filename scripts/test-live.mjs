import assert from 'node:assert/strict';
import {excluded,isBook} from './recommend.mjs';
const base='http://127.0.0.1:43127';
async function get(path,params){
 const r=await fetch(base+'/api/'+path+'?'+new URLSearchParams(params));
 const data=await r.json();
 assert.equal(r.status,200,data.error);
 return data.books;
}
assert.equal((await fetch(base+'/.env')).status,404);
assert.equal((await fetch(base+'/raw/questions.json')).status,404);
assert(!isBook({title:'성장소설',tags:['성장소설'],intro:'성장소설은 문학 장르'}));
assert(excluded({title:'데미안'}));
const [start]=await get('search',{q:'데미안'});
async function next(book,why,seen=[]){
 const out=await get('next',{id:book.id,why,seen:seen.join(',')});
 console.log(book.title,why,out.map(b=>[b.title,b.same]));
 assert(out.length>0&&out.length<=3);
 assert.equal(new Set(out.map(b=>b.id)).size,out.length);
 for(const b of out)assert(!excluded(b)&&isBook(b)&&b.id!==book.id&&!seen.includes(b.id));
 return out;
}
const a=await next(start,'자아를 찾아가는 성장과 내면의 갈등');
const b=await next(start,'철학 소설 속 삶의 의미와 실존에 대한 질문');
assert.notEqual(a[0].id,b[0].id,'독서 이유별 1순위 확인');
const c=await next(a[0],'인물의 내면과 감정',[start.id]);
await next(c[0],'새로운 세계와 모험',[start.id,a[0].id]);
for(const q of ['어린 왕자','채식주의자','아몬드','돈키호테']){
 const [x]=await get('search',{q});
 assert(x,q);await next(x,'인물의 성장과 관계');
}
