import {readFileSync} from 'node:fs';

// 책 표 읽기, 제목 비교, 장르 나누기에 쓰는 순수 함수.
export const clean = s => s.normalize('NFKC').toLowerCase().replace(/\([^()]*\)/g, '').replace(/[^\p{L}\p{N}]/gu, '');

/** 화면에 쓸 제목. 위키백과가 구분용으로 붙인 괄호를 뗀다. */
export const displayTitle = title => title.replace(/\s*\([^()]*\)$/, '');

// 답변에서 다르게 적히는 제목
const ALIASES = {
  '율리시스': ['율리시즈'], '삼국지연의': ['삼국지'], '매디슨 카운티의 다리': ['메디슨 카운티의 다리'],
  '사피엔스': ['Sapiens'], '아주 작은 습관의 힘': ['Atomic Habits'], '습관의 힘': ['The Power of Habit'], '원씽': ['The One Thing', '원띵'], '딥 워크': ['Deep Work'],
  '그릿': ['Grit'], '설득의 심리학': ['Influence'], '생각에 관한 생각': ['Thinking, Fast and Slow'], '상식 밖의 경제학': ['Predictably Irrational'], '비폭력 대화': ['Nonviolent Communication'],
  '돈의 심리학': ['The Psychology of Money'], '전설로 떠나는 월가의 영웅': ['One Up on Wall Street'], '린 스타트업': ['The Lean Startup'], '비커밍': ['Becoming', '미셸 오바마: 비커밍'],
  '배움의 발견': ['Educated', '에듀케이티드', '에듀케이티드: 타라 웨스트오버'], '자유를 향한 머나먼 길': ['Long Walk to Freedom'], '맬컴 엑스 자서전': ['말콤 X의 자서전', 'The Autobiography of Malcolm X'],
  '스티브 잡스': ['Steve Jobs'], '일론 머스크': ['Elon Musk'], '슈독': ['Shoe Dog', '슈 독'], '거의 모든 것의 역사': ['거의 모든 것의 짧은 역사', 'A Short History of Nearly Everything'],
  '블루 오션 전략': ['Blue Ocean Strategy'], '성공하는 사람들의 7가지 습관': ['성공하는 사람들의 7가지 습관 30주년 뉴에디션'], '이 땅에 태어나서': ['이 땅에 태어나서 (정주영)'],
  '해리 포터와 마법사의 돌': ['해리 포터'], '지킬 박사와 하이드 씨': ['지킬 박사와 하이드'],
  '애크로이드 살인 사건': ['애크로이드 살해 사건'], '백년의 고독': ['백년 동안의 고독', 'One Hundred Years of Solitude'], '콜 미 바이 유어 네임': ['그해, 여름 손님', 'Call Me by Your Name'],
  '얼음과 불의 노래': ['왕좌의 게임', 'A Game of Thrones'], '미스트본': ['Mistborn'], '어둠의 왼손': ['The Left Hand of Darkness'], '부의 추월차선': ['The Millionaire Fastlane'], '역행자': ['역행자 확장판'],
  '마인드셋': ['Mindset'], '모든 주식을 소유하라': ['The Little Book of Common Sense Investing'], '권력의 조건': ['팀 오브 라이벌스', 'Team of Rivals'], '새뮤얼 존슨의 생애': ['존슨 전', '새뮤얼 존슨전', 'The Life of Samuel Johnson'],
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

const SHELF = {투자: '경제·경영', 경제: '경제·경영', 경영: '경제·경영', 자기계발: '자기계발·심리', 심리: '자기계발·심리', 과학: '과학', 역사책: '역사',
  회고록: '에세이·전기', 전기: '에세이·전기', 에세이: '에세이·전기', 인문: '인문·사회'};

/** 세 권의 장르를 섞을 때 쓰는 대표 장르 하나. 비소설은 표에 먼저 적은 갈래를 따른다. */
export function shelfOf({genres, reasons, fiction}) {
  if (!fiction) return genres.map(g => SHELF[g]).find(Boolean) ?? '인문·사회';
  if (genres.includes('어린이')) return '어린이·청소년 소설';
  if (genres.includes('과학 소설') || genres.includes('판타지')) return 'SF·판타지';
  if (reasons.mystery === 3) return '추리·미스터리';
  if (reasons.love === 3 && genres.includes('로맨스')) return '로맨스';
  if (reasons.history === 3) return '역사 소설';
  return '일반 소설';
}

/** data/books.psv: 책마다 주제어와 이유별 강도를 적은 표. */
export function readTable(text = readFileSync('data/books.psv', 'utf8')) {
  return text.split('\n').filter(l => l && !l.startsWith('#')).map(l => {
    const [title, author, themeText, reasonText, kinds = ''] = l.split('|');
    const split = s => s.split(',').map(t => t.trim()).filter(Boolean);
    const themes = split(themeText), reasons = Object.fromEntries(reasonText.trim().split(/\s+/).map(r => [r.slice(0, -1), Number(r.at(-1))]));
    const fiction = !split(kinds).includes('비소설');
    const genres = [...split(kinds), ...(fiction ? genresOf(themes, reasons) : [])];
    return {title, author: displayTitle(author), themes, reasons, fiction, genres, genre: shelfOf({genres, reasons, fiction})};
  });
}

/** data/intros.psv: 화면용 제목 → 책 소개 한 문장. */
export const readIntros = (text = readFileSync('data/intros.psv', 'utf8')) =>
  new Map(text.split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split('|')));
