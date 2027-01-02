import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AI_SHARE, THEME_SHARE, choiceScore, profileOf, tasteOf} from '../src/taste.mjs';

const real = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
const measured = (mentions, responses = 20) => ({status: 'measured', mentions, responses});
const book = (id, themes, exposure = measured(0), genre = '일반 소설') => ({id, title: id, themes, exposure, genre});

const LIMIT = (THEME_SHARE + AI_SHARE) / 6;
test('고른 책 한 권을 더하거나 빼도 어떤 책의 선택 점수든 최대 점수의 6분의 1까지만 바뀐다', () => {
  let x = 7; // 늘 같은 순서로 나오는 난수. 실패하면 그대로 다시 볼 수 있다.
  const pick = list => list[(x = x * 48271 % 2147483647) % list.length];
  for (let round = 0; round < 40; round++) {
    const history = [];
    let before = new Map(real.books.map(b => [b.id, 0]));
    for (let i = 0; i < 15; i++) {
      const b = pick(real.books);
      if (history.some(h => h.bookId === b.id)) continue;
      history.push({bookId: b.id, focus: pick([[], [b.themes[0]], b.themes.slice(0, 2)])});
      const taste = tasteOf(real, history), now = new Map(real.books.map(c => [c.id, choiceScore(taste, c)]));
      for (const [id, score] of now) {
        assert(Math.abs(score - before.get(id)) <= LIMIT + 1e-9, `${history.length}권째 ${b.title}: ${before.get(id)} → ${score}`);
        assert(score >= 0 && score <= THEME_SHARE + AI_SHARE + 1e-9);
      }
      before = now;
    }
  }
});
test('가장 크게 움직이는 경우에도 한 권의 몫은 최대 점수의 6분의 1이다', () => {
  const rare = measured(0), data = {books: [book('가', ['전쟁'], rare), book('나', ['전쟁'], rare)]};
  const score = choiceScore(tasteOf(data, [{bookId: '가'}]), data.books[1]);
  assert(Math.abs(score - LIMIT) < 1e-9, String(score));
});
test('직접 고른 주제는 세 배로 치고, 자료에서 빠진 책은 세지 않는다', () => {
  const data = {books: [book('가', ['자아', '방황'])]};
  const {themes, books} = tasteOf(data, [{bookId: '가', focus: ['자아']}, {bookId: '없는 책'}]);
  assert.equal(books.length, 1);
  assert(Math.abs(themes.get('자아') / themes.get('방황') - 3) < 1e-9);
});

test('독서 성향은 세 권부터 나오고, AI 단골 책만 고르면 독립 지수가 0이다', () => {
  const books = [...['단골1', '단골2', '단골3', '단골4', '단골5'].map(id => book(id, ['가족', '자아'], measured(10))),
    ...['숨은1', '숨은2', '숨은3'].map(id => book(id, ['방황', '자아'], {status: 'unobserved', mentions: 0, responses: 20})),
    ...['보류1', '보류2', '보류3'].map(id => book(id, ['바다'], {status: 'pending', mentions: null, responses: 3}))];
  const data = {weekStart: '2026-12-27', books}, of = (...ids) => profileOf(data, ids.map(bookId => ({bookId})));
  assert.deepEqual(of('단골1', '단골2'), {ready: false, left: 1});
  assert.equal(of('단골1', '단골2', '단골3').independence, 0);
  assert.equal(of('숨은1', '숨은2', '숨은3').independence, 100);
  assert.equal(of('단골1', '숨은1').ready, false);
  assert.equal(of('단골1', '숨은1', '보류1').independence, 50, '판단 보류인 책은 지수에서 뺀다');
  assert.equal(of('단골1', '숨은1', '보류1').counted.length, 2);
  assert.equal(of('보류1', '보류2', '보류3').independence, null);
  assert.equal(of('숨은1', '숨은2', '숨은3').name, '방황과 자아를 따라가는 독자');
});
