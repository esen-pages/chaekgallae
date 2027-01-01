// data/books.psv에 적은 책의 조회수, 분류, 영어 제목, 문서 주소를 위키백과에서 받는다.
// 거의 바뀌지 않는 정보라 data/books.json에 저장해 커밋한다. 책 표에 책을 더하거나 제목을 고쳤을 때만 다시 실행한다.
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {pages} from './lib/wiki.mjs';
import {readTable} from './lib/books.mjs';

const table = readTable(), offline = table.filter(b => b.genres.includes('문서없음'));
const wanted = table.filter(b => !offline.includes(b)).map(b => b.title), books = new Map(), alias = new Map(), missing = [];
for (let i = 0; i < wanted.length; i += 50) {
  for await (const q of pages({prop: 'pageviews|categories|langlinks|info', titles: wanted.slice(i, i + 50).join('|'), redirects: '1',
    clshow: '!hidden', cllimit: 'max', lllang: 'en', lllimit: 'max', inprop: 'url'})) {
    for (const r of q.redirects ?? []) alias.set(r.to, r.from);
    for (const p of q.pages ?? []) {
      if (p.missing) { if (!missing.includes(p.title)) missing.push(p.title); continue; }
      const title = alias.get(p.title) ?? p.title;
      const b = books.get(title) ?? {id: 'w' + p.pageid, title, page: p.title, en: '', tags: [], url: p.fullurl, views60: 0};
      if (p.pageviews) b.views60 = Object.values(p.pageviews).reduce((s, v) => s + (v ?? 0), 0);
      if (p.langlinks?.[0]) b.en = p.langlinks[0].title;
      b.tags = [...new Set([...b.tags, ...(p.categories ?? []).map(c => c.title.slice(3))])];
      books.set(title, b);
    }
  }
}
// 같은 이름의 물고기나 영화 문서로 이어지지 않았는지 분류로 확인한다.
const wrong = [...books.values()].filter(b => !b.tags.some(t => /소설|동화|문학|책|저서|서적|작품|저작|일기|고전|역사서|대화편|도경/.test(t)) || b.tags.some(t => /동음이의|동명이인/.test(t)));
if (missing.length || wrong.length) {
  console.error('data/books.psv의 제목을 위키백과 문서 제목에 맞게 고쳐 주세요.', {missing, wrong: wrong.map(b => b.title)});
  process.exit(1);
}
for (const {title} of offline) books.set(title, {id: 'x' + createHash('sha1').update(title).digest('hex').slice(0, 8), title, page: title, en: '', tags: [], url: null, views60: 0});
writeFileSync('raw/books.json', JSON.stringify([...books.values()], null, 1)); // 조회수까지 담은 전체 자료. 책을 고를 때 참고한다.
// 추천 계산에 쓰는 값만 한 줄에 한 권씩 적어, 바뀐 책을 커밋에서 알아보기 쉽게 한다.
writeFileSync('data/books.json', '[\n' + [...books.values()].map(({id, title, en, tags, url}) => JSON.stringify({id, title, en, tags, url})).join(',\n') + '\n]\n');
console.log(`${table.length}권 중 ${books.size}권을 정리했습니다. 위키백과 문서가 없는 책은 ${offline.length}권입니다.`);
const moved = [...books.values()].filter(b => b.page !== b.title);
if (moved.length) console.log('넘겨주기로 찾은 제목:', moved.map(b => `${b.title} → ${b.page}`).join(', '));
