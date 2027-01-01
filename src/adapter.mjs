/** 화면 연동 v1. 같은 폴더의 JSON을 사용하므로 하위 경로에서도 동작한다. */
export async function loadCatalog(url = new URL('./catalog.json', import.meta.url)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('CATALOG_UNAVAILABLE');
  const data = await res.json();
  if (data.schemaVersion !== 1) throw new Error('UNSUPPORTED_VERSION');
  return data;
}

/** 띄어쓰기와 대소문자를 무시하고 견줄 때 쓴다. */
export const normalize = s => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
export function searchBooks(data, query) {
  const q = normalize(query);
  if (!q) return data.exampleBookIds.map(id => data.books.find(b => b.id === id));
  return data.books.filter(b => [b.title, b.author].some(s => normalize(s).includes(q)));
}

export function getReasons(data, bookId) {
  return data.reasons.filter(r => data.groups.some(g =>
    g.bookId === bookId && g.reasonId === r.id));
}

/** 책의 언급 수를 센 질문들. 자료에는 [질문 번호, 언급 수]만 있으므로 질문 문장과 GenRank 질문 페이지 주소를 붙여 돌려준다. */
export function questionsOf(data, book) {
  return (book?.questions ?? []).map(([index, mentions]) => {
    const {slug, text, responses} = data.questions[index];
    return {text, url: 'https://www.genrank.com/ko-kr/q/' + encodeURIComponent(slug), responses, mentions};
  });
}

/** 질문 목록을 먼저 보일 것(first)과 펼쳐야 보일 것(more)으로 나눈다. 나온 적이 있는 책은 나온 질문만 먼저 보인다. */
export function askedOf(data, book) {
  const all = questionsOf(data, book), named = all.filter(q => q.mentions), none = !named.length;
  const first = (none ? all : named).slice(0, 3);
  // 한 번도 안 나온 책은 안내 문장이 따로 있으므로 줄마다 '0개'를 되풀이하지 않는다.
  const count = q => `답변 ${q.responses}개` + (none ? '' : ` 중 ${q.mentions}개`);
  return {none, first, more: all.slice(first.length), count};
}

/** 이유를 책에 맞는 말로 보여 줄 주제 두 개. 지도에서 아직 안 쓴 주제를 먼저 고른다. */
export function pickFocus(data, bookId, reasonId, used = new Set()) {
  const focus = data.groups.find(g => g.bookId === bookId && g.reasonId === reasonId)?.focus ?? [];
  return [...focus.filter(t => !used.has(t)), ...focus.filter(t => used.has(t))].slice(0, 2);
}

/** 추천 점수를 100점으로 바꾼다. 알고리즘 점수 3점 이상이면 100점이다. */
export const points = score => Math.round(Math.min(1, score / 3) * 100);

export const LIKED = 0.3; // 지금까지 좋아한 주제가 더할 수 있는 최대 점수. 방금 고른 이유보다 앞서지 않게 작게 둔다.

/** 최근 두 권과 작가가 겹치지 않게 하나씩 고른다. */
export function spread(list, author, keep = list.length) {
  const left = [...list], out = [];
  while (left.length && out.length < keep) {
    const recent = out.slice(-2).map(author).filter(Boolean), i = left.findIndex(c => !recent.includes(author(c)));
    out.push(left.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}

/** 고른 책의 주제는 1, 좋았다고 직접 고른 주제는 2씩 쌓는다. 지금 책은 이미 점수에 들어 있어 뺀다. */
function likedThemes(data, history, bookId) {
  const liked = new Map(), add = (t, n) => liked.set(t, (liked.get(t) ?? 0) + n);
  for (const h of history) {
    if (h.bookId !== bookId) for (const t of data.books.find(b => b.id === h.bookId)?.themes ?? []) add(t, 1);
    for (const t of h.focus ?? []) add(t, 2);
  }
  return liked;
}

/** 후보마다 좋아한 주제와 겹치는 만큼 점수를 더해 다시 줄 세운다. 기록이 없거나 점수가 없는 자료면 그대로 둔다. */
function personalize(data, candidates, history, bookId) {
  const liked = likedThemes(data, history, bookId);
  if (!liked.size || candidates.some(c => c.score === undefined)) return candidates;
  const books = new Map(data.books.map(b => [b.id, b])), top = Math.max(3, ...liked.values()), here = books.get(bookId).themes;
  const scored = candidates.map(c => {
    const hits = books.get(c.bookId).themes.filter(t => liked.has(t)).sort((a, b) => liked.get(b) - liked.get(a));
    const boost = LIKED * Math.min(1, hits.reduce((s, t) => s + liked.get(t) / top, 0) / 2), again = hits.find(t => !here.includes(t));
    return {...c, score: c.score + boost, why: again ? `${c.why} ‘${again}’도 앞서 좋아한 주제예요.` : c.why};
  }).sort((a, b) => b.score - a.score);
  return spread(scored, c => books.get(c.bookId).author);
}

// 미리 계산한 점수에 지금까지의 선택을 더한다. maxUnconfirmed가 있으면 AI 언급이 확인되지 않은 책의 수를 제한한다.
export function recommend(data, {bookId, reasonId, mapBookIds = [], history = []}) {
  const group = data.groups.find(g => g.bookId === bookId && g.reasonId === reasonId);
  if (!group) throw new Error('INVALID_SELECTION');
  const excluded = new Set([bookId, ...mapBookIds]);
  const items = [];
  const limit = data.maxUnconfirmed ?? Infinity;
  let unconfirmed = 0;
  // 뺄 책을 먼저 빼야 작가가 몰리지 않게 다시 세울 수 있다.
  const candidates = personalize(data, group.candidates.filter(c => !excluded.has(c.bookId)), history, bookId);
  // 먼저 장르를 섞어 고르고, 모자라면 같은 장르로 채운다.
  for (const mix of [true, false]) for (const c of candidates) {
    if (items.length === 3) break;
    if (excluded.has(c.bookId)) continue;
    const book = data.books.find(b => b.id === c.bookId);
    if (!book) throw new Error('MISSING_BOOK');
    if (mix && book.genre && items.length === 2 && items.every(i => i.book.genre === book.genre)) continue;
    const exposure = c.exposure ?? book.exposure, unsure = exposure.status !== 'measured' && !exposure.elsewhere;
    if (unsure && unconfirmed >= limit) continue;
    if (unsure) unconfirmed++;
    items.push({...c, exposure, book});
    excluded.add(c.bookId);
  }
  const emptyReason = items.length ? null : group.candidates.length ? 'all_on_map' : 'no_match';
  return {bookId, reasonId, revision:data.revision, isMock:data.isMock,
    weekStart:data.weekStart, genrankUrl:data.genrankUrl, items, emptyReason};
}
