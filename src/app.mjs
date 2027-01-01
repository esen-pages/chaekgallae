// 화면. 스튜디오(제미나이) 디자인을 바탕으로 했고, 지도 상태는 store.mjs, 자리 계산은 layout.mjs가 맡는다.
import {getReasons, loadCatalog, normalize, pickFocus, points, recommend, searchBooks} from './adapter.mjs';
import {joinWords} from './words.mjs';
import {curve, layout, slotsOf} from './layout.mjs';
import * as store from './store.mjs';

const $ = id => document.getElementById(id);
const MIN_ZOOM = 0.35, MAX_ZOOM = 1.6, MAX_UNDO = 30, NOTE_GAP = 4;
const still = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 767px)');

let data, books = new Map(), {map, liked, notes} = store.empty();
let undo = [], selected = null, recent = null, placed = null, tab = 'read', option = -1, saveWarned = false;
const camera = {x: 0, y: 0, zoom: 1};

/* --- 요소 만들기. 외부 글자는 항상 textContent로 넣는다 --- */
function el(tag, className = '', text = '', onclick) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = text;
  if (tag === 'button') e.type = 'button';
  if (onclick) e.addEventListener('click', onclick);
  return e;
}
function svg(tag, attrs) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
function heart(filled, className = '') {
  const s = svg('svg', {viewBox: '0 0 24 24', width: 16, height: 16, fill: filled ? 'currentColor' : 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: className});
  s.append(svg('path', {d: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z'}));
  return s;
}
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const color = reasonId => `var(--branch-${reasonId}, var(--accent))`;
const soft = reasonId => `var(--branch-${reasonId}-soft, var(--accent-soft))`;
const label = reasonId => data.reasons.find(r => r.id === reasonId)?.label ?? '이어진 책';
const branchName = b => joinWords(b.focus ?? []) || label(b.reasonId);

let toastTimer;
function toast(text) {
  $('toast-region').replaceChildren(el('div', 'toast-msg', text));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast-region').replaceChildren(), 2600);
}

/* --- 상태 바꾸기 --- */
function persist() {
  let ok = false;
  try { ok = store.save(localStorage, {map, liked, notes}); } catch { /* 저장소를 막아 둔 브라우저 */ }
  if (!ok && !saveWarned) { saveWarned = true; toast('이 브라우저에서는 지도가 저장되지 않아요. 창을 닫으면 사라집니다.'); }
  const count = new Set([...liked.map(b => b.bookId), ...(map ? Object.values(map.nodes).filter(n => n.chosen).map(n => n.bookId) : [])]).size;
  $('library-count').textContent = count;
  show('library-count', count > 0);
  $('undo-btn').disabled = !undo.length;
}
function update(next) {
  if (map) undo = [...undo, {map, selected}].slice(-MAX_UNDO);
  map = next;
  persist();
}
function performUndo() {
  const last = undo.pop();
  if (!last) return;
  map = last.map;
  recent = null;
  persist();
  if (map.nodes[last.selected]) openPanel(last.selected); else closePanel();
  toast('이전 단계로 되돌렸어요.');
}

/* --- 화면 바꾸기 --- */
function setScreen(name) {
  for (const s of ['loading', 'error', 'start', 'map']) show(s + '-view', s === name);
  $('app-header').classList.toggle('is-start', name === 'start');
  show('new-map-btn', name === 'map');
  show('header-sample-note', name === 'map' && data?.isMock);
  if (name !== 'map') closePanel();
  if (name === 'start') {
    show('resume-bar', Boolean(map));
    if (map) $('resume-meta').textContent = `저장된 지도: ${map.nodes[store.ROOT].title}, 책 ${store.bookIds(map).length}권`;
  }
}

/* --- 시작 화면의 추천 예시: 4초마다 다음 예시로 바꾼다 --- */
function rotateExamples() {
  const box = $('start-examples'), items = [...box.querySelectorAll('.start-example')], mouse = matchMedia('(hover: hover)');
  const STEP = 500, STAY = 4000;
  let now = 0, waited = 0;
  const showExample = next => {
    for (const e of items) e.classList.remove('is-leaving'); // 먼저 사라진 예시를 다시 위로 올려 둔다
    items[now].classList.replace('is-on', 'is-leaving');
    items[now].inert = true; // 사라지는 중에도 눌리지 않게 바로 막는다
    now = next; waited = 0;
    items[now].classList.add('is-on');
    items[now].inert = false;
  };
  // 마우스를 올렸거나, 키보드로 링크를 골랐거나, 검색 중이거나, 다른 화면이나 탭을 볼 때는 멈춘다.
  const paused = () => still.matches || document.hidden || $('start-view').classList.contains('hidden') || $('book-search-input').value
    || (mouse.matches && box.matches(':hover')) || box.querySelector('a:focus-visible');
  if (items.length < 2) return;
  // 0.5초마다 살피고, 멈췄다가 다시 움직일 때는 4초를 새로 센다.
  setInterval(() => {
    if (paused()) { waited = 0; return; }
    waited += STEP;
    if (waited >= STAY) showExample((now + 1) % items.length);
  }, STEP);
  // 쓰는 도중에 움직임 줄이기를 켜면 첫 예시로 돌아간다.
  still.addEventListener('change', () => { if (still.matches && now) showExample(0); });
}

/* --- 시작 화면과 검색 --- */
function clearSearch() { $('book-search-input').value = ''; option = -1; renderSearch(); }
/** 고른 책의 고유 주소(book/…/)로 간다. 지도는 그 페이지의 버튼으로 시작한다. */
function openBookPage(book) {
  clearSearch(); // 뒤로 가기로 돌아왔을 때 빈 검색창이 보이게 한다
  location.href = './' + book.pagePath;
}
function closeResults() {
  show('search-results-list', false);
  $('book-search-input').setAttribute('aria-expanded', 'false');
  $('book-search-input').removeAttribute('aria-activedescendant');
}
function renderSearch() {
  const input = $('book-search-input'), query = input.value.trim(), list = $('search-results-list');
  const found = query && data ? searchBooks(data, query) : [];
  show('search-clear-btn', input.value.length > 0);
  show('search-feedback', Boolean(query && data && !found.length));
  if (query && !found.length) $('search-feedback').replaceChildren(
    el('strong', '', '아직 이 책에서 시작하는 지도가 없어요.'), el('div', '', '띄어쓰기는 달라도 괜찮아요. 다른 제목이나 저자 이름으로 찾아보세요.'));
  list.replaceChildren(...found.map((b, i) => {
    const e = el('button', 'search-option' + (i === option ? ' is-active' : ''), '', () => openBookPage(b));
    e.id = 'search-opt-' + i;
    e.tabIndex = -1;
    e.setAttribute('role', 'option');
    e.setAttribute('aria-selected', String(i === option));
    e.append(el('span', 'search-option-title', b.title), el('span', 'search-option-author', b.author));
    return e;
  }));
  if (!found.length) { closeResults(); return found; }
  show('search-results-list', true);
  input.setAttribute('aria-expanded', 'true');
  if (option >= 0) {
    input.setAttribute('aria-activedescendant', 'search-opt-' + option);
    list.children[option].scrollIntoView({block: 'nearest'});
  } else input.removeAttribute('aria-activedescendant');
  return found;
}
function searchKey(e) {
  if (e.isComposing || !data) return; // 한글을 조합하는 중의 Enter는 글자 확정이다
  const input = $('book-search-input');
  if (e.key === 'Escape') { option = -1; closeResults(); return; }
  if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
  e.preventDefault();
  if (!input.value.trim()) return;
  const found = searchBooks(data, input.value);
  if (!found.length) { renderSearch(); return; }
  const same = found.filter(b => normalize(b.title) === normalize(input.value));
  const exact = same.length === 1 ? same[0] : null; // 제목을 끝까지 적었으면 다시 고르게 하지 않는다
  if (e.key === 'ArrowDown') { option = (option + 1) % found.length; renderSearch(); }
  else if (e.key === 'ArrowUp') { option = option <= 0 ? found.length - 1 : option - 1; renderSearch(); }
  else if (found[option] || exact || found.length === 1) openBookPage(found[option] ?? exact ?? found[0]);
  else {
    renderSearch();
    const hint = el('div', 'search-dropdown-hint', `여러 권이 검색되었어요(${found.length}권). 아래 목록에서 책을 골라 주세요.`);
    hint.setAttribute('role', 'alert');
    $('search-results-list').prepend(hint);
  }
}

function begin(book, source) {
  if (map && store.bookIds(map).length > 1) {
    confirmNew(`'${book.title}'에서 새 지도를 시작하면 지금 지도의 가지와 고르지 않은 책이 지워집니다. 관심 도서는 그대로 남습니다.`, () => startMap(book, source));
  } else startMap(book, source);
}
function startMap(book, source) {
  const from = source?.isConnected ? source.getBoundingClientRect() : null;
  undo = []; recent = null;
  map = store.start(book);
  persist();
  setScreen('map');
  selected = store.ROOT;
  renderMap();
  clearSearch();
  const heightRatio = narrow.matches ? 0.32 : 0.46;
  center(0, 0, 1, false, heightRatio);
  const ask = () => {
    if (!map || map.nodes[store.ROOT].bookId !== book.id || $('map-view').classList.contains('hidden')) return;
    openPanel(store.ROOT);
    if (!narrow.matches) center(0, 0, 1, true, heightRatio);
  };
  if (still.matches || !from?.width) { ask(); return; }
  // 고른 제목이 지도 한가운데로 날아간다
  const flyer = el('div', 'flying-title', book.title), view = $('map-viewport').getBoundingClientRect();
  const x = from.x + from.width / 2, y = from.y + from.height / 2;
  flyer.style.cssText = `left:${x}px;top:${y}px;transform:translate(-50%,-50%) scale(.95)`;
  document.body.append(flyer);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    flyer.style.transform = `translate(calc(-50% + ${view.x + view.width / 2 - x}px), calc(-50% + ${view.y + view.height * heightRatio - y}px)) scale(1)`;
  }));
  setTimeout(() => { flyer.style.opacity = '0'; setTimeout(() => flyer.remove(), 190); ask(); }, 340);
}
function resume() {
  setScreen('map');
  renderMap();
  fitAll(false);
  if (!Object.keys(map.branches).length) { openPanel(store.ROOT); focusOn(store.ROOT, null, false); }
}

