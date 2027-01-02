// 화면을 잇는 곳. 지도 상태는 store.mjs, 책 자리는 spots.mjs, 그리기는 mapview.mjs, 패널은 panel.mjs, 취향 화면은 profile.mjs가 맡는다.
import {loadCatalog, normalize, pickFocus, searchBooks} from './adapter.mjs';
import {$, el} from './dom.mjs';
import {createMap, freeTones, visibleOf} from './mapview.mjs';
import {howBody, tasteBody} from './how.mjs';
import {answer, bookPanel, overviewPanel, scoreOf} from './panel.mjs';
import {loadPlaces, regionsIn} from './places.mjs';
import {profilePage, shelfPage} from './profile.mjs';
import {arrange} from './spots.mjs';
import * as store from './store.mjs';
import {profileOf} from './taste.mjs';

const MAX_UNDO = 30, SCREENS = ['start', 'map', 'taste', 'loading', 'error'];
const DEFAULT_PLACE = {lat: 37.585, lng: 126.98, km: 3, name: '종로구'}; // 위치를 고르기 전의 기본값
const still = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 768px)');

let data, books = new Map(), {map, liked, place} = store.empty();
let tables = {moods: null, regions: null, cafes: null, music: null}, tablesReady;
let undo = [], selected = null, view = null, screen = 'start', back = 'start', tab = 'profile';
let startBook = null, option = -1, sheetOpen = false, panelOpen = true, saveWarned = false;

let toastTimer, toastStays = false;
/** 잠깐 보이는 알림. 화면을 바꾸면 닫히고, stays면 화면이 바뀌어도 남는다. */
function toast(text, stays = false) {
  $('toast').textContent = text;
  $('toast').classList.add('is-visible');
  toastStays = stays;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 2800);
}
function hideToast() { $('toast').classList.remove('is-visible'); toastStays = false; }

/* --- 저장과 되돌리기 --- */
function persist() {
  let ok = false;
  try { ok = store.save(localStorage, {map, liked, place}); } catch { /* 저장소를 막아 둔 브라우저 */ }
  if (!ok && !saveWarned) { saveWarned = true; toast('이 브라우저에서는 저장되지 않아요. 창을 닫으면 지도가 사라져요.', true); }
  $('shelf-count').textContent = liked.length || '';
  $('undo-btn').disabled = !undo.length;
}
/** 지도를 바꾼다. 카페, 음악, 책 자리를 채우고, 바꾸기 전의 지도는 되돌리기에 남긴다. */
function change(next, chosenId = null) {
  undo = [...undo, {map, selected}].slice(-MAX_UNDO);
  map = arrange(next, place, {books, ...tables}, chosenId);
  persist();
}
function performUndo() {
  const last = undo.pop();
  if (!last) return;
  const moved = ['lat', 'lng', 'km'].some(k => last.map.place[k] !== place[k]);
  map = last.map; place = {...map.place};
  selected = map.nodes[last.selected] ? last.selected : null;
  persist(); syncPlace();
  view?.setPlace(place);
  render();
  if (moved) view?.fit(); else view?.reveal();
  toast('이전 단계로 되돌렸어요.');
}

/* --- 화면 바꾸기 --- */
function setScreen(name) {
  if (name === 'taste') back = screen === 'map' ? 'map' : 'start';
  if (name !== screen && !toastStays) hideToast();
  screen = name;
  for (const s of SCREENS) $(s + '-view').hidden = s !== name;
  if (name !== 'start') return;
  $('resume').hidden = !map;
  if (!map) return;
  const p = data && profileOf(data, store.choices(map));
  $('resume-caption').textContent = `저장된 지도: ${map.nodes[store.ROOT].title}, 고른 책 ${store.chosenOf(map).length}권${p?.ready ? `. ${p.name}` : ''}`
    + (store.needsPlace(map) ? '. 위에서 고른 위치와 범위로 열려요.' : '');
}

