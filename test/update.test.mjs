import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPlaces, checkWeek} from '../scripts/lib/week.mjs';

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

// 카페와 음악 확인. 2027-01-04(월)에 확인하며, 그 주의 일요일은 2027-01-03이다.
function places({part = 'cafes', current = '2026-12-27', need = 80, runs = [{week_start: '2027-01-03', status: 'completed'}], day = '100', month = '900', now = new Date('2027-01-03T22:17:00Z'), status = 200, code} = {}) {
  const calls = [];
  const request = async url => { calls.push(url); return Response.json(status === 200 ? {runs} : {code}, {status, headers: {'x-quota-remaining': day, 'x-quota-month-remaining': month}}); };
  return checkPlaces({part, current, need, key: KEY, now, request}).then(result => ({...result, calls}));
}
test('카페와 음악은 이번 주 자료가 있으면 한도를 쓰지 않는다', async () => {
  const r = await places({current: '2027-01-03'});
  assert.deepEqual([r.fresh, r.calls.length], [false, 0]);
  // 한국 시각으로 일요일이 되는 순간부터 새 주를 찾는다.
  assert.equal((await places({now: new Date('2027-01-02T14:59:00Z')})).calls.length, 0);
  assert.equal((await places({now: new Date('2027-01-02T15:00:00Z')})).calls.length, 1);
});
test('카페와 음악은 측정이 끝나고 한도가 충분할 때만 받는다', async () => {
  const cafes = await places(), music = await places({part: 'music', need: 40, day: '40'});
  assert.deepEqual([cafes.fresh, cafes.week, music.fresh], [true, '2027-01-03', true]);
  assert.match(cafes.calls[0], /scope=regional/); assert.doesNotMatch(music.calls[0], /regional/);
  for (const options of [{day: '79'}, {month: '79'}, {status: 429, code: 'QUOTA_EXCEEDED'}]) { const r = await places(options); assert.deepEqual([r.fresh, r.warn], [false, true]); }
  for (const runs of [[{week_start: '2026-12-27', status: 'completed'}], [{week_start: '2027-01-03', status: 'running'}, {week_start: '2026-12-27', status: 'completed'}], []]) assert.equal((await places({runs})).fresh, false);
  await assert.rejects(places({status: 401, code: 'UNAUTHORIZED'}), /401/);
});