/* --- 지도 그리기 --- */
const STATUS = {read: '선택한 책', unchosen: '고르지 않은 책', new: '새 후보'};
const statusText = id => id === store.ROOT ? '시작 책' : STATUS[store.status(map, id)];

/** 이번 주 값이 있으면 그것을, 목록에서 빠진 책이면 추천받을 때의 값과 그 주를 쓴다. */
function exposureOf(node) {
  const now = books.get(node.bookId)?.exposure;
  const e = now ?? node.exposure, week = now ? data.weekStart : node.week;
  if (!e || e.status === 'pending') return {text: '판단 보류', week, detail: !e || data.isMock ? 'GenRank 자료를 아직 연결하지 않았어요.'
    : e.cause === 'ambiguous_title' ? '같은 제목의 다른 책과 구분하기 어려워요.' : '장르가 맞는 질문의 답변이 부족해요.'};
  if (e.status === 'unobserved') return {week, text: `이번 AI 답변 ${e.responses}개에는 없던 책`,
    detail: `${e.scope}에서 셌어요.${e.elsewhere ? ' 다른 도서 질문의 답변에는 나왔어요.' : ' AI가 아예 추천하지 않는다는 뜻은 아니에요.'}`};
  const rare = e.mentions / e.responses <= 0.1;
  return {week, rare, before: `AI 답변 ${e.responses}개 중 `, strong: `${e.mentions}개에서${rare ? '만' : ''}`, after: ' 언급', detail: `${e.scope}에서 셌어요.`};
}

