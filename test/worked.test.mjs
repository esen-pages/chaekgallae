import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {points, recommend} from '../src/adapter.mjs';
import {weekFacts} from '../src/facts.mjs';
import {bookLinks} from '../src/shops.mjs';
import {readTable} from '../scripts/lib/books.mjs';
import {explainer} from '../scripts/lib/explain.mjs';
import {workedExample} from '../scripts/lib/worked.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../src/${name}.json`, import.meta.url)));
const data = read('catalog'), cafes = read('cafes');

test('책 구하기 주소는 제목과 저자를 안전하게 담는다', () => {
  for (const {url} of bookLinks({title: '죄와 벌 & #1?', author: '표도르'})) {
    const q = [...new URL(url).searchParams.values()].at(-1);
    assert.equal(q, '죄와 벌 & #1? 표도르');
    assert(url.startsWith('https://') && !new URL(url).hash);
  }
  assert(bookLinks({title: '고백'}).every(l => l.url.endsWith(encodeURIComponent('고백'))), '저자가 없으면 제목만 넣는다');
});
test('이번 주 사실의 숫자가 자료와 같다', () => {
  const facts = weekFacts(data, cafes), by = new Map(data.books.map(b => [b.id, b]));
  const fit = new Set(data.groups.flatMap(g => g.candidates).filter(c => points(c.score) >= 60).map(c => c.bookId));
  const none = [...fit].filter(id => by.get(id).exposure.status === 'unobserved').length;
  const first = facts.find(f => f.text.includes('취향이 잘 맞는'));
  if (first) assert(first.text.includes(`${fit.size}권 중 ${none}권`));
  for (const f of facts) { assert(f.url.startsWith('https://www.genrank.com/')); assert.match(f.week, /^\d{4}-\d\d-\d\d$/); assert(f.how); }
});
test('내세울 만한 차이가 없으면 사실을 쓰지 않는다', () => {
  const book = {id: 'a', title: '가', exposure: {status: 'measured', mentions: 1, responses: 20}, questions: [[0, 1]]};
  const quiet = {weekStart: '2026-12-27', genrankUrl: 'https://www.genrank.com/', books: [book], questions: [{slug: 's', text: '질문', responses: 20}], groups: [{candidates: [{bookId: 'a', score: 3}]}]};
  assert.deepEqual(weekFacts(quiet, {national: {top: 10, chains: 5}}), []);
  assert.deepEqual(weekFacts(quiet, null), []);
  assert.match(weekFacts(quiet, {weekStart: '2026-12-27', national: {top: 10, chains: 8}})[0].text, /상위 10곳 중 8곳/);
});
test('계산 예시는 항목을 더하면 추천 점수가 되고, 고른 책이 실제 추천과 같다', () => {
  const x = workedExample(data, explainer(data, readTable()));
  assert.equal(x.rows.reduce((s, r) => s + r.value, 0), x.total);
  assert(data.groups.some(g => JSON.stringify(recommend(data, g).items.map(i => i.book.title)) === JSON.stringify(x.picks.map(p => p.title))));
  assert(x.skipped.every(s => s.points >= x.picks[1].points));
  const gone = {...data, books: data.books.map(b => b.title === '데미안' ? {...b, title: '다른 책'} : b)};
  assert(workedExample(gone, () => ({shown: {}, shared: [], focus: []})), '데미안이 없어도 예시를 만든다');
});
