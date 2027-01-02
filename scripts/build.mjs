// src와 catalog.json으로 dist를 만든다: 앱, 책별 페이지, 공유 이미지, 안내 페이지, 사이트맵.
import {askedOf, pickFocus, points, recommend} from '../src/adapter.mjs';
import {joinWords} from '../src/words.mjs';
import {readTable} from './lib/books.mjs';
import {pickExamples} from './lib/examples.mjs';
import {explainer} from './lib/explain.mjs';
import {cpSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import sharp from 'sharp';

const SITE = process.env.SITE_URL ?? 'https://esen-pages.github.io/chaekgallae/';
const data = JSON.parse(readFileSync('src/catalog.json', 'utf8'));
const books = new Map(data.books.map(b => [b.id, b]));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DESC = '좋아한 점은 이어 가고, 평소 AI 추천에서 놓치기 쉬운 책도 만나 보세요.';

rmSync('dist', {recursive: true, force: true});
cpSync('src', 'dist', {recursive: true});
writeFileSync('dist/.nojekyll', '');
// 카페와 노래를 고를 때 브라우저가 읽는 표. 낱말 목록(words)은 자료를 모을 때만 쓰므로 뺀다.
const table = name => JSON.parse(readFileSync(`data/${name}.json`, 'utf8'));
writeFileSync('dist/moods.json', JSON.stringify(table('moods').map(({words, ...mood}) => mood)));
writeFileSync('dist/regions.json', JSON.stringify(table('regions')));

const social = (title, desc, url, image) => `<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="책갈래"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`;
const footer = up => `<footer class="doc-footer"><a href="${esc(data.genrankUrl)}">출처 GenRank.com</a>${data.weekStart ? `<span>${esc(data.weekStart)} 주</span>` : '<span>GenRank 자료 연결 전</span>'}<a href="${up}about/">추천 방법과 출처</a></footer>`;
const page = ({title, desc, path, up, image, body, kind = ''}) => `<!doctype html>
<html lang="ko" class="doc"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${social(title, desc, SITE + path, SITE + image)}
<link rel="icon" href="${up}icon.svg"><link rel="stylesheet" href="${up}style.css"></head>
<body><main class="page${kind && ' ' + kind}"><a class="brand" href="${up}">책갈래</a>
${body}
</main>${footer(up)}</body></html>`;

function wrap(title, max) {
  const lines = [''];
  for (const word of title.split(' ').flatMap(w => w.match(new RegExp(`.{1,${max}}`, 'gu')))) {
    if ((lines.at(-1) + ' ' + word).trim().length > max) lines.push(word); else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
  }
  return lines.length > 3 ? [...lines.slice(0, 2), lines[2] + '…'] : lines;
}
async function card(file, title, sub) {
  const max = title.length > 16 ? 14 : 9, size = title.length > 16 ? 62 : 92, lines = wrap(title, max);
  const top = 300 - (lines.length - 1) * size * .62;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="Apple SD Gothic Neo, Noto Sans CJK KR, Noto Sans KR, sans-serif">
<rect width="1200" height="630" fill="#f6f8fa"/>
<g fill="none" stroke-linecap="round" stroke-width="16"><path d="M800 315C950 315 920 130 1080 130" stroke="#0f6a6b"/><path d="M800 315H1080" stroke="#b04824"/><path d="M800 315C950 315 920 500 1080 500" stroke="#224e9a"/></g>
<circle cx="800" cy="315" r="34" fill="#0f5c5c"/><circle cx="1090" cy="130" r="26" fill="#0f6a6b"/><circle cx="1090" cy="315" r="26" fill="#b04824"/><circle cx="1090" cy="500" r="26" fill="#224e9a"/>
${lines.map((l, i) => `<text x="80" y="${top + i * size * 1.24}" font-size="${size}" font-weight="800" fill="#141c26">${esc(l)}</text>`).join('')}
<text x="80" y="${top + lines.length * size * 1.24 - size * .3 + 20}" font-size="34" fill="#3f4d5e">${esc(sub)}</text>
<text x="80" y="570" font-size="36" font-weight="800" fill="#141c26">책갈래</text></svg>`;
  await sharp(Buffer.from(svg)).png({palette: true}).toFile(file);
}

mkdirSync('dist/og', {recursive: true});
await card('dist/og/home.png', '좋아한 책에서 뻗어 가는 독서 지도', '최근에 재밌게 읽은 책이 있나요?');
writeFileSync('dist/index.html', readFileSync('dist/index.html', 'utf8').replace('<link rel="icon"', social('책갈래: 좋아한 책에서 뻗어 가는 독서 지도', DESC, SITE, SITE + 'og/home.png') + '\n<link rel="icon"'));

// 시작 화면의 빈자리에 추천 예시와 측정 주를 넣는다. 예시는 실제 추천에서 고르므로 자료가 바뀌면 함께 바뀐다.
function fillStart(html) {
  const examples = pickExamples(data);
  if (!examples.length) throw new Error('시작 화면에 보여 줄 예시가 없습니다.');
  const side = (b, label) => `<div class="start-example-book"><span>${label}</span><a href="./${esc(b.pagePath)}">${esc(b.title)}</a><span>답변 ${b.exposure.responses}개 중 ${b.exposure.mentions}개</span></div>`;
  const parts = {
    // 첫 예시만 보이게 둔다. 나머지는 inert라서 누르거나 키보드로 고를 수 없고, app.mjs가 차례로 보여 준다.
    'start-examples': examples.map(({from, to, reason}, i) => `<div class="start-example${i ? '" inert' : ' is-on"'}>${side(from, 'AI가 자주 말한 책')}<div class="start-example-reason">${esc(reason.label)}</div>${side(to, 'AI가 덜 말한 책')}</div>`).join('\n        '),
    'start-week': data.weekStart ? `, ${esc(data.weekStart)} 주` : '',
  };
  for (const [name, text] of Object.entries(parts)) {
    const mark = `<!-- build:${name} -->`;
    if (!html.includes(mark)) throw new Error(`src/index.html에 ${mark} 자리가 없습니다.`); // 빈 줄로 배포되는 것을 막는다
    html = html.replace(mark, () => text);
  }
  return html;
}
writeFileSync('dist/index.html', fillStart(readFileSync('dist/index.html', 'utf8')));