/* --- 첫 화면의 추천 예시: 4초마다 다음 예시로 바꾼다 --- */
function rotateExamples() {
  const box = $('start-examples'), items = [...box.querySelectorAll('.ticker-slide')], mouse = matchMedia('(hover: hover)');
  const STEP = 500, STAY = 4000;
  let now = 0, waited = 0;
  const showExample = next => {
    for (const e of items) e.classList.remove('is-exiting'); // 먼저 사라진 예시를 다시 위로 올려 둔다
    items[now].classList.replace('is-current', 'is-exiting');
    items[now].inert = true; // 사라지는 중에도 눌리지 않게 바로 막는다
    now = next; waited = 0;
    items[now].classList.add('is-current');
    items[now].inert = false;
  };
  box.addEventListener('click', e => {
    const a = e.target.closest('a[data-book]'), book = a && books.get(a.dataset.book);
    if (!book || e.metaKey || e.ctrlKey || e.shiftKey) return; // 자료를 받기 전이나 새 창으로 열 때는 책 페이지로 간다
    e.preventDefault();
    begin(book, a.dataset.reason);
  });
  // 마우스를 올렸거나, 키보드로 링크를 골랐거나, 책을 고르는 중이거나, 다른 화면이나 탭을 볼 때는 멈춘다.
  const paused = () => still.matches || document.hidden || screen !== 'start' || $('book-search').value || (mouse.matches && box.matches(':hover')) || box.querySelector('a:focus-visible');
  if (items.length < 2) return;
  setInterval(() => {
    if (paused()) { waited = 0; return; }
    waited += STEP;
    if (waited >= STAY) showExample((now + 1) % items.length);
  }, STEP);
  still.addEventListener('change', () => { if (still.matches && now) showExample(0); });
}

/* --- 책 검색. 책을 고르면 '지도 열기'가 나온다 --- */
function setStartBook(book) {
  startBook = book;
  $('open-map-btn').hidden = !book;
  if (!book) return;
  $('book-search').value = book.title;
  $('open-map-btn').textContent = `『${book.title}』에서 지도 열기`;
  option = -1;
  closeResults();
  $('search-clear').hidden = false;
}
function clearSearch() { $('book-search').value = ''; option = -1; setStartBook(null); renderSearch(); }
function closeResults() {
  $('book-results').hidden = true;
  $('book-search').setAttribute('aria-expanded', 'false');
  $('book-search').removeAttribute('aria-activedescendant');
}
function renderSearch(hint = '') {
  const input = $('book-search'), query = input.value.trim(), list = $('book-results'), found = query && data ? searchBooks(data, query) : [];
  $('search-clear').hidden = !input.value;
  if (!query || !data) { closeResults(); return found; }
  list.replaceChildren(...found.length ? found.map((b, i) => el('button', {id: 'book-opt-' + i, class: 'ac-item' + (i === option ? ' is-active' : ''), role: 'option', tabindex: '-1', 'aria-selected': String(i === option),
    onclick: () => { setStartBook(b); $('open-map-btn').focus(); }}, el('span', {class: 'ac-item-title'}, b.title), el('span', {class: 'ac-item-author'}, b.author)))
    : [el('div', {class: 'ac-empty', role: 'status'}, el('strong', {}, '아직 이 책에서 시작하는 지도가 없어요.'), el('p', {class: 'ac-empty-msg'}, '띄어쓰기는 달라도 괜찮아요. 다른 제목이나 저자 이름으로 찾아보세요.'))]);
  if (hint) list.prepend(el('div', {class: 'ac-empty', role: 'alert'}, hint));
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  if (option >= 0) { input.setAttribute('aria-activedescendant', 'book-opt-' + option); list.querySelector('.is-active').scrollIntoView({block: 'nearest'}); }
  else input.removeAttribute('aria-activedescendant');
  return found;
}
function searchKey(e) {
  if (e.isComposing || !data) return; // 한글을 조합하는 중의 Enter는 글자 확정이다
  if (e.key === 'Escape') { option = -1; closeResults(); return; }
  if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key) || !$('book-search').value.trim()) return;
  e.preventDefault();
  if (e.key === 'Enter' && startBook) { begin(startBook); return; }
  const found = searchBooks(data, $('book-search').value), same = found.filter(b => normalize(b.title) === normalize($('book-search').value));
  if (e.key === 'ArrowDown') option = (option + 1) % (found.length || 1);
  else if (e.key === 'ArrowUp') option = option <= 0 ? found.length - 1 : option - 1;
  else {
    const exact = found[option] ?? (same.length === 1 ? same[0] : found.length === 1 ? found[0] : null); // 제목을 끝까지 적었으면 다시 고르게 하지 않는다
    if (exact) { setStartBook(exact); $('open-map-btn').focus(); return; }
  }
  renderSearch(e.key === 'Enter' && found.length ? `여러 권이 검색되었어요(${found.length}권). 아래에서 책을 골라 주세요.` : '');
}

