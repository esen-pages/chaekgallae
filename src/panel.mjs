// 지도 옆(휴대폰에서는 아래)의 책 패널. 소개, 이유, AI 언급, 카페, 음악 순서로 보이고, 추천 방법 전체는 how.mjs의 창에 둔다. 바꾸는 일은 app.mjs가 넘겨준 함수(act)에 맡긴다.
import {askedOf, getReasons, pickFocus, points, recommend} from './adapter.mjs';
import {joinWords} from './words.mjs';
import {el, icon, outLink} from './dom.mjs';
import {bookFact} from './facts.mjs';
import {bookLinks} from './shops.mjs';
import {cafeQuestion} from './places.mjs';
import {ROOT, bookIds, branchesOf, choices, chosenOf, isLiked, usedThemes} from './store.mjs';
import {bookColor, branchColor, freeTones, toneColor} from './mapview.mjs';
import {profileOf} from './taste.mjs';

export const branchName = (data, b) => joinWords(b.focus ?? []) || (data.reasons.find(r => r.id === b.reasonId)?.label ?? '이어진 책');

/** 이 책에서 이 이유로 이어질 책들. 위치와 카페는 쓰지 않는다. */
export const answer = (data, map, n, reasonId) => recommend(data, {bookId: n.bookId, reasonId, mapBookIds: bookIds(map), history: choices(map)});

/** 추천받을 때의 점수. 점수를 저장하지 않던 때의 지도는 지금 자료에서 찾는다. 출발 책은 점수가 없다. */
export function scoreOf({data, map}, n) {
  if (!n.branch) return undefined;
  const from = map.nodes[n.parent].bookId, {reasonId} = map.branches[n.branch];
  return n.score ?? data.groups.find(g => g.bookId === from && g.reasonId === reasonId)?.candidates.find(c => c.bookId === n.bookId)?.score;
}
/** 이번 주 언급 수가 있으면 그것을, 목록에서 빠진 책이면 추천받을 때의 값과 그 주를 쓴다. */
function exposureOf({data, books}, n) {
  const now = books.get(n.bookId)?.exposure;
  return {e: now ?? n.exposure, week: now ? data.weekStart : n.week};
}

function reasonSection({data, map, act}, n) {
  const open = branchesOf(map, n.id), seen = usedThemes(map);
  const fresh = getReasons(data, n.bookId).filter(r => !open.some(b => b.reasonId === r.id)).map(r => ({r, count: answer(data, map, n, r.id).items.length})).filter(x => x.count);
  const tones = freeTones(map, fresh.length);
  const card = (color, name, count, on, onclick) => el('button', {class: 'reason-card' + (on ? ' is-active' : ''), style: on ? `border-color:${color}` : null, 'aria-label': `${name}, ${on ? '펼친 가지, 지도에서 보기' : `후보 ${count}권 펼치기`}`, onclick},
    el('span', {class: 'reason-card-bar', style: `background:${color}`}), el('span', {class: 'reason-card-label'}, name));
  const cards = [
    ...open.map(b => card(branchColor(map, b), branchName(data, b), b.children.length, true, () => act.showMap())),
    ...fresh.map(({r, count}, i) => { const focus = pickFocus(data, n.bookId, r.id, seen); return card(toneColor(tones[i]), joinWords(focus) || r.label, count, false, () => act.expand(n.id, r.id, focus, tones[i])); }),
  ];
  return [el('h3', {class: 'detail-branch-title'}, '어떤 점이 좋았나요?'), cards.length ? el('div', {class: 'reason-card-grid'}, cards) : el('p', {class: 'detail-intro-text'}, '여기서 이어지는 책이 없어요. 다른 책에서 이어 가 보세요.')];
}

