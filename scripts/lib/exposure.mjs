// AI 노출도: 책과 장르가 맞는 질문의 유효 응답 중 그 책을 언급한 응답의 비율.
import {titleKeys} from './books.mjs';

export const MIN_RESPONSES = 12; // 이보다 적으면 판단을 보류한다.

const GENRES = [
  ['SF', /SF|과학 ?소설|공상 ?과학/i, /과학 소설|SF|디스토피아/],
  ['추리·스릴러', /추리|스릴러|미스터리|범죄|탐정/, /추리|범죄|스릴러|미스터리|탐정/],
  ['판타지', /판타지|환상/, /판타지|환상/],
  ['공포', /공포|호러/, /공포|호러|고딕/],
  ['로맨스', /로맨스|연애|사랑/, /연애|로맨스|사랑/],
  ['역사', /역사/, /역사/],
  ['성장', /성장/, /성장/],
  ['어린이', /어린이|동화|초등|아이/, /아동|동화|어린이/],
  ['한국', /한국|국내/, /한국|대한민국/],
  ['일본', /일본/, /일본/],
  ['단편', /단편/, /단편/],
  ['노벨문학상', /노벨 ?문학상/, /노벨문학상/],
  ['영미', /영미/, /영국|미국/],
];
const FICTION = /술술 읽히는|베스트셀러|어린이 책|초등학생 필독서|소설|문학|동화|SF|추리|스릴러|판타지|미스터리/i;
const NOT_FICTION = /자기 ?계발|경제|투자|재테크|경영|과학책|교양|에세이|만화|웹툰|웹소설|그림책|작가는|역사책|문제집|교재|요리|육아/;

// 비소설은 주제 질문이 서로 달라서, 책의 갈래 중 하나라도 묻는 질문이면 관련 질문이다.
const TOPICS = {
  자기계발: /자기 ?계발|습관/, 심리: /심리학|인간관계/, 과학: /과학 교양/, 역사책: /역사책/, 경제: /경제 흐름/, 투자: /주식|부자 마인드/,
  경영: /비즈니스|창업가|마케터|리더십/, 인문: /인문학/, 회고록: /회고록/, 전기: /전기|자서전|평전/, 에세이: /에세이/,
};
const ANY_NONFICTION = /논픽션|술술 읽히는|베스트셀러/;

/** 질문이 이름을 댄 장르를 책이 모두 갖고 있으면 관련 질문이다. */
export function isRelated(text, tags) {
  if (tags.includes('비소설')) return ANY_NONFICTION.test(text) || tags.some(t => TOPICS[t]?.test(text));
  if (!FICTION.test(text) || NOT_FICTION.test(text)) return false;
  return GENRES.every(([, inQuestion, inTags]) => !inQuestion.test(text) || tags.some(t => inTags.test(t)));
}

export function buildExposure({results, rankings, books}) {
  const owners = new Map(); // 제목 → 그 제목을 가진 책 수
  for (const b of books) for (const k of titleKeys(b.title)) owners.set(k, (owners.get(k) ?? 0) + 1);
  const questions = results.map(r => ({
    slug: r.question.slug, text: r.question.text,
    answers: r.responses.filter(a => a.status === 'ok').map(a =>
      new Set(a.entities.filter(e => (e.role ?? 'answer') === 'answer').flatMap(e => [...titleKeys(e.name)]))),
  })).filter(q => q.answers.length); // 유효한 답변이 없는 질문은 셀 것이 없어 뺀다
  const ranked = new Set(rankings.flatMap(e => [...titleKeys(e.name)]));
  const named = new Set(questions.flatMap(q => q.answers.flatMap(a => [...a])));

  const count = book => {
    const keys = [...titleKeys(book.title, book.en)];
    // 질문마다 이 책이 나온 답변 수를 센다. 책 전체 숫자는 이 수를 모두 더한 값이다.
    const related = questions.map((q, index) => ({q, index})).filter(({q}) => isRelated(q.text, book.tags))
      .map(({q, index}) => ({index, responses: q.answers.length, mentions: q.answers.filter(a => keys.some(k => a.has(k))).length}));
    const responses = related.reduce((sum, r) => sum + r.responses, 0), mentions = related.reduce((sum, r) => sum + r.mentions, 0);
    const ambiguous = [...titleKeys(book.title)].some(k => owners.get(k) > 1 );
    const cause = ambiguous ? 'ambiguous_title' : responses < MIN_RESPONSES ? 'insufficient_sample' : null;
    return {
      exposure: {
        status: cause ? 'pending' : mentions ? 'measured' : 'unobserved',
        mentions: cause ? null : mentions,
        responses,
        cause,
        scope: `이 책과 갈래가 맞는 도서 질문 ${related.length}개`,
        // 관련 질문 밖에서 언급된 책을 '한 번도 안 나온 책'처럼 다루지 않기 위한 표시
        ...(!cause && !mentions && keys.some(k => ranked.has(k) || named.has(k)) && {elsewhere: true}),
      },
      // [질문 번호, 언급 수]를 많이 나온 질문부터 담는다. 판단 보류면 셈을 믿기 어려우므로 비운다.
      questions: cause ? [] : related.sort((a, b) => b.mentions - a.mentions).map(r => [r.index, r.mentions]),
    };
  };
  // 질문 번호가 가리키는 목록. AI 답변 원문은 빼고 질문 문장과 답변 수만 내보낸다.
  return Object.assign(count, {questions: questions.map(q => ({slug: q.slug, text: q.text, responses: q.answers.length}))});
}
