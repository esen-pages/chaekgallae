// 마인드맵 자리 잡기. 시작 책의 가지를 왼쪽과 오른쪽으로 나누고, 각 가지가 차지할 높이를 먼저 재서 겹치지 않게 놓는다.
const GAP_Y = 14, GAP_BRANCH = 26, GAP_X = 46;

export function layout(root, size) {
  if (!root) return {nodes: [], links: [], box: {x: 0, y: 0, w: 0, h: 0}};
  const nodes = [], links = [];
  const measured = new Map();
  const measure = n => {
    const {w, h} = size(n);
    const gap = n.type === 'reason' ? GAP_Y : GAP_BRANCH;
    const inner = n.children.reduce((s, c) => s + measure(c), 0) + gap * Math.max(0, n.children.length - 1);
    const height = Math.max(h, inner);
    measured.set(n, {w, h, height, inner, gap});
    return height;
  };
  measure(root);

  const place = (n, x, top, side, branch, parent) => {
    const m = measured.get(n);
    const y = top + m.height / 2;
    const placed = {node: n, x: x + side * m.w / 2, y, w: m.w, h: m.h, side, branch};
    nodes.push(placed);
    if (parent) links.push({from: parent, to: placed, branch});
    let t = y - m.inner / 2;
    for (const c of n.children) {
      place(c, x + side * (m.w + GAP_X), t, side, branch, placed);
      t += measured.get(c).height + m.gap;
    }
  };

  const r = measured.get(root);
  const center = {node: root, x: 0, y: 0, w: r.w, h: r.h, side: 0, branch: -1};
  nodes.push(center);
  // 추가한 순서대로 오른쪽, 왼쪽에 번갈아 놓는다. 새 가지가 생겨도 기존 가지의 방향은 바뀌지 않는다.
  for (const side of [1, -1]) {
    const own = root.children.map((c, i) => [c, i]).filter(([, i]) => (i % 2 ? -1 : 1) === side);
    let t = -(own.reduce((s, [c]) => s + measured.get(c).height, 0) + GAP_BRANCH * Math.max(0, own.length - 1)) / 2;
    for (const [c, i] of own) {
      place(c, side * (r.w / 2 + GAP_X * 1.5), t, side, i, center);
      t += measured.get(c).height + GAP_BRANCH;
    }
  }
  const x0 = Math.min(...nodes.map(n => n.x - n.w / 2)), x1 = Math.max(...nodes.map(n => n.x + n.w / 2));
  const y0 = Math.min(...nodes.map(n => n.y - n.h / 2)), y1 = Math.max(...nodes.map(n => n.y + n.h / 2));
  return {nodes, links, box: {x: x0, y: y0, w: x1 - x0, h: y1 - y0}};
}
