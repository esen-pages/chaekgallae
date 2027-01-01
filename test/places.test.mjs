import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {artistsOf, cafesOf, isChain, moodsIn, textByCafe} from '../scripts/lib/places.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const moods = read('../data/moods.json');
const e = (id, name, rank = 1) => ({id, slug: id, name, rank, role: 'answer'});

test('카페마다 자기 설명의 분위기만 가져온다', () => {
  const list = [e('a', '숲숲'), e('b', '카페 안단테'), e('c', '달빛')];
  const t = textByCafe('## 조용한 곳\n- **숲숲**: 넓은 카페예요.\n- **카페안단테** (원미로)\n  * **특징:** 빈티지한 공간이에요.\n- **모르는집**: 한옥 카페예요.\n- 숲숲과 달빛은 통창이 있어요.\n\n조용한 곳을 원하면 알려주시면 좋아요.', list);
  assert.deepEqual(moodsIn(t.get('a'), moods), []); // 이름의 "숲"과 제목의 "조용한"은 세지 않는다
  assert.deepEqual(moodsIn(t.get('b'), moods), ['old']); // 이름 모를 카페의 "한옥"이 섞이지 않는다
  assert.equal(t.has('c'), false); // 여러 카페를 함께 말한 줄은 쓰지 않는다
});

test('이름 모를 카페의 설명이 앞 카페에 섞이지 않는다', () => {
  const t = textByCafe('차경: 디저트가 좋아요.\n모르는집: 한옥 카페예요.\n### 1. 달빛\n\n통창이 있는 곳이에요.\n| 다른집 | 조용한 곳 |', [e('a', '차경'), e('b', '달빛')]);
  assert.deepEqual(moodsIn(t.get('a'), moods), []);
  assert.deepEqual(moodsIn(t.get('b'), moods), ['view']);
});

test('아니라고 한 분위기는 세지 않는다', () => {
  assert.deepEqual(moodsIn('조용하지는 않아요', moods), []);
  assert.deepEqual(moodsIn('바다 뷰 카페와는 다른 곳', moods), []);
  assert.deepEqual(moodsIn('조용하고 아늑해요', moods), ['quiet', 'cozy']);
});

test('같은 카페는 합치고 프랜차이즈는 뺀다', () => {
  const answer = (...entities) => ({status: 'ok', response_text: '', entities});
  const cafes = cafesOf({responses: [answer(e('a', '카페 전망'), e('a2', '전망 (카페)'), e('s', '스타벅스 신림점')), answer(e('a', '카페 전망'), e('b', '차경')), {status: 'empty', entities: [e('b', '차경')]}]}, moods);
  assert.deepEqual(cafes.map(c => [c.name, c.n]), [['카페 전망', 2], ['차경', 1]]);
  assert.ok(isChain('투썸플레이스 귀산점') && !isChain('어니언 성수'));
});

test('아티스트는 답변 두 개 이상에 나와야 한다', () => {
  const r = {responses: [[e('a', '가'), e('a', '가'), e('b', '나')], [e('a', '가')]].map(entities => ({status: 'ok', entities}))};
  assert.deepEqual(artistsOf(r), [{slug: 'a', name: '가', n: 2}]);
});

test('저장한 카페와 음악 자료가 화면에 쓸 조건을 지킨다', () => {
  const cafes = read('../src/cafes.json'), music = read('../src/music.json'), ids = new Set(moods.map(m => m.id));
  for (const d of [cafes, music]) assert.match(d.weekStart, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(cafes.regions.length > 0);
  for (const r of cafes.regions) {
    assert.ok(r.name && r.cafes.length > 0 && r.cafes.length <= 20, r.id);
    for (const c of r.cafes) assert.ok(c.slug && c.name && c.n >= 1 && c.n <= r.of && c.moods.every(m => ids.has(m)), c.name);
  }
  assert.ok(new Set(music.questions.map(q => q.genre)).size >= 12, '장르가 다양해야 한다');
  // 어느 분위기를 골라도 추천할 아티스트가 있어야 한다.
  for (const m of moods) assert.ok(m.music.some(q => music.questions.find(x => x.slug === q)?.artists.length), m.label);
});
