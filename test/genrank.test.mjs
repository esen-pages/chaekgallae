import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {downloader} from '../scripts/lib/genrank.mjs';

const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), {status, headers});
/** 정해 둔 응답을 차례로 돌려주는 가짜 API. 실제 GenRank는 부르지 않는다. */
function setup(t, ...replies) {
  const dir = mkdtempSync(join(tmpdir(), 'genrank-')), calls = [], waits = [];
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  t.mock.method(console, 'log', () => {});
  const get = downloader({dir, key: '시험용', request: async url => { calls.push(url); return replies.shift(); }, sleep: async ms => { waits.push(ms); }});
  return {dir, get, calls, waits};
}

test('받은 자료는 저장해 두고 다시 요청하지 않는다', async t => {
  const {get, calls, waits} = setup(t, reply(200, {a: 1}, {'x-ratelimit-limit': '20'}));
  assert.deepEqual(await get('questions', 'x?y=1'), {a: 1});
  assert.deepEqual(await get('questions', 'x?y=1'), {a: 1});
  assert.deepEqual(calls, ['https://www.genrank.com/api/v2/x?y=1']);
  assert.deepEqual(waits, [3100]);
});
test('잠깐 막히거나 서버가 쉬면 기다렸다가 다시 받는다', async t => {
  const {get, waits} = setup(t, reply(429, {code: 'RATE_LIMITED'}, {'retry-after': '7'}), reply(503, {}), reply(200, {ok: true}));
  assert.deepEqual(await get('a', 'a'), {ok: true});
  assert.deepEqual(waits, [7000, 60000, 6200]);
});
test('한도를 다 썼거나 다른 오류면 바로 멈추고 파일을 남기지 않는다', async t => {
  for (const [res, message] of [[reply(429, {code: 'QUOTA_EXCEEDED'}), /오늘 한도를 다 썼습니다/], [reply(401, {code: 'BAD_KEY'}), /GenRank 401 BAD_KEY/]]) {
    const {dir, get, calls} = setup(t, res);
    await assert.rejects(get('a', 'a'), message);
    assert.equal(calls.length, 1);
    assert(!existsSync(join(dir, 'a.json')));
  }
  assert.throws(() => downloader({dir: '쓰지 않는 폴더', key: ''}), /GENRANK_API_KEY/);
  assert(!existsSync('쓰지 않는 폴더'));
});
