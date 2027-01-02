// 지금까지 고른 책으로 내 취향을 계산한다. 추천에 더하는 선택 점수, 독서 성향, AI 독립 지수가 모두 여기서 나온다.
// history는 고른 책 목록이다: [{bookId, focus: [좋았다고 직접 고른 주제]}]. 기록은 브라우저 밖으로 나가지 않는다.
import {joinWords, josa} from './words.mjs';

export const THEME_SHARE = 0.4; // 주제가 더할 수 있는 최대 점수
export const AI_SHARE = 0.1;    // AI 성향이 더할 수 있는 최대 점수. 작게 두어 AI가 덜 말한 책만 계속 나오지 않게 한다.
const SETTLE = 6;     // 여섯 권이 되기 전에는 취향을 그만큼 약하게 반영한다
const PICKED = 3;     // 직접 고른 주제는 다른 주제의 세 배로 친다
const REGULARS = 5;   // 같은 장르에서 AI가 가장 자주 권한 책 몇 권을 단골로 볼지
const PROFILE_FROM = 3; // 몇 권부터 독서 성향을 보여 줄지

// 취향 밸런스 막대에서 주제를 양쪽으로 나누는 표. 어느 쪽도 아닌 주제는 세지 않는다.
const SIDES = [
  {left: '내면', right: '사회',
    a: ['자아', '고독', '방황', '불안', '광기', '죄책감', '욕망', '상실', '위로', '기억', '이중성', '구원', '삶의 태도', '행복', '습관'],
    b: ['계급', '권력', '전체주의', '감시', '인종 차별', '편견', '이념', '정의', '노동', '가난', '풍자', '불평등', '국가', '전쟁', '식민지', '분단', '시장', '문명', '독립운동', '연대']},
  {left: '일상', right: '모험',
    a: ['일상', '가족', '결혼', '모성', '우정', '학교', '첫사랑', '사랑의 갈등', '인간관계', '습관', '노동', '나이 듦', '어른이 되기', '돈'],
    b: ['여행', '바다', '용기', '생존', '자연', '마법', '우주', '답사', '살인 사건', '복수', '비밀', '전쟁', '자유', '과학의 힘', '인공지능']},
];

const round = n => Math.round(n * 100);
/** AI 답변 중 이 책이 나온 비율. 답변에 없으면 0, 판단을 보류한 책은 null이다. */
const rateOf = e => e?.status === 'measured' ? e.mentions / e.responses : e?.status === 'unobserved' ? 0 : null;
/** 책의 AI 성향: 거의 안 나온 책 +0.5, 절반 이상에서 나온 책 −0.5. 나온 적이 없거나 판단 보류면 0이다. */
const leanOf = e => e?.status === 'measured' ? 0.5 - Math.min(1, rateOf(e) / 0.5) : 0;

/** 고른 책들의 취향. themes는 주제마다 차지하는 비율, lean은 평균 AI 성향이다. */
export function tasteOf(data, history) {
  const byId = new Map(data.books.map(b => [b.id, b])), themes = new Map();
  const read = history.map(h => ({book: byId.get(h.bookId), focus: h.focus ?? []})).filter(h => h.book); // 이번 자료에서 빠진 책은 세지 않는다
  const size = Math.max(read.length, SETTLE);
  let lean = 0;
  for (const {book, focus} of read) {
    // 책 한 권의 몫은 늘 1이다. 주제가 많은 책이라고 더 크게 반영되지 않는다.
    const own = book.themes ?? [], share = t => focus.includes(t) ? PICKED : 1, all = own.reduce((s, t) => s + share(t), 0);
    for (const t of own) themes.set(t, (themes.get(t) ?? 0) + share(t) / all / size);
    lean += leanOf(book.exposure) / size;
  }
  return {books: read.map(h => h.book), themes, lean};
}

/** 취향에 맞는 책에 더하는 점수(0~0.5). 고른 책 한 권이 늘거나 줄어도 그 6분의 1(약 0.08점)까지만 바뀐다. */
export function choiceScore(taste, book, exposure = book.exposure) {
  const fit = book.themes.reduce((s, t) => s + (taste.themes.get(t) ?? 0), 0);
  return THEME_SHARE * Math.min(1, fit) + AI_SHARE * Math.max(0, 4 * taste.lean * leanOf(exposure));
}

/** 장르마다 AI가 가장 자주 권한 5권의 평균 언급률. */
function regularRates(books) {
  const rates = new Map();
  for (const b of books) { const r = rateOf(b.exposure); if (r !== null) rates.set(b.genre, [...rates.get(b.genre) ?? [], r]); }
  return new Map([...rates].map(([genre, list]) => {
    const top = list.sort((a, b) => b - a).slice(0, REGULARS);
    return [genre, top.reduce((s, r) => s + r, 0) / top.length];
  }));
}

/**
 * 독서 성향과 AI 독립 지수. 세 권이 되기 전에는 ready가 false이고 left에 몇 권 남았는지 담는다.
 * independence는 0~100이다. 견줄 수 있는 책이 없으면 null이다. counted는 지수 계산에 쓴 책들이다.
 */
export function profileOf(data, history) {
  const {books, themes} = tasteOf(data, history);
  if (books.length < PROFILE_FROM) return {ready: false, left: PROFILE_FROM - books.length};
  const spread = new Map(); // 크기가 같은 주제는 더 드문 쪽을 앞세운다. 그 책만의 특징이 더 잘 드러난다.
  for (const b of data.books) for (const t of b.themes) spread.set(t, (spread.get(t) ?? 0) + 1);
  const top = [...themes].sort(([a, x], [b, y]) => Math.abs(y - x) > 1e-9 ? y - x : spread.get(a) - spread.get(b) || a.localeCompare(b, 'ko')).slice(0, 2).map(([t]) => t);
  const regular = regularRates(data.books), counted = books.filter(b => rateOf(b.exposure) !== null)
    .map(b => ({book: b, mentions: b.exposure.mentions, responses: b.exposure.responses, rate: rateOf(b.exposure), regular: regular.get(b.genre)}));
  const sum = key => counted.reduce((s, c) => s + c[key], 0);
  const independence = sum('regular') ? round(1 - Math.min(1, sum('rate') / sum('regular'))) : null;
  const share = list => list.reduce((s, t) => s + (themes.get(t) ?? 0), 0);
  // value는 왼쪽이 차지하는 비율(0~100)이다. 견줄 것이 없는 막대는 뺀다.
  const balance = [
    {left: '소설', right: '비소설', value: round(books.filter(b => b.kind === 'fiction').length / books.length)},
    ...SIDES.filter(s => share([...s.a, ...s.b])).map(({left, right, a, b}) => ({left, right, value: round(share(a) / (share(a) + share(b)))})),
    ...independence === null ? [] : [{left: 'AI와 비슷', right: 'AI와 다름', value: 100 - independence}],
  ];
  return {
    ready: true, balance, themes: top, name: `${josa(joinWords(top), ['을', '를'])} 따라가는 독자`,
    independence,
    counted, weekStart: data.weekStart,
  };
}
