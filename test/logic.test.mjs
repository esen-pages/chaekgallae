import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {displayTitle, readTable, shelfOf, titleKeys} from '../scripts/lib/books.mjs';
import {buildExposure, isRelated} from '../scripts/lib/exposure.mjs';
import {pickExamples} from '../scripts/lib/examples.mjs';
import {explainer} from '../scripts/lib/explain.mjs';
import {TIE, fitness, order, splitThemes} from '../scripts/lib/rank.mjs';
import {askedOf, getReasons, points, questionsOf, recommend, searchBooks} from '../src/adapter.mjs';

const fixture = f => JSON.parse(readFileSync(new URL('./fixtures/' + f, import.meta.url)));
const demian = {title: '데미안', en: 'Demian', tags: ['1919년 소설', '독일 소설', '성장소설', '철학 소설', '헤르만 헤세의 소설'], intro: '소설'};

test('화면용 제목과 비교용 제목을 만든다', () => {
  assert.equal(displayTitle('이방인 (소설)'), '이방인');
  assert(titleKeys('오만과 편견 (제인 오스틴 소설)').has('오만과편견'));
  assert(titleKeys('노르웨이의 숲: 상실의 시대').has('노르웨이의숲'));
});
test('장르가 맞는 질문만 센다', () => {
  assert(isRelated('역대 최고의 소설은?', demian.tags));
  assert(!isRelated('한국 현대 소설 추천해줘', demian.tags));
  assert(!isRelated('SF 소설 입문작은?', demian.tags));
  assert(!isRelated('자기계발서 추천해줘', demian.tags));
  assert(!isRelated('가장 몰입감 있는 스릴러 작가는?', ['추리']));
  assert(!isRelated('노벨문학상 받은 작가 작품 추천', ['한국']));
  assert(isRelated('교과서에 나오는 한국 단편소설 추천해 줘', ['한국', '단편']));
});

const reply = (...names) => ({status: 'ok', entities: names.map(name => ({name, role: 'answer'}))});
const results = [
  {question: {text: '최고의 소설은?'}, responses: [reply('데미안', '데미안'), ...Array(5).fill(reply('돈키호테')), {status: 'failed', entities: []}]},
  {question: {text: '고전 문학 추천'}, responses: Array(6).fill(reply('돈키호테'))},
];
test('노출도를 응답 단위로 세고 불확실하면 보류한다', () => {
  const other = {title: '아무도 모르는 책', tags: ['독일 소설']};
  const twin = [{title: '이방인 (소설)', tags: []}, {title: '이방인 (다른 소설)', tags: []}];
  const of = buildExposure({results, rankings: [{name: '아무도 모르는 책'}], books: [demian, other, ...twin]});
  assert.deepEqual([of(demian).exposure.status, of(demian).exposure.mentions, of(demian).exposure.responses], ['measured', 1, 12]);
  assert.equal(of(other).exposure.status, 'unobserved');
  assert.equal(of(other).exposure.elsewhere, true, '순위에 있으면 다른 질문에서 언급된 책이다');
  assert.equal(of(twin[0]).exposure.cause, 'ambiguous_title');
  const few = buildExposure({results: results.slice(0, 1), rankings: [], books: [demian]});
  assert.deepEqual([few(demian).exposure.cause, few(demian).exposure.mentions], ['insufficient_sample', null]);
});

const cand = (id, fit, mentions, author = id) => ({id, author, fit, exposure: {status: 'measured', mentions, responses: 12}});
test('비슷하게 맞을 때만 노출이 낮은 책이 앞선다', () => {
  assert.deepEqual(order([cand('자주', 2, 6), cand('드물게', 1.9, 1)]).map(c => c.id), ['드물게', '자주']);
  assert.deepEqual(order([cand('딱맞음', 2 + TIE, 6), cand('덜맞음', 1.9, 0)]).map(c => c.id), ['딱맞음', '덜맞음']);
  assert.equal(order([cand('안맞음', 0.1, 0)]).length, 0);
  assert.deepEqual(order([cand('a', 3, 1, '헤세'), cand('b', 2.9, 1, '헤세'), cand('c', 2, 1)]).map(c => c.id), ['a', 'c', 'b']);
});

test('연동 v1 예시와 결과가 같다', () => {
  const data = fixture('catalog.mock.json');
  assert.equal(searchBooks(data, '데 미 안')[0].id, 'demian');
  assert.deepEqual(getReasons(data, 'demian').map(r => r.id), ['self', 'world']);
  for (const {input, output} of fixture('examples.json')) assert.deepEqual(recommend(data, input), output);
});
test('언급이 확인되지 않은 책은 세 권 중 한 권까지만 넣는다', () => {
  const data = {...fixture('catalog.mock.json'), maxUnconfirmed: 1};
  const {items} = recommend(data, {bookId: 'demian', reasonId: 'self', mapBookIds: ['demian']});
  assert.deepEqual(items.map(i => i.bookId), ['wheel', 'prince', 'alice']);
});

