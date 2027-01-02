// GenRank에서 도서 질문의 AI 응답과 주간 순위를 받는다. 받은 파일은 다시 요청하지 않는다.
// 키 기본 한도가 하루 100건이라 순위 29번, 질문 약 56건으로 한 번에 끝나게 했다.
import {downloader, today} from './lib/genrank.mjs';

const DIR = 'raw/genrank/' + (process.argv[2] ?? today());
const get = downloader({dir: DIR, key: process.env.GENRANK_API_KEY});

const catalog = await get('questions', 'categories/content-books/questions?language=ko&limit=200');
const slugs = catalog.questions.filter(q => q.status === 'active').map(q => q.slug);
for (let i = 0; i < slugs.length; i += 28)
  await get('results-' + i, 'questions/results?language=ko&slugs=' + slugs.slice(i, i + 28).map(encodeURIComponent).join(','));
let total = 1;
for (let offset = 0; offset < total; offset += 100)
  total = (await get('rank-' + offset, `categories/content-books/rankings?language=ko&limit=100&offset=${offset}`)).total;
console.log(`질문 ${slugs.length}개, 순위 ${total}개를 ${DIR}에 저장했습니다.`);