/* --- 위치와 범위. 첫 화면(start)과 지도 위 창(map)이 같은 값을 쓴다 --- */
const PLACES = ['start', 'map'];
function syncPlace() {
  for (const p of PLACES) {
    const select = $(p + '-place'), value = `${place.lat},${place.lng}`, known = [...select.options].some(o => o.value === value);
    select.value = known ? value : '';
    $(p + '-km').value = place.km;
  }
  syncKm(place.km);
}
function syncKm(km) {
  const ratio = (km - 0.5) / 19.5, text = km.toFixed(1) + 'km';
  for (const p of PLACES) {
    const input = $(p + '-km'), box = input.closest('.radius-slider-stack');
    box.style.setProperty('--range-ratio', ratio);
    box.querySelector('.radius-thumb-value').textContent = text;
    input.setAttribute('aria-valuetext', text);
    if (input.valueAsNumber !== km) input.value = km;
  }
  $('place-text').textContent = `${place.name || '현재 위치'}, ${text}`;
  const area = tables.regions && regionsIn(tables.regions, place, km), names = area?.regions.map(r => r.name) ?? [];
  const words = !area ? '' : area.nearest ? `범위 안에 카페 자료가 있는 지역이 없어, 가장 가까운 ${names[0]}에서 카페를 골라요.`
    : `이 범위에 걸친 지역: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` 외 ${names.length - 4}곳` : ''}`;
  for (const p of PLACES) $(p + '-area').textContent = words;
}
/** 위치나 범위를 정한다. 지도를 보고 있으면 지도에도 바로 반영한다. */
function setPlace(next) {
  place = store.cleanPlace({...place, ...next});
  syncPlace();
  if (screen !== 'map') { persist(); return; }
  const before = map.place;
  if (['lat', 'lng', 'km'].every(k => before[k] === place[k])) return;
  change(map);
  view?.setPlace(place);
  render();
  view?.fit();
}
function notice(text) { for (const p of PLACES) { $(p + '-notice').hidden = !text; $(p + '-notice').textContent = text; } }
function locate() {
  const fail = () => { syncPlace(); notice('현재 위치를 확인하지 못했어요. 목록에서 지역을 골라 주세요.'); };
  if (!navigator.geolocation) { fail(); return; }
  notice('현재 위치를 확인하고 있어요.');
  navigator.geolocation.getCurrentPosition(({coords}) => { notice(''); setPlace({lat: coords.latitude, lng: coords.longitude, name: '현재 위치'}); }, fail, {timeout: 8000, maximumAge: 60000});
}
function bindPlace() {
  $('map-place').replaceChildren(...[...$('start-place').children].map(c => c.cloneNode(true)));
  for (const p of PLACES) {
    const select = $(p + '-place'), km = $(p + '-km');
    select.addEventListener('change', () => {
      if (!select.value) { locate(); return; }
      const o = select.selectedOptions[0], [lat, lng] = select.value.split(',').map(Number);
      notice('');
      setPlace({lat, lng, name: o.text.length === 2 ? `${o.parentElement.label} ${o.text}` : o.text}); // '서구', '중구'는 여러 도시에 있다
    });
    km.addEventListener('input', () => { syncKm(km.valueAsNumber); if (screen === 'map') view?.setPlace({...place, km: km.valueAsNumber}); });
    km.addEventListener('change', () => setPlace({km: km.valueAsNumber}));
  }
}
function togglePopover(open) {
  $('place-popover').hidden = !open;
  $('place-btn').setAttribute('aria-expanded', String(open));
  if (open) { hideToast(); $('map-place').focus(); }
}

