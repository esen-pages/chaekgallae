// 마인드맵 자리 잡기. 시작 책에서 오른쪽, 왼쪽, 아래, 위로 뻗는다.
// 가지마다 차지할 폭을 먼저 재서 놓기 때문에 책이 몇 권이든 겹치지 않는다.
import {ROOT, branchesOf, foldable} from './store.mjs';

const REACH = {side: 212, updown: 198}, FROM_ROOT = {side: 232, updown: 214}; // 책 가장자리에서 다음 책까지
const GAP = {side: 36, updown: 32}, BRANCH_GAP = 34, CLEAR = 36;

/** 가지에 보이는 것들. key는 크기를 잴 때 쓴다. */
export function slotsOf(map, b) {
  const hidden = foldable(map, b);
  if (b.folded && hidden.length) return [
    ...b.children.filter(id => !hidden.includes(id)).map(id => ({type: 'node', id, key: id})),
    {type: 'more', branch: b.id, count: hidden.length, key: 'more-' + b.id}];
  const all = b.children.map(id => ({type: 'node', id, key: id}));
  return hidden.length ? [...all, {type: 'fold', branch: b.id, key: 'fold-' + b.id}] : all;
}

/** 세제곱 베지어 곡선의 한 점. 줄기와 이름표가 같은 곡선을 쓴다. */
export function curve(x1, y1, x2, y2, dir, t) {
  const side = dir === 'right' || dir === 'left', mt = 1 - t;
  const [ax, ay, bx, by] = side ? [(x1 + x2) / 2, y1, (x1 + x2) / 2, y2] : [x1, (y1 + y2) / 2, x2, (y1 + y2) / 2];
  const at = (p, a, b, q) => mt ** 3 * p + 3 * mt * mt * t * a + 3 * mt * t * t * b + t ** 3 * q;
  const slope = (p, a, b, q) => 3 * mt * mt * (a - p) + 6 * mt * t * (b - a) + 3 * t * t * (q - b);
  return {x: at(x1, ax, bx, x2), y: at(y1, ay, by, y2), dx: slope(x1, ax, bx, x2), dy: slope(y1, ay, by, y2)};
}

/** size(key) → {w, h}. 돌려주는 x, y는 가운데 좌표다. */
export function layout(map, size) {
  const nodes = {[ROOT]: {x: 0, y: 0, ...size(ROOT)}}, branches = {};
  const placeSide = dir => {
    const side = dir === 'right' || dir === 'left', kind = side ? 'side' : 'updown', sign = dir === 'right' || dir === 'down' ? 1 : -1;
    const across = s => side ? s.h : s.w, along = s => side ? s.w : s.h;
    const spans = new Map();
    const sum = (list, gap) => list.reduce((s, x) => s + x, 0) + gap * Math.max(0, list.length - 1);
    const spanSlot = s => {
      const own = across(size(s.key));
      const v = s.type === 'node' ? Math.max(own, sum(branchesOf(map, s.id).map(spanBranch), GAP[kind] + BRANCH_GAP)) : own;
      spans.set(s.key, v);
      return v;
    };
    const spanBranch = b => { const v = sum(slotsOf(map, b).map(spanSlot), GAP[kind]); spans.set(b.id, v); return v; };

    const placed = [];
    const grow = (parentId, list) => {
      const p = nodes[parentId], u0 = (side ? p.x : p.y) + sign * along(p) / 2;
      const start = u0 + sign * (parentId === ROOT ? FROM_ROOT : REACH)[kind];
      let v = (side ? p.y : p.x) - sum(list.map(b => spans.get(b.id)), GAP[kind] + BRANCH_GAP) / 2;
      for (const b of list) {
        const slots = [];
        let w = v;
        for (const s of slotsOf(map, b)) {
          const {w: sw, h: sh} = size(s.key), u = start + sign * along({w: sw, h: sh}) / 2, mid = w + spans.get(s.key) / 2;
          const slot = {...s, x: side ? u : mid, y: side ? mid : u, w: sw, h: sh};
          slots.push(slot); placed.push(slot);
          if (s.type === 'node') { nodes[s.id] = slot; grow(s.id, branchesOf(map, s.id)); }
          w += spans.get(s.key) + GAP[kind];
        }
        branches[b.id] = {id: b.id, parent: parentId, reasonId: b.reasonId, dir, slots};
        v += spans.get(b.id) + GAP[kind] + BRANCH_GAP;
      }
    };
    const list = branchesOf(map, ROOT).filter(b => b.dir === dir);
    list.forEach(spanBranch);
    grow(ROOT, list);
    return placed;
  };

  const beside = [...placeSide('right'), ...placeSide('left')];
  // 좌우 가지가 커지면 위아래 가지를 더 바깥으로 민다.
  for (const [dir, sign] of [['down', 1], ['up', -1]]) {
    const own = placeSide(dir);
    let push = 0;
    for (const a of own) for (const b of beside)
      if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 + CLEAR) push = Math.max(push, (a.h + b.h) / 2 + CLEAR - sign * (a.y - b.y));
    for (const a of own) a.y += sign * push;
  }

  const boxes = [{...nodes[ROOT]}];
  for (const b of Object.values(branches)) {
    const p = nodes[b.parent], side = b.dir === 'right' || b.dir === 'left', sign = b.dir === 'right' || b.dir === 'down' ? 1 : -1;
    const real = b.slots.filter(s => s.type !== 'fold');
    const avg = k => real.reduce((s, x) => s + x[k], 0) / real.length;
    b.pX = side ? p.x + sign * p.w / 2 : p.x;
    b.pY = side ? p.y : p.y + sign * p.h / 2;
    const first = real[0];
    if (side) { b.jX = b.pX + (first.x - sign * first.w / 2 - b.pX) * 0.62; b.jY = b.pY * 0.25 + avg('y') * 0.75; }
    else { b.jX = b.pX * 0.25 + avg('x') * 0.75; b.jY = b.pY + (first.y - sign * first.h / 2 - b.pY) * 0.62; }
    const label = curve(b.pX, b.pY, b.jX, b.jY, b.dir, side ? 0.5 : 0.7);
    b.labelX = label.x; b.labelY = label.y;
    boxes.push(...b.slots, {x: label.x, y: label.y, w: 120, h: 32});
  }
  return {nodes, branches, bounds: {
    minX: Math.min(...boxes.map(b => b.x - b.w / 2)), maxX: Math.max(...boxes.map(b => b.x + b.w / 2)),
    minY: Math.min(...boxes.map(b => b.y - b.h / 2)), maxY: Math.max(...boxes.map(b => b.y + b.h / 2)),
  }};
}
