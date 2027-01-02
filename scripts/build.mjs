import {pickCafe, regionsIn} from '../src/places.mjs';
// src와 catalog.json으로 dist를 만든다: 앱, 책별 페이지, 공유 이미지, 안내 페이지, 사이트맵.
import {askedOf, pickFocus, points, recommend} from '../src/adapter.mjs';
import {joinWords} from '../src/words.mjs';
import {readTable} from './lib/books.mjs';
import {pickExamples} from './lib/examples.mjs';
import {explainer} from './lib/explain.mjs';
import {workedExample} from './lib/worked.mjs';
import {weekFacts} from '../src/facts.mjs';
import {shopLink} from '../src/shops.mjs';
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import sharp from 'sharp';

const SITE = process.env.SITE_URL ?? 'https://esen-pages.github.io/chaekgallae/';
const data = JSON.parse(readFileSync('src/catalog.json', 'utf8'));
const books = new Map(data.books.map(b => [b.id, b]));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// 첫 화면의 한 줄 소개를 검색과 공유 설명에도 쓴다.
const DESC = readFileSync('src/index.html', 'utf8').match(/<p class="llm-sub">([^<]+)<\/p>/)?.[1].trim();
if (!DESC) throw new Error('src/index.html에서 한 줄 소개(llm-sub)를 찾지 못했습니다.');

// 추천 하나의 점수를 항목별로 푸는 함수와, 추천 원리에 보일 계산 예시
const explain = explainer(data, readTable());
const example = workedExample(data, explain);
// 이번 주 자료에서 찾은 사실. 첫 화면과 안내 페이지가 함께 쓴다.
const cafes = JSON.parse(readFileSync('src/cafes.json', 'utf8'));
const facts = weekFacts(data, cafes);

// 만드는 동안 사이트가 비지 않게 옆에 따로 만들고, 다 되면 dist와 한 번에 바꾼다.
const OUT = 'dist.new';
// 파일 주소 뒤에 붙이는 버전. 코드나 모양이 바뀌면 주소도 바뀌어, 브라우저에 남은 예전 파일이 새 파일과 섞이지 않는다.
const code = readdirSync('src').filter(f => /\.(mjs|css)$/.test(f)).sort();
const VERSION = '?v=' + createHash('sha256').update(code.map(f => readFileSync('src/' + f)).join('\n')).digest('hex').slice(0, 8);

rmSync(OUT, {recursive: true, force: true});
cpSync('src', OUT, {recursive: true});
writeFileSync(OUT + '/.nojekyll', '');
// 카페와 노래를 고를 때 브라우저가 읽는 표. 낱말 목록(words)은 자료를 모을 때만 쓰므로 뺀다.
const table = name => JSON.parse(readFileSync(`data/${name}.json`, 'utf8'));
writeFileSync(OUT + '/moods.json', JSON.stringify(table('moods').map(({words, ...mood}) => mood)));
writeFileSync(OUT + '/regions.json', JSON.stringify(table('regions')));

