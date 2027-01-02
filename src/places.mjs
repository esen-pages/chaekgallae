// 책에 어울리는 카페 한 곳과 노래 한 곡을 고른다. 책 추천이 끝난 다음에 쓰며, 책의 점수와 순서는 바꾸지 않는다.
// 카페와 음악 자료를 못 받아도 책 추천은 계속되도록 파일을 따로 읽는다.
import {joinWords} from './words.mjs';

/** 분위기, 지역, 카페, 음악 자료. 못 받은 파일은 null이므로 화면에서 그 부분만 안내한다. */
export async function loadPlaces(base = import.meta.url) {
  const get = async name => { try { const r = await fetch(new URL(`./${name}.json`, base)); return r.ok ? await r.json() : null; } catch { return null; } };
  const [moods, regions, cafes, music] = await Promise.all(['moods', 'regions', 'cafes', 'music'].map(get));
  return {moods, regions, cafes, music};
}

/** 두 지점 사이의 거리(km). 지구를 공으로 보고 계산한다. */
export function distance(a, b) {
  const rad = d => d * Math.PI / 180, h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/**
 * 내 위치에서 km 안에 걸친 지역을 가까운 순서로 돌려준다. 지역도 대략적인 원으로 본다.
 * 걸친 지역이 없으면 가장 가까운 한 곳을 주고 nearest를 true로 한다.
 */
export function regionsIn(regions, here, km) {
  const list = regions.map(r => { const away = distance(here, r); return {...r, away, edge: away - r.km}; }).sort((a, b) => a.away - b.away);
  const inside = list.filter(r => r.edge <= km);
  return inside.length ? {nearest: false, regions: inside} : {nearest: true, regions: [...list].sort((a, b) => a.edge - b.edge).slice(0, 1)};
}

/** 책의 주제를 분위기로 바꾼다. 여러 주제가 가리키는 분위기일수록 앞에 온다. */
export const moodsOf = (moods, book) => moods.map(m => ({id: m.id, label: m.label, music: m.music, themes: book.themes.filter(t => m.themes.includes(t))}))
  .filter(m => m.themes.length).sort((a, b) => b.themes.length - a.themes.length);

const story = mood => `${joinWords(mood.themes.slice(0, 2))} 이야기`;

/**
 * 범위 안에서 책과 가장 잘 맞는 카페 한 곳. area는 regionsIn의 결과, used는 이미 다른 책과 짝지은 카페의 slug다.
 * 맞는 분위기가 많은 곳, AI 답변에 더 많이 나온 곳, 가까운 지역 순서로 고른다. 카페 자료가 없으면 null이다.
 */
export function pickCafe({moods, cafes}, book, area, used = new Set()) {
  const want = moodsOf(moods, book), byId = new Map(cafes.regions.map(r => [r.id, r]));
  const all = area.regions.flatMap(({id}, near) => (byId.get(id)?.cafes ?? []).map(cafe => {
    const hits = want.filter(m => cafe.moods.includes(m.id));
    return {cafe, region: byId.get(id), near, hits, fit: hits.reduce((s, m) => s + m.themes.length, 0)};
  })).sort((a, b) => b.fit - a.fit || b.cafe.n - a.cafe.n || a.near - b.near);
  const pick = all.find(c => !used.has(c.cafe.slug)) ?? all[0]; // 남은 카페가 없을 때만 다시 쓴다
  if (!pick) return null;
  const {cafe, region, hits} = pick;
  return {
    slug: cafe.slug, name: cafe.name, regionId: region.id, region: region.name, mentions: cafe.n, responses: region.of, weekStart: cafes.weekStart,
    moods: hits.map(m => m.label), nearest: area.nearest, url: entityUrl(cafe.slug), questionUrl: region.question && questionUrl(region.question), maps: mapLinks(region, cafe.name),
    // 맞는 분위기가 없으면 까닭을 꾸미지 않는다.
    why: hits.length ? `${story(hits[0])}에 어울리는 ${hits[0].label} 카페예요.` : '이 지역을 물었을 때 AI 답변에 나온 카페예요.',
  };
}

/** 책 번호로 만든 일정한 수. 같은 분위기의 질문이 여럿일 때 책마다 다른 곳에서 시작하되, 다시 열어도 그대로이게 한다. */
const seed = id => [...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);

/** 책과 분위기가 맞는 노래 한 곡. 지도에 이미 나온 장르(usedGenres)와 아티스트(used)는 되도록 피하고, 곡을 아는 아티스트를 먼저 고른다. */
export function pickArtist({moods, music}, book, used = new Set(), usedGenres = new Set()) {
  const bySlug = new Map(music.questions.map(q => [q.slug, q]));
  const all = moodsOf(moods, book).flatMap(mood => {
    const list = mood.music.map(slug => bySlug.get(slug)).filter(Boolean), from = seed(book.id) % (list.length || 1);
    return [...list.slice(from), ...list.slice(0, from)].map(question => ({mood, question}));
  });
  const fresh = all.filter(c => !usedGenres.has(c.question.genre));
  // 새 아티스트의 곡 → 이미 나온 아티스트의 곡 → 곡을 모르는 아티스트 순서로 찾는다.
  for (const ok of [a => a.song && !used.has(a.slug), a => a.song, a => !used.has(a.slug), () => true]) for (const {mood, question} of [...fresh, ...all]) {
    const artist = question.artists.find(ok); // 답변에 많이 나온 순서로 저장되어 있다
    if (artist) return {
      slug: artist.slug, name: artist.name, song: artist.song ?? null, genre: question.genre, mentions: artist.n, responses: question.of, weekStart: music.weekStart,
      question: question.text, questionUrl: questionUrl(question.slug), mood: mood.label, url: entityUrl(artist.slug), listen: 'https://www.youtube.com/results?search_query=' + encodeURIComponent([artist.name, artist.song].filter(Boolean).join(' ')),
      why: `${story(mood)}의 분위기에 맞춰 ${question.genre}에서 골랐어요.`,
    };
  }
  return null;
}

const questionUrl = slug => 'https://www.genrank.com/ko-kr/q/' + encodeURIComponent(slug);
/** 그 지역의 카페를 물은 GenRank 질문 페이지. 자료가 없으면 null이다. */
export const cafeQuestion = (cafes, regionId) => { const q = cafes?.regions.find(r => r.id === regionId)?.question; return q ? questionUrl(q) : null; };
const entityUrl = slug => 'https://www.genrank.com/ko-kr/e/' + encodeURIComponent(slug);
/** 지역과 카페 이름으로 검색한 지도 화면. '서구', '중구'처럼 여러 도시에 있는 이름에는 도시를 함께 적는다. */
export function mapLinks({name, parent}, cafe) {
  const q = encodeURIComponent(`${name.length === 2 && parent ? parent + ' ' : ''}${name} ${cafe}`);
  return {naver: 'https://map.naver.com/p/search/' + q, kakao: 'https://map.kakao.com/?q=' + q};
}
