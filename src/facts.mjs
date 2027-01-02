// 숫자 두 가지 이상을 합쳐 알게 된 사실을 한 문장으로 쓴다. 매주 자료로 다시 만들어지며, 조건에 맞지 않으면 null이다.
// 화면에서는 문장 옆에 GenRank 링크와 측정 주를 함께 적는다.
import {points, questionsOf} from './adapter.mjs';

const GOOD = 60;     // 추천 점수가 이만큼은 되어야 '잘 맞는다'고 쓴다. 추천된 책의 가운데 값이 약 58점이다.
const SELDOM = 0.1;  // 언급률이 이 이하면 '몇 개에만 나왔다'고 쓴다
const OFTEN = 0.3;   // 언급률이 이 이상이면 AI도 자주 말한 책이다
const SAME = 10;     // 독립 지수가 이 이하면 AI가 권하는 책과 거의 같다고 쓴다

/** 추천된 책: 나와 맞는 정도와 AI가 말한 정도를 견준다. 추천 결과와 지도에 저장된 책 모두 {score, exposure}가 있어 그대로 넣는다. */
export function bookFact({score, exposure: e}) {
  if (score === undefined || !e || points(score) < GOOD) return null;
  const fit = `추천 점수 ${points(score)}점으로 잘 맞`, answers = `관련 AI 답변 ${e.responses}개`;
  if (e.status === 'unobserved') return e.elsewhere
    ? `${fit}는 책인데, ${answers}에는 없고 다른 질문의 답변이나 순위에만 나왔어요.`
    : `${fit}는 책인데, ${answers}에는 한 번도 나오지 않았어요.`;
  if (e.status !== 'measured') return null; // 판단 보류
  const rate = e.mentions / e.responses;
  if (rate <= SELDOM) return `${fit}는 책인데, ${answers} 중 ${e.mentions}개에만 나왔어요.`;
  return rate >= OFTEN ? `${fit}고, ${answers} 중 ${e.mentions}개에 나올 만큼 AI도 자주 말한 책이에요.` : null;
}

/** 독서 성향: profileOf의 결과를 넣는다. AI 수는 질문 하나에 답한 AI가 가장 많았던 때로 센다. */
export function profileFact(data, profile) {
  if (!profile.ready || profile.independence === null) return null;
  const ais = Math.max(0, ...(data.questions ?? []).map(q => q.responses)), who = ais ? `AI ${ais}곳이` : 'AI가';
  return profile.independence <= SAME ? `${who} 자주 권하는 책과 거의 같은 취향이에요.` : `${who} 자주 권하는 책과 ${profile.independence}% 다른 취향이에요.`;
}

/** 이번 주 자료 전체에서 찾은 사실. {text, how, url}의 목록이며, 추천 원리와 안내 페이지가 함께 쓴다. how는 센 방법, url은 근거가 되는 GenRank 페이지다.
 * 첫 화면은 id가 'unseen'인 사실을 short와 count로 짧게 적는다. */
export function weekFacts(data, cafes) {
  const books = new Map(data.books.map(b => [b.id, b])), out = [];
  const absent = b => b?.exposure.status === 'unobserved', pct = (a, b) => Math.round(a / b * 100);
  const fits = [...new Set(data.groups.flatMap(g => g.candidates.filter(c => points(c.score) >= GOOD).map(c => c.bookId)))].map(id => books.get(id)), unseen = fits.filter(absent);
  if (unseen.length >= fits.length * 0.3 && unseen.length) out.push({
    id: 'unseen', percent: pct(unseen.length, fits.length), count: `${unseen.length}/${fits.length}권`,
    text: `취향이 잘 맞는 책 ${fits.length}권 중 ${unseen.length}권(${pct(unseen.length, fits.length)}%)은 관련 질문의 AI 답변에 한 번도 나오지 않았어요.`,
    short: `취향이 잘 맞는 책의 ${pct(unseen.length, fits.length)}%는 관련 질문의 AI 답변에 없었어요.`,
    how: `다른 책에서 추천 점수 ${GOOD}점 이상으로 이어지는 책을 모두 모아, 갈래가 맞는 질문의 AI 답변에 나왔는지 하나씩 확인했어요.`, url: data.genrankUrl});
  const missing = data.books.filter(absent), other = missing.filter(b => b.exposure.elsewhere);
  if (other.length) out.push({
    text: `관련 답변에 없던 책 ${missing.length}권 가운데 ${other.length}권은 다른 질문의 답변이나 순위에만 나왔어요.`,
    how: `책갈래의 책 ${data.books.length}권을 갈래가 맞는 질문에서 먼저 찾고, 없으면 다른 도서 질문의 답변과 주간 순위에서도 찾았어요.`, url: data.genrankUrl});
  const rate = b => b.exposure.mentions / b.exposure.responses;
  const top = data.books.filter(b => b.exposure.status === 'measured').sort((a, b) => rate(b) - rate(a))[0], asked = top && questionsOf(data, top).sort((a, b) => b.mentions / b.responses - a.mentions / a.responses)[0];
  if (asked && rate(top) >= OFTEN) out.push({
    text: `『${top.title}』, AI가 가장 자주 말한 책이에요. 관련 답변 ${top.exposure.responses}개 중 ${top.exposure.mentions}개에 나왔어요.`,
    how: `책마다 관련 답변에 나온 비율을 견줬어요. 이 책은 “${asked.text}”라는 질문의 답변 ${asked.responses}개 중 ${asked.mentions}개에 나왔어요.`, url: asked.url});
  const {top: places, chains} = cafes?.national ?? {};
  if (chains > places / 2) out.push({
    text: `전국 카페를 물으면 AI가 말한 상위 ${places}곳 중 ${chains}곳이 프랜차이즈예요.`,
    how: '그래서 카페는 지역마다 따로 물은 답변에서 프랜차이즈를 빼고 골라요.', url: 'https://www.genrank.com/ko-kr/c/places-cafes', week: cafes.weekStart});
  return out.map(f => ({week: data.weekStart, ...f}));
}