const social = (title, desc, url, image) => `<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="책갈래"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`;
const footer = up => `<footer class="doc-footer"><a href="${esc(data.genrankUrl)}">출처 GenRank.com</a>${data.weekStart ? `<span>${esc(data.weekStart)} 주</span>` : '<span>GenRank 자료 연결 전</span>'}<a href="${up}about/">추천 방법과 출처</a></footer>`;
const page = ({title, desc, path, up, image, body, kind = ''}) => `<!doctype html>
<html lang="ko" class="doc"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${social(title, desc, SITE + path, SITE + image)}
<link rel="icon" href="${up}icon.svg"><link rel="stylesheet" href="${up}style.css${VERSION}"></head>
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

mkdirSync(OUT + '/og', {recursive: true});
await card(OUT + '/og/books.png', '전체 책 보기', '책 제목을 골라 추천 근거를 확인하세요');
await card(OUT + '/og/about.png', '추천 방법과 출처', '취향과 AI 언급률이 추천에 반영되는 과정');
await card(OUT + '/og/home.png', '좋아한 책에서 뻗어 가는 독서 지도', '최근에 재밌게 읽은 책이 있나요?');
writeFileSync(OUT + '/index.html', readFileSync(OUT + '/index.html', 'utf8').replace('<link rel="icon"', social('책갈래: 좋아한 책에서 뻗어 가는 독서 지도', DESC, SITE, SITE + 'og/home.png') + `<meta name="twitter:description" content="${esc(DESC)}">\n<link rel="icon"`));

// 시작 화면의 빈자리에 추천 예시와 측정 주를 넣는다. 예시는 실제 추천에서 고르므로 자료가 바뀌면 함께 바뀐다.
/** 첫 화면이 부르는 파일에 버전을 붙인다. 파일끼리 서로 부르는 주소는 importmap이 한꺼번에 바꿔 준다. */
function addVersion(html) {
  const map = {imports: Object.fromEntries(code.filter(f => f.endsWith('.mjs')).map(f => ['./' + f, './' + f + VERSION]))};
  return html.replace(/((?:href|src)="\.\/[\w-]+\.(?:mjs|css))"/g, `$1${VERSION}"`).replace('<link rel="stylesheet"', `<script type="importmap">${JSON.stringify(map)}</script>\n<link rel="stylesheet"`);
}
// 같은 집계에 여러 질문이 포함된다. 대표 질문과 전체 근거를 구분한다.
function sourceLink(b) {
  const [q] = askedOf(data, b).first;
  if (!q) return '';
  const label = esc(b.title + ' 대표 질문 · ' + q.text);
  return `<a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer" aria-label="${label}" title="${label}">대표 질문 ↗</a>`;
}