// 시작 화면의 "전체 책 보기"가 여는 목록. 제목을 가나다순으로 놓는다.
mkdirSync('dist/books', {recursive: true});
writeFileSync('dist/books/index.html', page({
  title: '전체 책 보기 | 책갈래', desc: `책갈래에서 시작할 수 있는 책 ${data.books.length}권입니다.`, path: 'books/', up: '../', image: 'og/home.png',
  body: `<h1>전체 책 보기</h1><p>책갈래에서 시작할 수 있는 책 ${data.books.length}권이에요.</p>
<ul>${[...data.books].sort((a, b) => a.title.localeCompare(b.title, 'ko')).map(b => `<li><a href="../${esc(b.pagePath)}">${esc(b.title)}</a>${b.author ? ` ${esc(b.author)}` : ''}</li>`).join('')}</ul>`,
}));

// 책 페이지의 AI 언급 수와 추천 점수 풀이. 수치 옆에는 늘 측정 주를 적는다.
const explain = explainer(data, readTable());
const week = data.weekStart ? `${esc(data.weekStart)} 주` : 'GenRank 자료 연결 전';
const HOLD = '제목이 겹치거나 답변이 적어 판단 보류예요.';
function mentionLine(e) {
  const text = e.status === 'measured' ? `AI 답변 ${e.responses}개 중 <strong>${e.mentions}개</strong>에서 언급됐어요.`
    : e.status === 'unobserved' ? `AI 답변 ${e.responses}개에는 없던 책이에요.` : HOLD;
  return `<p class="book-mention">${text} <span class="book-source"><a href="${esc(data.genrankUrl)}">출처 GenRank.com</a>, ${week}</span></p>`;
}
// 언급 수를 센 질문들. 지도 오른쪽 창과 같은 내용이고, details라서 자바스크립트 없이도 펼쳐진다.
function askedList(b) {
  const {none, first, more, count} = askedOf(data, b);
  if (!first.length) return ''; // 판단 보류인 책
  const list = part => `<ul>${part.map(q => `<li><a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">${esc(q.text)}</a><span>${count(q)}</span></li>`).join('')}</ul>`;
  return `<section class="asked"><h2>AI에게 물은 질문</h2>${none ? '<p>이 질문들의 답변에는 없었어요.</p>' : ''}${list(first)}${more.length ? `<details><summary>질문 더 보기</summary>${list(more)}</details>` : ''}</section>`;
}
function aiText(e) {
  if (e.status === 'measured') return `AI 답변 ${e.responses}개 중 ${e.mentions}개에서 나왔어요 (${week}). 덜 나온 책일수록 점수를 더 받아요.`;
  return (e.status === 'unobserved' ? `답변에 없음: AI 답변 ${e.responses}개에서 보이지 않아` : '판단 보류: 제목이 겹치거나 답변이 적어') + ` 중간 점수를 받았어요 (${week}).`;
}
function scoreDetails(from, reasonId, c) {
  const {shown, shared, focus} = explain(from.id, reasonId, c.bookId), reason = data.reasons.find(r => r.id === reasonId).label;
  const taste = (shown.reason ?? 0) + (shown.overlap ?? 0) + (shown.focus ?? 0);
  const row = (text, value, name = '', more = '') => value ? `<div${name && ` class="${name}"`}><dt>${text}</dt><dd>${value > 0 ? '+' : '−'}${Math.abs(value)}점</dd>${more && `<dd class="rec-more">${more}</dd>`}</div>` : ''; // 0점은 숨긴다
  return `<details><summary>점수 자세히 보기</summary><dl>${row('취향', taste, 'is-main')}${row(`‘${esc(reason)}’ 면이 특히 뚜렷해요.`, shown.reason)}${row(`겹치는 주제: ${esc(shared.join(', '))}`, shown.overlap)}${row(`고른 이유의 주제를 함께 다뤄요: ${esc(focus.join(', '))}`, shown.focus)}${row('AI 언급', shown.ai, 'is-main', aiText(c.exposure))}${row('소설과 비소설을 넘나들어 뺀 점수', shown.kind, 'is-main')}</dl></details>`;
}
const recommendation = (from, reasonId, c) => `<li><div class="rec-head"><a href="../../${esc(c.book.pagePath)}">${esc(c.book.title)}</a><span class="rec-score"><strong>${points(c.score)}점</strong> / 100점</span></div>
${c.book.author ? `<p class="rec-author">${esc(c.book.author)}</p>` : ''}<p class="rec-why">${esc(c.why)}</p>${scoreDetails(from, reasonId, c)}</li>`;

