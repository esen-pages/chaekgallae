// 취향 지도에서 책이 놓일 자리를 정한다. 출발 책은 내 위치에, 다른 책은 원 안에서 짝지은 카페가 있는 지역 쪽 빈자리에 놓는다.
// 실제 카페 위치가 아니다. 정한 자리는 위도와 경도로 지도에 저장하므로 다시 열어도 그대로다.
import {ROOT} from './store.mjs';
import {pickArtist, pickCafe, regionsIn} from './places.mjs';

// 핀 하나가 차지하는 크기. 원의 반지름을 1로 본 값이며, 너비 360px 휴대폰에 원을 꽉 차게 띄웠을 때 약 102×46px이다.
export const PIN = {w: 0.62, h: 0.28};
const LAT_KM = 110.57, LNG_KM = 111.32; // 위도 1도와 (적도에서) 경도 1도의 길이

/** 원 안에 고르게 퍼진 자리들. 해바라기 씨처럼 돌려 놓는다. 이름표가 화면 밖으로 나가지 않게 양옆은 조금 비운다. */
const SPOTS = Array.from({length: 600}, (_, i) => {
  const r = 0.88 * Math.sqrt((i + 0.5) / 600), turn = i * Math.PI * (3 - Math.sqrt(5));
  return {x: r * Math.cos(turn), y: r * Math.sin(turn)};
}).filter(p => Math.abs(p.x) <= 0.75);

const lngKm = lat => LNG_KM * Math.cos(lat * Math.PI / 180);
/** 위도·경도를 내 위치에서 본 자리로 바꾼다. 내 위치가 (0, 0), 원의 가장자리까지가 1이다. */
export const toSpot = (place, at) => ({x: (at.lng - place.lng) * lngKm(place.lat) / place.km, y: (at.lat - place.lat) * LAT_KM / place.km});
export const toMap = (place, p) => ({lat: +(place.lat + p.y * place.km / LAT_KM).toFixed(5), lng: +(place.lng + p.x * place.km / lngKm(place.lat)).toFixed(5)});

/** 두 책이 떨어진 정도. 1 이상이면 이름표가 겹치지 않는다. */
export const apart = (a, b) => Math.max(Math.abs(a.x - b.x) / PIN.w, Math.abs(a.y - b.y) / PIN.h);
const clearance = (p, others) => Math.min(Infinity, ...others.map(o => apart(p, o)));

/** 책을 눌렀을 때 함께 보일 수 있는 책들: 위로 두 단계, 같은 책에서 이어진 책, 아래로 두 단계. */
function familyOf(nodes, id) {
  const up = nodes[id].parent, over = nodes[up]?.parent;
  return Object.values(nodes).filter(n => n.id !== id && (n.id === up || n.id === over || (up && n.parent === up) || n.parent === id || nodes[n.parent]?.parent === id)).map(n => n.id);
}

/** 빈자리 하나를 고른다. 함께 보이는 책과 겹치지 않는 자리 가운데 카페 지역 안이고 앞의 책과 가까운 곳을 고른다. */
function findSpot({family, chosen, others, isChosen, region, parent}) {
  const cost = p => others.filter(o => apart(p, o) < 1).length
    + (region ? 2 * Math.max(0, Math.hypot(p.x - region.x, p.y - region.y) - region.r) : 0)
    + 0.4 * Math.hypot(p.x - parent.x, p.y - parent.y);
  const best = (avoid, gap) => {
    let pick = null, low = Infinity;
    for (const p of SPOTS) if (clearance(p, avoid) >= gap) { const c = cost(p); if (c < low) { pick = p; low = c; } }
    return pick;
  };
  const all = [...family, ...chosen];
  // 고르지 않은 후보는 고른 책들과 함께 보이지 않는다. 자리가 모자라면 이어진 책만 피한다.
  const roomy = best(all, 1) ?? (isChosen ? null : best(family, 1));
  if (roomy) return roomy;
  for (let gap = 0.9; gap > 0; gap -= 0.1) { const p = best(isChosen ? all : family, gap); if (p) return p; } // 책이 아주 많으면 간격을 조금씩 줄인다
  return SPOTS[0];
}

/**
 * 지도의 책마다 카페, 노래, 자리를 정해 새 지도를 돌려준다. 책을 더한 뒤, 고른 뒤, 위치나 범위를 바꾼 뒤에 부른다.
 * place: {lat, lng, km, name}, books: 책 번호 → 책, tables: loadPlaces의 결과(못 받은 자료는 null이어도 된다).
 * 이미 정한 것은 그대로 둔다. 위치나 범위가 바뀌면 원 밖으로 나가거나 겹치게 된 책만 옮긴다. check는 방금 고른 책의 id다.
 */