test('비소설은 갈래가 맞는 질문만 세고 소설 질문은 세지 않는다', () => {
  const finance = ['비소설', '투자'];
  assert(isRelated('주식 투자 공부하기 좋은 책 추천해 줘', finance));
  assert(isRelated('읽을 만한 최고의 논픽션 책은?', finance));
  assert(!isRelated('쉽게 읽히는 과학 교양서 추천해 줘', finance));
  assert(!isRelated('역대 최고의 소설은?', finance));
  assert(!isRelated('가장 영감을 주는 회고록은?', ['한국']));
});
test('주제를 이유마다 나눠 담고, 고른 주제를 다루는 책을 더 쳐 준다', () => {
  const b = {themes: ['자아', '방황', '종교'], reasons: {self: 3, growth: 3}, fiction: true};
  const split = splitThemes(b, [{id: 'self', themes: ['자아', '방황']}, {id: 'growth', themes: ['방황']}, {id: 'love', themes: ['종교']}]);
  assert.deepEqual(split, {self: ['자아'], growth: ['방황']});
  const c = {themes: ['자아', '바다'], reasons: {self: 2}, fiction: true}, fit = fitness([b, c]);
  assert(fit(b, c, 'self', ['자아']).fit > fit(b, c, 'self', ['방황']).fit);
  assert(fit({...b, genre: 'A'}, {...c, genre: 'B'}, 'self').fit > fit({...b, genre: 'A'}, {...c, genre: 'A'}, 'self').fit, '장르가 다르면 조금 더한다');
});

test('책 표에 빠지거나 잘못 적은 값이 없다', () => {
  const table = readTable(readFileSync(new URL('../data/books.psv', import.meta.url), 'utf8'));
  const ids = new Set(JSON.parse(readFileSync(new URL('../data/reasons.json', import.meta.url))).map(r => r.id));
  assert.equal(new Set(table.map(b => b.title)).size, table.length);
  for (const b of table) {
    assert(b.themes.length >= 2 && b.themes.every(Boolean), b.title);
    assert(Object.keys(b.reasons).length, b.title);
    for (const [id, n] of Object.entries(b.reasons)) assert(ids.has(id) && (n === 2 || n === 3), b.title + id);
  }
});
test('이유가 두드러지고 주제가 겹치는 책이 더 잘 맞는다', () => {
  const book = (themes, reasons) => ({themes, reasons});
  const a = book(['자아', '방황'], {self: 3}), near = book(['자아', '방황'], {self: 3}), far = book(['바다', '전쟁'], {self: 3}), other = book(['자아', '방황'], {love: 3});
  const fit = fitness([a, near, far, other]);
  assert(fit(a, near, 'self').fit > fit(a, far, 'self').fit);
  assert.equal(fit(a, other, 'self').fit, 0);
  assert.deepEqual(fit(a, near, 'self').shared.sort(), ['방황', '자아']);
});
test('배포할 자료는 어느 책에서 골라도 끊기지 않는다', () => {
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
  assert(data.exampleBookIds.length >= 3);
  for (const b of data.books) {
    const reasons = getReasons(data, b.id);
    assert(reasons.length, b.title);
    for (const r of reasons) assert(recommend(data, {bookId: b.id, reasonId: r.id}).items.length === 3, b.title + r.label);
  }
});

test('지금까지 좋아한 주제가 쌓일수록 다음 추천을 조금씩 바꾼다', () => {
  const e = {status: 'measured', mentions: 1, responses: 20};
  const b = (id, ...themes) => ({id, title: id, author: id, themes});
  const c = (bookId, score) => ({bookId, why: '이유.', score, exposure: e});
  const data = {books: [b('지금', '자아'), b('전쟁책', '전쟁', '연대'), b('바다책', '바다'), ...[1, 2, 3, 4, 5, 6].map(i => b('옛책' + i, '전쟁', '연대')), b('딴책', '바다')],
    groups: [{bookId: '지금', reasonId: 'self', candidates: [c('바다책', 1.5), c('전쟁책', 1.4)]}]};
  const ids = (history, d = data) => recommend(d, {bookId: '지금', reasonId: 'self', history}).items.map(i => i.bookId);
  assert.deepEqual(ids([]), ['바다책', '전쟁책']);
  const war = [1, 2, 3, 4, 5, 6].map(i => ({bookId: '옛책' + i, focus: ['전쟁']}));
  assert.deepEqual(ids(war.slice(0, 1)), ['바다책', '전쟁책'], '한 권만으로는 0.1점 차이를 뒤집지 않는다');
  assert.deepEqual(ids(war), ['전쟁책', '바다책']);
  assert.deepEqual(ids([{bookId: '딴책', focus: ['바다']}]), ['바다책', '전쟁책']);
  assert.match(recommend(data, {bookId: '지금', reasonId: 'self', history: war}).items[0].why, /‘전쟁’도 앞서 좋아한 주제/);
  const gap = {...data, groups: [{...data.groups[0], candidates: [c('바다책', 1.8), c('전쟁책', 1.4)]}]};
  assert.deepEqual(ids(war, gap), ['바다책', '전쟁책'], '훨씬 잘 맞는 책은 그대로 앞선다');
  assert.equal(data.groups[0].candidates[1].score, 1.4, '원본 자료는 바뀌지 않는다');
});