for (const b of data.books) {
  const groups = data.groups.filter(g => g.bookId === b.id);
  const desc = `${b.intro} 재밌게 읽었다면 이어지는 다음 책을 만나 보세요.`;
  mkdirSync('dist/' + b.pagePath, {recursive: true});
  writeFileSync(`dist/${b.pagePath}index.html`, page({
    title: `『${b.title}』 다음에 읽을 책 | 책갈래`, desc, path: b.pagePath, up: '../../', image: `og/${b.id}.png`, kind: 'book-page',
    body: `<h1>${esc(b.title)}</h1>${b.author ? `<p class="book-author">${esc(b.author)}</p>` : ''}
<p class="book-intro">${esc(b.intro)}</p>
${mentionLine(b.exposure)}
${askedList(b)}
<a class="start btn-primary" href="../../?book=${encodeURIComponent(b.id)}">이 책에서 지도 시작하기</a>
<p class="book-ask">이 책의 어떤 점이 좋았나요? 좋아한 점에 따라 다음 책이 달라져요.</p>
<p class="book-how">취향이 맞는 책을 먼저 찾고, 비슷하면 AI가 덜 말한 책을 앞에 둬요.</p>
${groups.map(g => `<section><h2>${esc(joinWords(pickFocus(data, b.id, g.reasonId)) || data.reasons.find(r => r.id === g.reasonId).label)}</h2><ul>${recommend(data, {bookId: b.id, reasonId: g.reasonId}).items.map(c => recommendation(b, g.reasonId, c)).join('\n')}</ul></section>`).join('\n')}
<p class="book-note">지도에서는 지금까지 고른 책도 반영되어 점수가 조금 다를 수 있어요.</p>${b.sourceUrl ? `\n<p><a href="${esc(b.sourceUrl)}">${esc(b.source)}에서 이 책 보기</a></p>` : ''}`,
  }));
}
// 이미지 변환은 여러 장을 함께 처리한다.
for (let i = 0; i < data.books.length; i += 8)
  await Promise.all(data.books.slice(i, i + 8).map(b => card(`dist/og/${b.id}.png`, b.title, b.author || '이 책에서 이어지는 다음 책')));