export function arrange(old, place, {books, moods, regions, cafes, music}, check = null) {
  const map = structuredClone(old), nodes = map.nodes, list = Object.values(nodes), before = map.place;
  const moved = !before || Boolean(map.shape) || ['lat', 'lng', 'km'].some(k => before[k] !== place[k]);
  map.place = {...place};
  delete map.shape; // 책 표지 모양을 시험하던 때의 지도는 카드 크기에 맞춰 자리를 다시 확인한다

  const area = regions && regionsIn(regions, place, place.km), inArea = n => area.regions.some(r => r.id === n.cafe.regionId);
  if (area && cafes && moods) {
    for (const n of list) if (moved && n.cafe && !inArea(n)) delete n.cafe; // 새 범위에 없는 지역의 카페는 다시 고른다
    const used = new Set(list.map(n => n.cafe?.slug));
    for (const n of list) if (!n.cafe && books.has(n.bookId)) {
      const cafe = pickCafe({moods, cafes}, books.get(n.bookId), area, used);
      if (cafe) { n.cafe = cafe; used.add(cafe.slug); }
    }
  }
  if (moods && music) {
    for (const n of list) if (n.music && n.music.song === undefined) delete n.music; // 곡 없이 아티스트만 저장하던 때의 지도는 다시 고른다
    const used = new Set(list.map(n => n.music?.slug)), genres = new Set(list.map(n => n.music?.genre));
    for (const n of list) if (!n.music && books.has(n.bookId)) {
      const artist = pickArtist({moods, music}, books.get(n.bookId), used, genres);
      if (artist) { n.music = artist; used.add(artist.slug); genres.add(artist.genre); }
    }
  }

  // 자리가 정해진 책들. 옮길 필요가 없는 책을 먼저 넣어 새 책이 피해 가게 한다.
  const done = new Map([[ROOT, {x: 0, y: 0}]]), fixed = n => Number.isFinite(n.at?.lat) && Number.isFinite(n.at?.lng);
  nodes[ROOT].at = {lat: place.lat, lng: place.lng};
  const at = ids => ids.filter(id => done.has(id)).map(id => done.get(id));
  const around = n => {
    const family = familyOf(nodes, n.id), chosen = list.filter(c => c.chosen && c.id !== n.id && !family.includes(c.id)).map(c => c.id);
    return {family: at(family), chosen: at(chosen), others: at(list.map(o => o.id).filter(id => id !== n.id && !family.includes(id) && !chosen.includes(id)))};
  };
  if (!moved) for (const n of list) if (n.id !== ROOT && fixed(n)) done.set(n.id, toSpot(place, n.at));
  for (const n of list) {
    if (n.id === ROOT || done.has(n.id) && n.id !== check) continue;
    const now = fixed(n) ? toSpot(place, n.at) : null, near = around(n), avoid = [...near.family, ...n.chosen ? near.chosen : []];
    const stays = now && Math.hypot(now.x, now.y) <= 1;
    if (stays && clearance(now, avoid) >= 0.99) { done.set(n.id, now); continue; }
    const r = regions?.find(x => x.id === n.cafe?.regionId), region = r && {...toSpot(place, r), r: r.km / place.km};
    const next = findSpot({...near, isChosen: n.chosen, region, parent: done.get(n.parent) ?? {x: 0, y: 0}});
    // 꽉 찬 지도에서는 옮겨도 나아지지 않을 수 있다. 그때는 그대로 둔다.
    if (stays && clearance(next, avoid) <= clearance(now, avoid)) { done.set(n.id, now); continue; }
    n.at = toMap(place, next); done.set(n.id, next);
  }
  return map;
}

/**
 * 두 책을 잇는 선. 곧은 선이 다른 책 뒤로 지나가면 조금씩 휘어 피해 간다. 지나는 점들을 돌려준다.
 * blocks는 피할 책들의 자리다. 어떻게 휘어도 겹치면 가장 덜 겹치는 선을 고른다.
 */
export function route(a, b, blocks) {
  const hits = p => blocks.some(o => Math.abs(p.x - o.x) < PIN.w / 2 + 0.02 && Math.abs(p.y - o.y) < PIN.h / 2 + 0.02);
  let best = null, low = Infinity;
  for (const bend of [0.08, -0.08, 0.25, -0.25, 0.45, -0.45, 0.7, -0.7]) {
    const mid = {x: (a.x + b.x) / 2 - (b.y - a.y) * bend, y: (a.y + b.y) / 2 + (b.x - a.x) * bend};
    const line = Array.from({length: 25}, (_, i) => {
      const t = i / 24, s = 1 - t;
      return {x: s * s * a.x + 2 * s * t * mid.x + t * t * b.x, y: s * s * a.y + 2 * s * t * mid.y + t * t * b.y};
    });
    const cost = line.filter(hits).length + Math.abs(bend) * 0.1;
    if (cost < low) { best = line; low = cost; }
  }
  return best;
}

/**
 * 붙은 카드를 벌려 놓은 자리. 카드는 {x, y, w, h}(x, y는 가운데)이고, size 안에서만 움직인다.
 * gap(i, j)는 두 카드의 중심이 떨어져야 하는 거리다. 가로나 세로 한쪽만 떨어지면 된다.
 * 가로로 벌리는 방법과 세로로 벌리는 방법을 섞어 해 보고, 덜 겹치고 덜 움직인 것을 고른다.
 */
export function spread(cards, size, gap) {
  const inside = (v, half, max) => max < half * 2 ? max / 2 : Math.min(max - half, Math.max(half, v));
  let best = null, low = Infinity;
  for (const lean of [1, 2, 0.5, 5, 0.2]) {
    const at = cards.map(c => ({x: inside(c.x, c.w / 2, size.x), y: inside(c.y, c.h / 2, size.y)}));
    let left = 0;
    for (let turn = 0; turn < 150; turn++) {
      left = 0;
      for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
        const a = at[i], b = at[j], need = gap(i, j), x = need.x - Math.abs(a.x - b.x), y = need.y - Math.abs(a.y - b.y);
        if (x <= 0.5 || y <= 0.5) continue;
        left += Math.min(x, y);
        const k = x * lean < y ? 'x' : 'y', push = (k === 'x' ? x : y) / 2 * (a[k] <= b[k] ? 1 : -1);
        a[k] -= push; b[k] += push;
      }
      at.forEach((p, i) => { p.x = inside(p.x, cards[i].w / 2, size.x); p.y = inside(p.y, cards[i].h / 2, size.y); });
      if (!left) break;
    }
    const cost = left * 1000 + at.reduce((sum, p, i) => sum + Math.hypot(p.x - cards[i].x, p.y - cards[i].y), 0);
    if (cost < low) { best = at; low = cost; }
  }
  return best;
}
