// data/books.psv에 적은 책의 조회수, 분류, 영어 제목, 문서 주소를 위키백과에서 받는다.
// 새 후보를 찾을 때만 discover-books.mjs를 쓴다.
import {writeFileSync} from 'node:fs';
import {pages} from './lib/wiki.mjs';
import {readTable} from './lib/books.mjs';

const wanted = readTable().map(b => b.title), books = new Map(), alias = new Map(), missing = [];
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
const wrong = [...books.values()].filter(b => !b.tags.some(t => /소설|동화|문학|책$/.test(t)) || b.tags.some(t => /동음이의|동명이인/.test(t)));
if (missing.length || wrong.length) {
  console.error('data/books.psv의 제목을 위키백과 문서 제목에 맞게 고쳐 주세요.', {missing, wrong: wrong.map(b => b.title)});
  process.exit(1);
}
writeFileSync('raw/books.json', JSON.stringify([...books.values()], null, 1));
console.log(`${wanted.length}권 중 ${books.size}권을 받았습니다.`);
const moved = [...books.values()].filter(b => b.page !== b.title);
if (moved.length) console.log('넘겨주기로 찾은 제목:', moved.map(b => `${b.title} → ${b.page}`).join(', '));