mkdirSync('dist/about', {recursive: true});
writeFileSync('dist/about/index.html', page({
  title: '추천 방법과 출처 | 책갈래', desc: '책갈래가 책을 고르는 방법, 데이터 출처와 한계를 설명합니다.', path: 'about/', up: '../', image: 'og/home.png',
  body: `<h1>추천 방법과 출처</h1>
<h2>책을 고르는 방법</h2><ul>
<li>소설 ${data.books.filter(b => b.kind === 'fiction').length}권과 인문·과학·경제·에세이 같은 비소설 ${data.books.filter(b => b.kind !== 'fiction').length}권의 주제어와 두드러진 점을 AI(Claude)로 정리해 두었어요. 고른 이유가 두드러지고 주제가 많이 겹치는 책부터 찾아요.</li>
<li>지도에서 지금까지 고른 책과 좋았던 점도 다음 추천에 조금 더해요. 방금 고른 이유가 언제나 더 중요해요.</li>
<li>세 권이 모두 같은 장르가 되지 않게, 잘 맞는 다른 장르의 책을 한 권 이상 섞어요.</li>
<li>비슷하게 잘 맞는 책끼리는 AI 답변에 덜 나온 책을 앞에 놓아요. 잘 맞는 정도가 크게 다르면 순서를 바꾸지 않아요.</li>
${data.maxUnconfirmed ? '<li>너무 낯선 책만 나오지 않도록, 한 번에 보여 주는 세 권 중 두 권 이상은 AI 답변에 나온 적이 있는 책으로 골라요.</li>' : ''}</ul>
<h2>추천 점수의 뜻</h2><p>고른 이유와 주제가 얼마나 맞는지에, AI가 덜 언급한 책의 가산점과 지금까지의 선택을 더해 100점으로 바꾼 값이에요. 책의 완성도나 인기를 매긴 점수가 아니고, 같은 책도 어디에서 이어졌는지에 따라 달라져요.</p>
<h2>AI 언급 수의 뜻</h2>
<p>GenRank.com이 매주 여러 AI에게 같은 질문을 하고 모은 답변에서 셌어요. 책과 갈래가 맞는 질문만 세고(예: 한국 단편, 로맨스, SF, 베스트셀러), 한 답변에 여러 번 나와도 한 번으로 셉니다.</p>
<p>‘답변에 없음’은 이번에 모은 답변에 없었다는 뜻이에요. AI가 절대 추천하지 않는 책이라는 뜻은 아닙니다. 갈래가 다른 질문의 답변에 나온 책은 그 사실을 함께 적어요. 제목이 겹치거나 답변이 적으면 ‘판단 보류’로 표시해요.</p>
<h2>한계</h2><p>미리 정리한 책 안에서만 추천하므로 최근 책이나 덜 알려진 책은 없을 수 있어요. 추천 이유는 겹치는 주제어로 자동으로 만든 문장이고, 책 소개는 AI(Claude)가 쓴 초안이라 틀린 곳이 있을 수 있어요.</p>
<h2>데이터 출처</h2><ul>
<li><a href="${esc(data.genrankUrl)}">GenRank.com</a>${data.weekStart ? `, ${esc(data.weekStart)} 주` : ' (연결 전)'}</li>
<li><a href="https://ko.wikipedia.org/">한국어 위키백과</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ko">CC BY-SA 4.0</a>. 책 분류와 문서 주소를 참고했고, 각 책의 문서는 책 페이지에 연결했어요.</li></ul>
<h2>개인정보</h2><p>지도와 읽은 책은 이 기기의 브라우저에만 저장돼요. 서버로 보내지 않습니다.</p>`,
}));
writeFileSync('dist/404.html', page({title: '페이지를 찾을 수 없어요 | 책갈래', desc: DESC, path: '', up: new URL(SITE).pathname, image: 'og/home.png', body: `<h1>페이지를 찾을 수 없어요</h1><p>주소가 바뀌었거나 이번 주 자료에서 빠진 책이에요.</p><a class="start btn-primary" href="${new URL(SITE).pathname}">처음으로</a>`}));
const urls = ['', 'about/', 'books/', ...data.books.map(b => b.pagePath)];
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${esc(SITE + u)}</loc></url>`).join('')}</urlset>`);
writeFileSync('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`책 페이지 ${data.books.length}개를 dist에 만들었습니다.`);
