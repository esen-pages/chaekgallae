import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {artistsOf, cafesOf, isArea, isChain, moodsIn, textByCafe} from '../scripts/lib/places.mjs';
import {mapLinks, pickArtist, pickCafe, regionsIn} from '../src/places.mjs';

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

test('거리나 지역 이름은 빼고, 이름이 비슷한 진짜 카페는 남긴다', () => {
  const areas = ['서순라길 한옥카페 거리', '전포카페거리', '서리단길 카페거리 (물금읍)', '밤리단길', '마산 구산면', '지금지구', '화랑대 철도공원', '커먼그라운드', '뮤지엄 산'];
  const real = ['카페152길', '스페이스길', '산수로', '성북로', '카페 글린공원', '빵마을카페', '카페 랭리 밤리단길점', '휘낭시에르 일산밤리단길카페 본점', '뮤지엄 산 카페테라스', '카페 운중동', '낙원역'];
  const cafes = cafesOf({responses: [{status: 'ok', response_text: '', entities: [...areas, ...real].map((name, i) => e('c' + i, name, i + 1))}]}, moods);
  assert.deepEqual(cafes.map(c => c.name), real);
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
    assert.deepEqual(r.cafes.filter(c => isArea(c.name) || isChain(c.name)), [], r.id);
    for (const c of r.cafes) assert.ok(c.slug && c.name && c.n >= 1 && c.n <= r.of && c.moods.every(m => ids.has(m)), c.name);
  }
  assert.ok(new Set(music.questions.map(q => q.genre)).size >= 12, '장르가 다양해야 한다');
  // 어느 분위기를 골라도 추천할 아티스트가 있어야 한다.
  for (const m of moods) assert.ok(m.music.some(q => music.questions.find(x => x.slug === q)?.artists.length), m.label);
});

// 카페와 노래 고르기
const load = file => JSON.parse(readFileSync(new URL('../' + file, import.meta.url)));
const MOODS = [{id: 'quiet', label: '조용한', themes: ['고독', '위로'], music: ['q1', 'q2']}, {id: 'view', label: '전망이 트인', themes: ['바다'], music: ['q3']}];
const cafe = (slug, n, ...moods) => ({slug, name: slug, n, moods});
const CAFES = {weekStart: '2026-12-27', regions: [{id: 'a', name: '성동구', parent: '서울특별시', of: 6, cafes: [cafe('많이', 5), cafe('조용1', 2, 'quiet'), cafe('조용2', 3, 'quiet'), cafe('둘다', 1, 'quiet', 'view')]}]};
const AREA = {nearest: false, regions: [{id: 'a'}]};

