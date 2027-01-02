import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bookFact, profileFact, weekFacts} from '../src/facts.mjs';
import {SCORE_ITEMS} from '../src/how.mjs';
import {AI_SHARE, THEME_SHARE} from '../src/taste.mjs';
import {TIE, fitness} from '../scripts/lib/rank.mjs';
import {points, recommend} from '../src/adapter.mjs';

const item = (score, status, mentions, more = {}) => ({score, exposure: {status, mentions, responses: 36, ...more}});
test('책 문장은 잘 맞는 책에만 쓰고, AI가 말한 정도에 따라 달라진다', () => {
  assert.equal(bookFact(item(2.199, 'unobserved', 0)), '추천 점수 73점으로 잘 맞는 책인데, 관련 AI 답변 36개에는 한 번도 나오지 않았어요.');
  assert.match(bookFact(item(2.2, 'unobserved', 0, {elsewhere: true})), /다른 질문의 답변이나 순위에만/);
  assert.match(bookFact(item(2.2, 'measured', 2)), /36개 중 2개에만 나왔어요/);
  assert.match(bookFact(item(2.2, 'measured', 18)), /AI도 자주 말한 책/);
  assert.equal(bookFact(item(2.2, 'measured', 7)), null, '어느 쪽도 뚜렷하지 않으면 쓰지 않는다');
  assert.equal(bookFact(item(1.2, 'unobserved', 0)), null, '점수가 낮으면 쓰지 않는다');
  assert.equal(bookFact(item(2.2, 'pending', null)), null);
  assert.equal(bookFact({}), null, '출발 책처럼 점수가 없어도 열린다');
});
test('성향 문장은 지수가 있을 때만 쓴다', () => {
  const data = {questions: [{responses: 5}, {responses: 6}]};
  assert.equal(profileFact(data, {ready: true, independence: 66}), 'AI 6곳이 자주 권하는 책과 66% 다른 취향이에요.');
  assert.match(profileFact(data, {ready: true, independence: 0}), /거의 같은 취향/);
  assert.equal(profileFact(data, {ready: true, independence: null}), null);
  assert.equal(profileFact(data, {ready: false, left: 1}), null);
});
test('추천 원리에 적은 최대 점수가 계산식과 같다', () => {
  const books = [{themes: ['가'], reasons: {r: 3}, genre: 'A'}, {themes: ['가'], reasons: {r: 3}, genre: 'B'}], {parts} = fitness(books)(books[0], books[1], 'r', ['가']);
  const max = [parts.overlap, parts.reason, parts.focus, TIE, THEME_SHARE + AI_SHARE, parts.genre].map(n => Math.round(n / 3 * 100));
  assert.deepEqual(SCORE_ITEMS.map(i => i.max), max);
});
test('실제 추천의 문장에 적힌 숫자가 자료와 같다', () => {
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
  let written = 0;
  for (const g of data.groups) for (const i of recommend(data, g).items) {
    const text = bookFact(i);
    if (!text) continue;
    written++;
    const [score, responses, mentions] = text.match(/\d+/g).map(Number);
    assert.deepEqual([score, responses], [points(i.score), i.exposure.responses], text);
    assert.equal(mentions ?? 0, i.exposure.mentions, text);
  }
  assert(written > 0);
});
test('첫 화면의 찾은 사실은 관련 질문의 답변만 셌다고 밝히고, 비율은 자료에서 계산한다', () => {
  const data = JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url)));
  const unseen = weekFacts(data, null).find(f => f.id === 'unseen');
  if (!unseen) return; // 30%가 안 되는 주에는 첫 화면에 쓰지 않는다
  const [absent, all] = unseen.count.match(/\d+/g).map(Number);
  assert.match(unseen.short, /관련 질문/);
  assert.equal(unseen.short, `취향이 잘 맞는 책의 ${Math.round(absent / all * 100)}%는 관련 질문의 AI 답변에 없었어요.`);
});