/** 굵게 시작해 끝으로 갈수록 가늘어지는 가지 */
function ribbon(x1, y1, x2, y2, dir, w1, w2) {
  const left = [], right = [], f = n => n.toFixed(1);
  for (let i = 0; i <= 26; i++) {
    const t = i / 26, p = curve(x1, y1, x2, y2, dir, t), len = Math.hypot(p.dx, p.dy) || 1;
    const half = (w1 + (w2 - w1) * t ** 0.85) / 2, nx = -p.dy / len * half, ny = p.dx / len * half;
    left.push(`${f(p.x + nx)} ${f(p.y + ny)}`); right.unshift(`${f(p.x - nx)} ${f(p.y - ny)}`);
  }
  const tip = f(Math.max(0.8, w2 / 2)), base = f(Math.max(1, w1 / 2));
  return `M ${left.join(' L ')} A ${tip} ${tip} 0 0 0 ${right.join(' L ')} A ${base} ${base} 0 0 0 ${left[0]} Z`;
}
const depth = id => map.nodes[id].parent ? 1 + depth(map.nodes[id].parent) : 0;

/** 추천받을 때의 점수. 점수를 저장하지 않던 때의 지도는 지금 자료에서 찾고, 시작 책에는 점수가 없다. */
function scoreOf(n) {
  if (!n.branch) return null;
  const from = map.nodes[n.parent].bookId, {reasonId} = map.branches[n.branch];
  const score = n.score ?? data.groups.find(g => g.bookId === from && g.reasonId === reasonId)?.candidates.find(c => c.bookId === n.bookId)?.score;
  return score === undefined ? null : points(score);
}

