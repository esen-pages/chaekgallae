import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pickFocus, recommend} from '../src/adapter.mjs';
import {joinWords} from '../src/words.mjs';
import * as store from '../src/store.mjs';
import {freeTones, visibleOf} from '../src/mapview.mjs';
import {PIN, route} from '../src/spots.mjs';
import {readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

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
  assert.equal(store.latestBranch(map).children.length, 3);
  map = store.unchoose(map, store.findBook(map, 'wheel').id);
  assert.equal(statuses(map).siddhartha, 'new');
  assert.equal(store.unchoose(map, store.ROOT), map, '시작 책은 취소할 수 없다');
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
  const s = {map, liked: store.toggleLike([], store.findBook(map, 'prince')), place: {lat: 37.5446, lng: 127.0559, km: 3, name: '성수동'}};
  assert(store.save(storage, s));
  assert.deepEqual(store.load(storage), JSON.parse(JSON.stringify(s)));
  assert.deepEqual(store.toggleLike(s.liked, {bookId: 'prince'}), []);
  for (const bad of ['{망가진 값', 'null', '{"map":{"nodes":{"n1":{}}}}', '{"map":{"seq":3,"nodes":{"n1":{"id":"n1"},"n2":{"id":"n2","parent":"n9"}},"branches":{}}}']) {
    box.set(store.KEY, bad);
    assert.deepEqual(store.load(storage), store.empty(), bad);
  }
  assert.equal(store.save({setItem() { throw new Error('막힘'); }}, s), false);
});
test('위치와 범위는 쓸 수 있는 값으로 다듬는다', () => {
  assert.deepEqual(store.cleanPlace({lat: 37.544612, lng: 127.055934, km: 3.44, name: '성수동', 다른값: 1}), {lat: 37.5446, lng: 127.0559, km: 3.4, name: '성수동'});
  assert.deepEqual([0.1, 99].map(km => store.cleanPlace({lat: 37, lng: 127, km}).km), [0.5, 20]);
  for (const bad of [null, {}, {lat: '37', lng: 127, km: 3}, {lat: 37, lng: 127}, {lat: 137, lng: 127, km: 3}]) assert.equal(store.cleanPlace(bad), null);
});
test('예전에 다른 값까지 저장한 브라우저에서도 지도와 관심 도서가 열린다', () => {
  const map = ask(store.start(book('demian')), 'demian', 'self'), liked = store.toggleLike([], store.findBook(map, 'prince'));
  const box = new Map([[store.KEY, JSON.stringify({map, liked, notes: {demian: '지금은 쓰지 않는 값'}})]]);
  const storage = {getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v)};
  const opened = store.load(storage);
  assert.deepEqual(opened, JSON.parse(JSON.stringify({map, liked, place: null})));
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

test('검색과 공유 설명은 첫 화면의 한 줄 소개를 그대로 쓴다', () => {
  const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8'), build = readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8');
  const intro = html.match(/<p class="llm-sub">([^<]+)<\/p>/)?.[1];
  assert(intro, '빌드가 읽을 한 줄 소개가 있어야 한다');
  assert(html.includes('<meta name="description" content="<!-- build:intro -->">'), '설명을 따로 적지 않는다');
  assert.equal(html.split(intro).length, 2, '문장은 한 곳에만 적는다');
  assert(!build.includes(intro));
});

test('아무 책도 누르지 않으면 고른 책만, 누르면 이어진 책과 후보까지 보인다', () => {
  const start = store.start(book('demian'));
  assert.deepEqual(visibleOf(start, store.ROOT).links, [], '출발 책에는 앞의 책이 없다');
  const map = pick(ask(start, 'demian', 'self'), 'wheel'), ids = list => list.map(n => n.bookId).sort();
  const idle = visibleOf(map, null);
  assert.deepEqual(ids(idle.books), ['demian', 'wheel']);
  assert.deepEqual(idle.links.map(l => [l.from.bookId, l.to.bookId]), [['demian', 'wheel']]);
  assert.deepEqual(ids(visibleOf(map, store.ROOT).books), ['demian', 'prince', 'siddhartha', 'wheel']);
  assert.deepEqual(ids(visibleOf(map, store.findBook(map, 'wheel').id).books), ['demian', 'wheel'], '고른 책을 누르면 옆 후보는 숨긴다');
  assert.deepEqual(ids(visibleOf(map, store.findBook(map, 'prince').id).books), ['demian', 'prince', 'siddhartha', 'wheel'], '후보를 누르면 다른 후보와 견줄 수 있다');
});
test('새 가지에는 지도에 없는 색을 먼저 쓴다', () => {
  const map = store.addBranch(store.start(book('demian')), store.ROOT, recommend(data, {bookId: 'demian', reasonId: 'self'}), [], 3);
  assert.deepEqual(freeTones(map, 3), [1, 2, 4]);
  assert.equal(new Set(freeTones(map, 11)).size, 11);
});
test('책을 잇는 선은 사이에 있는 책을 비켜 간다', () => {
  const a = {x: -0.9, y: 0}, b = {x: 0.9, y: 0}, wall = {x: 0, y: 0}, line = route(a, b, [wall]);
  assert.deepEqual([line[0], line.at(-1)].map(p => [p.x, p.y]), [[-0.9, 0], [0.9, 0]]);
  assert(line.every(p => Math.abs(p.x) >= PIN.w / 2 || Math.abs(p.y) >= PIN.h / 2));
});

test('화면 프로그램 파일에 문법 오류가 없다', () => {
  // 한 파일이라도 틀리면 화면 전체가 멈춘다. 브라우저 없이도 배포 전에 잡는다.
  const dir = new URL('../src/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.mjs'))) execFileSync(process.execPath, ['--check', fileURLToPath(new URL(f, dir))]);
});
test('펼친 이유는 다시 접을 수 있지만, 고른 책이나 이어진 가지가 있으면 접지 않는다', () => {
  const from = store.start(book('demian')), map = ask(from, 'demian', 'self'), [b] = Object.values(map.branches), first = b.children[0];
  const folded = store.removeBranch(map, b.id);
  assert.deepEqual(folded.nodes, from.nodes);
  assert.deepEqual(folded.branches, {});
  assert(map.branches[b.id], '원래 지도는 그대로여야 되돌릴 수 있다');
  const chosen = store.choose(map, first);
  assert.equal(store.removeBranch(chosen, b.id), chosen, '고른 책은 사라지지 않는다');
  const grown = structuredClone(map); // 선택을 취소한 후보에 가지가 남아 있는 지도
  grown.branches.x = {id: 'x', parent: first, reasonId: 'self', focus: [], dir: 'right', children: []};
  assert.equal(store.removeBranch(grown, b.id), grown);
});