test('세 권이 모두 같은 장르가 되지 않게 섞고, 없으면 같은 장르로 채운다', () => {
  const e = {status: 'measured', mentions: 1, responses: 20}, b = (id, genre) => ({id, title: id, author: id, genre, themes: [], exposure: e});
  const books = [b('시작', 'SF'), b('가', 'SF'), b('나', 'SF'), b('다', 'SF'), b('라', '과학')];
  const pick = ids => recommend({books, groups: [{bookId: '시작', reasonId: 'x', candidates: ids.map(bookId => ({bookId}))}]}, {bookId: '시작', reasonId: 'x'}).items;
  assert.deepEqual(pick(['가', '나', '다', '라']).map(i => i.bookId), ['가', '라', '나']);
  assert.deepEqual(pick(['가', '나', '다']).map(i => i.bookId), ['가', '나', '다']);
  assert.equal(pick(['가'])[0].exposure, e);
  assert.equal(shelfOf({genres: ['한국'], reasons: {love: 3}, fiction: true}), '일반 소설');
  assert.equal(shelfOf({genres: ['비소설', '투자', '자기계발'], reasons: {}, fiction: false}), '경제·경영');
});

test('점수는 100점으로 바꾸고, 모든 책에 짧은 소개가 있다', () => {
  assert.deepEqual([0, 1.5, 3, 3.4].map(points), [0, 50, 100, 100]);
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
  for (const b of data.books) assert(b.intro?.length >= 15 && b.intro.length <= 70, b.title);
});

test('시작 화면 예시는 자주 말한 책에서 덜 말한 추천 책으로 이어진다', () => {
  // 매주 자료가 바뀌므로 책 이름이 아니라 규칙을 검사한다.
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
  const list = pickExamples(data), rate = b => b.exposure.mentions / b.exposure.responses, ids = list.flatMap(e => [e.from.id, e.to.id]);
  assert(list.length >= 1 && list.length <= 6);
  assert.equal(new Set(ids).size, ids.length, '같은 책이 두 번 나오지 않는다');
  assert.equal(new Set(list.map(e => e.from.author)).size, list.length, '시작 작가가 겹치지 않는다');
  for (const {from, to, reason} of list) {
    assert.equal(to.exposure.status, 'measured');
    assert.notEqual(to.author, from.author);
    assert(rate(to) < rate(from) / 2, `${from.title} → ${to.title}`);
    assert(recommend(data, {bookId: from.id, reasonId: reason.id}).items.some(i => i.bookId === to.id), '화면에 적은 이유로 실제 추천되는 책이다');
  }
});

test('모든 추천에서 항목별 점수의 합이 추천 점수와 같다', () => {
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url))), explain = explainer(data, readTable());
  const sum = o => Object.values(o).reduce((s, v) => s + v, 0);
  for (const g of data.groups) for (const c of g.candidates) {
    const {parts, shown} = explain(g.bookId, g.reasonId, c.bookId), name = `${g.bookId}/${g.reasonId}/${c.bookId}`;
    assert(Math.abs(sum(parts) - c.score) < 0.00051, `${name}: ${sum(parts)} / ${c.score}`); // 저장할 때 소수 셋째 자리까지 반올림했다
    assert.equal(sum(shown), points(c.score), `${name}: 화면에 보이는 항목의 합`);
  }
});

