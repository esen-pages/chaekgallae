// 한국어 위키백과 조회. 한 번에 하나씩 천천히 요청하고, 받은 응답은 raw/wiki에 보관해 다시 요청하지 않는다.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';

const DIR = 'raw/wiki';
const GAP_MS = 700;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let last = 0;

async function request(params) {
  mkdirSync(DIR, {recursive: true});
  const search = new URLSearchParams({format: 'json', formatversion: '2', action: 'query', maxlag: '5', ...params});
  const file = `${DIR}/${createHash('sha1').update(search.toString()).digest('hex')}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let attempt = 0; attempt < 6; attempt++) {
    await sleep(Math.max(0, last + GAP_MS - Date.now()));
    last = Date.now();
    const res = await fetch('https://ko.wikipedia.org/w/api.php?' + search, {
      headers: {'user-agent': 'chaekgallae/0.1 (https://github.com/esen-pages/chaekgallae)'},
      signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    const wait = Number(res?.headers.get('retry-after')) || 5 * (attempt + 1);
    if (res?.ok) {
      const data = await res.json();
      if (!data.error) {
        writeFileSync(file, JSON.stringify(data));
        return data;
      }
      if (data.error.code !== 'maxlag') throw new Error('위키백과 오류: ' + data.error.code);
    }
    await sleep(Math.min(wait, 60) * 1000);
  }
  throw new Error('위키백과가 계속 응답하지 않습니다. 잠시 뒤 다시 실행하면 이어서 받습니다.');
}

/** 이어지는 결과(continue)를 끝까지 받는다. */
export async function* pages(params) {
  let cont = {};
  do {
    const data = await request({...params, ...cont});
    yield data.query ?? {};
    cont = data.continue;
  } while (cont);
}
