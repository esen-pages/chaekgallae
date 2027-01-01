// 책 표, 위키백과 정보, GenRank 자료를 합쳐 화면이 읽을 src/catalog.json을 만든다.
// GenRank 원본 응답은 결과에 넣지 않는다.
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {displayTitle, readIntros, readTable, shelfOf} from './lib/books.mjs';
import {buildExposure} from './lib/exposure.mjs';
import {fitness, order, splitThemes} from './lib/rank.mjs';
import {joinWords, josa} from '../src/words.mjs';

const json = f => JSON.parse(readFileSync(f, 'utf8'));
const EXAMPLES = ['데미안', '채식주의자', '1984', '오만과 편견'];

function genrank() {
  const root = 'raw/genrank';
  const day = existsSync(root) && readdirSync(root).sort().at(-1);
  if (!day) return null;
  const files = readdirSync(`${root}/${day}`);
  const read = prefix => files.filter(f => f.startsWith(prefix)).map(f => json(`${root}/${day}/${f}`));
  const results = read('results-').flatMap(d => d.results), ranks = read('rank-');
  const weeks = new Set([...results.filter(r => r.responses.length).map(r => r.week_start), ...ranks.map(r => r.week_start)]);
  if (weeks.size !== 1 || ranks.flatMap(r => r.rankings).length !== ranks[0].total) throw new Error('GenRank 자료의 주차가 섞였거나 일부가 빠졌습니다. 폴더를 비우고 다시 받아 주세요.');
  return {results, rankings: ranks.flatMap(r => r.rankings), week: [...weeks][0]};
}

const gen = genrank();
const table = new Map(readTable().map(b => [b.title, b]));
const books = json('data/books.json').map(b => ({...b, ...table.get(b.title), tags: [...b.tags, ...table.get(b.title).genres], name: displayTitle(b.title)}));
if (books.length !== table.size || books.some(b => !table.has(b.title))) throw new Error('책 표와 data/books.json이 다릅니다. npm run collect를 먼저 실행해 주세요.');
const intros = readIntros(), bare = books.filter(b => !intros.has(b.name)).map(b => b.name);
if (bare.length) throw new Error('data/intros.psv에 소개가 없는 책: ' + bare.join(', '));
const exposureOf = gen ? buildExposure({...gen, books})
  : () => ({exposure: {status: 'pending', mentions: null, responses: 0, cause: 'insufficient_sample', scope: 'GenRank 자료 연결 전'}, questions: []});
for (const b of books) Object.assign(b, exposureOf(b)); // 전체 언급 수(exposure)와 질문별 언급 수(questions)

const reasons = json('data/reasons.json'), measure = fitness(books), byId = new Map(books.map(b => [b.id, b])), groups = [];
// 겹치는 점과 새로 만나는 점을 함께 적어 책마다 다른 문장이 되게 한다.
function why(from, to, shared, label, i) {
  const fresh = to.themes.filter(t => !from.themes.includes(t)).slice(0, 2), same = joinWords(shared.slice(0, 2)), more = joinWords(fresh);
  const writer = from.author && from.author === to.author ? '같은 작가의 책이에요. ' : '';
  if (!same) return `${writer}겹치는 주제는 적지만 ‘${label}’ 면이 두드러진 책이에요.`;
  return writer + [
    `${josa(same, ['이', '가'])} 이어져요.${more && ` 여기에 ${josa(more, ['이', '가'])} 더해져요.`}`,
    `${josa(same, ['을', '를'])} 다시 만나요.${more && ` 이번에는 ${more} 이야기로 넓어져요.`}`,
    `두 책 모두 ${josa(same, ['을', '를'])} 다뤄요.${more && ` 이 책에서는 ${more}도 볼 수 있어요.`}`,
  ][i % 3];
}
for (const b of books) for (const {id: reasonId, label} of reasons) {
  if (!b.reasons[reasonId]) continue;
  const focus = splitThemes(b, reasons)[reasonId];
  const candidates = order(books.filter(c => c !== b).map(c => ({id: c.id, author: c.author, genre: shelfOf(c), exposure: c.exposure, ...measure(b, c, reasonId, focus)})));
  if (candidates.length < 3) throw new Error(`후보 부족: ${b.name} / ${label}`);
  groups.push({bookId: b.id, reasonId, focus, candidates: candidates.map((c, i) => ({
    bookId: c.id, why: why(b, byId.get(c.id), [...c.shared].sort((x, y) => focus.includes(y) - focus.includes(x)), label, i), score: Number(c.score.toFixed(3))}))});
}

const catalog = {
  schemaVersion: 1, isMock: !gen, revision: new Date().toISOString().slice(0, 10), weekStart: gen?.week ?? null,
  genrankUrl: 'https://www.genrank.com/ko-kr/c/content-books',
  questions: exposureOf.questions ?? [], // 질문은 여기 한 번만 적고, 책에는 [질문 번호, 언급 수]만 적는다
  ...(gen && {maxUnconfirmed: 1}),
  exampleBookIds: EXAMPLES.flatMap(t => books.find(b => b.name === t)?.id ?? []),
  books: books.map(b => ({id: b.id, title: b.name, author: b.author, pagePath: `book/${b.id}/`, source: b.url ? '한국어 위키백과' : null, sourceUrl: b.url, kind: b.fiction ? 'fiction' : 'nonfiction', genre: shelfOf(b), intro: intros.get(b.name),
    themes: b.themes, exposure: b.exposure, questions: b.questions})),
  reasons: reasons.map(({id, label}) => ({id, label})), groups,
};
writeFileSync('src/catalog.json', JSON.stringify(catalog));
console.log(`책 ${books.length}권, 추천 묶음 ${groups.length}개, GenRank ${gen ? gen.week : '연결 전'}`);