/* --- 지도 시작하기, 이어 보기 --- */
function begin(book, reasonId = null) {
  if (!map || store.bookIds(map).length < 2) { startMap(book, reasonId); return; }
  $('confirm-text').textContent = `『${book.title}』에서 새 지도를 시작하면 지금 지도의 책과 가지가 지워져요. 관심 도서는 그대로 남아요.`;
  $('confirm').returnValue = '';
  $('confirm').onclose = () => { if ($('confirm').returnValue === 'yes') startMap(book, reasonId); };
  $('confirm').showModal();
}
async function startMap(book, reasonId) {
  await tablesReady;
  map = arrange(store.start(book), place, {books, ...tables});
  undo = []; selected = store.ROOT; sheetOpen = !reasonId; panelOpen = true;
  persist();
  clearSearch();
  if (reasonId) { const n = map.nodes[store.ROOT]; expand(n.id, reasonId, pickFocus(data, n.bookId, reasonId), freeTones(map, 1)[0], false); undo = []; persist(); }
  await openMap();
}
async function resume() {
  await tablesReady;
  const old = store.needsPlace(map);
  map = arrange(map, place, {books, ...tables}); // 첫 화면에서 위치나 범위를 바꿨으면 함께 반영한다
  undo = []; selected = null; sheetOpen = false; panelOpen = true;
  persist();
  await openMap();
  if (old) toast('예전 지도를 새 지도로 옮겼어요. 책과 가지는 그대로예요.');
}
async function openMap() {
  setScreen('map');
  syncPlace(); // 지도 위 창의 값도 맞춘다
  if (!view) {
    try {
      view = await createMap($('map'), {onPick: pick, onClear: () => { if (!$('place-popover').hidden) togglePopover(false); else if (selected) closePanel(); }, onTilesFail: failed => { $('map-fallback').hidden = !failed; }});
    } catch { $('map-fallback').hidden = false; $('map-fallback').textContent = '지도를 불러오지 못했어요. 책은 패널의 목록에서 계속 고를 수 있어요.'; }
  }
  view?.setPlace(place);
  view?.resize();
  render();
  view?.fit(false);
}

/* --- 그리기 --- */
const act = {
  select, expand, fold, choose, unchoose, close: () => selected ? closePanel() : narrow.matches ? setSheet(false) : setPanel(false), taste: () => openTaste('profile'), showMap: () => { if (narrow.matches) setSheet(false); else view?.fit(); },
  like(n) { liked = store.toggleLike(liked, n); persist(); render(); $('like-btn')?.focus(); toast(store.isLiked(liked, n.bookId) ? '관심 도서에 담았어요.' : '관심 도서에서 뺐어요.'); },
  unlike(b) { liked = store.toggleLike(liked, b); persist(); renderTaste(); },
  how() { $('how-body').replaceChildren(...tasteBody(context())); $('how').showModal(); $('how-body').scrollTop = 0; },
  async reveal(id) { selected = id; sheetOpen = false; panelOpen = true; if (back === 'map') { setScreen('map'); view?.resize(); render(); view?.reveal(); } else { await resume(); select(id, false); } },
  startWith(book) { setScreen('start'); setStartBook(book); $('open-map-btn').focus(); },
};
const context = () => ({data, books, map, tables, liked, act});
function render() {
  const books = view?.draw(map, selected, n => scoreOf(context(), n)) ?? visibleOf(map, selected).books;
  const {title, sub, body, footer} = selected ? bookPanel(context(), selected) : overviewPanel(context());
  const top = $('panel-body').dataset.id === String(selected) ? $('panel-body').scrollTop : 0;
  $('panel-body').replaceChildren(...body);
  $('panel-body').dataset.id = selected;
  $('panel-body').scrollTop = top; // 같은 책이면 읽던 자리를 지킨다
  $('panel-footer').replaceChildren(...footer);
  $('panel-footer').hidden = !footer.length;
  $('peek-title').textContent = title; $('peek-sub').textContent = sub;
  syncPanel();
  return books;
}
/** PC에서는 옆 패널을 접고 펴고, 휴대폰에서는 아래 시트를 올리고 내린다. 접힌 내용은 키보드로도 닿지 않게 한다. */
function syncPanel() {
  const shown = narrow.matches ? sheetOpen : panelOpen;
  $('panel').classList.toggle('sheet-open', sheetOpen);
  $('panel').classList.toggle('is-collapsed', !panelOpen);
  $('panel-reopen').hidden = panelOpen;
  $('panel-body').inert = $('panel-footer').inert = !shown;
  $('sheet-bar').setAttribute('aria-expanded', String(sheetOpen));
  $('sheet-label').textContent = sheetOpen ? '지도 보기' : '자세히';
}
function setSheet(open) { sheetOpen = open; syncPanel(); }
function setPanel(open) { panelOpen = open; syncPanel(); setTimeout(() => view?.resize(), 240); (open ? $('panel-title') : $('panel-reopen')).focus({preventScroll: true}); }