function fillStart(html) {
  const examples = pickExamples(data);
  if (!examples.length) throw new Error('시작 화면에 보여 줄 예시가 없습니다.');
  const districts = table('regions'), moods = table('moods');
  const center = districts.find(r => r.id === 'seoul-jongno');
  const area = center && regionsIn(districts, center, 3);
  const side = (b, label, where) => `<div class="ticker-book-${where}">
    <span class="ticker-caption">${label}</span>
    <a class="ticker-title" href="./${esc(b.pagePath)}" title="${esc(b.title)} 상세 보기">${esc(b.title)}</a>
    <span class="ticker-count">답변 ${b.exposure.responses}개 중 ${b.exposure.mentions}개</span>
    ${sourceLink(b)}
  </div>`;
  function actions(to) {
    const cafe = area && pickCafe({moods, cafes}, to, area);
    return `<div class="example-actions">
      <a href="./${esc(to.pagePath)}#questions">추천 책 근거</a>
      <a href="${esc(shopLink(to))}" target="_blank" rel="noopener noreferrer">교보문고에서 찾기 ↗</a>
      ${cafe ? `<a href="${esc(cafe.maps.naver)}" title="${esc(cafe.name)}" target="_blank" rel="noopener noreferrer">카페 지도 ↗</a>` : ''}
    </div>${cafe ? `<small>종로구 출발 예시 · ${esc(cafe.region)} ${esc(cafe.name)} · <a href="${esc(cafe.questionUrl || cafe.url)}" target="_blank" rel="noopener noreferrer">GenRank ${esc(cafe.weekStart)} 주 ↗</a></small>` : ''}`;
  }
  const arrow = '<svg class="ticker-arrow-svg" viewBox="0 0 80 14" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><path d="M2 7h74M70 2l6 5-6 5"/></svg>';
  // 지역 고르기 목록. 상위 지역으로 묶고, 수도권과 광역시를 먼저 둔다. 값은 "위도,경도"다.
  const FIRST = ['서울특별시', '경기도', '인천광역시', '부산광역시', '대구광역시', '대전광역시', '광주광역시', '울산광역시', '세종특별자치시'];
  const groups = Map.groupBy(table('regions'), r => r.parent ?? r.name), rank = name => (FIRST.indexOf(name) + 1) || 99;
  const regions = [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'ko')).map(([name, list]) =>
    `<optgroup label="${esc(name)}">${list.sort((a, b) => Number(Boolean(a.parent)) - Number(Boolean(b.parent)) || a.name.localeCompare(b.name, 'ko')).map(r => `<option value="${r.lat},${r.lng}"${r.id === 'seoul-jongno' ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</optgroup>`).join('');
  const unseen = facts.find(f => f.id === 'unseen');
  const parts = {
    intro: esc(DESC),
    'start-fact': unseen ? `<p class="start-fact">${esc(unseen.short).replace(`${unseen.percent}%`, '<strong>$&</strong>')} <a class="start-fact-how" href="./about/#fact-unseen">${unseen.count}, 어떻게 셌나요?</a></p>` : '',
    // 첫 예시만 보이게 둔다. 나머지는 inert라서 누르거나 키보드로 고를 수 없고, app.mjs가 차례로 보여 준다.
    // 누르면 지도가 열리고, 자바스크립트가 없으면 시작 책의 페이지로 간다.
    'start-examples': examples.map(({from, to, reason}, i) => `<div class="ticker-slide${i ? '" inert' : ' is-current"'}>
      <div class="ticker-pair">
        ${side(from, 'AI가 자주 말한 책', 'left')}
        <a class="ticker-bridge" href="./?book=${encodeURIComponent(from.id)}" data-book="${esc(from.id)}" data-reason="${esc(reason.id)}">
          <span class="ticker-reason">${esc(reason.label)}</span>${arrow}<span>지도 열기</span>
        </a>
        ${side(to, 'AI가 덜 말한 책', 'right')}
      </div>
      <small>출처 GenRank.com · ${esc(data.weekStart)} 주 · 책 제목을 누르면 상세 페이지가 열려요</small>
      ${actions(to)}
    </div>`).join('\n'),
    regions,
    'score-example': JSON.stringify(example).replaceAll('<', '\\u003c'), // 글에 태그가 섞여도 script가 끝나지 않게 한다
    'start-week': data.weekStart ? `, ${esc(data.weekStart)} 주` : '',
  };
  for (const [name, text] of Object.entries(parts)) {
    const mark = `<!-- build:${name} -->`;
    if (!html.includes(mark)) throw new Error(`src/index.html에 ${mark} 자리가 없습니다.`); // 빈 줄로 배포되는 것을 막는다
    html = html.replace(mark, () => text);
  }
  return html;
}
writeFileSync(OUT + '/index.html', addVersion(fillStart(readFileSync(OUT + '/index.html', 'utf8'))));

// 시작 화면의 "전체 책 보기"가 여는 목록. 제목을 가나다순으로 놓는다.
mkdirSync(OUT + '/books', {recursive: true});
writeFileSync(OUT + '/books/index.html', page({
  title: '전체 책 보기 | 책갈래', desc: `책갈래에서 시작할 수 있는 책 ${data.books.length}권입니다.`, path: 'books/', up: '../', image: 'og/books.png', kind: 'books-page',
  body: `<h1>전체 책 보기</h1><p>책갈래에서 시작할 수 있는 책 ${data.books.length}권이에요.</p>
<ul>${[...data.books].sort((a, b) => a.title.localeCompare(b.title, 'ko')).map(b => `<li><a href="../${esc(b.pagePath)}">${esc(b.title)}</a>${b.author ? ` ${esc(b.author)}` : ''}</li>`).join('')}</ul>`,
}));

// 책 페이지의 AI 언급 수와 추천 점수 풀이. 수치 옆에는 늘 측정 주를 적는다.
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
  if (!first.length) return '<p id="questions">판단 보류로 질문별 집계가 없어요.</p>';
  const list = part => `<ul>${part.map(q => `<li><a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">${esc(q.text)}</a><span>${count(q)}</span></li>`).join('')}</ul>`;
  return `<section id="questions" class="asked"><h2>AI에게 물은 질문</h2>${none ? '<p>이 질문들의 답변에는 없었어요.</p>' : ''}${list(first)}${more.length ? `<details><summary>질문 더 보기</summary>${list(more)}</details>` : ''}</section>`;
}
function aiText(e) {
  if (e.status === 'measured') return `AI 답변 ${e.responses}개 중 ${e.mentions}개에서 나왔어요 (${week}). 덜 나온 책일수록 점수를 더 받아요.`;
  return (e.status === 'unobserved' ? `답변에 없음: AI 답변 ${e.responses}개에서 보이지 않아` : '판단 보류: 제목이 겹치거나 답변이 적어') + ` 중간 점수를 받았어요 (${week}).`;
}
function scoreDetails(from, reasonId, c) {
  const {shown, shared, focus} = explain(from.id, reasonId, c.bookId), reason = data.reasons.find(r => r.id === reasonId).label;
  const taste = (shown.reason ?? 0) + (shown.overlap ?? 0) + (shown.focus ?? 0);
  const row = (text, value, name = '', more = '') => value ? `<div${name && ` class="${name}"`}><dt>${text}</dt><dd>${value > 0 ? '+' : '−'}${Math.abs(value)}점</dd>${more && `<dd class="rec-more">${more}</dd>`}</div>` : ''; // 0점은 숨긴다
  return `<details><summary>점수 자세히 보기</summary><dl>${row('취향', taste, 'is-main')}${row(`‘${esc(reason)}’ 면이 특히 뚜렷해요.`, shown.reason)}${row(`겹치는 주제: ${esc(shared.join(', '))}`, shown.overlap)}${row(`고른 이유의 주제를 함께 다뤄요: ${esc(focus.join(', '))}`, shown.focus)}${row('AI 언급', shown.ai, 'is-main', aiText(c.exposure))}${row('장르가 다른 책', shown.genre, 'is-main')}</dl></details>`;
}
const recommendation = (from, reasonId, c) => `<li><div class="rec-head"><a href="../../${esc(c.book.pagePath)}">${esc(c.book.title)}</a><span class="rec-score"><strong>${points(c.score)}점</strong> / 100점</span></div>
${c.book.author ? `<p class="rec-author">${esc(c.book.author)}</p>` : ''}<p class="rec-why">${esc(c.why)}</p>${scoreDetails(from, reasonId, c)}
<p class="rec-author"><a href="../../${esc(c.book.pagePath)}#questions">추천 근거</a> · ${sourceLink(c.book)} <a href="${esc(shopLink(c.book))}" target="_blank" rel="noopener noreferrer">교보문고에서 찾기 ↗</a></p></li>`;

for (const b of data.books) {
  const groups = data.groups.filter(g => g.bookId === b.id);
  const desc = `${b.intro} 재밌게 읽었다면 이어지는 다음 책을 만나 보세요.`;
  mkdirSync(OUT + '/' + b.pagePath, {recursive: true});
  writeFileSync(`${OUT}/${b.pagePath}index.html`, page({
    title: `『${b.title}』 다음에 읽을 책 | 책갈래`, desc, path: b.pagePath, up: '../../', image: `og/${b.id}.png`, kind: 'book-page',
    body: `<h1>${esc(b.title)}</h1>${b.author ? `<p class="book-author">${esc(b.author)}</p>` : ''}
<p class="book-intro">${esc(b.intro)}</p>
${mentionLine(b.exposure)}
${askedList(b)}
<a class="start btn-primary" href="../../?book=${encodeURIComponent(b.id)}">이 책에서 지도 시작하기</a>
<p class="book-get"><a href="${esc(shopLink(b))}" target="_blank" rel="noopener noreferrer">교보문고에서 이 책 구하기</a></p>
<p class="book-ask">이 책의 어떤 점이 좋았나요? 좋아한 점에 따라 다음 책이 달라져요.</p>
<p class="book-how">취향이 맞는 책을 먼저 찾고, 비슷하면 AI가 덜 말한 책을 앞에 둬요.</p>
${groups.map(g => `<section><h2>${esc(joinWords(pickFocus(data, b.id, g.reasonId)) || data.reasons.find(r => r.id === g.reasonId).label)}</h2><ul>${recommend(data, {bookId: b.id, reasonId: g.reasonId}).items.map(c => recommendation(b, g.reasonId, c)).join('\n')}</ul></section>`).join('\n')}
<p class="book-note">지도에서는 지금까지 고른 책도 반영되어 점수가 조금 다를 수 있어요.</p>${b.sourceUrl ? `\n<p><a href="${esc(b.sourceUrl)}">${esc(b.source)}에서 이 책 보기</a></p>` : ''}`,
  }));
}
// 이미지 변환은 여러 장을 함께 처리한다.
for (let i = 0; i < data.books.length; i += 8)
  await Promise.all(data.books.slice(i, i + 8).map(b => card(`${OUT}/og/${b.id}.png`, b.title, b.author || '이 책에서 이어지는 다음 책')));

// 추천 원리 창과 같은 사실과 계산 예시. 자바스크립트 없이도 읽을 수 있게 안내 페이지에도 적는다.
const factList = facts.length ? `<h2>이번 주 자료에서 찾은 사실</h2><ul>${facts.map(f => `<li${f.id ? ` id="fact-${f.id}"` : ''}><strong>${esc(f.text)}</strong> ${esc(f.how)} <a href="${esc(f.url)}">출처 GenRank.com</a>, ${esc(f.week)} 주</li>`).join('\n')}</ul>\n` : '';
const exampleList = example ? `<h2>점수를 매기는 과정</h2><p>『${esc(example.from)}』의 ‘${esc(example.reason)}’ 면이 좋았다고 골랐을 때, 『${esc(example.to)}』의 추천 점수는 ${example.total}점이에요. 아래 점수를 모두 더한 값이에요.</p>
<ul>${example.rows.map(r => `<li><strong>${esc(r.name)} ${r.value}점</strong> ${esc(r.text)}</li>`).join('')}</ul>\n` : '';
mkdirSync(OUT + '/about', {recursive: true});
writeFileSync(OUT + '/about/index.html', page({
  title: '추천 방법과 출처 | 책갈래', desc: '책갈래가 책을 고르는 방법, 데이터 출처와 한계를 설명합니다.', path: 'about/', up: '../', image: 'og/about.png',
  body: `<h1>추천 방법과 출처</h1>
${factList}<h2>책을 고르는 방법</h2><ul>
<li>소설 ${data.books.filter(b => b.kind === 'fiction').length}권과 인문·과학·경제·에세이 같은 비소설 ${data.books.filter(b => b.kind !== 'fiction').length}권의 주제어와 두드러진 점을 AI(Claude)로 정리해 두었어요. 고른 이유가 두드러지고 주제가 많이 겹치는 책부터 찾아요.</li>
<li>지도에서 지금까지 고른 책과 좋았던 점도 다음 추천에 조금 더해요. 방금 고른 이유가 언제나 더 중요해요.</li>
<li>비슷한 책만 이어지지 않게, 세 권의 장르를 되도록 모두 다르게 골라요. 잘 맞는 책이 있으면 소설과 비소설도 넘나들어요.</li>
<li>비슷하게 잘 맞는 책끼리는 AI 답변에 덜 나온 책을 앞에 놓아요. 잘 맞는 정도가 크게 다르면 순서를 바꾸지 않아요.</li>
${data.maxUnconfirmed ? '<li>너무 낯선 책만 나오지 않도록, 한 번에 보여 주는 세 권 중 두 권 이상은 AI 답변에 나온 적이 있는 책으로 골라요.</li>' : ''}</ul>
<h2>카페와 음악</h2><ul>
<li>책의 주제를 분위기로 바꿔, 범위에 걸친 지역의 카페 한 곳과 노래 한 곡을 골라요. 이름과 언급 수는 GenRank.com 자료예요. 곡은 AI 답변에 그 아티스트와 함께 적힌 노래 중에서 골랐어요. 책의 점수와 순서에는 영향을 주지 않아요.</li>
<li>지도의 책은 카페가 있는 지역 쪽에 놓일 뿐, 카페의 정확한 위치가 아니에요. 위치와 영업 여부는 지도 링크에서 확인해 주세요. 책을 잇는 선도 실제로 걷는 길이 아니에요.</li></ul>
<h2>추천 점수의 뜻</h2><p>고른 이유와 주제가 얼마나 맞는지에, AI가 덜 언급한 책의 가산점과 지금까지의 선택을 더해 100점으로 바꾼 값이에요. 책의 완성도나 인기를 매긴 점수가 아니고, 같은 책도 어디에서 이어졌는지에 따라 달라져요.</p>
${exampleList}<h2>AI 언급 수의 뜻</h2>
<p>GenRank.com이 매주 여러 AI에게 같은 질문을 하고 모은 답변에서 셌어요. 책과 갈래가 맞는 질문만 세고(예: 한국 단편, 로맨스, SF, 베스트셀러), 한 답변에 여러 번 나와도 한 번으로 셉니다.</p>
<p>‘답변에 없음’은 이번에 모은 답변에 없었다는 뜻이에요. AI가 절대 추천하지 않는 책이라는 뜻은 아닙니다. 갈래가 다른 질문의 답변에 나온 책은 그 사실을 함께 적어요. 제목이 겹치거나 답변이 적으면 ‘판단 보류’로 표시해요.</p>
<h2>한계</h2><p>미리 정리한 책 안에서만 추천하므로 최근 책이나 덜 알려진 책은 없을 수 있어요. 추천 이유는 겹치는 주제어로 자동으로 만든 문장이고, 책 소개는 AI(Claude)가 쓴 초안이라 틀린 곳이 있을 수 있어요.</p>
<h2>데이터 출처</h2><ul>
<li><a href="${esc(data.genrankUrl)}">GenRank.com</a>${data.weekStart ? `, ${esc(data.weekStart)} 주` : ' (연결 전)'}</li>
<li><a href="https://ko.wikipedia.org/">한국어 위키백과</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ko">CC BY-SA 4.0</a>. 책 분류와 문서 주소를 참고했고, 각 책의 문서는 책 페이지에 연결했어요.</li>
<li>지도 배경은 © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 기여자, 지도 도구는 <a href="https://leafletjs.com/">Leaflet</a>이에요.</li></ul>
<h2>개인정보</h2><p>지도와 읽은 책, 위치, 관심 도서는 이 기기의 브라우저에만 저장돼요. 책갈래 서버로 보내지 않습니다.</p><p>현재 위치는 ‘현재 위치’를 고를 때만 물어봐요. 지도 배경을 받을 때 보고 있는 구역이 OpenStreetMap에 전달되고, 지도, 음악, 서점 링크를 누르면 검색어가 그 서비스에 전달돼요. 첫 화면과 지도의 글꼴은 jsDelivr와 Google Fonts에서 받아요.</p>`,
}));
writeFileSync(OUT + '/404.html', page({title: '페이지를 찾을 수 없어요 | 책갈래', desc: DESC, path: '', up: new URL(SITE).pathname, image: 'og/home.png', body: `<h1>페이지를 찾을 수 없어요</h1><p>주소가 바뀌었거나 이번 주 자료에서 빠진 책이에요.</p><a class="start btn-primary" href="${new URL(SITE).pathname}">처음으로</a>`}));
const urls = ['', 'about/', 'books/', ...data.books.map(b => b.pagePath)];
writeFileSync(OUT + '/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${esc(SITE + u)}</loc></url>`).join('')}</urlset>`);
writeFileSync(OUT + '/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`책 페이지 ${data.books.length}개를 dist에 만들었습니다.`);
rmSync('dist', {recursive: true, force: true});
renameSync(OUT, 'dist');
