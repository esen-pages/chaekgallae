import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bookFact, cafeFact, profileFact} from '../src/facts.mjs';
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
test('성향 문장은 지수가 있을 때만, 카페 문장은 프랜차이즈가 절반을 넘을 때만 쓴다', () => {
  const data = {questions: [{responses: 5}, {responses: 6}]};
  assert.equal(profileFact(data, {ready: true, independence: 66}), 'AI 6곳이 자주 권하는 책과 66% 다른 취향이에요.');
  assert.match(profileFact(data, {ready: true, independence: 0}), /거의 같은 취향/);
  assert.equal(profileFact(data, {ready: true, independence: null}), null);
  assert.equal(profileFact(data, {ready: false, left: 1}), null);
  const cafe = {region: '성동구'};
  assert.match(cafeFact({national: {top: 10, chains: 8}}, cafe), /상위 10곳 중 8곳.*성동구 카페/);
  assert.equal(cafeFact({national: {top: 10, chains: 5}}, cafe), null);
  assert.equal(cafeFact(null, cafe), null);
  assert.equal(cafeFact({national: {top: 10, chains: 8}}, null), null);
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
