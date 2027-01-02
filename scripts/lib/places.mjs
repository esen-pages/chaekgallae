// AI 답변에서 카페와 분위기, 아티스트를 뽑는 계산. 파일을 읽거나 쓰지 않는다.
// 답변 원문은 돌려주지 않는다. 미리 정해 둔 분위기 이름과 나온 횟수만 남긴다.

// 비교용 이름: 띄어쓰기와 기호를 없앤다. "카페 이르리"와 "카페이르리"를 같게 본다.
const norm = s => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
const noParen = s => s.replace(/\(.*?\)/g, '');

// 지점이 많아 지도에서 어느 곳인지 찾기 어려운 프랜차이즈. 책과 짝지을 카페에서 뺀다.
const CHAINS = /^(스타벅스|투썸|메가커피|메가MGC|컴포즈|빽다방|이디야|더벤티|할리스|파스쿠찌|커피빈|폴바셋|뚜레쥬르|파리바게|엔제리너스|매머드)|파스쿠찌$/;
export const isChain = name => CHAINS.test(name.trim());

// 카페 한 곳이 아니라 거리, 동네, 공원, 쇼핑몰인 이름. 이름의 모양만으로 확실한 것은 '○○ 카페거리'와 '○○리단길'뿐이다.
// '카페152길'이나 '카페 글린공원'처럼 길이나 공원으로 끝나는 진짜 카페가 있어, 나머지는 답변을 읽고 확인한 이름만 적는다.
const AREA = /카페\s*거리$|^\S+리단길$/;
const AREAS = new Set(['마산 구산면', '지금지구', '다산 법조단지', '전포공구길', '성안길', '호수공원 가로수길', '화랑대 철도공원', '노원기차마을', '강동중앙도서관',
  '현대프리미엄아울렛 스페이스원', '커먼그라운드', '중랑망우공간', '산골수목원', '진주빛마루', '뮤지엄 산'].map(norm));
export const isArea = name => AREA.test(noParen(name).trim()) || AREAS.has(norm(noParen(name)));

// GenRank 음악 카테고리를 화면에 쓸 짧은 장르 이름으로 바꾼다.
export const GENRES = {pop: '팝', rnb: '알앤비·소울', ost: 'OST', hiphop: '힙합', rock: '록', indie: '인디', electronic: '일렉트로닉', kpop: '케이팝', latin: '라틴',
  classical: '클래식', jazz: '재즈', country: '컨트리', world: '월드·국악', african: '아프리카', indian: '인도', trot: '트로트', ballad: '발라드', jpop: '제이팝'};

// "카페 전망"과 "전망 (카페)"처럼 흔한 말만 다른 이름을 같게 본다.
const core = s => norm(noParen(s)).replace(/카페|커피|베이커리|본점$|cafe|coffee/g, '') || norm(s);

// 답변에서 카페를 찾을 때 쓸 이름들. 한 글자는 다른 낱말에 섞이기 쉬워 쓰지 않는다.
function aliases(name) {
  const plain = noParen(name).trim(), noBranch = plain.replace(/\s+\S+점$/, '');
  return [...new Set([name, plain, noBranch, core(name)].map(norm))].filter(a => a.length >= 2);
}

// 설명 안의 항목 이름. 새 카페가 아니라 바로 앞 카페의 설명이 이어지는 줄이다.
const LABEL = /^(특징|위치|추천|메뉴|분위기|포인트|대표|주소|시그니처|영업|장점|참고|공간|인테리어|한줄|운영)/;
const CLOSING = /알려\s?주시면|드릴게요|방문 전|영업시간(과|이나|은) /;

