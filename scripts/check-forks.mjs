import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {parseEnv} from 'node:util';
import assert from 'node:assert/strict';

// Raw replies stay under ignored raw/. Only print counts and local audit examples.
mkdirSync('raw',{recursive:true});
async function get(name,path,cost) {
  const file='raw/'+name+'.json';
  if(existsSync(file))return JSON.parse(readFileSync(file,'utf8'));
  if(!process.argv.includes('--fetch'))throw Error('Missing '+file+' (use --fetch for a new snapshot)');
  const key=parseEnv(readFileSync('.env','utf8')).GENRANK_API_KEY;
  if(!key)throw Error('GENRANK_API_KEY missing');
  const r=await fetch('https://www.genrank.com/api/v2/'+path+'&language=ko',{
    headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(45000)
  });
  if(!r.ok)throw Error('HTTP '+r.status+' retry-after '+r.headers.get('retry-after'));
  const data=await r.json();
  console.log('quota cost',cost,'daily remaining',r.headers.get('x-quota-remaining'));
  writeFileSync(file,JSON.stringify(data),{flag:'wx'});
  return data;
}
const q=await get('questions','categories/content-books/questions?limit=200',1);
assert.equal(q.total,q.questions.length,'Incomplete catalog');
const active=q.questions.filter(x=>x.status==='active');
const data=[];
for(let i=0;i<active.length;i+=28){
  const slugs=active.slice(i,i+28).map(x=>encodeURIComponent(x.slug)).join(',');
  const batch=await get('batch'+i,'questions/results?slugs='+slugs,slugs.split(',').length);
  data.push(...batch.results);
}
assert.deepEqual(data.map(d=>d.question.slug).sort(),active.map(d=>d.slug).sort());
const weeks=new Set(data.filter(d=>d.responses.length).map(d=>d.week_start));
assert.equal(weeks.size,1,'Mixed editions; use a fresh snapshot');
const names=new Map(), groups=[];
let answers=0;
for(const d of data){
  const rows=d.responses.filter(r=>r.status==='ok');
  if(!rows.length)continue;
  const byId=new Map();
  for(const [index,r] of rows.entries()){
    assert.equal(r.week_start,d.week_start);
    for(const e of r.entities){
      if(e.role!=='answer')continue;
      names.set(e.id,e.name);
      if(!byId.has(e.id))byId.set(e.id,new Set());
      byId.get(e.id).add(index);
    }
  }
  groups.push({slug:d.question.slug,byId});
  answers+=rows.length;
}
const overlap=(a,b)=>[...a].filter(x=>b.has(x)).length;
const seeds=['소나기','동백꽃','사랑손님과 어머니','무진기행','채식주의자','소년이 온다','82년생 김지영','아몬드 (소설)','천 개의 파랑','지구 끝의 온실','우리가 빛의 속도로 갈 수 없다면','지구에서 한아뿐','7년의 밤','살인자의 기억법','홍학의 자리','나미야 잡화점의 기적','용의자 X의 헌신','데미안','이방인','오만과 편견 (제인 오스틴 소설)'];
const seedIds=seeds.map(n=>[...names].find(([,name])=>name===n)?.[0]);
console.log({week:[...weeks],active:active.length,measured:groups.length,answers,ids:names.size,missingSeeds:seeds.filter((_,i)=>!seedIds[i])});
function build(minA,maxLow,minB=2){
  const starts=new Set(),forks=new Map(),questions=new Set();
  for(const {slug,byId} of groups){
    for(const [a,rows] of byId){
      if(rows.size<minA)continue;
      starts.add(a);
      const eligible=[...byId].filter(([b,set])=>a!==b&&set.size>=minB)
       .map(([id,set])=>({id,count:overlap(rows,set),total:set.size}));
      const high=eligible.filter(b=>b.count>=2&&3*b.count>=2*rows.size);
      const low=eligible.filter(b=>b.count<=maxLow&&3*b.count<=rows.size);
      for(const h of high)for(const l of low){
        if(!forks.has(a))forks.set(a,[]);
        forks.get(a).push({slug,n:rows.size,h,l});
        questions.add(slug);
      }
    }
  }
  return {starts,forks,questions};
}
// With planning, can we offer both choices for every remaining turn?
// Both displayed candidates are retired, even the one not selected.
function find(forks,a,depth,all,used=new Set([a])){
  for(const f of forks.get(a)??[]){
    const ids=[f.h.id,f.l.id];
    if(ids.some(id=>used.has(id)))continue;
    if(depth===1)return [f];
    const next=new Set([...used,...ids]);
    const child=id=>find(forks,id,depth-1,all,next);
    if(!all){if(ids.some(child))return [f];continue;} const left=child(ids[0]);if(!left)continue;const right=child(ids[1]);if(right)return [f,left,right];
  }
  return false;
}
const report=[];
for(const [label,minA,maxLow,minB] of [['zero',3,0,2],['rare',3,1,2],['two',2,1,2]]){
  const {starts,forks,questions}=build(minA,maxLow,minB);
  const count=(ids,depth,all)=>ids.filter(id=>find(forks,id,depth,all)).length;
  const metrics=ids=>[count(ids,1,false),count(ids,3,false),count(ids,3,true)];
  const ids=[...starts];
  const row={label,questions:questions.size,starts:starts.size,all:metrics(ids),sample:metrics(seedIds)};
  report.push(row);console.log(JSON.stringify(row));
  if(label==='rare'){
    const root=[...names].find(([,name])=>name==='돈키호테')?.[0];
    const tree=find(forks,root,3,true);
    function audit(a,[f,left,right],seen=new Set([a])){
      const source=data.find(x=>x.question.slug===f.slug);
      const rows=source.responses.filter(r=>r.status==='ok'&&r.entities.some(e=>e.id===a));
      assert.equal(rows.length,f.n);
      const options=[f.h,f.l].map((b,i)=>{
        const count=rows.filter(r=>r.entities.some(e=>e.id===b.id)).length;
        assert.equal(count,b.count);
        assert(!seen.has(b.id));
        assert(i===0?count>=2&&count*3>=rows.length*2:count<=1&&count*3<=rows.length);
        const child=i?right:left;
        return {name:names.get(b.id),count,next:child?audit(b.id,child,new Set([...seen,f.h.id,f.l.id])):null};
      });
      return {base:names.get(a),slug:f.slug,n:f.n,options};
    }
    if(tree){
      const test=audit(root,tree);
      writeFileSync('raw/demo.json',JSON.stringify(test));
    }
  }
  if(label==='rare'||label==='two'){
    const examples=[];
    for(const [a,fs] of forks){
      const safe=find(forks,a,3,true);
      const f=safe?safe[0]:fs[0];
      const show=b=>[names.get(b.id),b.count,b.total];
      examples.push([names.get(a),f.slug,f.n,show(f.h),show(f.l),!!find(forks,a,3,false),!!safe]);
    }
    writeFileSync('raw/'+label+'.json',JSON.stringify(examples));
    console.log(label,examples.filter(e=>seeds.includes(e[0])).map(e=>e[0]+(e[6]?'**':e[5]?'*':'')).join(', '));
  }
}
for(const k of ['all','sample'])for(const r of report)assert(r[k][0]>=r[k][1]&&r[k][1]>=r[k][2]);