test('질문별로 센 수를 모두 더하면 책의 전체 숫자와 같다', () => {
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url))), sum = (list, key) => list.reduce((s, q) => s + q[key], 0);
  for (const q of data.questions) assert.deepEqual(Object.keys(q), ['slug', 'text', 'responses'], 'AI 답변 원문은 저장하지 않는다');
  for (const b of data.books.filter(b => b.exposure.status !== 'pending')) {
    const list = questionsOf(data, b);
    assert.equal(sum(list, 'responses'), b.exposure.responses, `${b.title}: 답변 수`);
    assert.equal(sum(list, 'mentions'), b.exposure.mentions, `${b.title}: 언급 수`);
    assert(b.exposure.scope.includes(`질문 ${list.length}개`), `${b.title}: 질문 수`);
    assert(list.every((q, i) => q.responses > 0 && (!i || list[i - 1].mentions >= q.mentions)), `${b.title}: 많이 나온 질문부터`);
  }
});
test('질문마다 따로 세고, 답변이 없는 질문과 판단 보류인 책은 목록을 만들지 않는다', () => {
  const question = (slug, text, responses) => ({question: {slug, text}, responses});
  const list = [question('none', '소설 추천', []), question('few', '최고의 소설은?', Array(6).fill(reply('돈키호테'))), question('many', '고전 문학 추천', [reply('데미안', '데미안'), ...Array(5).fill(reply('돈키호테'))])];
  const of = buildExposure({results: list, rankings: [], books: [demian]});
  assert.deepEqual(of.questions.map(q => q.slug), ['few', 'many']);
  assert.deepEqual(of(demian).questions, [[1, 1], [0, 0]]);
  assert.deepEqual(questionsOf({questions: of.questions}, of(demian))[0], {text: '고전 문학 추천', url: 'https://www.genrank.com/ko-kr/q/many', responses: 6, mentions: 1});
  assert.deepEqual(buildExposure({results: list.slice(0, 2), rankings: [], books: [demian]})(demian).questions, []);
  assert.deepEqual(questionsOf({}, {id: 'old'}), [], '질문 목록이 없는 예전 자료도 열린다');
  assert.deepEqual(questionsOf({}, undefined), [], '이번 자료에서 빠진 책도 열린다');
});

test('나온 책은 나온 질문만 먼저 보이고, 안 나온 책은 질문 3개를 먼저 보인다', () => {
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
  for (const b of data.books) {
    const {none, first, more, count} = askedOf(data, b);
    assert.deepEqual([...first, ...more], questionsOf(data, b), `${b.title}: 빠지는 질문이 없다`);
    if (b.exposure.status === 'pending') continue;
    assert.equal(none, b.exposure.status === 'unobserved', b.title);
    assert(first.length >= 1 && first.length <= 3, b.title);
    assert(none || first.every(q => q.mentions > 0), `${b.title}: 0개인 질문은 펼쳐야 보인다`);
    assert.equal(count(first[0]), none ? `답변 ${first[0].responses}개` : `답변 ${first[0].responses}개 중 ${first[0].mentions}개`);
  }
});

test('두 권이 같은 분야면 세 번째는 잘 맞는 다른 분야의 책에 내준다', () => {
  const e = {status: 'measured', mentions: 1, responses: 10}, make = (id, kind) => ({id, title: id, author: id, kind, genre: kind, themes: [], exposure: e});
  const books = [make('시작', 'fiction'), make('가', 'fiction'), make('나', 'fiction'), make('다', 'fiction'), make('라', 'nonfiction')];
  const pick = last => recommend({books, groups: [{bookId: '시작', reasonId: 'x', candidates: [['가', 2.4], ['나', 2.2], ['다', 2], ['라', last]].map(([bookId, score]) => ({bookId, score}))}]}, {bookId: '시작', reasonId: 'x'}).items.map(i => i.bookId).join('');
  assert.equal(pick(1.2), '가나라', '40점이면 넣는다');
});
test('실제 자료에서 소설에서 시작해도 비소설이 함께 나온다', () => {
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
  const fiction = new Set(data.books.filter(b => b.kind === 'fiction').map(b => b.id)), groups = data.groups.filter(g => fiction.has(g.bookId));
  const mixed = groups.filter(g => recommend(data, g).items.some(i => i.book.kind !== 'fiction')).length;
  assert(mixed / groups.length > 0.4, `${mixed}/${groups.length}`);
});
test('둘째와 셋째는 앞에 나온 책과 다른 장르에서 고르되, 너무 안 맞으면 점수대로 채운다', () => {
  const e = {status: 'measured', mentions: 1, responses: 10}, make = (id, genre) => ({id, title: id, author: id, kind: 'fiction', genre, themes: [], exposure: e});
  const books = [make('시작', 'A'), make('가', 'A'), make('나', 'A'), make('다', 'B'), make('라', 'C')];
  const pick = last => recommend({books, groups: [{bookId: '시작', reasonId: 'x', candidates: [['가', 2.4], ['나', 2.2], ['다', 1.5], ['라', last]].map(([bookId, score]) => ({bookId, score}))}]}, {bookId: '시작', reasonId: 'x'}).items.map(i => i.bookId).join('');
  assert.equal(pick(0.9), '가다라', '30점이면 넣는다');
  assert.equal(pick(0.8), '가나다', '30점이 안 되면 점수대로 채운다');
});
test('실제 추천 세 권은 대부분 서로 다른 장르다', () => {
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
  const varied = data.groups.filter(g => new Set(recommend(data, g).items.map(i => i.book.genre)).size === 3).length;
  assert(varied / data.groups.length > 0.8, `${varied}/${data.groups.length}`);
});