/** 답변 한 개를 줄마다 나눠, 카페 id마다 그 카페만 설명한 글을 모은다. */
export function textByCafe(text, entities) {
  const names = entities.map(e => ({id: e.id, keys: aliases(e.name)})), out = new Map();
  let now = null, headed = false; // 지금 설명하고 있는 카페, 그 이름이 제목 줄(#)에 나왔는지
  for (const raw of text.replace(/\(\[.*?\]\(.*?\)\)|\]\(.*?\)|https?:\/\/\S+/g, ' ').split('\n')) {
    const line = raw.replace(/^[\s>*#\-•·\d.)]+/, ''), key = norm(line);
    if (!key) { if (/^\s*-{3,}/.test(raw)) now = null; continue; }
    const hits = names.filter(n => n.keys.some(k => key.includes(k)));
    if (hits.length) {
      // 줄 맨 앞에 이름이 있으면 그 카페의 설명이다. 여러 카페를 한꺼번에 말한 줄은 쓰지 않는다.
      const first = hits.filter(n => n.keys.some(k => key.startsWith(k)));
      const others = hits.filter(n => !first.includes(n));
      now = others.length ? null : first.length === 1 ? first[0] : hits.length === 1 ? hits[0] : null;
      headed = /^\s*#/.test(raw);
    } else {
      // 이름이 없는 줄은 항목 이름으로 시작하거나, 안쪽으로 들여 썼거나, 제목 아래의 글일 때만 이어지는 설명으로 본다.
      const label = LABEL.test(line.replace(/\*/g, '')), bold = /^\s*([*\-•]|\d+[.)])\s*\*\*/.test(raw);
      const follows = label || (!bold && (/^\s{2,}\S/.test(raw) || headed));
      if (!follows || /^\s*[#|]/.test(raw) || CLOSING.test(line)) now = null;
    }
    if (!now) continue;
    // 카페 이름에 든 "숲", "정원" 같은 말은 분위기로 세지 않는다.
    let body = line;
    for (const e of entities) if (e.id === now.id) for (const n of [e.name, noParen(e.name).trim()]) body = body.replaceAll(n, ' ');
    if (/\*\*/.test(raw)) body = body.replace(/^\*{0,2}[^*]*\*\*/, m => LABEL.test(m.replace(/\*/g, '')) ? m : ' ');
    out.set(now.id, (out.get(now.id) ?? '') + ' ' + body);
  }
  return out;
}

/** 글에 나온 분위기 id. "조용하지는 않아요"나 "바다 카페와는 달라요"처럼 바로 뒤에서 아니라고 하면 세지 않는다. */
export function moodsIn(text, moods) {
  return moods.filter(m => m.words.some(w => {
    for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1))
      if (!/않|아니|어렵|없|[와과]는/.test(text.slice(i + w.length, i + w.length + 10))) return true;
    return false;
  })).map(m => m.id);
}

const answersOf = result => result.responses.filter(r => r.status === 'ok');
const answerEntities = r => r.entities.filter(e => e.role === 'answer');

/** 한 지역의 카페: 많이 나온 순서로 limit곳. n은 그 카페가 나온 답변 수다. */
export function cafesOf(result, moods, limit = 20) {
  const found = new Map();
  for (const [index, r] of answersOf(result).entries()) {
    const list = answerEntities(r), texts = textByCafe(r.response_text, list);
    for (const e of list) {
      if (isChain(e.name) || isArea(e.name)) continue;
      const key = core(e.name), c = found.get(key) ?? {slug: e.slug, name: e.name, answers: new Set(), moods: new Set(), rank: 99};
      c.answers.add(index); // 한 답변에 여러 번 나와도 한 번으로 센다
      c.rank = Math.min(c.rank, e.rank ?? 99);
      for (const id of moodsIn(texts.get(e.id) ?? '', moods)) c.moods.add(id);
      found.set(key, c);
    }
  }
  return [...found.values()]
    .sort((a, b) => b.answers.size - a.answers.size || (b.moods.size > 0) - (a.moods.size > 0) || a.rank - b.rank || (a.slug < b.slug ? -1 : 1))
    .slice(0, limit)
    .map(c => ({slug: c.slug, name: c.name, n: c.answers.size, moods: moods.map(m => m.id).filter(id => c.moods.has(id))}));
}

/** 음악 질문 하나의 아티스트: 답변 두 개 이상에 나온 팀만 많이 나온 순서로 limit팀. */
export function artistsOf(result, limit = 6) {
  const found = new Map();
  for (const r of answersOf(result)) for (const [id, e] of new Map(answerEntities(r).map(e => [e.id, e]))) {
    const a = found.get(id) ?? {slug: e.slug, name: e.name, n: 0};
    a.n++; found.set(id, a);
  }
  return [...found.values()].filter(a => a.n >= 2).sort((a, b) => b.n - a.n || (a.slug < b.slug ? -1 : 1)).slice(0, limit);
}