/** 책을 누르면 이어진 책과 후보를 보이고 패널을 연다. 책이 선택되는 것은 아니다. */
function select(id, open = true) {
  const wasClosed = !panelOpen;
  selected = id; panelOpen = true;
  if (open) sheetOpen = true;
  render();
  if (wasClosed) view?.resize();
  view?.reveal();
  if (open) $('panel-title').focus({preventScroll: true});
}
/** 지도에서 책을 누를 때. 열어 둔 후보를 다시 누르면 선택을 풀고 출발한 책으로 돌아간다. 다른 후보는 지도에 그대로 둔다. */
function pick(id) {
  const n = map.nodes[id];
  if (id !== selected || n.chosen || !(narrow.matches ? sheetOpen : panelOpen)) { select(id); return; }
  sheetOpen = false;
  select(n.parent, false);
  view?.pin(id)?.focus({preventScroll: true});
}
function closePanel() {
  const id = selected, inside = $('panel').contains(document.activeElement);
  selected = null; sheetOpen = false;
  render();
  view?.reveal();
  if (inside) (view?.pin(id) ?? $('sheet-bar')).focus({preventScroll: true});
}
function expand(id, reasonId, focus, tone, draw = true) {
  const result = answer(data, map, map.nodes[id], reasonId);
  if (!result.items.length) { toast('이 이유로 이어지는 책이 지도에 모두 있어요.'); return; }
  change(store.addBranch(map, id, result, focus, tone));
  selected = id; sheetOpen = false; // 휴대폰에서는 새 후보가 보이게 패널을 내린다
  if (!draw) return;
  render();
  view?.reveal();
  toast(`후보 ${result.items.length}권을 지도에 놓았어요.`);
  (narrow.matches ? view?.pin(store.latestBranch(map).children[0]) ?? $('sheet-bar') : $('panel-title')).focus({preventScroll: true});
}
/** 펼친 이유 카드를 다시 누르면 그 후보들을 지도에서 뺀다. 되돌리기로 다시 펼칠 수 있다. */
function fold(branchId) {
  change(store.removeBranch(map, branchId));
  render();
  view?.reveal();
  $('panel-title').focus({preventScroll: true});
  toast('후보를 접었어요.');
}
function choose(id) {
  change(store.choose(map, id), id);
  render();
  view?.reveal();
  $('panel-body').scrollTop = 0;
  $('panel-title').focus({preventScroll: true});
  const left = 3 - store.chosenOf(map).length;
  toast(left > 0 ? `지도에 남겼어요. ${left}권 더 고르면 성향이 보여요.` : '지도에 남겼어요. 이 책에서 또 이어 가 보세요.');
}
function unchoose(id) {
  change(store.unchoose(map, id));
  render();
  view?.reveal();
  $('panel-title').focus({preventScroll: true});
  toast('선택을 취소했어요.');
}

