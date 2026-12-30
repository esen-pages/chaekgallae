// 표에 새로 넣을 책을 찾을 때만 쓴다(약 7분). 위키백과 분류를 훑어 조회수 높은 책을 raw/discovered.json에 적는다.
import {writeFileSync} from 'node:fs';
import {pages} from './lib/wiki.mjs';
import {isBook} from './lib/books.mjs';

const ROOTS = ['성장소설', '철학 소설', '심리 소설', '디스토피아 소설', '과학 소설', 'SF 소설', '추리 소설', '범죄 소설',
  '스릴러 소설', '공포 소설', '판타지 소설', '모험 소설', '역사 소설', '풍자 소설', '전쟁 소설', '정치 소설', '아동 소설',
  '영화화된 소설', '한국 소설', '대한민국 소설', '일본 소설', '미국 소설', '영국 소설', '프랑스 소설', '독일 소설', '러시아 소설'];
const SKIP = /만화|영화$|라이트 노벨|소설가|등장인물|웹소설|애니메이션|시리즈|틀|토막글|음반|드라마|게임/;
const MIN_VIEWS = 200; // 최근 60일
const chunk = (a, n) => Array.from({length: Math.ceil(a.length / n)}, (_, i) => a.slice(i * n, i * n + n));

const titles = new Set(), seen = new Set();
async function walk(cat, depth) {
  if (seen.has(cat)) return;
  seen.add(cat);
  for await (const q of pages({list: 'categorymembers', cmtitle: '분류:' + cat, cmlimit: '500', cmtype: 'page|subcat', cmprop: 'title|type'}))
    for (const m of q.categorymembers ?? []) {
      if (m.type === 'page') titles.add(m.title);
      else if (depth > 0 && !SKIP.test(m.title)) await walk(m.title.replace(/^분류:/, ''), depth - 1);
    }
}
for (const root of ROOTS) await walk(root, 1);
console.log(`분류 ${seen.size}개에서 문서 ${titles.size}개`);

const views = new Map();
for (const part of chunk([...titles], 50))
  for await (const q of pages({prop: 'pageviews', titles: part.join('|')}))
    for (const p of q.pages ?? []) if (p.pageviews)
      views.set(p.title, Object.values(p.pageviews).reduce((s, v) => s + (v ?? 0), 0));
const wanted = [...titles].filter(t => (views.get(t) ?? 0) >= MIN_VIEWS);
console.log(`조회수를 받은 문서 ${views.size}개, 자세히 볼 문서 ${wanted.length}개`);

const books = new Map();
for (const part of chunk(wanted, 20))
  for await (const q of pages({prop: 'categories|extracts|langlinks|info', titles: part.join('|'), clshow: '!hidden', cllimit: 'max',
    exintro: '1', explaintext: '1', exlimit: '20', lllang: 'en', lllimit: 'max', inprop: 'url'}))
    for (const p of q.pages ?? []) {
      const b = books.get(p.pageid) ?? {id: 'w' + p.pageid, title: p.title, en: '', intro: '', tags: [], url: p.fullurl, views60: views.get(p.title)};
      if (p.extract) b.intro = p.extract.replace(/\s+/g, ' ').slice(0, 700);
      if (p.langlinks?.[0]) b.en = p.langlinks[0].title;
      b.tags.push(...(p.categories ?? []).map(c => c.title.slice(3)));
      books.set(p.pageid, b);
    }
const out = [...books.values()].filter(isBook).sort((a, b) => b.views60 - a.views60);
writeFileSync('raw/discovered.json', JSON.stringify(out, null, 1));
console.log(`책 ${out.length}권을 raw/discovered.json에 저장했습니다.`);
