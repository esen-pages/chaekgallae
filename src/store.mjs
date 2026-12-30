// 지도 상태. 화면과 저장소를 모르는 순수 함수라서 되돌리기와 테스트가 쉽다. 바꿀 때는 항상 새 지도를 돌려준다.
// nodes: 지도에 놓인 책 {id, bookId, title, author, parent, branch, dir, chosen, why, score, exposure, week}
// branches: 책에서 뻗은 이유 {id, parent, reasonId, focus, dir, children}. focus는 이름표에 쓴 주제다. 고르지 않은 책도 늘 펼쳐 둔다.
export const KEY = 'chaekgallae.v2';
export const ROOT = 'n1';
export const empty = () => ({map: null, liked: [], notes: {}});

const edit = (map, change) => { const next = structuredClone(map); change(next); return next; };
const brief = ({id, title, author}) => ({bookId: id, title, author});

export const start = book => ({
  seq: 2,
  nodes: {[ROOT]: {id: ROOT, ...brief(book), parent: null, branch: null, dir: null, chosen: true}},
  branches: {},
});

export const branchesOf = (map, nodeId) => Object.values(map.branches).filter(b => b.parent === nodeId);
export const bookIds = map => Object.values(map.nodes).map(n => n.bookId);
export const findBook = (map, bookId) => map && Object.values(map.nodes).find(n => n.bookId === bookId);
const hasChosen = (map, b) => b.children.some(id => map.nodes[id].chosen);

export function status(map, id) {
  const n = map.nodes[id];
  if (n.chosen) return 'read';
  return hasChosen(map, map.branches[n.branch]) ? 'unchosen' : 'new';
}

/** 지도에서 이미 이름표로 쓴 주제. */
export const usedThemes = map => new Set(Object.values(map.branches).flatMap(b => b.focus ?? []));

/** 추천에 반영할 선택: 시작 책을 포함해 고른 책과, 그 책에서 좋았다고 고른 주제. */
export const choices = map => Object.values(map.nodes).filter(n => n.chosen)
  .map(n => ({bookId: n.bookId, focus: branchesOf(map, n.id).flatMap(b => b.focus ?? [])}));

/** 읽은 순서대로, 그 책을 고른 이유. */
export const history = map => Object.values(map.nodes).filter(n => n.chosen && n.branch)
  .map(n => ({bookId: n.bookId, reasonId: map.branches[n.branch].reasonId}));

const DIRS = ['right', 'left', 'down', 'up'];

/** 추천 결과를 새 가지로 붙인다. 시작 책의 가지는 비어 있는 쪽부터 놓는다. */
export function addBranch(map, parentId, result, focus = []) {
  return edit(map, m => {
    const parent = m.nodes[parentId], used = branchesOf(m, parentId).map(b => b.dir);
    const count = d => used.filter(x => x === d).length;
    const dir = parent.dir ?? DIRS.reduce((a, d) => count(d) < count(a) ? d : a);
    const id = 'b' + m.seq++;
    const children = result.items.map(i => {
      const n = 'n' + m.seq++;
      m.nodes[n] = {id: n, ...brief(i.book), parent: parentId, branch: id, dir, chosen: false, why: i.why, score: i.score, exposure: i.exposure, week: result.weekStart};
      return n;
    });
    m.branches[id] = {id, parent: parentId, reasonId: result.reasonId, focus, dir, children};
  });
}
export const latestBranch = map => Object.values(map.branches).at(-1);

export const choose = (map, id) => edit(map, m => { m.nodes[id].chosen = true; });
export const unchoose = (map, id) => id === ROOT ? map : edit(map, m => { m.nodes[id].chosen = false; });

export const isLiked = (liked, bookId) => liked.some(b => b.bookId === bookId);
export const toggleLike = (liked, {bookId, title, author}) =>
  isLiked(liked, bookId) ? liked.filter(b => b.bookId !== bookId) : [...liked, {bookId, title, author}];

/** 한 줄 감상. 책마다 하나이고, 새 지도를 시작해도 남는다. 비우면 지운다. */
export const NOTE_MAX = 40;
export function setNote(notes, bookId, text) {
  const {[bookId]: _, ...rest} = notes, note = [...text.replace(/\s+/g, ' ').trim()].slice(0, NOTE_MAX).join('');
  return note ? {...rest, [bookId]: note} : rest;
}

function valid(map) {
  return Boolean(map?.nodes?.[ROOT]) && Number.isInteger(map.seq)
    && Object.values(map.nodes).every(n => n.id === ROOT || map.nodes[n.parent] && map.branches[n.branch]?.children.includes(n.id))
    && Object.values(map.branches).every(b => map.nodes[b.parent] && DIRS.includes(b.dir) && b.children.every(id => map.nodes[id]));
}
export function load(storage) {
  try {
    const s = JSON.parse(storage.getItem(KEY));
    return {map: valid(s?.map) ? s.map : null, liked: Array.isArray(s?.liked) ? s.liked.filter(b => b?.bookId && b.title) : [],
      notes: Object.fromEntries(Object.entries(s?.notes ?? {}).filter(([, t]) => typeof t === 'string' && t))};
  } catch { return empty(); }
}
/** 저장이 막혀 있으면 false. 화면은 계속 쓸 수 있다. */
export function save(storage, {map, liked, notes}) {
  try { storage.setItem(KEY, JSON.stringify({map, liked, notes})); return true; } catch { return false; }
}
