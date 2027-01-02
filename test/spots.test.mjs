import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recommend} from '../src/adapter.mjs';
import * as store from '../src/store.mjs';
import {apart, arrange, toSpot} from '../src/spots.mjs';
import {regionsIn} from '../src/places.mjs';

const read = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url)));
const data = read('src/catalog.json');
const tables = {books: new Map(data.books.map(b => [b.id, b])), moods: read('data/moods.json'), regions: read('data/regions.json'), cafes: read('src/cafes.json'), music: read('src/music.json')};
const HERE = {lat: 37.5446, lng: 127.0559, km: 3, name: '성수동'};

/** 고르고 이어 가기를 되풀이해 지도를 키운다. 단계마다 look으로 살펴본다. */
function grow(seed, steps, place, look = () => {}) {
  const random = n => (seed = seed * 48271 % 2147483647) % n;
  let map = arrange(store.start(data.books[random(data.books.length)]), place, tables), at = store.ROOT;
  for (let i = 0; i < steps; i++) {
    const groups = data.groups.filter(g => g.bookId === map.nodes[at].bookId), g = groups[random(groups.length)];
    const result = recommend(data, {...g, mapBookIds: store.bookIds(map), history: store.choices(map)});
    if (!result.items.length) break;
    map = arrange(store.addBranch(map, at, result), place, tables);
    at = store.latestBranch(map).children[random(result.items.length)];
    map = arrange(store.choose(map, at), place, tables, at);
    look(map, place);
  }
  return map;
}
const spots = (map, list) => list.map(n => toSpot(map.place, n.at));
function closest(list) { let low = Infinity; list.forEach((a, i) => list.slice(i + 1).forEach(b => { low = Math.min(low, apart(a, b)); })); return low; }
const chosen = map => Object.values(map.nodes).filter(n => n.chosen);
const family = (map, n) => Object.values(map.nodes).filter(o => o.id === n.id || o.id === n.parent || o.parent === n.id);

test('함께 보이는 책끼리 겹치지 않고, 모두 원 안에 놓인다', () => {
  for (const [seed, place] of [[3, HERE], [5, {...HERE, km: 0.5}], [7, {...HERE, km: 20}], [11, {lat: 35.18, lng: 129.155, km: 5, name: '해운대'}], [13, {lat: 37.4845, lng: 130.9057, km: 3, name: '울릉도'}]])
    for (let more = 0; more < 4; more++) grow(seed + more * 100, 7, place, map => {
      assert(closest(spots(map, chosen(map))) >= 0.98, `고른 책 ${chosen(map).length}권이 겹친다`);
      for (const n of Object.values(map.nodes)) {
        assert(closest(spots(map, family(map, n))) >= 0.98, '누른 책에서 이어진 책이 겹친다');
        const p = toSpot(place, n.at); assert(Math.hypot(p.x, p.y) <= 1);
      }
    });
});
test('출발 책은 내 위치에 놓이고, 책마다 범위에 걸친 지역의 다른 카페가 붙는다', () => {
  const map = grow(21, 5, HERE), all = Object.values(map.nodes), inside = new Set(regionsIn(tables.regions, HERE, HERE.km).regions.map(r => r.id));
  assert.deepEqual(map.nodes[store.ROOT].at, {lat: HERE.lat, lng: HERE.lng});
  assert(all.every(n => inside.has(n.cafe.regionId) && n.music.name));
  assert.equal(new Set(all.map(n => n.cafe.slug)).size, all.length);
});
test('책을 더하거나 다시 열어도 이미 놓인 책은 그대로다', () => {
  let last = null, movedByChoosing = 0;
  const map = grow(31, 7, HERE, now => {
    for (const n of last ? Object.values(last.nodes) : []) if (JSON.stringify(n.at) !== JSON.stringify(now.nodes[n.id].at)) { movedByChoosing++; assert(now.nodes[n.id].chosen && !n.chosen, '방금 고른 책만 비켜날 수 있다'); }
    last = now;
  });
  assert(movedByChoosing <= 1);
  const opened = JSON.parse(JSON.stringify(map));
  assert.deepEqual(arrange(opened, HERE, tables), opened);
});
test('범위를 넓히거나 좁히면 원 안에 남고 겹치지 않는 책은 자리를 지킨다', () => {
  const map = grow(41, 4, HERE);
  for (const km of [1.5, 2.5, 3.1, 15]) {
    const next = arrange(map, {...HERE, km}, tables);
    assert(closest(spots(next, chosen(next))) >= 0.98, `${km}km`);
    assert(Object.values(next.nodes).every(n => { const p = toSpot(next.place, n.at); return Math.hypot(p.x, p.y) <= 1; }));
    assert.deepEqual(Object.values(next.nodes).map(n => [n.bookId, n.score]), Object.values(map.nodes).map(n => [n.bookId, n.score]), '책과 점수는 바뀌지 않는다');
  }
  const same = arrange(map, {...HERE, km: 3.1}, tables), kept = Object.values(map.nodes).filter(n => n.at.lat === same.nodes[n.id].at.lat && n.at.lng === same.nodes[n.id].at.lng);
  assert(kept.length >= Object.keys(map.nodes).length * 0.7, `0.1km만 넓혔는데 ${kept.length}권만 그대로다`);
});
test('예전 마인드맵은 책과 가지를 그대로 둔 채 위치만 정하면 열린다', () => {
  let old = store.start(data.books[0]);
  for (const g of data.groups.filter(g => g.bookId === data.books[0].id)) old = store.addBranch(old, store.ROOT, recommend(data, {...g, mapBookIds: store.bookIds(old)}));
  assert(store.needsPlace(old));
  const map = arrange(old, HERE, tables);
  assert(!store.needsPlace(map));
  assert.deepEqual(map.branches, old.branches);
  assert(Object.values(map.nodes).every(n => n.at && n.cafe));
  assert(store.needsPlace(old), '원래 지도는 바뀌지 않는다');
  const gone = structuredClone(old); gone.nodes.n3.bookId = '이번 자료에서 빠진 책';
  assert(arrange(gone, HERE, tables).nodes.n3.at);
});
test('카페와 음악 자료를 못 받아도 자리는 정해지고, 나중에 받으면 자리를 지킨 채 채운다', () => {
  const old = grow(51, 3, HERE), bare = structuredClone(old);
  for (const n of Object.values(bare.nodes)) { delete n.cafe; delete n.music; delete n.at; }
  delete bare.place;
  const none = arrange(bare, HERE, {books: tables.books, moods: null, regions: null, cafes: null, music: null});
  assert(Object.values(none.nodes).every(n => n.at && !n.cafe && !n.music));
  const full = arrange(none, HERE, tables);
  assert(Object.values(full.nodes).every(n => n.cafe && n.music));
  assert.deepEqual(Object.values(full.nodes).map(n => n.at), Object.values(none.nodes).map(n => n.at));
});
