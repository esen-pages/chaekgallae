import {getReasons, loadCatalog, recommend, searchBooks} from './adapter.mjs';
import {layout} from './layout.mjs';
import * as store from './store.mjs';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)');
const COLORS = 6;
const COLLAPSE_AFTER = 18; // 지도에 놓인 것이 이보다 많으면 지난 회차의 고르지 않은 책을 접는다.
let data, state = store.empty(), past = null, books = new Map(), focus = null, open = new Set();
const view = {x: 0, y: 0, k: 1};

function el(parent, tag, props = {}, text = '') {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v);
  e.textContent = text;
  parent?.append(e);
  return e;
}
const button = (parent, text, onclick, cls = '') => el(parent, 'button', {type: 'button', class: cls, onclick}, text);
const localStore = () => { try { return localStorage; } catch { return null; } };
const reasonLabel = id => data.reasons.find(r => r.id === id)?.label ?? '';

function commit(next) {
  if (next === state) return;
  past = state;
  state = next;
  const ok = store.save(localStore() ?? {setItem() { throw 0; }}, state);
  $('map-status').textContent = ok ? '' : '이 브라우저에서는 지도가 저장되지 않아요. 창을 닫으면 사라집니다.';
  draw();
}

/* 시작 화면 */
function showHome() {
  document.body.dataset.screen = 'home';
  $('home').hidden = false; $('map').hidden = true;
  $('resume').hidden = !state.nodes.length;
  $('query').value = ''; showResults(''); $('query').focus();
}
function showResults(query) {
  const found = query.trim() ? searchBooks(data, query).slice(0, 7) : [];
  $('results').replaceChildren();
  for (const [i, b] of found.entries()) {
    const li = el($('results'), 'li', {role: 'option', id: 'opt-' + i, 'aria-selected': 'false', onclick: () => begin(b.id)});
    el(li, 'b', {}, b.title); el(li, 'span', {}, b.author);
  }
  $('results').hidden = !found.length;
  $('query').setAttribute('aria-expanded', String(found.length > 0));
  $('query').removeAttribute('aria-activedescendant');
  $('home-status').textContent = query.trim() && !found.length ? '아직 이 책에서 시작하는 지도가 없어요. 아래 책으로 시작해 보세요.' : '';
  return found;
}
function moveOption(step) {
  const items = [...$('results').children];
  if (!items.length) return;
  const now = items.findIndex(i => i.getAttribute('aria-selected') === 'true');
  const next = (now + step + items.length + (now < 0 && step < 0 ? 1 : 0)) % items.length;
  items.forEach((i, n) => i.setAttribute('aria-selected', String(n === next)));
  $('query').setAttribute('aria-activedescendant', items[next].id);
}
function begin(bookId) {
  if (state.nodes.length > 1 && !confirmRestart(() => begin(bookId))) return;
  const from = $('query').getBoundingClientRect();
  open = new Set(); focus = 'b-' + bookId;
  state = store.empty();
  showMap();
  commit(store.start(bookId));
  past = null; $('undo').disabled = true;
  fit(false);
  ask(bookId);
  const first = $('canvas').querySelector('.book');
  if (!still.matches && first?.animate) {
    const to = first.getBoundingClientRect();
    first.animate([{translate: `${(from.x + from.width / 2 - to.x - to.width / 2) / view.k}px ${(from.y - to.y) / view.k}px`, scale: '1.4'}, {translate: '0 0', scale: '1'}], {duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)'});
  }
}
// 창을 막는 confirm 대신 화면 안에서 확인받는다.
let allowed = false;
function confirmRestart(then) {
  if (allowed) { allowed = false; return true; }
  const box = $('home').hidden ? openPanel('새 지도를 시작할까요?') : $('home-status');
  if (box === $('home-status')) box.textContent = '';
  el(box, 'p', {}, '새로 시작하면 지금 지도는 지워져요.');
  const row = el(box, 'div', {class: 'actions'});
  button(row, '지우고 새로 시작', () => { allowed = true; then(); allowed = false; }, 'primary');
  button(row, '지금 지도 유지', () => { $('home').hidden ? closePanel() : showMap(); });
  row.firstChild.focus();
  return false;
}

/* 지도 */
function showMap() {
  document.body.dataset.screen = 'map';
  $('home').hidden = true; $('map').hidden = false;
  $('home-status').textContent = '';
  draw();
}
function visibleTree() {
  const root = store.tree(state);
  let count = 0;
  const walk = n => { count++; n.children.forEach(walk); };
  if (root) walk(root);
  const latest = state.rounds.at(-1)?.id;
  const fold = n => {
    n.children.forEach(fold);
    if (n.type !== 'reason') return;
    const skipped = n.children.filter(c => c.status === 'skipped');
    if (skipped.length < 2 || open.has(n.id) || n.id === latest && count <= COLLAPSE_AFTER || count <= COLLAPSE_AFTER) return;
    n.children = n.children.filter(c => c.status !== 'skipped');
    n.children.push({type: 'more', id: 'more-' + n.id, roundId: n.id, count: skipped.length, children: []});
  };
  if (root) fold(root);
  return root;
}
const STATUS = {read: '읽은 책', planned: '읽을 책', candidate: '새 후보', skipped: '고르지 않은 책'};
function makeNode(n) {
  if (n.type === 'reason') return el(null, 'span', {class: 'reason'}, reasonLabel(n.reasonId));
  if (n.type === 'more') return button(null, `고르지 않은 책 ${n.count}권`, () => { open.add(n.roundId); draw(); }, 'more');
  const b = books.get(n.bookId);
  const e = button(null, '', () => select(n), 'book ' + n.status);
  el(e, 'b', {}, b?.title ?? '정보를 찾지 못한 책');
  if (n.status !== 'candidate') el(e, 'small', {}, STATUS[n.status]);
  e.setAttribute('aria-label', `${b?.title ?? ''}, ${STATUS[n.status]}`);
  return e;
}
let current = {nodes: [], box: null}, known = new Set();
function draw() {
  const canvas = $('canvas'), root = visibleTree(), made = new Map();
  const active = document.activeElement?.dataset?.id;
  canvas.querySelectorAll('.node').forEach(e => e.remove());
  const make = n => {
    const e = makeNode(n);
    e.classList.add('node'); e.dataset.id = n.id;
    canvas.append(e); made.set(n, e); n.children.forEach(make);
  };
  if (root) make(root);
  current = layout(root, n => ({w: made.get(n).offsetWidth, h: made.get(n).offsetHeight}));
  const svg = $('links');
  svg.replaceChildren();
  const byId = new Map();
  for (const p of current.nodes) {
    const e = made.get(p.node);
    byId.set(p.node.id, p);
    e.style.left = p.x + 'px'; e.style.top = p.y + 'px';
    e.dataset.branch = p.branch < 0 ? 'root' : p.branch % COLORS;
    e.classList.toggle('focus', p.node.id === focus);
    if (known.size && !known.has(p.node.id)) e.classList.add('new');
  }
  known = new Set(byId.keys());
  for (const {from, to, branch} of current.links) {
    const s = to.side, x1 = from.x + s * from.w / 2, x2 = to.x - s * to.w / 2, mid = (x1 + x2) / 2;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M${x1} ${from.y}C${mid} ${from.y} ${mid} ${to.y} ${x2} ${to.y}`);
    path.setAttribute('class', to.node.type === 'reason' ? 'limb' : 'twig ' + (to.node.status ?? 'skipped'));
    path.dataset.branch = branch % COLORS;
    svg.append(path);
  }
  $('undo').disabled = !past;
  if (active) canvas.querySelector(`[data-id="${CSS.escape(active)}"]`)?.focus({preventScroll: true});
}
function apply(animate = true) {
  $('canvas').style.transition = animate && !still.matches ? 'transform .35s ease' : 'none';
  $('canvas').style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`;
}
/** 아래쪽 패널이 지도를 가리지 않는 영역 */
function room() {
  const v = $('view').getBoundingClientRect(), p = $('panel');
  if (p.hidden) return {w: v.width, h: v.height};
  const r = p.getBoundingClientRect();
  return r.width > v.width * .7 ? {w: v.width, h: Math.max(160, r.top - v.top)} : {w: Math.max(200, r.left - v.left), h: v.height};
}
function show(boxes, animate, max) {
  if (!boxes.length) return;
  const {w, h} = room(), pad = 28;
  const x0 = Math.min(...boxes.map(b => b.x - b.w / 2)), x1 = Math.max(...boxes.map(b => b.x + b.w / 2));
  const y0 = Math.min(...boxes.map(b => b.y - b.h / 2)), y1 = Math.max(...boxes.map(b => b.y + b.h / 2));
  view.k = Math.max(.1, Math.min(max, (w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0)));
  view.x = w / 2 - view.k * (x0 + x1) / 2; view.y = h / 2 - view.k * (y0 + y1) / 2;
  apply(animate);
}
const fit = (animate = true) => show(current.nodes, animate, 1.15);
/** 책 하나와 거기서 뻗은 가지에 맞춘다. 좁은 화면에서는 새 가지만 크게 본다. */
function near(id, animate = true) {
  const p = current.nodes.find(n => n.node.id === id);
  if (!p) return fit(animate);
  const ids = new Set([id]);
  const add = n => n.children.forEach(c => { ids.add(c.id); if (c.type === 'reason') add(c); });
  if ($('view').clientWidth > 700) add(p.node); else if (p.node.type === 'reason') add(p.node);
  show(current.nodes.filter(n => ids.has(n.node.id)), animate, 1.1);
}
function zoom(factor, cx, cy) {
  const r = room(), k = Math.max(.1, Math.min(2.2, view.k * factor));
  cx ??= r.w / 2; cy ??= r.h / 2;
  view.x = cx - (cx - view.x) * k / view.k; view.y = cy - (cy - view.y) * k / view.k; view.k = k;
}

/* 패널 */
function openPanel(title) {
  const p = $('panel');
  p.replaceChildren(); p.hidden = false; p.scrollTop = 0;
  const head = el(p, 'div', {class: 'panel-head'});
  el(head, 'h2', {}, title);
  button(head, '닫기', closePanel, 'text');
  return p;
}
function closePanel() { $('panel').hidden = true; focus = null; draw(); fit(); $('view').focus({preventScroll: true}); }

function select(n) {
  focus = n.id; draw();
  if (n.status === 'read') ask(n.bookId);
  else if (n.status === 'planned') planned(n.bookId);
  else candidate(n.roundId, n.bookId);
  near(n.id);
}
function meta(p, bookId) {
  const b = books.get(bookId);
  if (b?.author) el(p, 'p', {class: 'author'}, b.author);
}
function ask(bookId) {
  const title = books.get(bookId)?.title ?? '';
  const used = new Set(state.rounds.filter(r => r.bookId === bookId).map(r => r.reasonId));
  const p = openPanel(used.size ? `『${title}』, 다른 점도 좋았나요?` : `『${title}』의 어떤 점이 좋았나요?`);
  const chips = el(p, 'div', {class: 'chips'});
  const rest = getReasons(data, bookId).filter(r => !used.has(r.id));
  for (const r of rest) button(chips, r.label, () => grow(bookId, r.id));
  if (!rest.length) el(p, 'p', {}, '이 책에서 고를 수 있는 이유를 모두 이어 봤어요. 다른 책에서 이어 가 보세요.');
  bookLinks(p, bookId);
}
function grow(bookId, reasonId) {
  let result;
  try {
    result = recommend(data, {bookId, reasonId, mapBookIds: state.nodes.map(n => n.bookId), history: store.history(state)});
  } catch {
    el(openPanel('다시 골라 주세요'), 'p', {}, '이 책과 이유로 이어진 정보를 찾지 못했어요. 다른 이유를 골라 보세요.');
    return;
  }
  if (!result.items.length) {
    const p = openPanel('이어질 책이 없어요');
    el(p, 'p', {}, result.emptyReason === 'all_on_map' ? '이 이유로 이어지는 책은 이미 지도에 모두 있어요.' : '이 이유에 맞는 책을 아직 찾지 못했어요.');
    button(p, '다른 이유 고르기', () => ask(bookId), 'primary');
    return;
  }
  commit(store.addRound(state, result));
  const id = state.rounds.at(-1).id;
  focus = null; draw();
  const p = openPanel(`‘${reasonLabel(reasonId)}’에서 이어진 책`);
  el(p, 'p', {}, '마음이 가는 책을 눌러 이유를 확인해 보세요. 고르지 않은 책도 지도에 남아 나중에 다시 고를 수 있어요.');
  const list = el(p, 'ul', {class: 'list on-map'}); // 휴대폰에서는 지도에 이미 크게 보여서 숨긴다
  for (const i of result.items) button(el(list, 'li'), i.book.title, () => select({id: id + '-' + i.bookId, status: 'candidate', roundId: id, bookId: i.bookId}));
  near(id);
}
function exposure(p, e, result) {
  const box = el(p, 'div', {class: 'exposure ' + e.status});
  const rate = e.mentions / e.responses;
  el(box, 'strong', {}, e.status === 'measured' ? `AI 답변 ${e.responses}개 중 ${e.mentions}개${rate <= .1 ? '에서만' : '에서'} 언급`
    : e.status === 'unobserved' ? `이번 표본에서 미관측 (AI 답변 ${e.responses}개)` : 'AI 언급은 판단 보류');
  if (e.status === 'pending') el(box, 'span', {}, e.cause === 'ambiguous_title' ? '같은 제목의 다른 책과 구분하기 어려워요.' : data.isMock ? 'GenRank 자료를 아직 연결하지 않았어요.' : '장르가 맞는 질문의 답변이 부족해요.');
  if (e.responses) el(box, 'span', {}, e.scope);
  const src = el(box, 'span', {});
  el(src, 'a', {href: result.genrankUrl, target: '_blank', rel: 'noopener'}, '출처 GenRank.com');
  if (result.weekStart) src.append(`, ${result.weekStart} 주`);
}
function bookLinks(p, bookId) {
  const b = books.get(bookId);
  if (!b) return;
  const line = el(p, 'p', {class: 'links'});
  if (!data.isMock) el(line, 'a', {href: './' + b.pagePath}, '책 페이지');
  if (b.sourceUrl) el(line, 'a', {href: b.sourceUrl, target: '_blank', rel: 'noopener'}, b.source + '에서 보기');
}
const itemOf = (roundId, bookId) => state.rounds.find(r => r.id === roundId)?.result.items.find(i => i.bookId === bookId);
function heart(row, roundId, bookId, redraw) {
  const on = state.favorites.some(f => f.bookId === bookId);
  const b = button(row, on ? '관심 도서에서 빼기' : '관심 도서', () => { commit(store.toggleFavorite(state, roundId, bookId)); redraw(); }, 'heart');
  b.setAttribute('aria-pressed', String(on));
}
function candidate(roundId, bookId) {
  const round = state.rounds.find(r => r.id === roundId), item = itemOf(roundId, bookId);
  const p = openPanel(item.book.title);
  meta(p, bookId);
  el(p, 'p', {}, item.why);
  exposure(p, item.exposure, round.result);
  const row = el(p, 'div', {class: 'actions'});
  button(row, '읽을 책으로 담기', () => {
    commit(store.choose(state, roundId, bookId));
    focus = 'b-' + bookId; draw(); planned(bookId); near(focus);
  }, 'primary');
  heart(row, roundId, bookId, () => candidate(roundId, bookId));
  bookLinks(p, bookId);
}
function planned(bookId) {
  const edge = state.edges.find(e => e.to === bookId), round = state.rounds.find(r => r.id === edge.roundId), item = itemOf(edge.roundId, bookId);
  const p = openPanel(books.get(bookId)?.title ?? '');
  meta(p, bookId);
  el(p, 'p', {}, item.why);
  exposure(p, item.exposure, round.result);
  const row = el(p, 'div', {class: 'actions'});
  button(row, '다 읽었어요', () => { commit(store.markRead(state, bookId)); ask(bookId); near('b-' + bookId); }, 'primary');
  heart(row, edge.roundId, bookId, () => planned(bookId));
  bookLinks(p, bookId);
}
function lists() {
  const p = openPanel('내 책');
  const section = (title, rows, none) => {
    el(p, 'h3', {}, title);
    if (!rows.length) return el(p, 'p', {}, none);
    const ul = el(p, 'ul', {class: 'list'});
    for (const [bookId, go] of rows) button(el(ul, 'li'), books.get(bookId)?.title ?? '정보를 찾지 못한 책', go);
  };
  const by = status => state.nodes.filter(n => n.status === status).map(n => [n.bookId, () => select({id: 'b-' + n.bookId, ...n})]);
  section('관심 도서', state.favorites.map(f => [f.bookId, () => {
    const n = state.nodes.find(x => x.bookId === f.bookId);
    open.add(f.roundId);
    select(n ? {id: 'b-' + n.bookId, ...n} : {id: f.roundId + '-' + f.bookId, status: 'candidate', ...f});
  }]), '아직 없어요. 후보 책에서 관심 도서를 눌러 보세요.');
  section('읽을 책', by('planned'), '아직 담은 책이 없어요.');
  section('읽은 책', by('read'), '');
  fit();
}

/* 조작 */
function bind() {
  $('query').oninput = e => showResults(e.target.value);
  $('query').onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); moveOption(e.key === 'ArrowDown' ? 1 : -1); }
    if (e.key === 'Escape') showResults('');
  };
  $('search').onsubmit = e => {
    e.preventDefault();
    if (e.isComposing) return;
    const picked = $('results').querySelector('[aria-selected=true]');
    if (picked) return picked.click();
    const found = showResults($('query').value);
    if (found.length === 1) begin(found[0].id);
    else if (found.length) $('home-status').textContent = '책을 하나 골라 주세요.';
  };
  for (const b of searchBooks(data, '')) button($('examples'), b.title, () => begin(b.id));
  $('resume').onclick = () => { showMap(); fit(false); };
  $('home-link').onclick = showHome;
  $('undo').onclick = () => { state = past; past = null; focus = null; store.save(localStore() ?? {setItem() { throw 0; }}, state); $('panel').hidden = true; draw(); fit(); };
  $('fit').onclick = () => fit();
  $('lists').onclick = lists;
  $('restart').onclick = () => { if (confirmRestart(() => $('restart').onclick())) { state = store.empty(); past = null; store.save(localStore() ?? {setItem() { throw 0; }}, state); $('panel').hidden = true; showHome(); } };
  $('zoom-in').onclick = () => { zoom(1.25); apply(); };
  $('zoom-out').onclick = () => { zoom(.8); apply(); };

  const v = $('view'), touches = new Map();
  let moved = 0, gap = 0;
  v.onpointerdown = e => { touches.set(e.pointerId, e); moved = 0; gap = 0; };
  v.onpointermove = e => {
    const before = touches.get(e.pointerId);
    if (!before) return;
    touches.set(e.pointerId, e);
    const [a, b] = [...touches.values()], r = v.getBoundingClientRect();
    if (b) {
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (gap) zoom(d / gap, (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top);
      gap = d; moved = 99;
    } else {
      view.x += e.clientX - before.clientX; view.y += e.clientY - before.clientY;
      moved += Math.abs(e.clientX - before.clientX) + Math.abs(e.clientY - before.clientY);
    }
    if (moved > 6) { if (!v.hasPointerCapture(e.pointerId)) v.setPointerCapture(e.pointerId); apply(false); }
  };
  v.onpointerup = v.onpointercancel = e => { touches.delete(e.pointerId); gap = 0; };
  v.addEventListener('click', e => { if (moved > 6) { e.stopPropagation(); e.preventDefault(); } }, true);
  v.addEventListener('wheel', e => {
    e.preventDefault();
    const r = v.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY / 200), e.clientX - r.left, e.clientY - r.top);
    else { view.x -= e.deltaX; view.y -= e.deltaY; }
    apply(false);
  }, {passive: false});
  v.onkeydown = e => {
    const step = {ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60]}[e.key];
    if (step) { view.x += step[0]; view.y += step[1]; }
    else if (e.key === '+' || e.key === '=') zoom(1.25);
    else if (e.key === '-') zoom(.8);
    else return;
    e.preventDefault(); apply();
  };
  // 탭 키로 화면 밖의 책에 닿으면 그 책이 보이게 움직인다.
  v.addEventListener('focusin', e => { v.scrollTo(0, 0); if (e.target.matches('.node:focus-visible')) near(e.target.dataset.id); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('panel').hidden && !$('map').hidden) closePanel(); });
  addEventListener('resize', () => { if (!$('map').hidden) fit(false); });
}

async function boot() {
  $('home-status').textContent = '';
  const slow = setTimeout(() => { $('home-status').textContent = '책 정보를 불러오고 있어요.'; }, 1000);
  try { data = await loadCatalog(); } catch {
    clearTimeout(slow);
    $('home-status').textContent = '책 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요. ';
    button($('home-status'), '다시 시도', boot);
    return;
  }
  clearTimeout(slow);
  $('home-status').textContent = '';
  books = new Map(data.books.map(b => [b.id, b]));
  // 이번 주 자료에서 빠진 책도 지도에 남도록, 저장된 회차에 있는 책 정보를 함께 쓴다.
  state = store.load(localStore() ?? {getItem: () => null});
  for (const r of state.rounds) for (const i of r.result.items) if (!books.has(i.bookId)) books.set(i.bookId, i.book);
  $('mock').hidden = !data.isMock;
  $('genrank').href = data.genrankUrl;
  $('week').textContent = data.weekStart ? `${data.weekStart} 주` : '';
  bind();
  const wanted = new URLSearchParams(location.search).get('book');
  if (wanted && books.has(wanted)) { history.replaceState(null, '', location.pathname); if (state.nodes.length) { showMap(); fit(false); } begin(wanted); return; }
  showHome();
}
boot();
