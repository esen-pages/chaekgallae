// GenRank에서 지역별 카페 질문과 음악 아티스트 질문의 AI 응답을 받는다. 받은 파일은 다시 요청하지 않는다.
// 쓰는 법: sync-places.mjs [cafes|music|all] [폴더 이름]. 카페는 약 77건, 음악은 moods.json에 적은 질문 수만큼 한도를 쓴다.
// 한도가 모자라 멈추면 다음 날 같은 폴더 이름으로 이어서 받는다. 예: npm run sync:places -- all 2027-01-02
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';

const KEY = process.env.GENRANK_API_KEY;
if (!KEY) throw new Error('.env에 GENRANK_API_KEY를 넣어 주세요. 발급: https://www.genrank.com/api-key');
const part = process.argv[2] ?? 'all';
if (!['cafes', 'music', 'all'].includes(part)) throw new Error('cafes, music, all 중 하나를 적어 주세요.');
const DIR = 'raw/places/' + (process.argv[3] ?? new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10));
mkdirSync(DIR, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(name, path) {
  const file = `${DIR}/${name}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch('https://www.genrank.com/api/v2/' + path, {
      headers: {authorization: 'Bearer ' + KEY}, redirect: 'error', signal: AbortSignal.timeout(45000),
    });
    if (res.ok) {
      const data = await res.json();
      writeFileSync(file, JSON.stringify(data));
      console.log(name, '오늘 남은 한도', res.headers.get('x-quota-remaining'));
      await sleep(Number(res.headers.get('x-ratelimit-limit')) >= 20 ? 3100 : 6200); // 분당 한도를 넘지 않게 쉰다
      return data;
    }
    const {code} = await res.json().catch(() => ({}));
    if (code === 'QUOTA_EXCEEDED') throw new Error('오늘 한도를 다 썼습니다. 내일 같은 폴더 이름으로 다시 실행하면 이어서 받습니다: ' + DIR);
    if (res.status !== 429 && res.status !== 503) throw new Error(`GenRank ${res.status} ${code ?? ''}`);
    await sleep((Number(res.headers.get('retry-after')) || 60) * 1000);
  }
  throw new Error('GenRank 요청이 계속 제한됩니다. 잠시 뒤 다시 실행하면 이어서 받습니다.');
}

// 질문 응답은 한 번에 25개씩 받는다. 질문 수만큼 한도를 쓴다.
async function results(name, slugs) {
  for (let i = 0; i < slugs.length; i += 25)
    await get(`${name}-${i}`, 'questions/results?language=ko&slugs=' + slugs.slice(i, i + 25).map(encodeURIComponent).join(','));
}

if (part !== 'music') {
  // 카페: 지역마다 질문이 하나 있고, 이름은 places-cafes--{지역}이다.
  const {regions} = await get('regions', 'regions?language=ko');
  const cafes = regions.filter(r => r.leaves.some(l => l.key === 'places-cafes' && l.published)).map(r => 'places-cafes--' + r.slug);
  await results('cafes', cafes);
  // 전국 카페 순위: 프랜차이즈가 얼마나 많은지 볼 때 쓴다.
  await get('cafes-national', 'categories/places-cafes/rankings?language=ko&limit=10');
  console.log(`카페 질문 ${cafes.length}개를 ${DIR}에 저장했습니다.`);
}
if (part !== 'cafes') {
  // 음악: 분위기마다 적어 둔 질문만 받는다.
  const music = [...new Set(JSON.parse(readFileSync('data/moods.json', 'utf8')).flatMap(m => m.music))];
  await results('music', music);
  console.log(`음악 질문 ${music.length}개를 ${DIR}에 저장했습니다.`);
}
