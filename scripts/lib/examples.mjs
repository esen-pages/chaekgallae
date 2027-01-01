// 시작 화면의 예시 고르기: AI가 자주 말한 책에서, 실제 추천으로 이어지는 덜 말한 책으로.
import {getReasons, recommend} from '../../src/adapter.mjs';

const rate = e => e.mentions / e.responses; // 언급 비율: 관련 답변 중 이 책이 나온 비율
const measured = e => e.status === 'measured';

/** 시작 책의 모든 이유에서 나온 실제 추천 중, 조건에 맞고 언급 비율이 가장 낮은 책과 그 책으로 이어 준 이유를 찾는다. */
function quietest(data, from, used) {
  return getReasons(data, from.id)
    .flatMap(r => recommend(data, {bookId: from.id, reasonId: r.id}).items.map(i => ({to: i.book, reason: r})))
    .filter(({to: b}) => measured(b.exposure) && b.author !== from.author && !used.has(b.id) && rate(b.exposure) < rate(from.exposure) / 2)
    .sort((a, b) => rate(a.to.exposure) - rate(b.to.exposure))[0];
}

/** [{from, to, reason}]을 최대 count개 돌려준다. 소설과 비소설을 번갈아 고르고, 맞는 책이 모자라면 있는 만큼만 준다. */
export function pickExamples(data, count = 6) {
  const often = kind => data.books.filter(b => b.kind === kind && measured(b.exposure)).sort((a, b) => rate(b.exposure) - rate(a.exposure));
  const lines = [often('fiction'), often('nonfiction')]; // 자주 말한 책부터 선 두 줄
  const used = new Set(), authors = new Set(), out = [];
  for (let turn = 0; out.length < count && lines.some(l => l.length); turn++) {
    const line = lines[turn % 2];
    while (line.length) {
      const from = line.shift();
      if (used.has(from.id) || authors.has(from.author)) continue; // 같은 책, 같은 시작 작가는 한 번만
      const found = quietest(data, from, used);
      if (!found) continue;
      used.add(from.id).add(found.to.id);
      authors.add(from.author);
      out.push({from, ...found});
      break; // 하나 골랐으면 다른 줄로 넘어간다
    }
  }
  return out;
}