/* --- 내 취향 --- */
function renderTaste() {
  for (const t of ['profile', 'shelf']) { $('tab-' + t).classList.toggle('is-active', t === tab); $('tab-' + t).setAttribute('aria-selected', String(t === tab)); }
  $('tab-shelf').textContent = `관심 도서 ${liked.length}`;
  $('taste-body').replaceChildren(...(tab === 'profile' ? profilePage : shelfPage)(context()));
}
/** 추천 원리 전체 화면. 지도 위에 덮어 열므로 닫으면 보던 지도가 그대로 있다. */
function openMethod() { $('method-body').replaceChildren(...howBody(context(), JSON.parse($('score-example').textContent))); $('method').showModal(); $('method-scroll').scrollTop = 0; }
function openTaste(next) { if (!data) return; tab = next; setScreen('taste'); renderTaste(); $('taste-scroll').focus(); }
function closeTaste() {
  setScreen(back);
  if (back === 'map') { view?.resize(); render(); view?.reveal(); $('taste-btn').focus(); } else $('shelf-btn').focus();
}

function bind() {
  const on = (id, fn) => $(id).addEventListener('click', fn);
  $('book-search').addEventListener('input', () => { option = -1; setStartBook(null); renderSearch(); });
  $('book-search').addEventListener('keydown', searchKey);
  on('search-clear', () => { clearSearch(); $('book-search').focus(); });
  on('open-map-btn', () => { if (startBook) begin(startBook); });
  on('resume-btn', resume);
  on('shelf-btn', () => openTaste('shelf'));
  on('guide-btn', () => $('guide').showModal());
  for (const d of ['guide', 'how']) on(d, e => { if (e.target === $(d)) $(d).close(); }); // 창 바깥을 누르면 닫는다
  on('home-btn', () => setScreen('start'));
  on('new-btn', () => { setScreen('start'); clearSearch(); $('book-search').focus(); });
  on('place-btn', () => togglePopover($('place-popover').hidden));
  on('place-close', () => { togglePopover(false); $('place-btn').focus(); });
  on('undo-btn', performUndo);
  on('taste-btn', () => openTaste('profile'));
  on('how-btn', openMethod);
  on('taste-close', closeTaste);
  for (const t of ['profile', 'shelf']) on('tab-' + t, () => { tab = t; renderTaste(); });
  on('fit-btn', () => view?.fitRange());
  on('sheet-bar', () => setSheet(!sheetOpen));
  on('panel-reopen', () => setPanel(true));
  on('retry-btn', boot);
  document.addEventListener('click', e => { if (!e.target.closest('.prompt-wrap')) closeResults(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (screen === 'taste') closeTaste();
    else if (screen === 'map') { if (!$('place-popover').hidden) { togglePopover(false); $('place-btn').focus(); } else if (selected) closePanel(); }
  });
  let wait;
  addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { if (screen !== 'map') return; syncPanel(); view?.resize(); view?.fit(false); }, 150); });
  bindPlace();
}

async function boot() {
  const slow = setTimeout(() => setScreen('loading'), 1500); // 첫 화면이 이미 보이므로, 많이 늦을 때만 바꾼다
  try { data = await loadCatalog(); } catch { setScreen('error'); return; } finally { clearTimeout(slow); }
  books = new Map(data.books.map(b => [b.id, b]));
  const week = data.weekStart ? `, ${data.weekStart} 주` : '';
  $('map-week').textContent = week;
  $('guide-week').textContent = data.weekStart ? ` ${data.weekStart} 주 자료예요.` : '';
  setScreen('start');
  const book = books.get(new URLSearchParams(location.search).get('book'));
  if (book) { history.replaceState(null, '', location.pathname); setStartBook(book); }
  else if ($('book-search').value) renderSearch();
}

try { ({map, liked, place} = store.load(localStorage)); } catch { /* 저장소를 막아 둔 브라우저 */ }
place = map?.place ?? place ?? DEFAULT_PLACE;
bind();
syncPlace();
if (map || liked.length) $('shelf-count').textContent = liked.length || '';
tablesReady = loadPlaces().then(t => { tables = t; syncKm($('start-km').valueAsNumber); });
rotateExamples();
boot();
