// GenRank API에서 자료를 받아 폴더에 저장한다. 도서(sync-genrank.mjs)와 카페·음악(sync-places.mjs)이 함께 쓴다.
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';

/** 한국 시각의 오늘 날짜. 받은 자료를 담을 폴더 이름으로 쓴다. */
export const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);

/**
 * get(이름, 경로)를 돌려준다. 받은 파일은 다시 요청하지 않으므로, 중간에 멈춰도 같은 폴더로 다시 실행하면 이어서 받는다.
 * request와 sleep은 테스트에서 가짜로 바꿔 끼운다.
 */
export function downloader({dir, key, request = fetch, sleep = ms => new Promise(r => setTimeout(r, ms))}) {
  if (!key) throw new Error('.env에 GENRANK_API_KEY를 넣어 주세요. 발급: https://www.genrank.com/api-key');
  mkdirSync(dir, {recursive: true});
  return async function get(name, path) {
    const file = `${dir}/${name}.json`;
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await request('https://www.genrank.com/api/v2/' + path, {headers: {authorization: 'Bearer ' + key}, redirect: 'error', signal: AbortSignal.timeout(45000)});
      if (res.ok) {
        const data = await res.json();
        writeFileSync(file, JSON.stringify(data));
        console.log(name, '오늘 남은 한도', res.headers.get('x-quota-remaining'));
        await sleep(Number(res.headers.get('x-ratelimit-limit')) >= 20 ? 3100 : 6200); // 분당 한도를 넘지 않게 쉰다
        return data;
      }
      const {code} = await res.json().catch(() => ({}));
      if (code === 'QUOTA_EXCEEDED') throw new Error('오늘 한도를 다 썼습니다. 내일 같은 폴더 이름으로 다시 실행하면 이어서 받습니다: ' + dir);
      if (res.status !== 429 && res.status !== 503) throw new Error(`GenRank ${res.status} ${code ?? ''}`);
      await sleep((Number(res.headers.get('retry-after')) || 60) * 1000);
    }
    throw new Error('GenRank 요청이 계속 제한됩니다. 잠시 뒤 다시 실행하면 이어서 받습니다.');
  };
}
