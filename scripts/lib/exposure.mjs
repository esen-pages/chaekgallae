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

/** 질문이 이름을 댄 장르를 책이 모두 갖고 있으면 관련 질문이다. */
export function isRelated(text, tags) {
  if (!FICTION.test(text) || NOT_FICTION.test(text)) return false;
  return GENRES.every(([, inQuestion, inTags]) => !inQuestion.test(text) || tags.some(t => inTags.test(t)));
}

export function buildExposure({results, rankings, books}) {
  const owners = new Map(); // 제목 → 그 제목을 가진 책 수
  for (const b of books) for (const k of titleKeys(b.title)) owners.set(k, (owners.get(k) ?? 0) + 1);
  const questions = results.map(r => ({
    text: r.question.text,
    answers: r.responses.filter(a => a.status === 'ok').map(a =>
      new Set(a.entities.filter(e => (e.role ?? 'answer') === 'answer').flatMap(e => [...titleKeys(e.name)]))),
  }));
  const ranked = new Set(rankings.flatMap(e => [...titleKeys(e.name)]));
  const named = new Set(questions.flatMap(q => q.answers.flatMap(a => [...a])));

  return book => {
    const keys = [...titleKeys(book.title, book.en)];
    const related = questions.filter(q => isRelated(q.text, book.tags));
    const answers = related.flatMap(q => q.answers);
    const mentions = answers.filter(a => keys.some(k => a.has(k))).length;
    const ambiguous = [...titleKeys(book.title)].some(k => owners.get(k) > 1 );
    const cause = ambiguous ? 'ambiguous_title' : answers.length < MIN_RESPONSES ? 'insufficient_sample' : null;
    return {
      exposure: {
        status: cause ? 'pending' : mentions ? 'measured' : 'unobserved',
        mentions: cause ? null : mentions,
        responses: answers.length,
        cause,
        scope: `이 책과 갈래가 맞는 도서 질문 ${related.length}개`,
        // 관련 질문 밖에서 언급된 책을 '한 번도 안 나온 책'처럼 다루지 않기 위한 표시
        ...(!cause && !mentions && keys.some(k => ranked.has(k) || named.has(k)) && {elsewhere: true}),
      },
    };
  };
}
