// 실제 지도 위에 범위 원, 책 핀, 가지를 그린다. 지도 배경은 OpenStreetMap, 지도 도구는 저장소에 둔 Leaflet이다.
import {el} from './dom.mjs';
import {points} from './adapter.mjs';
import {joinWords} from './words.mjs';
import {ROOT, branchesOf, chosenOf} from './store.mjs';
import {PIN, apart, route, toMap, toSpot} from './spots.mjs';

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
  /** 지도에서 범례와 아래 패널에 가리지 않는 자리. 왼쪽 위와 오른쪽 아래의 여백이다. */
  const pad = () => matchMedia('(max-width: 768px)').matches ? [L.point(6 + safe('l'), 44), L.point(6 + safe('r'), 92 + safe('b'))] : [L.point(28 + safe('l'), 28), L.point(28, 28 + safe('b'))];
  // 지도가 움직이는 동안 Leaflet은 새 배율을 무시하거나 먼저 시작한 움직임으로 덮어쓴다. 그사이 온 맞추기는 모아 두었다가 멈춘 뒤에 한 번 한다.
  const MOVE = 400; // 맞추는 움직임(0.25초)이 확실히 끝나는 시간
  let moving = 0, zooming = false, again = false;
  const settle = () => { if (again && !moving && !zooming) { again = false; fit(false); } };
  view.on('zoomanim', () => { zooming = true; });
  view.on('zoomend', () => { zooming = false; settle(); });
  /** 범위 전체가 보이게 맞춘다. 눕힌 휴대폰처럼 낮은 화면에서는 카드가 겹치지 않을 만큼만 줄이고, 보이는 책들을 가운데에 둔다. */
  function fit(animate = true) {
    if (!circle) return;
    if (moving || zooming) { again = true; return; }
    const bounds = circle.getBounds(), [start, end] = pad(), options = {animate: animate && !matchMedia('(prefers-reduced-motion: reduce)').matches};
    if (options.animate) moving = setTimeout(() => { moving = 0; settle(); }, MOVE);
    const zoom = view.getBoundsZoom(bounds, false, start.add(end)), radius = (view.project(bounds.getNorthEast(), zoom).x - view.project(bounds.getSouthWest(), zoom).x) / 2;
    const card = view.getSize().x <= 768 ? 100 : 150, need = Math.max(card / PIN.w, 46 / PIN.h); // 카드 크기는 map.css의 .pin-book과 같다
    if (radius >= need || !shown.length) { view.fitBounds(bounds, {...options, paddingTopLeft: start, paddingBottomRight: end}); return; }
    const near = Math.min(view.getMaxZoom(), Math.ceil((zoom + Math.log2(need / radius)) * 10) / 10);
    const middle = L.latLngBounds(shown.map(n => [n.at.lat, n.at.lng])).getCenter();
    view.setView(view.unproject(view.project(middle, near).add(end.subtract(start).divideBy(2)), near), near, options);
  }
  function setPlace(next) {
    place = next;
    if (!circle) {
      view.setView([place.lat, place.lng], 13, {animate: false});
      circle = L.circle([place.lat, place.lng], {radius: place.km * 1000, color: TONES[0], weight: 1.5, opacity: 0.6, fillColor: TONES[0], fillOpacity: 0.05, interactive: false}).addTo(view);
    }
    circle.setLatLng([place.lat, place.lng]).setRadius(place.km * 1000);
  }
  const marker = (p, node, options) => L.marker([p.lat, p.lng], {icon: L.divIcon({className: 'pin-wrap', html: node, iconSize: [0, 0]}), keyboard: false, ...options}).addTo(layer);

  function draw(map, selected, scoreOf = n => n.score) {
    const {books, links} = visibleOf(map, selected), at = n => toSpot(place, n.at), labels = new Map();
    layer.clearLayers();
    shown = books;
    for (const {from, to} of links) {
      const a = at(from), b = at(to), line = route(a, b, books.filter(o => o !== from && o !== to).map(at)), color = bookColor(map, to);
      const way = line.map(p => { const q = toMap(place, p); return [q.lat, q.lng]; });
      L.polyline(way, {color: '#fff', weight: 6, opacity: 0.75, interactive: false}).addTo(layer);
      L.polyline(way, {color, weight: 2.5, opacity: 0.95, dashArray: to.chosen ? null : '5 6', interactive: false}).addTo(layer);
      // 이유 이름은 가지마다 한 번, 책과 가장 덜 겹치는 곳에 적는다.
      if (selected) for (const p of line.slice(7, 18)) {
        const room = Math.min(...books.map(o => apart(p, at(o)))), now = labels.get(to.branch);
        if (!now || room > now.room) labels.set(to.branch, {room, p, color});
      }
    }
    for (const [id, {p, color}] of labels) {
      const b = map.branches[id];
      marker(toMap(place, p), el('span', {class: 'edge-label', style: `color:${color}`}, joinWords(b.focus ?? []) || '이어진 책'), {interactive: false, zIndexOffset: 100});
    }
    for (const n of books) {
      const root = n.id === ROOT, active = n.id === selected, score = root ? undefined : scoreOf(n);
      const pin = el('button', {class: `pin-book${n.chosen ? ' is-chosen' : ''}${active ? ' is-active' : ''}`, 'data-id': n.id, style: `--pin:${bookColor(map, n)}`,
        'aria-label': `${n.title}, ${root ? '출발 책' : n.chosen ? '고른 책' : '후보'}${score === undefined ? '' : `, 추천 점수 ${points(score)}점`}${n.cafe && !root ? `, 어울리는 카페 ${n.cafe.name}` : ''}`, 'aria-pressed': String(active)},
        el('span', {class: 'pin-title'}, n.title),
        el('span', {class: 'pin-sub'}, score !== undefined && el('strong', {class: 'pin-score'}, points(score) + '점'), root ? '내 위치, 출발 책' : n.cafe?.name ?? n.author));
      marker(n.at, pin, {zIndexOffset: n.id === selected ? 900 : 500}).on('click', () => onPick(n.id));
    }
    return books;
  }
  /** 보여야 할 책이 화면 밖에 있거나 패널에 가리면 다시 맞춘다. */
  function reveal(books) {
    const [start, end] = pad(), area = L.bounds(start, view.getSize().subtract(end));
    if (books.some(n => !area.contains(view.latLngToContainerPoint([n.at.lat, n.at.lng])))) fit();
  }
  /** 지도 자리의 크기가 바뀌었을 때. 움직이던 중이면 멈추므로 끝나고 다시 맞춘다. */
  function resize() { view.invalidateSize({animate: false}); if (moving) again = true; }
  return {draw, fit, setPlace, reveal, resize, pin: id => box.querySelector(`[data-id="${id}"]`)};
}
