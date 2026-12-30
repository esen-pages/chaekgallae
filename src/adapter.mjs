/** 화면 연동 v1. 같은 폴더의 JSON을 사용하므로 하위 경로에서도 동작한다. */
export async function loadCatalog(url = new URL('./catalog.json', import.meta.url)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('CATALOG_UNAVAILABLE');
  const data = await res.json();
  if (data.schemaVersion !== 1) throw new Error('UNSUPPORTED_VERSION');
  return data;
}

const normalize = s => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
export function searchBooks(data, query) {
  const q = normalize(query);
  if (!q) return data.exampleBookIds.map(id => data.books.find(b => b.id === id));
  return data.books.filter(b => [b.title, b.author].some(s => normalize(s).includes(q)));
}

export function getReasons(data, bookId) {
  return data.reasons.filter(r => data.groups.some(g =>
    g.bookId === bookId && g.reasonId === r.id));
}

/** 이유를 책에 맞는 말로 보여 줄 주제 두 개. 지도에서 아직 안 쓴 주제를 먼저 고른다. */
export function pickFocus(data, bookId, reasonId, used = new Set()) {
  const focus = data.groups.find(g => g.bookId === bookId && g.reasonId === reasonId)?.focus ?? [];
  return [...focus.filter(t => !used.has(t)), ...focus.filter(t => used.has(t))].slice(0, 2);
}

// 사전 계산된 순서를 유지한다. maxUnconfirmed가 있으면 AI 언급이 확인되지 않은 책의 수를 제한한다.
export function recommend(data, {bookId, reasonId, mapBookIds = [], history = []}) {
  const group = data.groups.find(g => g.bookId === bookId && g.reasonId === reasonId);
  if (!group) throw new Error('INVALID_SELECTION');
  const excluded = new Set([bookId, ...mapBookIds]);
  const items = [];
  const limit = data.maxUnconfirmed ?? Infinity;
  let unconfirmed = 0;
  for (const c of group.candidates) {
    if (excluded.has(c.bookId)) continue;
    if (c.exposure.status !== 'measured' && !c.exposure.elsewhere && unconfirmed++ >= limit) continue;
    const book = data.books.find(b => b.id === c.bookId);
    if (!book) throw new Error('MISSING_BOOK');
    items.push({...c, book});
    excluded.add(c.bookId);
    if (items.length === 3) break;
  }
  const emptyReason = items.length ? null : group.candidates.length ? 'all_on_map' : 'no_match';
  return {bookId, reasonId, revision:data.revision, isMock:data.isMock,
    weekStart:data.weekStart, genrankUrl:data.genrankUrl, items, emptyReason};
}
