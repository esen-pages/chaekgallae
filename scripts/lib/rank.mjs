// 후보 순서 정하기. 취향이 먼저이고, 비슷하게 맞는 책끼리만 AI 노출도가 순서를 바꾼다.
export const MIN_FIT = 0.5;     // 이보다 덜 맞으면 추천하지 않는다
export const HIGH_FIT = 1.2;
export const TIE = 0.35;        // 적합도 차이가 이보다 크면 노출도로 순서가 바뀌지 않는다
export const KEEP = 12;

/**
 * 두 책이 얼마나 맞는지 재는 함수를 만든다. 책은 {themes, reasons}.
 * 겹치는 주제가 드물수록, 그리고 고른 이유가 후보에서 두드러질수록 점수가 높다.
 */
export function fitness(books) {
  const count = new Map();
  for (const b of books) for (const t of b.themes) count.set(t, (count.get(t) ?? 0) + 1);
  const weight = t => Math.log(1 + books.length / count.get(t)) ** 2;
  const size = b => Math.sqrt(b.themes.reduce((s, t) => s + weight(t), 0));
  return (a, b, reasonId) => {
    const strength = b.reasons[reasonId] ?? 0;
    const shared = a.themes.filter(t => b.themes.includes(t)).sort((x, y) => weight(y) - weight(x));
    const overlap = shared.reduce((s, t) => s + weight(t), 0) / (size(a) * size(b));
    return {shared, fit: strength < 2 ? 0 : (strength - 2) * 0.5 + 2 * overlap};
  };
}

/** 노출이 낮을수록 1에 가깝다. 미관측과 판단 보류는 중립인 0.5다. */
export const lowExposure = e => e.status === 'measured' ? 1 - Math.min(1, e.mentions / e.responses / 0.5) : 0.5;

/** candidates: [{id, author, fit, exposure}] → 추천 순서. 같은 작가가 세 권 안에 겹치지 않게 뒤로 미룬다. */
export function order(candidates) {
  const left = candidates.filter(c => c.fit >= MIN_FIT)
    .map(c => ({...c, score: c.fit + TIE * lowExposure(c.exposure)}))
    .sort((a, b) => b.score - a.score);
  const out = [];
  while (left.length && out.length < KEEP) {
    const recent = out.slice(-2).map(c => c.author).filter(Boolean);
    const i = left.findIndex(c => !recent.includes(c.author));
    out.push(left.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}
