import test from 'node:test';
import assert from 'node:assert/strict';
import {checkWeek} from '../scripts/lib/week.mjs';

// 실제 API는 부르지 않는다. 주소에 맞는 가짜 응답을 돌려주고, 무엇을 몇 번 불렀는지 적어 둔다.
const KEY = 'test-key';
function fake({week = '2027-01-03', total = 2716, day = '99', month = '900', run = 'completed', runWeek = week, refuse} = {}) {
  const calls = [];
  const request = async (url, {headers}) => {
    calls.push(url);
    assert.equal(headers.authorization, 'Bearer ' + KEY);
    assert(!url.includes(KEY), '키를 주소에 넣지 않는다');
    if (refuse) return Response.json({code: refuse.code}, {status: refuse.status});
    if (url.includes('/rankings?')) return Response.json({week_start: week, total, rankings: [{}]},
      {headers: {...(day !== null && {'x-quota-remaining': day}), ...(month !== null && {'x-quota-month-remaining': month})}});
    if (url.includes('/runs?')) return Response.json({runs: [{week_start: '2026-12-27', status: 'completed'}, {week_start: runWeek, status: run}]});
    throw new Error('예상하지 못한 주소: ' + url);
  };
  return {calls, check: (current = '2026-12-27') => checkWeek({current, key: KEY, request})};
}

test('새 주 자료가 없으면 순위를 한 건만 확인하고 끝낸다', async () => {
  for (const week of ['2026-12-27', '2026-12-20']) { // 같은 주, 서버가 잠깐 돌려준 지난주
    const f = fake({week}), result = await f.check();
    assert.deepEqual([result.fresh, result.warn], [false, false]);
    assert.equal(f.calls.length, 1);
    assert.match(f.calls[0], /rankings\?language=ko&limit=1$/);
  }
});
test('측정이 끝난 새 주가 있으면 갱신한다', async () => {
  const f = fake(), result = await f.check();
  assert.deepEqual([result.fresh, result.week, f.calls.length], [true, '2027-01-03', 2]);
  assert.equal((await fake().check(null)).fresh, true, '아직 자료가 없던 사이트도 받는다');
  assert.equal((await fake({month: null}).check()).fresh, true, '월 한도가 없는 키도 받는다');
});
test('새 주라도 아직 측정 중이면 기다린다', async () => {
  for (const options of [{run: 'running'}, {run: 'failed'}, {runWeek: '2026-12-20'}]) assert.equal((await fake(options).check()).fresh, false);
});
test('남은 한도로 다 받을 수 없으면 시작하지 않는다', async () => {
  // 순위 2,716개면 28건에 질문 목록과 응답, 측정 상태를 더해 90건이 필요하다.
  assert.equal((await fake({day: '90', month: '90'}).check()).fresh, true);
  for (const options of [{day: '89'}, {month: '89'}, {day: null}]) {
    const f = fake(options), result = await f.check();
    assert.deepEqual([result.fresh, result.warn, f.calls.length], [false, true, 1]);
  }
  assert.equal((await fake({refuse: {status: 429, code: 'QUOTA_EXCEEDED'}}).check()).fresh, false);
});
test('키가 없거나 응답이 이상하면 실패로 알린다', async () => {
  await assert.rejects(checkWeek({current: null, key: ''}), /GENRANK_API_KEY/);
  await assert.rejects(fake({refuse: {status: 401, code: 'UNAUTHORIZED'}}).check(), e => /401/.test(e.message) && !e.message.includes(KEY));
  await assert.rejects(fake({week: undefined, total: 0}).check(), /읽지 못했습니다/);
});
