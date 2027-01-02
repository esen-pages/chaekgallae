// 실제 지도 위에 범위 원, 책 핀, 가지를 그린다. 지도 배경은 OpenStreetMap, 지도 도구는 저장소에 둔 Leaflet이다.
import {el} from './dom.mjs';
import {points} from './adapter.mjs';
import {joinWords} from './words.mjs';
import {ROOT, branchesOf, chosenOf} from './store.mjs';
import {route, spread, toMap, toSpot} from './spots.mjs';

// 가지 색. 첫 색은 출발 책이 쓰고, 가지마다 남은 색을 차례로 쓴다.
const TONES = ['#2c5e4f', '#9e2a3b', '#3b5b7e', '#a05a1c', '#6d4c7d', '#2b727a', '#a84a32', '#5a682c', '#534f82', '#8f5465', '#4a6443', '#7a6042'];
const toneOf = (map, b) => b.tone ?? 1 + Object.keys(map.branches).indexOf(b.id) % (TONES.length - 1); // 색을 저장하지 않던 때의 지도
export const branchColor = (map, b) => TONES[toneOf(map, b)];
export const bookColor = (map, n) => n.branch ? branchColor(map, map.branches[n.branch]) : TONES[0];
/** 아직 안 쓴 색 번호를 count개 준다. 다 썼으면 오래된 색부터 다시 쓴다. */
export function freeTones(map, count) {
  const all = TONES.slice(1).map((_, i) => i + 1), used = Object.values(map.branches).map(b => toneOf(map, b)), turn = used.length % all.length;
  const free = all.filter(t => !used.includes(t)), again = [...all.slice(turn), ...all.slice(0, turn)].filter(t => !free.includes(t));
  return [...free, ...again].slice(0, count);
}
export const toneColor = t => TONES[t];

/**
 * 지금 보일 책과 선. 아무것도 누르지 않으면 고른 책만, 책을 누르면 그 책과 앞뒤로 이어진 책을 보인다.
 * 후보를 누르면 견주어 볼 수 있게 같은 이유로 나온 다른 후보도 남긴다.
 */
export function visibleOf(map, selected) {
  const {nodes} = map, n = nodes[selected];
  if (!n) {
    const books = chosenOf(map), up = b => { let p = nodes[b.parent]; while (p && !p.chosen) p = nodes[p.parent]; return p; };
    return {books, links: books.filter(up).map(b => ({from: up(b), to: b}))};
  }
  const ids = new Set([n.id, n.parent, ...branchesOf(map, n.id).flatMap(b => b.children), ...n.chosen ? [] : map.branches[n.branch].children]);
  const books = Object.values(nodes).filter(b => ids.has(b.id));
  return {books, links: books.filter(b => b.parent && ids.has(b.parent)).map(b => ({from: nodes[b.parent], to: b}))};
}

let loading;
/** 지도를 처음 열 때만 Leaflet을 받는다. */
function loadLeaflet() {
  return loading ??= new Promise((done, fail) => {
    const base = new URL('./vendor/leaflet/', import.meta.url).href;
    document.head.prepend(el('link', {rel: 'stylesheet', href: base + 'leaflet.css'})); // 우리 모양이 나중에 적용되게 앞에 둔다
    document.head.append(el('script', {src: base + 'leaflet.js', onload: () => done(window.L), onerror: () => { loading = null; fail(new Error('LEAFLET')); }}));
  });
}

