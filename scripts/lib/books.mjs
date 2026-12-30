import {readFileSync} from 'node:fs';

// 책 판별과 제목 비교에 쓰는 순수 함수.
const FICTION = /소설|동화|문학 작품|시집|수필집/;
const NOT_BOOK = /동음이의|영화$|드라마$|만화|애니메이션|등장인물|소설가|작가$|라이트 노벨|시리즈$|비디오 게임|뮤지컬|웹툰|음반/;

export function isBook({title, intro, tags}) {
  return Boolean(intro)
    && tags.some(t => FICTION.test(t))
    && !tags.some(t => NOT_BOOK.test(t) && !/영화화|드라마화|원작/.test(t))
    && !/목록$|시리즈$/.test(title);
}

export const clean = s => s.normalize('NFKC').toLowerCase().replace(/\([^()]*\)/g, '').replace(/[^\p{L}\p{N}]/gu, '');

/** 화면에 쓸 제목. 위키백과가 구분용으로 붙인 괄호를 뗀다. */
export const displayTitle = title => title.replace(/\s*\([^()]*\)$/, '');

// 답변에서 다르게 적히는 제목
const ALIASES = {
  '율리시스': ['율리시즈'], '삼국지연의': ['삼국지'], '매디슨 카운티의 다리': ['메디슨 카운티의 다리'],
  '해리 포터와 마법사의 돌': ['해리 포터'], '지킬 박사와 하이드 씨': ['지킬 박사와 하이드'],
};

/** 비교용 제목들: 전체 제목, 부제를 뗀 제목, 영어 제목. */
export function titleKeys(...names) {
  return new Set(names.filter(Boolean).flatMap(n => [n, n.split(/\s*[:：–—]\s*/)[0], n.replace(/\s*시리즈$/, ''), ...(ALIASES[displayTitle(n)] ?? [])]).map(clean).filter(k => k.length > 0));
}

/** 위키백과 분류에는 장르가 빠진 책이 많아 표의 주제어와 이유로 채운다. */
function genresOf(themes, reasons) {
  const has = (...list) => list.some(t => themes.includes(t));
  return [
    reasons.love >= 2 && has('사랑의 갈등', '금지된 사랑', '첫사랑', '결혼') && '로맨스',
    reasons.mystery >= 2 && '추리',
    reasons.world >= 2 && has('마법') && '판타지',
    reasons.world >= 2 && has('우주', '과학의 힘', '과학과 윤리', '인공지능', '전체주의') && '과학 소설',
  ].filter(Boolean);
}

/** data/books.psv: 책마다 주제어와 이유별 강도를 적은 표. */
export function readTable(text = readFileSync('data/books.psv', 'utf8')) {
  return text.split('\n').filter(l => l && !l.startsWith('#')).map(l => {
    const [title, author, themeText, reasonText, kinds = ''] = l.split('|');
    const split = s => s.split(',').map(t => t.trim()).filter(Boolean);
    const themes = split(themeText), reasons = Object.fromEntries(reasonText.trim().split(/\s+/).map(r => [r.slice(0, -1), Number(r.at(-1))]));
    return {
      title, author: displayTitle(author), themes, reasons, genres: [...split(kinds), ...genresOf(themes, reasons)],
    };
  });
}