function bookCard(id) {
  const n = map.nodes[id], root = id === store.ROOT, status = store.status(map, id), reasonId = map.branches[n.branch]?.reasonId;
  const e = el('button', `book-node status-${status}${root ? ' is-root' : ''}${selected === id ? ' is-selected' : ''}${recent && n.branch === recent && !still.matches ? ' node-appear' : ''}`, '', () => openBook(id));
  if (!root) { e.style.setProperty('--node-accent', color(reasonId)); e.style.setProperty('--node-soft', soft(reasonId)); }
  const row = el('div', 'node-meta-row'), text = el('span', 'node-status-text', statusText(id));
  if (!root && status === 'read') text.style.color = color(reasonId);
  row.append(text);
  const favorite = store.isLiked(liked, n.bookId);
  if (favorite) row.append(heart(true, 'node-like-mark'));
  const score = scoreOf(n);
  if (score !== null) row.append(el('span', 'node-score', score + '점'));
  e.append(el('div', 'node-title', n.title), el('div', 'node-author', n.author), row);
  e.setAttribute('aria-label', [n.title, n.author, statusText(id), score !== null && `추천 점수 ${score}점`, favorite && '관심 도서', notes[n.bookId] && `감상: ${notes[n.bookId]}`].filter(Boolean).join(', '));
  return e;
}
/** 고른 책 카드 바로 아래에 붙는 한 줄 감상 칸. 쓰는 대로 저장한다. */
function noteBox(id) {
  const n = map.nodes[id], e = el('textarea', 'node-note' + (id === store.ROOT ? ' is-root-note' : ''));
  Object.assign(e, {rows: 1, maxLength: store.NOTE_MAX, value: notes[n.bookId] ?? '', placeholder: '한 줄 감상 남기기', enterKeyHint: 'done', spellcheck: false, title: '이 기기에만 저장돼요'});
  e.setAttribute('aria-label', `${n.title} 한 줄 감상, ${store.NOTE_MAX}자까지`);
  e.style.setProperty('--node-accent', id === store.ROOT ? 'var(--accent)' : color(map.branches[n.branch].reasonId));
  e.addEventListener('input', () => { grow(e); notes = store.setNote(notes, n.bookId, e.value); persist(); });
  e.addEventListener('change', () => {
    e.value = notes[n.bookId] ?? '';
    toast(e.value ? '감상을 저장했어요. 이 기기에만 남아요.' : '감상을 지웠어요.');
    setTimeout(placeMap, 200); // 바로 옮기면 지금 누르고 있는 다른 카드를 놓친다
  });
  // 글을 쓰는 동안에는 지도 단축키가 움직이지 않게 한다.
  e.addEventListener('keydown', k => {
    if (k.key === 'Tab') return;
    k.stopPropagation();
    if (k.key === 'Enter' || k.key === 'Escape') { k.preventDefault(); e.blur(); }
  });
  e.addEventListener('focus', () => { if (narrow.matches || camera.zoom < 0.8) focusOn(id); });
  return e;
}
const grow = e => { e.style.height = 'auto'; e.style.height = e.scrollHeight + 2 + 'px'; };

let cards = new Map(), noteBoxes = new Map();
function renderMap() {
  if (!map) return;
  const layer = $('map-nodes-layer'), focused = document.activeElement?.dataset?.key;
  cards = new Map(); noteBoxes = new Map();
  const visit = id => {
    const card = bookCard(id);
    card.dataset.key = id;
    cards.set(id, card);
    if (map.nodes[id].chosen) noteBoxes.set(id, noteBox(id));
    for (const b of store.branchesOf(map, id)) for (const s of slotsOf(b)) visit(s.id);
  };
  visit(store.ROOT);
  layer.replaceChildren(...[...cards].flatMap(([id, card]) => noteBoxes.has(id) ? [card, noteBoxes.get(id)] : [card]));
  placeMap();
  if (focused) (cards.get(focused) ?? $('map-viewport')).focus({preventScroll: true});
}

/** 카드와 감상 칸을 한 덩어리로 보고 자리를 잡은 뒤 가지를 그린다. */
function placeMap() {
  if (!map || $('map-view').classList.contains('hidden')) return;
  const layer = $('map-nodes-layer'), edges = $('map-edges-svg');
  for (const e of noteBoxes.values()) grow(e);
  const noteSpace = key => noteBoxes.has(key) ? noteBoxes.get(key).offsetHeight + NOTE_GAP : 0;
  placed = layout(map, key => ({w: cards.get(key).offsetWidth, h: cards.get(key).offsetHeight + noteSpace(key)}));
  const put = (e, x, y) => { e.style.left = x + 'px'; e.style.top = y + 'px'; };
  const putBook = (key, x, y) => {
    const card = cards.get(key), space = noteSpace(key);
    put(card, x, y - space / 2);
    if (space) put(noteBoxes.get(key), x, y + (card.offsetHeight - space) / 2 + NOTE_GAP);
  };
  putBook(store.ROOT, 0, 0);
  for (const e of layer.querySelectorAll('.branch-label')) e.remove();
  edges.replaceChildren();

  for (const b of Object.values(placed.branches)) {
    const d = depth(b.parent), grow = recent === b.id && !still.matches ? ' edge-grow' : '', side = b.dir === 'right' || b.dir === 'left';
    const [w1, w2] = [[16, 6], [11.5, 4.8]][d] ?? [8.5, 3.8], sign = b.dir === 'right' || b.dir === 'down' ? 1 : -1;
    const draw = (tag, attrs) => { const e = svg(tag, attrs); e.style.fill = color(b.reasonId); edges.append(e); };
    draw('path', {d: ribbon(b.pX, b.pY, b.jX, b.jY, b.dir, w1, w2), class: 'edge-trunk' + grow});
    draw('circle', {cx: b.jX, cy: b.jY, r: w2 / 2 + 0.6, class: grow});
    for (const s of b.slots) {
      putBook(s.key, s.x, s.y);
      const status = store.status(map, s.id);
      const [from, to] = {unchosen: [Math.max(3.6, w2 * 0.68), 1.5], read: [Math.max(5.8, w2), 2.6], new: [Math.max(4.4, w2 * 0.86), 1.9]}[status];
      draw('path', {d: ribbon(b.jX, b.jY, side ? s.x - sign * s.w / 2 : s.x, side ? s.y : s.y - sign * s.h / 2, b.dir, from, to),
        class: 'edge-twig-taper' + (status === 'unchosen' ? ' is-unchosen' : '') + grow});
    }
    const name = el('div', 'branch-label', branchName(map.branches[b.id]));
    put(name, b.labelX, b.labelY);
    name.style.color = color(b.reasonId); name.style.backgroundColor = soft(b.reasonId);
    layer.append(name);
  }
}

