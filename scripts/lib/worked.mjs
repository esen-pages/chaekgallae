// 추천 원리에 보이는 점수 계산 예시. 실제 추천 하나를 골라 항목별 점수와 세 권을 고른 차례를 글로 푼다. 빌드할 때마다 그 주 자료로 다시 만든다.
import {points, recommend} from '../../src/adapter.mjs';
import {joinWords} from '../../src/words.mjs';
import {lowExposure, TIE} from './rank.mjs';

const START = '데미안';
const kindName = k => k === 'fiction' ? '소설' : '비소설';

/** explain은 explainer의 결과다. 『데미안』이 자료에서 빠지면 추천이 세 권인 첫 책으로 대신한다. */
export function workedExample(data, explain) {
  const books = new Map(data.books.map(b => [b.id, b]));
  const full = data.groups.filter(g => recommend(data, g).items.length === 3);
  const top = list => list.toSorted((a, b) => b.candidates[0].score - a.candidates[0].score)[0];
  const group = top(full.filter(g => books.get(g.bookId).title === START)) ?? full[0];
  if (!group) return null;
  const from = books.get(group.bookId), {items} = recommend(data, group), to = items[0].book;
  const {shown, shared, focus} = explain(from.id, group.reasonId, to.id), e = items[0].exposure;
  const reason = data.reasons.find(r => r.id === group.reasonId).label;
  const ai = e.status === 'measured' ? `관련 AI 답변 ${e.responses}개 중 ${e.mentions}개에 나왔어요. 적게 나올수록 많이 더해요.`
    : `${e.status === 'unobserved' ? `관련 AI 답변 ${e.responses}개에 한 번도 나오지 않았어요` : '제목이 겹치거나 답변이 부족해 판단을 보류했어요'}. 이런 책은 최대 ${Math.round(TIE / 3 * 100)}점의 절반(${Math.round(TIE * lowExposure(e) / 3 * 100)}점)만 더해요.`;
  const rows = [
    {name: '겹치는 주제', value: shown.overlap ?? 0, text: shared.length ? `두 책에 모두 있는 주제: ${shared.join(', ')}. 드문 주제일수록 크게 쳐요.` : '겹치는 주제가 없어요.'},
    {name: '이유가 뚜렷함', value: shown.reason ?? 0, text: `‘${reason}’ 면이 『${to.title}』에서 두드러지는 만큼 더해요.`},
    {name: '고른 주제', value: shown.focus ?? 0, text: focus.length ? `고른 이유에 담긴 주제(${focus.join(', ')})를 함께 다뤄요.` : '고른 이유에 담긴 주제는 겹치지 않아요.'},
    {name: 'AI가 덜 말한 책', value: shown.ai ?? 0, text: ai},
    {name: '다른 장르', value: shown.genre ?? 0, text: from.genre === to.genre ? `두 책의 장르(${from.genre})가 같아 더하지 않아요.` : `장르가 달라요: ${from.genre} → ${to.genre}`},
  ];
  // 세 권을 고른 차례. recommend는 점수 순서로 돌려주므로 까닭은 책의 분야와 장르로 적는다.
  const picks = items.map((i, n) => ({title: i.book.title, genre: i.book.genre, points: points(i.score),
    why: !n ? '점수가 가장 높은 책이에요.' : n === 2 && i.book.kind !== from.kind && items.slice(0, n).every(x => x.book.kind === from.kind) ? `${kindName(from.kind)}만 이어지지 않게 고른 ${kindName(i.book.kind)}이에요.`
      : items.slice(0, n).every(x => x.book.genre !== i.book.genre) ? '앞의 책과 장르가 달라요.' : '남은 책 중 점수가 높아요.'}));
  // 둘째 책보다 점수가 높은데도 첫 책과 장르가 같아서 건너뛴 책
  const picked = new Set(items.map(i => i.book.id));
  const skipped = group.candidates.filter(c => !picked.has(c.bookId) && c.score > items[1].score && books.get(c.bookId).genre === to.genre).map(c => ({title: books.get(c.bookId).title, points: points(c.score)}));
  return {from: from.title, to: to.title, reason: joinWords(group.focus.slice(0, 2)) || reason, total: points(items[0].score), rows, genre: to.genre, picks, skipped};
}
