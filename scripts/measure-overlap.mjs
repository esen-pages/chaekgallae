import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Offline only. Use the raw batches from check-forks.mjs, never the 4-week marginals.
const read = name => JSON.parse(readFileSync('raw/'+name+'.json','utf8'));
const active = read('questions').questions.filter(q=>q.status==='active');
const questions=[];
for(let i=0;i<active.length;i+=28) questions.push(...read('batch'+i).results);
assert.deepEqual(questions.map(q=>q.question.slug).sort(),active.map(q=>q.slug).sort());
const weeks=new Set(),stats=[],pairs=[];
let empty=0, short=0, replies=0;
const sum = a => a.reduce((x,y)=>x+y,0);
const mean = a => sum(a)/a.length;
for(const q of questions){
  const rows=q.responses.filter(r=>r.status==='ok');
  if(!rows.length)continue;
  weeks.add(q.week_start);
  assert.equal(new Set(rows.map(r=>r.model_id)).size,6);
  assert.equal(rows.length,6);
  const lists=rows.map(r=>{
    assert.equal(r.week_start,q.week_start);
    const sorted=r.entities.filter(e=>e.role==='answer').sort((a,b)=>a.rank-b.rank);
    const ids=[...new Set(sorted.map(e=>e.id))];
    if(!ids.length)empty++;
    if(ids.length<3)short++;
    return ids;
  });
  replies+=lists.length;
  const counts=new Map();
  for(const id of lists.flat())counts.set(id,(counts.get(id)||0)+1);
  const freq=[...counts.values()].sort((a,b)=>b-a);
  const full=lists.filter(a=>a.length>=3);
  const local=[];
  for(const [i,a] of full.entries())for(const b of full.slice(i+1)){
    const common=a.filter(id=>b.includes(id)).length;
    const front=a.slice(0,3).filter(id=>b.slice(0,3).includes(id)).length;
    // Expected overlap of independent, uniform 3-item subsets of these same lists.
    local.push({front,random:common*9/(a.length*b.length),common});
  }
  pairs.push(...local);
  stats.push({slug:q.question.slug,max:freq[0],total:sum(freq),unique:freq.length,
    top3:sum(freq.slice(0,3))/sum(freq),shared:mean(local.map(p=>p.front)),
    repeated:sum(freq.filter(n=>n>1)),full:full.length,allSix:freq.filter(n=>n===6).length});
}
assert.equal(weeks.size,1);
const complete=stats.filter(s=>s.full===6);
const output={week:[...weeks][0],active:active.length,measured:stats.length,replies,empty,short,
  mentions:sum(stats.map(s=>s.total)),repeated:sum(stats.map(s=>s.repeated)),
  unanimous:stats.filter(s=>s.max===6).length,fivePlus:stats.filter(s=>s.max>=5).length,
  atMostTwo:stats.filter(s=>s.max<=2).length,meanTop3:mean(stats.map(s=>s.top3)),
  pairs:pairs.length,same:pairs.filter(p=>p.front>0).length,two:pairs.filter(p=>p.front>=2).length,
  identical:pairs.filter(p=>p.front===3).length,meanFront:mean(pairs.map(p=>p.front)),
  random:mean(pairs.map(p=>p.random)),complete:complete.length,
  completeMean:mean(complete.map(s=>s.shared)),equalQuestionMean:mean(stats.map(s=>s.shared))};
console.log(output);
writeFileSync('raw/concentration.json',JSON.stringify({output,stats},null,2));