/* --- 보는 위치 --- */
function applyCamera(animate) {
  $('map-world').style.transition = animate && !still.matches ? 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
  $('map-world').style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
  $('zoom-readout').textContent = Math.round(camera.zoom * 100) + '%';
}
function room() {
  const {width, height} = $('map-viewport').getBoundingClientRect(), panel = $('evidence-panel');
  return {w: Math.max(200, width - (!narrow.matches && panel.classList.contains('is-open') ? panel.offsetWidth : 0)), h: height};
}
function center(x, y, zoom, animate, ratio = 0.5) {
  const {w, h} = room();
  Object.assign(camera, {zoom, x: w / 2 - x * zoom, y: h * ratio - y * zoom});
  applyCamera(animate);
}
function fitBounds({minX, maxX, minY, maxY}, animate, min = MIN_ZOOM, pad = narrow.matches ? 24 : 64) {
  const {w, h} = room(), top = narrow.matches ? 74 : 68, bottom = narrow.matches ? 42 : 84, free = Math.max(160, h - top - bottom);
  const zoom = Math.max(min, Math.min(1.08, Math.max(160, w - pad * 2) / (maxX - minX), free / (maxY - minY)));
  Object.assign(camera, {zoom, x: w / 2 - (minX + maxX) / 2 * zoom, y: top + free / 2 - (minY + maxY) / 2 * zoom});
  applyCamera(animate);
}
const fitAll = (animate = true) => placed && fitBounds(placed.bounds, animate, 0.08);
function focusOn(id, branchId, animate = true) {
  const n = placed?.nodes[id], b = placed?.branches[branchId];
  if (!n) return;
  if (!b) { center(n.x, n.y, narrow.matches ? Math.max(0.86, Math.min(1, camera.zoom)) : Math.max(0.92, camera.zoom), animate, narrow.matches ? 0.2 : 0.48); return; }
  // 좁은 화면에서는 글자가 읽히게 새 가지만 크게 본다
  const boxes = narrow.matches ? [...b.slots, {x: b.labelX, y: b.labelY, w: 60, h: 32}] : [n, ...b.slots];
  fitBounds({minX: Math.min(...boxes.map(s => s.x - s.w / 2)), maxX: Math.max(...boxes.map(s => s.x + s.w / 2)),
    minY: Math.min(...boxes.map(s => s.y - s.h / 2)), maxY: Math.max(...boxes.map(s => s.y + s.h / 2))}, animate, 0.45, narrow.matches ? 16 : 80);
}
function zoomAt(x, y, factor) {
  const zoom = Math.max(Math.min(MIN_ZOOM, camera.zoom), Math.min(MAX_ZOOM, camera.zoom * factor)), ratio = zoom / camera.zoom;
  Object.assign(camera, {zoom, x: x - (x - camera.x) * ratio, y: y - (y - camera.y) * ratio});
  applyCamera(false);
}
const zoomCenter = factor => { const {w, h} = room(); zoomAt(w / 2, h / 2, factor); };

/* --- 책 패널: 고르기 전에는 이유와 근거를, 고른 뒤에는 좋았던 점을 먼저 보여 준다 --- */
function openBook(id) {
  recent = null;
  openPanel(id);
  focusOn(id);
}
function reveal(bookId) {
  const n = store.findBook(map, bookId);
  setScreen('map');
  openBook(n.id);
}
const answer = (n, reasonId) => recommend(data, {bookId: n.bookId, reasonId, mapBookIds: store.bookIds(map), history: store.choices(map)});