function whySection(ctx, n) {
  const {data, map, act} = ctx, score = scoreOf(ctx, n);
  return [el('p', {class: 'why-line'}, score !== undefined && el('strong', {class: 'why-points'}, points(score) + '점'), el('strong', {style: `color:${bookColor(map, n)}`}, branchName(data, map.branches[n.branch]))),
    n.why && el('p', {class: 'why-text'}, n.why),
    ...getRow(ctx, n)];
}
/** '이 책 고르기'와 나란히 놓는 '이 책 구하기'. 누르면 도서관과 서점 검색 링크가 아래에 펼쳐진다. */
function getRow({act}, n) {
  const links = el('p', {class: 'pair-links get-links', id: 'get-links', hidden: true}, bookLinks(n).map(s => outLink('deep-link-btn', s.url, s.name)));
  const toggle = el('button', {class: 'secondary-cta', 'aria-expanded': 'false', 'aria-controls': 'get-links', onclick: () => { links.hidden = !links.hidden; toggle.setAttribute('aria-expanded', String(!links.hidden)); }}, '이 책 구하기');
  return [el('div', {class: 'cta-row'}, !n.chosen && el('button', {class: 'primary-cta', onclick: () => act.choose(n.id)}, icon('plus'), '이 책 고르기'), toggle), links];
}

/** 이 책이 나온 질문은 모두 보이고, 나오지 않은 질문은 접어 둔다. 질문마다 GenRank 원본으로 이어진다. */
function mentionSection(ctx, n) {
  const {data, books} = ctx, {e, week} = exposureOf(ctx, n), {first, more, count} = askedOf(data, books.get(n.bookId)), all = [...first, ...more];
  const rows = list => el('ul', {class: 'ai-q-list'}, list.map(q => el('li', {class: 'ai-q-row'}, outLink('ai-q-text', q.url, q.text), el('span', {class: 'ai-q-count'}, count(q)))));
  const named = all.filter(q => q.mentions), rest = all.filter(q => !q.mentions), held = !e || e.status === 'pending';
  const fact = bookFact({score: scoreOf(ctx, n), exposure: e}); // 점수와 언급 수를 견줘 눈에 띄는 점이 있으면 그 문장을 쓴다
  return el('section', {class: 'panel-card'}, el('h3', {class: 'detail-branch-title'}, 'AI 언급'),
    el('p', {class: 'mention-line'}, fact ?? (held ? '제목이 겹치거나 답변이 부족해 판단을 보류했어요.' : e.mentions ? [`${e.scope}의 답변 ${e.responses}개 중 `, el('strong', {}, `${e.mentions}개`), '에 나왔어요.'] : `${e.scope}의 답변 ${e.responses}개에는 나오지 않았어요.`)),
    named.length > 0 && rows(named),
    rest.length > 0 && el('details', {class: 'more-questions'}, el('summary', {}, named.length ? `질문 더 보기 ${rest.length}개` : `물어본 질문 보기 ${rest.length}개`), rows(rest)),
    el('p', {class: 'panel-source'}, outLink('', data.genrankUrl, '출처 GenRank.com'), week ? `, ${week} 주` : ''));
}

