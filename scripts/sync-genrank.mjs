// GenRank에서 도서 질문의 AI 응답과 주간 순위를 받는다. 받은 파일은 다시 요청하지 않는다.
// 키 기본 한도가 하루 100건이라 순위 29번, 질문 약 56건으로 한 번에 끝나게 했다.
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';

const KEY = process.env.GENRANK_API_KEY;
if (!KEY) throw new Error('.env에 GENRANK_API_KEY를 넣어 주세요. 발급: https://www.genrank.com/api-key');
const DIR = 'raw/genrank/' + (process.argv[2] ?? new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10));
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
      await sleep(Number(res.headers.get('x-ratelimit-limit')) >= 20 ? 3100 : 6200);
      return data;
    }
    const {code} = await res.json().catch(() => ({}));
    if (res.status !== 429 || code === 'QUOTA_EXCEEDED') throw new Error(`GenRank ${res.status} ${code ?? ''}`);
    await sleep((Number(res.headers.get('retry-after')) || 60) * 1000);
  }
  throw new Error('GenRank 요청이 계속 제한됩니다. 잠시 뒤 다시 실행하면 이어서 받습니다.');
}

const catalog = await get('questions', 'categories/content-books/questions?language=ko&limit=200');
const slugs = catalog.questions.filter(q => q.status === 'active').map(q => q.slug);
for (let i = 0; i < slugs.length; i += 28)
  await get('results-' + i, 'questions/results?language=ko&slugs=' + slugs.slice(i, i + 28).map(encodeURIComponent).join(','));
let total = 1;
for (let offset = 0; offset < total; offset += 100)
  total = (await get('rank-' + offset, `categories/content-books/rankings?language=ko&limit=100&offset=${offset}`)).total;
console.log(`질문 ${slugs.length}개, 순위 ${total}개를 ${DIR}에 저장했습니다.`);