function reasonSection(id) {
  const n = map.nodes[id], section = el('section', 'panel-reason-section'), used = store.branchesOf(map, id).map(b => b.reasonId);
  const all = getReasons(data, n.bookId), options = all.filter(r => !used.includes(r.id)).map(r => [r, answer(n, r.id)]).filter(([, a]) => a.items.length);
  section.append(el('h3', 'panel-reason-title', used.length ? '다른 점도 좋았나요?' : '이 책의 어떤 점이 좋았나요?'));
  if (!options.length) {
    section.append(el('div', 'reason-empty', all.length ? '이 책에서 펼칠 수 있는 가지를 모두 펼쳤어요. 다른 책에서 이어 가 보세요.' : '이번 자료에는 이 책에서 이어지는 책이 없어요. 다른 책에서 이어 가 보세요.'));
    return section;
  }
  const list = el('div', 'reason-list');
  const seen = store.usedThemes(map);
  for (const [r, result] of options) {
    const focus = pickFocus(data, n.bookId, r.id, seen), name = joinWords(focus) || r.label;
    const e = el('button', 'reason-choice-btn', '', () => expand(id, result, focus)), left = el('span', 'reason-choice-left'), text = el('span', 'reason-choice-text', name);
    if (focus.length) text.append(el('small', '', r.label));
    e.style.setProperty('--reason-color', color(r.id));
    left.append(el('span', 'reason-line-sample'), text);
    e.append(left, el('span', 'reason-choice-count', result.items.length + '권'));
    e.setAttribute('aria-label', `${name}, 후보 ${result.items.length}권`);
    list.append(e);
  }
  section.append(list);
  return section;
}
function whySection(n) {
  const section = el('section'), line = el('div', 'panel-why-reason'), swatch = el('span', 'panel-why-swatch'), {reasonId} = map.branches[n.branch];
  line.style.color = swatch.style.backgroundColor = color(reasonId);
  line.append(swatch, el('span', '', `'${branchName(map.branches[n.branch])}' 가지로 이어진 이유`));
  section.append(line, el('p', 'panel-why', n.why));
  const score = scoreOf(n);
  if (score !== null) section.append(el('p', 'panel-score', `추천 점수 ${score}점 (100점 만점)`));
  return section;
}
function link(text, href, outside = true) {
  const a = el('a', 'genrank-link', text);
  a.href = href;
  if (outside) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  return a;
}
function evidenceSection(n) {
  const box = el('section', 'genrank-box'), e = exposureOf(n), stat = el('div', 'genrank-stat' + (e.rare ? ' is-rare' : ''), e.text), row = el('div', 'genrank-source-row');
  if (e.strong) stat.replaceChildren(e.before, el('strong', '', e.strong), e.after);
  row.append(el('span', '', '출처 GenRank.com' + (e.week ? `, ${e.week} 주` : '')), link('원본 보기 ↗', data.genrankUrl));
  box.append(el('div', 'panel-section-label', 'AI 답변 속 언급'), stat, el('p', 'genrank-detail', e.detail), row);
  return box;
}
function aboutSection(n) {
  const b = books.get(n.bookId), section = el('section');
  if (!b) { section.append(el('p', 'panel-intro', '이번 자료에서 빠진 책이라 추천받을 때의 정보만 보여 드려요.')); return section; }
  if (b.intro) section.append(el('h3', 'panel-section-label', '책 소개'), el('p', 'panel-intro', b.intro));
  if (b.sourceUrl) section.append(link(`${b.source}에서 보기 ↗`, b.sourceUrl));
  return section;
}

function openPanel(id) {
  const n = map.nodes[id], root = id === store.ROOT, panel = $('evidence-panel'), inside = panel.contains(document.activeElement);
  selected = id;
  renderMap();
  $('evidence-status').textContent = statusText(id);
  $('evidence-status').style.color = !root && n.chosen ? color(map.branches[n.branch].reasonId) : 'var(--ink-muted)';
  $('evidence-title').textContent = n.title;
  $('evidence-author').textContent = n.author;
  $('evidence-body').replaceChildren(...[n.chosen && reasonSection(id), aboutSection(n), !root && whySection(n), evidenceSection(n)].filter(Boolean));
  $('evidence-body').scrollTop = 0;

  const row = el('div', 'panel-action-row'), on = store.isLiked(liked, n.bookId);
  if (!n.chosen) row.append(el('button', 'btn-primary', '이 책 고르기', () => { recent = null; update(store.choose(map, id)); openPanel(id); }));
  const like = el('button', 'like-btn', '', () => {
    liked = store.toggleLike(liked, n);
    persist();
    toast(on ? '관심 도서에서 뺐어요.' : '관심 도서에 담았어요.');
    openPanel(id);
    $('evidence-footer').querySelector('.like-btn').focus();
  });
  if (n.chosen) like.style.flex = '1';
  like.setAttribute('aria-pressed', String(on));
  like.append(heart(on), el('span', '', '관심 도서'));
  row.append(like);
  if (!root && n.chosen) {
    const cancel = el('button', 'btn-secondary', '선택 취소', () => { recent = null; update(store.unchoose(map, id)); openPanel(id); toast('선택을 취소했어요.'); });
    cancel.style.flex = '0 0 auto';
    row.append(cancel);
  }
  $('evidence-footer').replaceChildren(row);

  const opening = !panel.classList.contains('is-open');
  panel.classList.add('is-open');
  panel.setAttribute('aria-hidden', 'false');
  $('sheet-backdrop').classList.toggle('is-open', narrow.matches);
  if (opening || inside) $('evidence-title').focus({preventScroll: true});
}
function closePanel() {
  const id = selected, panel = $('evidence-panel'), inside = panel.contains(document.activeElement);
  selected = null;
  panel.classList.remove('is-open');
  panel.setAttribute('aria-hidden', 'true');
  $('sheet-backdrop').classList.remove('is-open');
  if ($('map-view').classList.contains('hidden')) return;
  renderMap();
  if (inside) ($('map-nodes-layer').querySelector(`[data-key="${id}"]`) ?? $('map-viewport')).focus({preventScroll: true});
}
function expand(id, result, focus) {
  update(store.addBranch(map, id, result, focus));
  recent = store.latestBranch(map).id;
  if (narrow.matches) closePanel(); else openPanel(id);
  focusOn(id, recent);
  const shown = recent;
  setTimeout(() => { if (recent === shown) recent = null; }, 460);
}

