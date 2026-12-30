// 지도 상태. 화면과 저장소를 모르는 순수 함수라서 되돌리기와 테스트가 쉽다.
// nodes: 지도에 올린 책 {bookId, status: 'planned' | 'read'}
// rounds: 추천 회차 {id, bookId, reasonId, result}. 고르지 않은 후보도 여기에 그대로 남는다.
// edges: 고른 책의 연결 {from, to, roundId}
export const KEY = 'chaekgallae.v1';
export const empty = () => ({version: 1, nodes: [], edges: [], rounds: [], favorites: []});

const node = (s, id) => s.nodes.find(n => n.bookId === id);
export const isOnMap = (s, id) => Boolean(node(s, id));

export const start = bookId => ({...empty(), nodes: [{bookId, status: 'read'}]});

/** 같은 책에서 같은 이유로 다시 받아도 이전 회차를 지우지 않는다. */
export function addRound(s, result) {
  const id = 'r' + (s.rounds.length + 1);
  return {...s, rounds: [...s.rounds, {id, bookId: result.bookId, reasonId: result.reasonId, result}]};
}

/** 후보를 읽을 책으로 담는다. 나중에 담아도 기존 경로는 그대로다. */
export function choose(s, roundId, bookId) {
  const round = s.rounds.find(r => r.id === roundId);
  if (!round || isOnMap(s, bookId) || !round.result.items.some(i => i.bookId === bookId)) return s;
  return {...s, nodes: [...s.nodes, {bookId, status: 'planned'}], edges: [...s.edges, {from: round.bookId, to: bookId, roundId}]};
}

export const markRead = (s, bookId) => ({...s, nodes: s.nodes.map(n => n.bookId === bookId ? {...n, status: 'read'} : n)});

export function toggleFavorite(s, roundId, bookId) {
  const has = s.favorites.some(f => f.bookId === bookId);
  return {...s, favorites: has ? s.favorites.filter(f => f.bookId !== bookId) : [...s.favorites, {roundId, bookId}]};
}

/** 읽은 순서대로, 그 책을 고른 이유. 시작 책은 이유가 없어 빠진다. */
export const history = s => s.nodes.filter(n => n.status === 'read').flatMap(n => {
  const e = s.edges.find(x => x.to === n.bookId);
  return e ? [{bookId: n.bookId, reasonId: s.rounds.find(r => r.id === e.roundId).reasonId}] : [];
});

/** 화면에 그릴 나무. 책 → 이유(회차) → 책. 고르지 않은 책은 skipped, 아직 아무것도 고르지 않은 회차의 책은 candidate다. */
export function tree(s) {
  if (!s.nodes.length) return null;
  const build = bookId => ({
    type: 'book', id: 'b-' + bookId, bookId, status: node(s, bookId).status,
    children: s.rounds.filter(r => r.bookId === bookId).map(r => {
      const picked = s.edges.some(e => e.roundId === r.id);
      return {
        type: 'reason', id: r.id, reasonId: r.reasonId,
        children: r.result.items.flatMap(i => {
          if (s.edges.some(e => e.roundId === r.id && e.to === i.bookId)) return [build(i.bookId)];
          if (isOnMap(s, i.bookId)) return []; // 다른 가지에서 이미 고른 책
          return [{type: 'book', id: r.id + '-' + i.bookId, bookId: i.bookId, roundId: r.id, status: picked ? 'skipped' : 'candidate', children: []}];
        }),
      };
    }),
  });
  return build(s.nodes[0].bookId);
}

export function load(storage) {
  try {
    const s = JSON.parse(storage.getItem(KEY));
    return s?.version === 1 && Array.isArray(s.nodes) && s.nodes.length ? s : empty();
  } catch { return empty(); }
}
/** 저장이 막혀 있으면 false. 화면은 계속 쓸 수 있다. */
export function save(storage, s) {
  try { storage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
