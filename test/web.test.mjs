import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recommend} from '../src/adapter.mjs';
import * as store from '../src/store.mjs';
import {layout} from '../src/layout.mjs';

const data = JSON.parse(readFileSync(new URL('./fixtures/catalog.mock.json', import.meta.url)));
const ask = (s, bookId, reasonId) => store.addRound(s, recommend(data, {bookId, reasonId, mapBookIds: s.nodes.map(n => n.bookId), history: store.history(s)}));
const statuses = t => Object.fromEntries(t.children.flatMap(r => r.children).map(b => [b.bookId, b.status]));

test('고르지 않은 책이 남고 나중에 골라도 기존 경로가 그대로다', () => {
  let s = ask(store.start('demian'), 'demian', 'self');
  assert.deepEqual(new Set(Object.values(statuses(store.tree(s)))), new Set(['candidate']));
  s = store.choose(s, 'r1', 'wheel');
  assert.deepEqual(statuses(store.tree(s)), {wheel: 'planned', siddhartha: 'skipped', prince: 'skipped'});
  s = store.markRead(s, 'wheel');
  s = ask(s, 'wheel', 'self');
  assert.deepEqual(store.history(s), [{bookId: 'wheel', reasonId: 'self'}]);
  const before = s.edges;
  s = store.choose(s, 'r1', 'prince');
  assert.deepEqual(s.edges.slice(0, before.length), before);
  assert.equal(statuses(store.tree(s)).prince, 'planned');
  assert.equal(store.choose(s, 'r1', 'prince'), s, '이미 담은 책은 다시 담지 않는다');
  assert.equal(store.choose(s, 'r1', 'gulliver'), s, '추천에 없던 책은 담지 않는다');
});
test('저장하고 다시 열면 고르지 않은 후보까지 그대로다', () => {
  const box = new Map(), storage = {getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v)};
  const s = store.toggleFavorite(ask(store.start('demian'), 'demian', 'self'), 'r1', 'prince');
  assert(store.save(storage, s));
  assert.deepEqual(store.load(storage), s);
  box.set(store.KEY, '{망가진 값');
  assert.deepEqual(store.load(storage), store.empty());
  assert.equal(store.save({setItem() { throw new Error('막힘'); }}, s), false);
});
test('가지가 많아져도 책이 겹치지 않는다', () => {
  let n = 0;
  const book = depth => ({type: 'book', id: 'b' + n++, children: depth ? Array.from({length: 3}, () => ({type: 'reason', id: 'r' + n++, children: Array.from({length: 3}, (_, i) => book(i ? 0 : depth - 1))})) : []});
  const {nodes} = layout(book(3), x => x.type === 'book' ? {w: 90 + (x.id.length * 23) % 80, h: 44} : {w: 80, h: 30});
  assert(nodes.length > 60);
  for (const [i, a] of nodes.entries()) for (const b of nodes.slice(i + 1))
    assert(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2, a.node.id + '와 ' + b.node.id);
});