/* --- 내 책장, 안내, 새 지도 확인 --- */
let returnTo = null;
function openLibrary() {
  if (!data) return;
  closePanel();
  returnTo = document.activeElement;
  renderLibrary();
  $('library-drawer').classList.add('is-open');
  $('library-drawer').setAttribute('aria-hidden', 'false');
  $('sheet-backdrop').classList.add('is-open');
  $('library-close-btn').focus();
}
function closeLibrary() {
  $('library-drawer').classList.remove('is-open');
  $('library-drawer').setAttribute('aria-hidden', 'true');
  $('sheet-backdrop').classList.remove('is-open');
  returnTo?.focus?.({preventScroll: true});
}
function renderLibrary() {
  const chosen = map ? Object.values(map.nodes).filter(n => n.chosen) : [], list = tab === 'read' ? chosen : liked;
  $('tab-read').textContent = `선택한 책 ${chosen.length}`;
  $('tab-liked').textContent = `관심 도서 ${liked.length}`;
  for (const t of ['read', 'liked']) $('tab-' + t).setAttribute('aria-selected', String(t === tab));
  $('library-list').replaceChildren(...list.map(b => {
    const onMap = store.findBook(map, b.bookId), book = books.get(b.bookId);
    const e = el('button', 'library-item', '', () => { closeLibrary(); if (onMap) reveal(b.bookId); else if (book) begin(book); });
    const main = el('div', 'library-item-main');
    main.append(el('div', 'library-item-title', b.title), el('div', 'library-item-sub', b.author));
    if (notes[b.bookId]) main.append(el('div', 'library-item-note', notes[b.bookId]));
    e.append(main, el('span', 'library-item-action', onMap ? '지도에서 보기' : book ? '새 지도 시작' : '이번 자료에 없음'));
    e.disabled = !onMap && !book;
    return e;
  }));
  if (!list.length) $('library-list').append(el('div', 'drawer-empty', tab === 'read' ? '아직 선택한 책이 없어요. 시작 화면에서 재밌게 읽은 책을 골라 보세요.' : '아직 관심 도서가 없어요. 지도에서 책을 누르고 관심 도서를 눌러 보세요.'));
}
function openModal(id, focusId) { returnTo = document.activeElement; show(id, true); $(focusId).focus(); }
function closeModal(id) { show(id, false); returnTo?.focus?.({preventScroll: true}); }
let confirmed = null;
function confirmNew(text, then) {
  $('confirm-modal-desc').textContent = text;
  confirmed = then;
  openModal('confirm-modal', 'confirm-cancel-btn');
}

