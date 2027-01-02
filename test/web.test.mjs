import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pickFocus, recommend} from '../src/adapter.mjs';
import {joinWords} from '../src/words.mjs';
import * as store from '../src/store.mjs';
import {layout, slotsOf} from '../src/layout.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const data = read('./fixtures/catalog.mock.json');
const book = id => data.books.find(b => b.id === id);
const ask = (map, bookId, reasonId) => store.addBranch(map, store.findBook(map, bookId).id,
  recommend(data, {bookId, reasonId, mapBookIds: store.bookIds(map), history: store.choices(map)}));
const pick = (map, bookId) => store.choose(map, store.findBook(map, bookId).id);
const statuses = map => Object.fromEntries(Object.values(map.nodes).map(n => [n.bookId, store.status(map, n.id)]));

test('고르지 않은 책이 남고 나중에 골라도 기존 길이 그대로다', () => {
  const first = ask(store.start(book('demian')), 'demian', 'self');
  assert.deepEqual(statuses(first), {demian: 'read', wheel: 'new', siddhartha: 'new', prince: 'new'});
  const one = pick(first, 'wheel');
  assert.deepEqual(statuses(one), {demian: 'read', wheel: 'read', siddhartha: 'unchosen', prince: 'unchosen'});
  assert.equal(statuses(first).wheel, 'new', '되돌릴 수 있게 이전 지도는 바뀌지 않는다');
  assert.deepEqual(store.choices(one).map(c => c.bookId), [one.nodes[store.ROOT].bookId, 'wheel']);
  const two = pick(one, 'prince');
  assert.deepEqual([statuses(two).wheel, statuses(two).prince, statuses(two).siddhartha], ['read', 'read', 'unchosen']);
  assert.deepEqual(two.branches, one.branches);
});
test('책이 많아져도 고르지 않은 책을 접지 않고, 선택을 취소할 수 있다', () => {
  let map = pick(ask(store.start(book('demian')), 'demian', 'self'), 'wheel');
  assert.equal(slotsOf(store.latestBranch(map)).length, 3);
  map = store.unchoose(map, store.findBook(map, 'wheel').id);
  assert.equal(statuses(map).siddhartha, 'new');
  assert.equal(store.unchoose(map, store.ROOT), map, '시작 책은 취소할 수 없다');
  const old = structuredClone(map);
  store.latestBranch(old).folded = true; // 예전에 접어 둔 채 저장한 지도
  assert.equal(slotsOf(store.latestBranch(old)).length, 3);
});
test('이유 이름은 책마다 다르고, 이미 쓴 주제는 뒤로 미룬다', () => {
  const d = {groups: [{bookId: 'a', reasonId: 'self', focus: ['자아', '방황', '고독'], candidates: []}]};
  assert.deepEqual(pickFocus(d, 'a', 'self'), ['자아', '방황']);
  assert.deepEqual(pickFocus(d, 'a', 'self', new Set(['자아'])), ['방황', '고독']);
  assert.deepEqual(pickFocus(data, 'demian', 'self'), [], '예전 자료에는 focus가 없다');
  assert.equal(joinWords(['자아', '방황']), '자아와 방황');
  assert.equal(joinWords(['죄책감', '고독']), '죄책감과 고독');
  assert.equal(joinWords(['인공지능', '과학과 윤리']), '인공지능, 과학과 윤리');
  const map = store.addBranch(store.start(book('demian')), store.ROOT, recommend(data, {bookId: 'demian', reasonId: 'self'}), ['자아']);
  assert(store.usedThemes(map).has('자아'));
  assert.deepEqual(store.choices(map), [{bookId: 'demian', focus: ['자아']}]);
  const more = pick(map, 'wheel');
  assert.equal(store.choices(more).length, 2);
  assert.equal(store.choices(store.unchoose(more, store.findBook(more, 'wheel').id)).length, 1, '선택을 취소하면 반영도 사라진다');
});
test('저장하고 다시 열면 고르지 않은 책까지 그대로다', () => {
  const box = new Map(), storage = {getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v)};
  const map = pick(ask(store.start(book('demian')), 'demian', 'self'), 'wheel');
  const s = {map, liked: store.toggleLike([], store.findBook(map, 'prince')), place: {lat: 37.5446, lng: 127.0559, km: 3, name: '성수동'}, notes: store.setNote([], store.findBook(map, 'wheel'), '오래 남는다')};
  assert(store.save(storage, s));
  assert.deepEqual(store.load(storage), JSON.parse(JSON.stringify(s)));
  assert.deepEqual(store.toggleLike(s.liked, {bookId: 'prince'}), []);
  for (const bad of ['{망가진 값', 'null', '{"map":{"nodes":{"n1":{}}}}', '{"map":{"seq":3,"nodes":{"n1":{"id":"n1"},"n2":{"id":"n2","parent":"n9"}},"branches":{}}}']) {
    box.set(store.KEY, bad);
    assert.deepEqual(store.load(storage), store.empty(), bad);
  }
  assert.equal(store.save({setItem() { throw new Error('막힘'); }}, s), false);
});
test('위치와 범위는 쓸 수 있는 값으로 다듬고, 감상은 40자까지 남긴다', () => {
  assert.deepEqual(store.cleanPlace({lat: 37.544612, lng: 127.055934, km: 3.44, name: '성수동', 다른값: 1}), {lat: 37.5446, lng: 127.0559, km: 3.4, name: '성수동'});
  assert.deepEqual([0.1, 99].map(km => store.cleanPlace({lat: 37, lng: 127, km}).km), [0.5, 20]);
  for (const bad of [null, {}, {lat: '37', lng: 127, km: 3}, {lat: 37, lng: 127}, {lat: 137, lng: 127, km: 3}]) assert.equal(store.cleanPlace(bad), null);
  let notes = store.setNote([], {bookId: 'a', title: '가'}, '  좋았다\n정말  ');
  assert.equal(store.noteOf(notes, 'a'), '좋았다 정말');
  notes = store.setNote(store.setNote(notes, {bookId: 'b', title: '나'}, '글'.repeat(60)), {bookId: 'a', title: '가'}, '다시 읽었다');
  assert.equal([...store.noteOf(notes, 'b')].length, store.NOTE_MAX);
  assert.deepEqual(store.lastNote(notes), {bookId: 'a', title: '가', text: '다시 읽었다'});
  assert.deepEqual(store.setNote(notes, {bookId: 'a'}, ' ').map(n => n.bookId), ['b'], '비우면 지운다');
});
test('실제 자료로 지도를 크게 키워도 책이 겹치지 않고 같은 책이 두 번 나오지 않는다', () => {
  const real = read('../src/catalog.json');
  let seed = 7, checked = 0;
  const random = n => (seed = seed * 48271 % 2147483647) % n;
  for (let round = 0; round < 12; round++) {
    let map = store.start(real.books[random(real.books.length)]);
    for (let step = 0; step < 30; step++) {
      const all = Object.values(map.nodes), n = step % 3 ? all[random(all.length)] : all[0];
      if (!n.chosen) map = store.choose(map, n.id);
      const groups = real.groups.filter(g => g.bookId === n.bookId && !store.branchesOf(map, n.id).some(b => b.reasonId === g.reasonId));
      if (groups.length) {
        const result = recommend(real, {...groups[random(groups.length)], mapBookIds: store.bookIds(map)});
        if (result.items.length) map = store.addBranch(map, n.id, result);
      }
      const size = k => ({w: k === store.ROOT ? 222 : 192, h: 80 + map.nodes[k].title.length * 3});
      const placed = layout(map, size), boxes = [{key: store.ROOT, ...placed.nodes[store.ROOT]}, ...Object.values(placed.branches).flatMap(b => b.slots)];
      for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
        assert(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2, `${round}/${step} ${a.key} ${b.key}`);
      checked = Math.max(checked, boxes.length);
    }
    assert.equal(new Set(store.bookIds(map)).size, store.bookIds(map).length);
  }
  assert(checked > 25, String(checked));
});