test('곡을 아는 아티스트를 먼저 고르고, 표의 곡이 음악 자료에 들어간다', () => {
  const artists = [{slug: 'a', name: '가', n: 5}, {slug: 'b', name: '나', n: 2, song: '노래'}];
  const pick = (list, ...used) => pickArtist({moods: MOODS, music: {questions: [{slug: 'q1', genre: '재즈', text: 'q', of: 6, artists: list}]}}, {id: 'b', themes: ['고독']}, new Set(used));
  const m = pick(artists);
  assert.deepEqual([m.name, m.song], ['나', '노래']);
  assert(decodeURIComponent(m.listen).endsWith('나 노래') && m.questionUrl.endsWith('/q/q1'));
  assert.equal(pick(artists.slice(0, 1)).song, null, '곡을 모르면 꾸미지 않는다');
  const songs = load('data/songs.json'), music = load('src/music.json');
  for (const q of music.questions) for (const a of q.artists) assert.equal(a.song, songs[a.slug], a.name);
  // 어느 분위기를 골라도 추천할 곡이 있어야 한다.
  for (const mood of load('data/moods.json')) assert(mood.music.some(s => music.questions.find(q => q.slug === s)?.artists.some(a => a.song)), mood.label);
});
test('모든 주제가 분위기로 이어지고, 분위기와 지역 표에 잘못된 값이 없다', () => {
  const moods = load('data/moods.json'), linked = new Set(moods.flatMap(m => m.themes)), regions = load('data/regions.json');
  for (const b of load('src/catalog.json').books) for (const t of b.themes) assert(linked.has(t), `data/moods.json에 없는 주제: ${t}`);
  assert.equal(new Set(regions.map(r => r.id)).size, regions.length);
  for (const r of regions) assert(r.lat > 33 && r.lat < 38.7 && r.lng > 125.8 && r.lng < 129.7 && r.km >= 1.5 && r.km <= 25, r.name);
  // GenRank에 새 지역이 생겨도 자동 갱신이 멈추지 않도록 열에 하나까지는 봐준다.
  const known = new Set(regions.map(r => r.id)), cafes = load('src/cafes.json').regions;
  assert(cafes.filter(r => known.has(r.id)).length >= cafes.length * 0.9);
});
test('범위에 걸친 지역을 찾고, 없으면 가장 가까운 지역을 알려 준다', () => {
  const regions = load('data/regions.json'), names = (lat, lng, km) => regionsIn(regions, {lat, lng}, km);
  const near = names(37.5446, 127.0559, 0.5); // 성수역
  assert.equal(near.nearest, false);
  assert.equal(near.regions[0].name, '성동구');
  assert(names(37.5446, 127.0559, 5).regions.length > near.regions.length, '범위를 넓히면 지역이 늘어난다');
  const island = names(37.4845, 130.9057, 3); // 울릉도
  assert.deepEqual([island.nearest, island.regions.length], [true, 1]);
});
test('분위기가 맞는 카페를 먼저, 같으면 답변에 많이 나온 카페를 고르고 겹치지 않는다', () => {
  const pick = (themes, ...used) => pickCafe({moods: MOODS, cafes: CAFES}, {id: 'b', themes}, AREA, new Set(used));
  assert.equal(pick(['고독', '위로']).name, '조용2');
  assert.equal(pick(['고독', '바다']).name, '둘다');
  assert.equal(pick(['고독'], '조용2').name, '조용1');
  assert.equal(pick(['고독']).why, '고독 이야기에 어울리는 조용한 카페예요.');
  assert.deepEqual([pick(['없음']).name, pick(['없음']).why], ['많이', '이 지역을 물었을 때 AI 답변에 나온 카페예요.']);
  assert.equal(pick(['고독'], '많이', '조용1', '조용2', '둘다').name, '조용2', '남은 곳이 없을 때만 다시 쓴다');
  assert.equal(pickCafe({moods: MOODS, cafes: CAFES}, {id: 'b', themes: []}, {regions: [{id: '없는 지역'}]}), null);
});
test('지도 검색에는 지역을 함께 넣고, 여러 도시에 있는 이름에는 도시도 넣는다', () => {
  const q = r => decodeURIComponent(mapLinks(r, '어니언 성수').naver.split('/').at(-1));
  assert.equal(q({name: '성동구', parent: '서울특별시'}), '성동구 어니언 성수');
  assert.equal(q({name: '서구', parent: '대전광역시'}), '대전광역시 서구 어니언 성수');
});
test('지도에 이미 나온 장르와 아티스트를 피해 고른다', () => {
  const q = (slug, genre, ...names) => ({slug, genre, text: slug, of: 6, artists: names.map(name => ({slug: name, name, n: 3}))});
  const music = {weekStart: '2026-12-27', questions: [q('q1', '재즈', '가', '나'), q('q2', '인디', '다'), q('q3', '팝', '라')]};
  const pick = (used, genres, themes = ['고독']) => pickArtist({moods: MOODS, music}, {id: 'b', themes}, new Set(used), new Set(genres));
  assert.equal(pick([], ['재즈']).name, '다');
  assert.equal(pick([], ['인디']).name, '가');
  assert.equal(pick(['가'], ['인디']).name, '나');
  assert.equal(pick(['다'], ['재즈', '인디']).name, '가');
  assert(pick(['가', '나', '다'], []), '다 썼으면 다시 쓴다');
  assert.equal(pick([], [], ['없음']), null);
});
