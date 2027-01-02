// 숫자 두 가지 이상을 합쳐 알게 된 사실을 한 문장으로 쓴다. 매주 자료로 다시 만들어지며, 조건에 맞지 않으면 null이다.
// 화면에서는 문장 옆에 GenRank 링크와 측정 주를 함께 적는다.
import {points} from './adapter.mjs';

const GOOD = 60;     // 추천 점수가 이만큼은 되어야 '잘 맞는다'고 쓴다. 추천된 책의 가운데 값이 약 62점이다.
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

/** 카페: 전국 순위 상위권의 절반 넘게가 프랜차이즈일 때만 쓴다. cafes는 cafes.json, cafe는 pickCafe의 결과다. */
export function cafeFact(cafes, cafe) {
  const {top, chains} = cafes?.national ?? {};
  if (!cafe || !(chains > top / 2)) return null;
  return `전국 카페를 물으면 AI는 프랜차이즈를 먼저 말해요. 상위 ${top}곳 중 ${chains}곳이 그래요. 여기는 ${cafe.region} 카페를 물었을 때 나온 곳이에요.`;
}
