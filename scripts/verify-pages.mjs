import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {questionsOf} from '../src/adapter.mjs';
import {shopLink} from '../src/shops.mjs';
import {pickExamples} from './lib/examples.mjs';

const read = path => readFileSync('dist/' + path, 'utf8');
const data = JSON.parse(read('catalog.json'));
const home = read('index.html');
const list = read('books/index.html');
const images = new Set();
for (const path of ['', 'books/', 'about/', ...data.books.map(b => b.pagePath)]) {
  const html = read(path + 'index.html');
  const url = new URL(html.match(/rel="canonical" href="([^"]+)"/)[1]);
  const image = new URL(html.match(/property="og:image" content="([^"]+)"/)[1]);
  assert(url.pathname.endsWith('/' + path), path);
  assert(html.includes(`property="og:url" content="${url.href}"`));
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /name="description" content="[^"]+"/);
  assert(existsSync('dist/og/' + image.pathname.split('/').pop()), path);
  assert(!images.has(image.href), path);
  images.add(image.href);
}
for (const b of data.books) {
  const page = read(b.pagePath + 'index.html');
  assert(list.includes(`href="../${b.pagePath}"`), b.title);
  assert(page.includes('id="questions"') && page.includes(shopLink(b)), b.title);
  for (const q of questionsOf(data, b)) assert(page.includes(q.url), b.title);
}
for (const {from, to} of pickExamples(data)) {
  for (const b of [from, to]) {
    assert(home.includes(`href="./${b.pagePath}"`), b.title);
    assert(questionsOf(data, b).some(q => home.includes(q.url)), b.title);
  }
  assert(home.includes(shopLink(to)) && home.includes(to.pagePath + '#questions'), to.title);
}
console.log('Verified', images.size, 'pages,', data.books.length, 'books,', (home.match(/genrank.com\/ko-kr\/q\//g) ?? []).length, 'home question links');
