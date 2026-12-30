import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchBooks,getReasons,recommend} from './adapter.mjs';
const data = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url)));
const cases = JSON.parse(readFileSync(new URL('./examples.json', import.meta.url)));
assert.equal(data.schemaVersion, 1);
assert.equal(data.isMock, true);
assert.equal(searchBooks(data,'데 미 안')[0].id,'demian');
assert.equal(searchBooks(data,'헤세').length,3);
assert.equal(searchBooks(data,'없는 책').length,0);
assert.deepEqual(getReasons(data,'demian').map(r=>r.id),['self','world']);
assert.throws(()=>recommend(data,{bookId:'alice',reasonId:'self'}),/INVALID_SELECTION/);
const ids = new Set(data.books.map(b=>b.id));
assert.equal(ids.size,data.books.length);
for(const id of ids) assert.ok(getReasons(data,id).length);
for(const g of data.groups){
  assert(ids.has(g.bookId));
  assert(data.reasons.some(r=>r.id===g.reasonId));
  for(const c of g.candidates){
    assert(ids.has(c.bookId) && c.bookId!==g.bookId);
    const e=c.exposure;
    if(e.status==='pending') assert(e.cause && e.mentions===null);
    else assert(e.responses>0 && e.mentions<=e.responses &&
        (e.status==='unobserved'? e.mentions===0 : e.status==='measured' && e.mentions>0));
  }
}
for(const {name,input,output} of cases){
  const res=recommend(data,input);
  assert.deepEqual(res,output);
  assert(res.items.length<=3);
  assert(!res.items.some(i=>input.mapBookIds.includes(i.bookId)));
  console.log(name,res.items.map(i=>i.bookId),res.emptyReason);
}