/* --- 조작 --- */
function bindCanvas() {
  const v = $('map-viewport'), points = new Map();
  let moved = 0, gap = 0;
  const local = (x, y) => { const r = v.getBoundingClientRect(); return [x - r.left, y - r.top]; };
  v.addEventListener('pointerdown', e => {
    if (!points.size) moved = 0;
    if (e.target === document.activeElement && e.target.matches('.node-note')) return; // 쓰던 글을 끌어서 고를 수 있게
    points.set(e.pointerId, e); gap = 0;
  });
  v.addEventListener('pointermove', e => {
    const before = points.get(e.pointerId);
    if (!before) return;
    points.set(e.pointerId, e);
    const [a, b] = [...points.values()];
    if (b) {
      const d = Math.max(10, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
      if (gap) zoomAt(...local((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2), d / gap);
      gap = d; moved = 99;
    } else {
      const dx = e.clientX - before.clientX, dy = e.clientY - before.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      camera.x += dx; camera.y += dy;
    }
    if (moved < 6) return;
    // 책 위에서 끌어도 지도가 움직인다. 끌기로 확인된 뒤에만 포인터를 잡아 두어 누르기를 방해하지 않는다.
    if (!v.hasPointerCapture(e.pointerId)) v.setPointerCapture(e.pointerId);
    v.classList.add('is-panning');
    applyCamera(false);
  });
  for (const type of ['pointerup', 'pointercancel']) v.addEventListener(type, e => { points.delete(e.pointerId); gap = 0; if (!points.size) v.classList.remove('is-panning'); });
  v.addEventListener('click', e => {
    if (moved >= 6 && e.detail) { e.stopPropagation(); e.preventDefault(); } else if (!e.target.closest('button, .node-note') && selected) closePanel();
  }, true);
  v.addEventListener('wheel', e => { e.preventDefault(); zoomAt(...local(e.clientX, e.clientY), Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) / 400)); }, {passive: false});
  v.addEventListener('keydown', e => {
    const step = {ArrowLeft: [64, 0], ArrowRight: [-64, 0], ArrowUp: [0, 64], ArrowDown: [0, -64]}[e.key];
    if (step) { camera.x += step[0]; camera.y += step[1]; applyCamera(false); }
    else if (e.key === '+' || e.key === '=') zoomCenter(1.18);
    else if (e.key === '-') zoomCenter(0.85);
    else if (e.key === '0') fitAll();
    else return;
    e.preventDefault();
  });
  // 탭 키로 화면 밖의 책에 닿으면 그 책이 보이게 움직인다.
  v.addEventListener('focusin', e => {
    v.scrollTo(0, 0);
    if (e.target.matches('.book-node:focus-visible') && !selected) focusOn(e.target.dataset.key);
  });
}
function bind() {
  const on = (id, fn) => $(id).addEventListener('click', fn);
  $('book-search-input').addEventListener('input', () => { option = -1; renderSearch(); });
  $('book-search-input').addEventListener('keydown', searchKey);
  on('search-clear-btn', () => { clearSearch(); $('book-search-input').focus(); });
  on('brand-home-btn', () => { if (data) setScreen('start'); });
  on('retry-load-btn', boot);
  on('resume-map-btn', resume);
  on('open-library-btn', openLibrary);
  on('library-close-btn', closeLibrary);
  for (const t of ['read', 'liked']) on('tab-' + t, () => { tab = t; renderLibrary(); });
  on('open-info-btn', () => openModal('info-modal', 'info-close-btn'));
  for (const id of ['info-close-btn', 'info-ok-btn']) on(id, () => closeModal('info-modal'));
  on('new-map-btn', () => confirmNew('지금 지도의 가지와 고르지 않은 책이 지워집니다. 관심 도서는 그대로 남습니다.', () => {
    map = null; undo = []; recent = null;
    persist(); clearSearch(); setScreen('start'); $('book-search-input').focus();
  }));
  on('confirm-cancel-btn', () => closeModal('confirm-modal'));
  on('confirm-ok-btn', () => { closeModal('confirm-modal'); confirmed(); });
  for (const id of ['info-modal', 'confirm-modal']) on(id, e => { if (e.target === $(id)) closeModal(id); });
  on('evidence-close-btn', closePanel);
  on('sheet-backdrop', () => $('library-drawer').classList.contains('is-open') ? closeLibrary() : closePanel());
  on('undo-btn', performUndo);
  on('zoom-in-btn', () => zoomCenter(1.2));
  on('zoom-out-btn', () => zoomCenter(0.83));
  on('fit-all-btn', () => fitAll());
  document.addEventListener('click', e => { if (!e.target.closest('.search-box-wrap')) closeResults(); });
  document.addEventListener('keydown', e => {
    // 열린 창 안에서만 탭이 돈다
    const modal = ['confirm-modal', 'info-modal'].map($).find(m => !m.classList.contains('hidden')) ?? ($('library-drawer').classList.contains('is-open') ? $('library-drawer') : null);
    if (e.key === 'Tab' && modal) {
      const items = [...modal.querySelectorAll('button:not(:disabled), a')], edge = e.shiftKey ? items[0] : items.at(-1);
      if (document.activeElement === edge || !modal.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? items.at(-1) : items[0]).focus(); }
    }
    if (e.key !== 'Escape') return;
    if (modal === $('library-drawer')) closeLibrary(); else if (modal) closeModal(modal.id); else if (selected) closePanel();
  });
  addEventListener('resize', () => { if (document.activeElement?.matches('.node-note')) return; // 휴대폰 자판이 올라온 것
    if (map && !$('map-view').classList.contains('hidden')) selected ? focusOn(selected, null, false) : fitAll(false); });
  bindCanvas();
}

async function boot() {
  const slow = setTimeout(() => setScreen('loading'), 400);
  try { data = await loadCatalog(); } catch { setScreen('error'); return; } finally { clearTimeout(slow); }
  books = new Map(data.books.map(b => [b.id, b]));
  // 샘플 자료일 때만 안내 문구를 넣는다. 첫 HTML에 적어 두면 실제 자료가 없는 것처럼 읽힐 수 있다.
  if (data.isMock) $('header-sample-note').textContent = 'GenRank 자료 연결 전';
  try { ({map, liked, notes} = store.load(localStorage)); } catch { /* 저장소를 막아 둔 브라우저 */ }
  $('info-data-note').textContent = data.isMock ? '아직 GenRank 자료를 연결하지 않았어요.' : `${data.weekStart} 주 자료예요.`;
  if (map || liked.length || Object.keys(notes).length) persist();
  setScreen('start');
  const book = books.get(new URLSearchParams(location.search).get('book'));
  if (book) { history.replaceState(null, '', location.pathname); begin(book); }
  else if ($('book-search-input').value) renderSearch();
}
bind();
rotateExamples();
boot();
