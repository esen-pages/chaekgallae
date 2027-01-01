// 추천 점수 풀이: 추천 하나의 점수를 항목별로 나누고, 화면에 쓸 100점 기준으로 바꾼다. 점수를 새로 정하지는 않는다.
import {points} from '../../src/adapter.mjs';
import {displayTitle} from './books.mjs';
import {fitness, order} from './rank.mjs';

/** 항목을 정수로 반올림하되 합이 total과 같게 한다. 먼저 모두 내림하고, 남은 점수를 많이 깎인 항목부터 1점씩 돌려준다. */
export function roundTo(total, parts) {
  const exact = Object.entries(parts).filter(([, v]) => v), sum = exact.reduce((s, [, v]) => s + v, 0);
  // 1점이 100/3점이다. 합이 3점을 넘어 100점으로 잘린 추천은 그만큼 고르게 줄인다.
  const scale = Math.min(100 / 3, 100 / sum);
  const list = exact.map(([name, v]) => ({name, value: Math.floor(v * scale), lost: v * scale - Math.floor(v * scale)}));
  let left = total - list.reduce((s, x) => s + x.value, 0);
  for (const x of [...list].sort((a, b) => b.lost - a.lost)) if (left > 0) { x.value++; left--; }
  return Object.fromEntries(list.map(x => [x.name, x.value]));
}

/** data: catalog.json, table: 책 표. (책, 이유, 추천 책) → {parts, shown, shared, focus}를 돌려주는 함수를 만든다. */
export function explainer(data, table) {
  const rows = new Map(table.map(b => [displayTitle(b.title), b]));
  const books = new Map(data.books.map(b => [b.id, {...rows.get(b.title), exposure: b.exposure}]));
  const measure = fitness([...books.values()]);
  return (bookId, reasonId, candidateId) => {
    const group = data.groups.find(g => g.bookId === bookId && g.reasonId === reasonId), to = books.get(candidateId);
    // 추천을 만들 때와 같은 함수로 다시 계산한다.
    const [{parts, score, shared}] = order([{exposure: to.exposure, ...measure(books.get(bookId), to, reasonId, group.focus)}]);
    return {parts, score, shown: roundTo(points(Number(score.toFixed(3))), parts), shared, focus: shared.filter(t => group.focus.includes(t))};
  };
}
