// 후보 순서 정하기. 취향이 먼저이고, 비슷하게 맞는 책끼리만 AI 노출도가 순서를 바꾼다.
import {spread} from '../../src/adapter.mjs';

const OVERLAP = 1.5;       // 겹치는 주제가 더할 수 있는 최대 점수
const OTHER_GENRE = 0.1; // 장르가 다르면 더한다. 비슷한 책만 이어지지 않게 한다
const MIN_FIT = 0.5;     // 이보다 덜 맞으면 추천하지 않는다
export const TIE = 0.5;        // 적합도 차이가 이보다 크면 노출도로 순서가 바뀌지 않는다
const KEEP = 16;         // 지금까지의 선택으로 다시 줄 세울 여유를 둔다
const PER_GENRE = 8;     // 후보가 한 장르로만 차지 않게 한다
const FOCUS = 0.3;       // 고른 이유에 적힌 주제를 후보도 다루면 더한다

/**
 * 두 책이 얼마나 맞는지 재는 함수를 만든다. 책은 {themes, reasons, genre}. focus는 이유에 적힌 주제들이다.
 * 겹치는 주제가 드물수록, 그리고 고른 이유가 후보에서 두드러질수록 점수가 높다.
 * parts는 점수를 이루는 항목이다: reason 이유가 뚜렷한 정도, overlap 겹치는 주제, focus 고른 이유의 주제, genre 다른 장르.
 */
export function fitness(books) {
  const count = new Map();
  for (const b of books) for (const t of b.themes) count.set(t, (count.get(t) ?? 0) + 1);
  const weight = t => Math.log(1 + books.length / count.get(t)) ** 2;
  const size = b => Math.sqrt(b.themes.reduce((s, t) => s + weight(t), 0));
  return (a, b, reasonId, focus = []) => {
    const strength = b.reasons[reasonId] ?? 0;
    const shared = a.themes.filter(t => b.themes.includes(t)).sort((x, y) => weight(y) - weight(x));
    const overlap = shared.reduce((s, t) => s + weight(t), 0) / (size(a) * size(b));
    const parts = {reason: (strength - 2) * 0.5, overlap: OVERLAP * overlap, focus: shared.some(t => focus.includes(t)) ? FOCUS : 0, genre: a.genre && b.genre && a.genre !== b.genre ? OTHER_GENRE : 0};
    return {shared, parts, fit: strength < 2 ? 0 : parts.reason + parts.overlap + parts.focus + parts.genre};
  };
}

/** 책의 주제를 가장 어울리는 이유 하나에 나눠 담는다. reasons: [{id, themes}] → {이유: 주제들} */
export function splitThemes(book, reasons) {
  const own = reasons.filter(r => book.reasons[r.id]), out = Object.fromEntries(own.map(r => [r.id, []]));
  const fits = t => own.filter(r => r.themes.includes(t));
  // 갈 곳이 적은 주제부터, 아직 주제가 적은 이유에 넣는다.
  for (const t of [...book.themes].sort((a, b) => fits(a).length - fits(b).length)) {
    const [r] = fits(t).sort((a, b) => out[a.id].length - out[b.id].length || book.reasons[b.id] - book.reasons[a.id]);
    if (r) out[r.id].push(t);
  }
  // 남는 주제가 없던 이유는 다른 이유와 같은 주제를 나눠 쓴다.
  for (const r of own) if (!out[r.id].length) out[r.id] = book.themes.filter(t => r.themes.includes(t));
  return out;
}

/** 노출이 낮을수록 1에 가깝다. 답변에 없던 책과 판단 보류는 중립인 0.5다. */
export const lowExposure = e => e.status === 'measured' ? 1 - Math.min(1, e.mentions / e.responses / 0.5) : 0.5;

/** candidates: [{id, author, genre, fit, exposure}] → 추천 순서. 같은 작가가 세 권 안에 겹치지 않게 뒤로 미룬다. */
export function order(candidates) {
  const count = new Map();
  const list = candidates.filter(c => c.fit >= MIN_FIT)
    .map(c => ({...c, ai: TIE * lowExposure(c.exposure)}))
    .map(({ai, ...c}) => ({...c, parts: {...c.parts, ai}, score: c.fit + ai})) // ai: AI가 덜 말한 만큼 더한 점수
    .sort((a, b) => b.score - a.score)
    .filter(c => !c.genre || count.set(c.genre, (count.get(c.genre) ?? 0) + 1).get(c.genre) <= PER_GENRE);
  return spread(list, c => c.author, KEEP);
}
