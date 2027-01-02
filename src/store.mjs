// 지도 상태. 화면과 저장소를 모르는 순수 함수라서 되돌리기와 테스트가 쉽다. 바꿀 때는 항상 새 지도를 돌려준다.
// nodes: 지도에 놓인 책 {id, bookId, title, author, parent, branch, dir, chosen, why, score, exposure, week}
//   취향 지도에서는 arrange(spots.mjs)가 at(놓인 자리), cafe, music을 더한다.
// place: 내 위치와 범위 {lat, lng, km, name}. 예전 마인드맵에는 없으므로 위치를 정하면 새 지도로 열린다.
// branches: 책에서 뻗은 이유 {id, parent, reasonId, focus, dir, children}. focus는 이름표에 쓴 주제다. 고르지 않은 책도 늘 펼쳐 둔다.
export const KEY = 'chaekgallae.v2';
export const ROOT = 'n1';
export const NOTE_MAX = 40; // 감상 글자 수
export const empty = () => ({map: null, liked: [], place: null, notes: []});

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

const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
/** 위치와 범위를 저장할 모양으로 다듬는다. 범위는 0.5~20km, 0.1km 단위다. 위치는 약 10m 단위까지만 남긴다. 잘못된 값이면 null이다. */
export function cleanPlace(p) {
  if (!between(p?.lat, -90, 90) || !between(p?.lng, -180, 180) || !Number.isFinite(p.km)) return null;
  return {lat: +p.lat.toFixed(4), lng: +p.lng.toFixed(4), km: +Math.min(20, Math.max(0.5, p.km)).toFixed(1), name: typeof p.name === 'string' ? p.name : ''};
}
/** 예전에 저장한 마인드맵인지. 책과 가지는 그대로 있고 위치만 정하면 된다. */
export const needsPlace = map => Boolean(map) && !map.place;

/** 감상을 적거나 고친다. 빈 글이면 지운다. 마지막에 적은 감상이 맨 뒤에 온다. 지도와 따로 두어 되돌리기를 눌러도 남는다. */
export function setNote(notes, {bookId, title}, text) {
  const clean = [...text.replace(/\s+/gu, ' ').trim()].slice(0, NOTE_MAX).join('').trim(), rest = notes.filter(n => n.bookId !== bookId);
  return clean ? [...rest, {bookId, title, text: clean}] : rest;
}
export const noteOf = (notes, bookId) => notes.find(n => n.bookId === bookId)?.text ?? '';
export const lastNote = notes => notes.at(-1) ?? null;

function valid(map) {
  return Boolean(map?.nodes?.[ROOT]) && Number.isInteger(map.seq)
    && Object.values(map.nodes).every(n => n.id === ROOT || map.nodes[n.parent] && map.branches[n.branch]?.children.includes(n.id))
    && Object.values(map.branches).every(b => map.nodes[b.parent] && DIRS.includes(b.dir) && b.children.every(id => map.nodes[id]));
}
export function load(storage) {
  try {
    const s = JSON.parse(storage.getItem(KEY));
    const map = valid(s?.map) ? s.map : null;
    if (map && 'place' in map && !cleanPlace(map.place)) delete map.place; // 위치가 잘못 저장됐으면 책은 살리고 위치만 다시 묻는다
    const list = (x, ok) => Array.isArray(x) ? x.filter(ok) : [];
    return {map, liked: list(s?.liked, b => b?.bookId && b.title), place: cleanPlace(s?.place), notes: list(s?.notes, n => n?.bookId && typeof n.text === 'string')};
  } catch { return empty(); }
}
/** 저장이 막혀 있으면 false. 화면은 계속 쓸 수 있다. */
export function save(storage, {map, liked, place = null, notes = []}) {
  try { storage.setItem(KEY, JSON.stringify({map, liked, place, notes})); return true; } catch { return false; }
}