test('예전에 다른 값까지 저장한 브라우저에서도 지도와 관심 도서가 열린다', () => {
  const map = ask(store.start(book('demian')), 'demian', 'self'), liked = store.toggleLike([], store.findBook(map, 'prince'));
  const box = new Map([[store.KEY, JSON.stringify({map, liked, notes: {demian: '지금은 쓰지 않는 값'}})]]);
  const storage = {getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v)};
  const opened = store.load(storage);
  assert.deepEqual(opened, JSON.parse(JSON.stringify({map, liked, place: null, notes: []})));
  assert(store.needsPlace(opened.map), '위치만 정하면 새 지도로 열린다');
  assert(store.save(storage, opened));
  assert.deepEqual(store.load(storage), opened, '다시 저장해도 그대로다');
});

test('자바스크립트 없이 읽는 첫 HTML에서 시작 화면이 가장 먼저 나온다', () => {
  // dist/index.html은 src/index.html을 복사해 만들므로 원본을 검사한다. 배포할 때 테스트가 빌드보다 먼저 돌기 때문이다.
  const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  assert(!html.includes('자료 연결 전'), '샘플 자료 안내는 app.mjs가 필요할 때만 넣는다');
  // id가 나오는 위치를 견준다. 로딩과 오류 화면은 지우지 않고 지도 화면 뒤에 둔다.
  const order = ['start-view', 'map-view', 'loading-view', 'error-view'].map(id => html.indexOf(`id="${id}"`));
  assert(order.every(i => i >= 0), '네 화면이 모두 있어야 한다');
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});