/** 어울리는 카페와 노래. 고른 까닭은 한 문장만 적는다. */
function pairSection({tables}, n) {
  const {cafe: c, music: m} = n, mood = label => `${label} 분위기에 어울리는`;
  const part = (title, why, name, sub, ...links) => el('section', {class: 'panel-card'}, el('h3', {class: 'detail-branch-title'}, title), el('p', {class: 'pair-why'}, why),
    name && el('p', {class: 'pair-name'}, el('strong', {}, name), el('span', {}, sub)), links.length > 0 && el('p', {class: 'pair-links'}, links));
  // 질문 주소를 저장하지 않던 때의 지도는 지금 자료에서 지역 질문을 찾는다
  const asked = c?.questionUrl ?? (c && cafeQuestion(tables.cafes, c.regionId));
  return [
    c ? part('카페', (c.moods.length ? `${mood(c.moods[0])} 카페를 골랐어요.` : '이 지역 카페를 물었을 때 AI가 말한 곳이에요.') + (c.nearest ? ' 범위 안에는 카페 자료가 없어 가장 가까운 지역에서 찾았어요.' : ''), c.name, c.region,
      outLink('deep-link-btn', c.maps.naver, '네이버 지도'), outLink('deep-link-btn', c.maps.kakao, '카카오맵'), outLink('deep-link-btn', asked ?? c.url, 'GenRank 질문')) : part('카페', '카페 자료를 받지 못했어요.'),
    m ? part('음악', `${mood(m.mood)} ${m.song ? '노래를' : '아티스트를'} 골랐어요.`, m.song ?? m.name, m.song ? `${m.name}, ${m.genre}` : m.genre,
      outLink('deep-link-btn', m.listen, '유튜브에서 듣기'), outLink('deep-link-btn', m.questionUrl ?? m.url, 'GenRank 질문')) : part('음악', '음악 자료를 받지 못했어요.'),
  ];
}
const head = (kicker, title, sub, close, label, collapse) => el('div', {class: 'detail-head-clean'}, el('div', {class: 'detail-head-top'},
  el('div', {}, el('p', {class: 'detail-head-kicker'}, kicker), el('h2', {id: 'panel-title', class: 'detail-head-title', tabindex: '-1'}, title), sub && el('p', {class: 'detail-head-author'}, sub)),
  el('button', {class: 'detail-close-x' + (collapse ? ' is-collapse' : ''), 'aria-label': label, onclick: close}, icon('close'))));

/** 책을 눌렀을 때의 패널 */
export function bookPanel(ctx, id) {
  const {map, books, liked, act} = ctx, n = map.nodes[id], b = books.get(n.bookId), root = id === ROOT, on = isLiked(liked, n.bookId);
  const kicker = root ? '출발 책' : n.chosen ? `${chosenOf(map).indexOf(n) + 1}번째 책` : '후보';
  return {
    title: n.title, sub: `${kicker}${n.author ? ', ' + n.author : ''}`,
    body: [head(kicker, n.title, n.author, act.close, '책 정보 닫기'),
      el('p', {class: 'detail-intro-text'}, b ? b.intro : '이번 자료에서 빠진 책이에요.', b && ' ', b && outLink('detail-wiki-link', './' + b.pagePath, '자세히')),
      !root && whySection(ctx, n), n.chosen && reasonSection(ctx, n), b && mentionSection(ctx, n), pairSection(ctx, n)].flat().filter(Boolean),
    footer: [el('button', {class: 'detail-fav-footer-btn' + (on ? ' is-liked' : ''), id: 'like-btn', 'aria-pressed': String(on), onclick: () => act.like(n)}, icon('heart'), '관심 도서'),
      !root && n.chosen && el('button', {class: 'detail-fav-footer-btn', onclick: () => act.unchoose(id)}, '선택 취소')].filter(Boolean),
  };
}

/** 아무 책도 누르지 않았을 때의 패널: 내 성향과 고른 책 목록. 지도 대신 키보드로 책을 고를 때도 쓴다. */
export function overviewPanel(ctx) {
  const {data, map, act} = ctx, chosen = chosenOf(map), p = profileOf(data, choices(map)), title = p.ready ? p.name : '세 권을 고르면 성향이 보여요';
  return {
    title, sub: `고른 책 ${chosen.length}권`,
    body: [head('내 독서 성향', title, null, act.close, '패널 접기', true),
      el('ul', {class: 'overview-list'}, chosen.map(n => el('li', {}, el('button', {class: 'overview-row', onclick: () => act.select(n.id)},
        el('span', {class: 'overview-dot', style: `background:${bookColor(map, n)}`}), el('span', {}, el('span', {class: 'taste-fav-title'}, n.title), el('span', {class: 'taste-fav-sub'}, n.id === ROOT ? '출발 책' : branchName(data, map.branches[n.branch])))))))],
    footer: p.ready ? [el('button', {class: 'detail-fav-footer-btn', onclick: act.taste}, '내 취향 보기')] : [],
  };
}