export async function createMap(box, {onPick, onClear, onTilesFail}) {
  const L = await loadLeaflet();
  const view = L.map(box, {zoomControl: false, zoomSnap: 0.1, zoomDelta: 0.7, minZoom: 8, maxZoom: 18, attributionControl: false});
  L.control.zoom({position: 'topright', zoomInTitle: '확대', zoomOutTitle: '축소'}).addTo(view);
  L.control.attribution({position: 'bottomright', prefix: false}).addTo(view);
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'}).addTo(view);
  let got = false;
  tiles.on('tileload', () => { got = true; onTilesFail(false); });
  tiles.on('tileerror', () => { if (!got) onTilesFail(true); });
  const layer = L.layerGroup().addTo(view);
  let circle = null, place = null;
  view.on('click', onClear);

  let shown = []; // 지금 지도에 보이는 책
  const safe = side => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-' + side)) || 0;
  const narrow = () => matchMedia('(max-width: 768px)').matches;
  /** 범위 전체를 보일 때의 여백. 왼쪽 위와 오른쪽 아래다. 휴대폰에서는 범례와 아래 패널을 피한다. */
  const pad = () => narrow() ? [L.point(6 + safe('l'), 44), L.point(6 + safe('r'), 92 + safe('b'))] : [L.point(28 + safe('l'), 28), L.point(28, 28 + safe('b'))];
  /** 책 카드를 놓을 자리의 여백. 범례와 확대 버튼에도 가리지 않게 더 넓게 비운다. */
  const cardPad = () => [L.point(8 + safe('l'), 72), L.point(60 + (narrow() ? safe('r') : 0), (narrow() ? 116 : 64) + safe('b'))];

  // 지도가 움직이는 동안 Leaflet은 새 배율을 무시하거나 먼저 시작한 움직임으로 덮어쓴다. 그사이 온 맞추기는 모아 두었다가 멈춘 뒤에 한 번 한다.
  const MOVE = 400; // 맞추는 움직임(0.25초)이 확실히 끝나는 시간
  let moving = 0, zooming = false, again = null;
  const settle = () => { if (again && !moving && !zooming) { const next = again; again = null; next(false); } };
  view.on('zoomanim', () => { zooming = true; });
  view.on('zoomend', () => { zooming = false; settle(); });
  /** 배율과 가운데를 정하는 함수(aim)대로 지도를 옮긴다. 움직이는 중이면 멈춘 뒤에 그때 상태로 다시 정한다. */
  function move(aim, animate) {
    if (!circle) return;
    if (moving || zooming) { if (aim !== peek || !again) again = () => move(aim, false); return; } // 기다리는 맞추기를 '필요할 때만 맞추기'로 덮어쓰지 않는다
    const to = aim(), smooth = animate && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!to) return;
    if (smooth) moving = setTimeout(() => { moving = 0; settle(); }, MOVE);
    view.setView(to.center, to.zoom, {animate: smooth});
  }
  /** area 여백을 뺀 자리의 가운데에 point가 오게 하는 지도 중심 */
  const centerOn = (point, zoom, [start, end]) => view.unproject(view.project(point, zoom).add(end.subtract(start).divideBy(2)), zoom);

  function rangeAim() {
    const bounds = circle.getBounds(), area = pad(), zoom = view.getBoundsZoom(bounds, false, area[0].add(area[1]));
    return {zoom, center: centerOn(bounds.getCenter(), zoom, area)};
  }
  const GAP_X = 20, GAP_Y = 34; // 카드 사이에 둘 틈. 위아래 틈에는 이유 이름표가 들어간다
  let pins = new Map(), ways = [], tags = new Map(); // 지금 그린 핀, 선, 이유 이름표
  let nudged = new Map(); // 화면이 좁아 카드가 붙을 때 살짝 옮겨 그린 자리. 저장된 자리는 바꾸지 않는다
  let current = null; // 지금 누른 책
  const spot = n => nudged.get(n.id) ?? n.at;
  /** 지금 그린 카드의 크기와 원래 자리(배율 0 기준) */
  const cards = () => shown.map(n => { const e = pins.get(n.id).node; return {n, w: e.offsetWidth, h: e.offsetHeight, at: view.project([n.at.lat, n.at.lng], 0)}; });
  /** 두 카드의 중심이 떨어져야 하는 거리. 이어진 두 책이 옆으로 놓이면 그 사이에 이름표가 들어갈 만큼 더 벌린다. */
  function gapOf(a, b) {
    const branch = a.n.parent === b.n.id ? a.n.branch : b.n.parent === a.n.id ? b.n.branch : null, tag = tags.get(branch);
    return {x: (a.w + b.w) / 2 + (tag ? tag.node.offsetWidth + 12 : GAP_X), y: (a.h + b.h) / 2 + (current ? GAP_Y : 8)};
  }
  /** 카드가 모두 틈을 두고 떨어지는 가장 작은 배율 */
  function apartZoom(list) {
    let scale = 0;
    list.forEach((a, i) => list.slice(i + 1).forEach(b => {
      const gap = gapOf(a, b);
      scale = Math.max(scale, Math.min(gap.x / Math.abs(a.at.x - b.at.x), gap.y / Math.abs(a.at.y - b.at.y)));
    }));
    return scale ? Math.log2(scale) : -Infinity;
  }
  /** 범위 전체가 보이는 배율에서 카드가 붙으면 보이는 책들 쪽으로 확대한다. 모두 보이는 데까지만 확대하고, 그래도 붙는 카드는 살짝 벌려 놓는다. */
  function cardAim() {
    const range = rangeAim(), list = cards(), area = cardPad(), wide = apartZoom(list);
    nudged = new Map();
    if (wide <= range.zoom) { arrangePins(range.zoom); return range; }
    const size = view.getSize().subtract(area[0]).subtract(area[1]);
    const span = z => { const s = 2 ** z, x = list.flatMap(c => [c.at.x * s - c.w / 2, c.at.x * s + c.w / 2]), y = list.flatMap(c => [c.at.y * s - c.h / 2, c.at.y * s + c.h / 2]); return L.bounds([Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]); };
    const holds = z => { const b = span(z).getSize(); return b.x <= size.x && b.y <= size.y; };
    let zoom = Math.min(view.getMaxZoom(), Math.ceil(wide * 10) / 10);
    while (zoom > range.zoom && !holds(zoom)) zoom -= 0.1;
    zoom = Math.max(range.zoom, Math.round(zoom * 10) / 10);
    const middle = span(zoom).getCenter(), corner = middle.subtract(size.divideBy(2));
    if (zoom < wide || !holds(zoom)) {
      const old = list.map(c => c.at.multiplyBy(2 ** zoom).subtract(corner));
      spread(list.map((c, i) => ({x: old[i].x, y: old[i].y, w: c.w, h: c.h})), size, (a, b) => gapOf(list[a], list[b])).forEach((p, i) => {
        if (Math.hypot(p.x - old[i].x, p.y - old[i].y) > 1) nudged.set(list[i].n.id, view.unproject(corner.add([p.x, p.y]), zoom));
      });
    }
    arrangePins(zoom, L.bounds(corner, corner.add(size)));
    return {zoom, center: centerOn(view.unproject(middle, zoom), zoom, area)};
  }
  /** 핀, 선, 이름표를 정한 자리에 놓는다. 이름표는 zoom 배율에서 카드와 다른 이름표에 가장 덜 가리는 선 위에 두고, area(그 배율의 좌표)를 주면 그 밖으로 나가지 않게 한다. */
  function arrangePins(zoom, area = null) {
    for (const [id, pin] of pins) pin.mark.setLatLng(spot(shown.find(n => n.id === id)));
    const at = n => toSpot(place, spot(n)), spots = new Map();
    for (const {from, to, lines} of ways) {
      const way = route(at(from), at(to), shown.filter(o => o !== from && o !== to).map(at)).map(p => { const q = toMap(place, p); return L.latLng(q.lat, q.lng); });
      for (const line of lines) line.setLatLngs(way);
      if (!spots.has(to.branch)) spots.set(to.branch, []);
      const px = way.map(p => view.project(p, zoom));
      px.slice(1).forEach((b, i) => { for (const k of [0, 0.25, 0.5, 0.75]) spots.get(to.branch).push(px[i].multiplyBy(1 - k).add(b.multiplyBy(k))); });
    }
    const taken = shown.map(n => { const e = pins.get(n.id).node, p = view.project(spot(n), zoom); return {x: p.x, y: p.y, w: e.offsetWidth, h: e.offsetHeight}; });
    for (const [id, tag] of tags) {
      const w = tag.node.offsetWidth, h = tag.node.offsetHeight, room = p => Math.min(12, ...taken.map(o => Math.max(Math.abs(p.x - o.x) - (w + o.w) / 2, Math.abs(p.y - o.y) - (h + o.h) / 2)), ...area ? [p.x - w / 2 - area.min.x, area.max.x - p.x - w / 2, p.y - h / 2 - area.min.y, area.max.y - p.y - h / 2] : []);
      const best = spots.get(id).reduce((a, p) => { const r = room(p); return !a || r > a.r ? {p, r} : a; }, null).p;
      tag.mark.setLatLng(view.unproject(best, zoom));
      taken.push({x: best.x, y: best.y, w, h});
    }
  }
  /** '범위 전체 보기' 버튼 */
  const fitRange = () => move(rangeAim, true);
  const fit = (animate = true) => move(cardAim, animate);
  /** 보여야 할 책이 가려지거나 카드가 붙어 있을 때만 다시 맞춘다. 이미 잘 보이면 지도를 움직이지 않는다. */
  function peek() {
    const [start, end] = cardPad(), area = L.bounds(start, view.getSize().subtract(end)), list = cards();
    const seen = list.every(c => { const p = view.latLngToContainerPoint([c.n.at.lat, c.n.at.lng]), half = L.point(c.w / 2, c.h / 2); return area.contains(L.bounds(p.subtract(half), p.add(half))); });
    if (!seen || view.getZoom() < apartZoom(list) - 0.05) return cardAim();
    nudged = new Map();
    const origin = view.getPixelBounds().min;
    arrangePins(view.getZoom(), L.bounds(area.min.add(origin), area.max.add(origin)));
    return null;
  }
  const reveal = () => move(peek, true);
  function setPlace(next) {
    place = next;
    if (!circle) {
      view.setView([place.lat, place.lng], 13, {animate: false});
      circle = L.circle([place.lat, place.lng], {radius: place.km * 1000, color: TONES[0], weight: 1.5, opacity: 0.6, fillColor: TONES[0], fillOpacity: 0.05, interactive: false}).addTo(view);
    }
    circle.setLatLng([place.lat, place.lng]).setRadius(place.km * 1000);
  }
  function marker(p, node, options) {
    const mark = L.marker([p.lat, p.lng], {icon: L.divIcon({className: 'pin-wrap', html: node, iconSize: [0, 0]}), keyboard: false, ...options}).addTo(layer);
    return {mark, node};
  }

  function draw(map, selected, scoreOf = n => n.score) {
    const {books, links} = visibleOf(map, selected), same = books.length === shown.length && books.every(n => shown.some(o => o.id === n.id));
    layer.clearLayers();
    shown = books; current = selected; pins = new Map(); tags = new Map();
    if (!same) nudged = new Map();
    ways = links.map(({from, to}) => ({from, to, lines: [
      L.polyline([], {color: '#fff', weight: 6, opacity: 0.75, interactive: false}).addTo(layer),
      L.polyline([], {color: bookColor(map, to), weight: 2.5, opacity: 0.95, dashArray: to.chosen ? null : '5 6', interactive: false}).addTo(layer)]}));
    // 이유 이름은 가지마다 한 번 적는다
    if (selected) for (const {to} of links) if (!tags.has(to.branch)) {
      tags.set(to.branch, marker(to.at, el('span', {class: 'edge-label', style: `color:${bookColor(map, to)}`}, joinWords(map.branches[to.branch].focus ?? []) || '이어진 책'), {interactive: false, zIndexOffset: 100}));
    }
    for (const n of books) {
      const root = n.id === ROOT, active = n.id === selected, score = root ? undefined : scoreOf(n);
      const pin = el('button', {class: `pin-book${n.chosen ? ' is-chosen' : ''}${active ? ' is-active' : ''}`, 'data-id': n.id, style: `--pin:${bookColor(map, n)}`,
        'aria-label': `${n.title}, ${root ? '출발 책' : n.chosen ? '고른 책' : '후보'}${score === undefined ? '' : `, 추천 점수 ${points(score)}점`}${n.cafe && !root ? `, 어울리는 카페 ${n.cafe.name}` : ''}`, 'aria-pressed': String(active)},
        el('span', {class: 'pin-title'}, n.title),
        el('span', {class: 'pin-sub'}, score !== undefined && el('strong', {class: 'pin-score'}, points(score) + '점'), root ? '내 위치, 출발 책' : n.cafe?.name ?? n.author));
      pins.set(n.id, marker(n.at, pin, {zIndexOffset: n.id === selected ? 900 : 500}));
      pins.get(n.id).mark.on('click', () => onPick(n.id));
    }
    arrangePins(view.getZoom());
    return books;
  }
  /** 지도 자리의 크기가 바뀌었을 때. 움직이던 중이면 멈추므로 끝나고 다시 맞춘다. */
  function resize() { view.invalidateSize({animate: false}); if (moving) again ??= fit; }
  return {draw, fit, fitRange, setPlace, reveal, resize, pin: id => box.querySelector(`[data-id="${id}"]`)};
}
