// 내 취향 화면: 독서 성향, 밸런스 막대 네 개, 지금까지의 경로, 관심 도서. 계산한 방법은 how.mjs의 창에서 보여 준다.
import {el} from './dom.mjs';
import {ROOT, choices, chosenOf} from './store.mjs';
import {bookColor} from './mapview.mjs';
import {branchName} from './panel.mjs';
import {profileOf} from './taste.mjs';

const head = (title, sub) => el('div', {class: 'taste-section-head'}, el('h2', {class: 'taste-section-title'}, title), sub);

/** 왼쪽과 오른쪽이 합쳐 100%인 막대. 큰 쪽을 진하게 적는다. */
function bar({left, right, value}) {
  const rest = 100 - value, pole = (name, n, side) => el('span', {class: `taste-axis-pole${side}${n >= 50 ? ' is-dominant' : ''}`}, `${name} ${n}%`);
  return el('li', {class: 'taste-axis-row'}, el('div', {class: 'taste-axis-labels'}, pole(left, value, ''), pole(right, rest, ' is-right')),
    el('div', {class: 'taste-axis-track', 'aria-hidden': 'true'}, value > 0 && el('span', {class: 'taste-axis-fill-left' + (rest ? '' : ' is-full'), style: `width:${value}%`}), rest > 0 && el('span', {class: 'taste-axis-fill-right' + (value ? '' : ' is-full'), style: `width:${rest}%`})));
}
function path({data, map, act}) {
  const list = chosenOf(map);
  return el('section', {class: 'taste-path-section'}, head('지금까지의 경로', el('span', {class: 'taste-section-sub'}, `${list.length}권`)), el('ol', {class: 'taste-path-scroll'}, list.map((n, i) => el('li', {class: 'taste-path-step'},
    i > 0 && el('span', {class: 'taste-path-connector'}, el('span', {class: 'taste-path-reason'}, branchName(data, map.branches[n.branch])), el('span', {class: 'taste-path-line', 'aria-hidden': 'true'})),
    el('button', {class: 'taste-path-node', onclick: () => act.reveal(n.id)}, el('span', {class: 'taste-path-dot', style: `background:${bookColor(map, n)}`}, String(i + 1)), el('span', {class: 'taste-path-book'}, n.title),
      el('span', {class: 'taste-path-author'}, n.id === ROOT ? '출발 책' : `${map.nodes[n.parent].title}에서`))))));
}

export function profilePage(ctx) {
  const {data, map, act} = ctx;
  if (!map) return [el('p', {class: 'taste-empty-note'}, '아직 고른 책이 없어요. 첫 화면에서 재밌게 읽은 책을 골라 보세요.')];
  const count = chosenOf(map).length, p = profileOf(data, choices(map));
  return [el('section', {class: 'taste-summary-block'}, el('p', {class: 'taste-eyebrow'}, '내 독서 성향'), el('h1', {class: 'taste-oneliner'}, p.ready ? p.name : '세 권을 고르면 성향이 보여요'), el('p', {class: 'taste-summary-meta'}, `고른 책 ${count}권`)),
    p.ready && el('section', {class: 'taste-balance-section'}, head('취향 밸런스', el('button', {class: 'taste-how', onclick: () => act.how()}, '어떻게 계산했나요?')), el('ul', {class: 'taste-axis-list'}, p.balance.map(bar))), path(ctx)].filter(Boolean);
}
export function shelfPage({books, map, liked, act}) {
  if (!liked.length) return [el('p', {class: 'taste-empty-note'}, '아직 관심 도서가 없어요. 지도에서 책을 누르고 관심 도서를 눌러 보세요.')];
  return [el('ul', {class: 'taste-fav-list'}, liked.map(b => {
    const onMap = map && Object.values(map.nodes).find(n => n.bookId === b.bookId), book = books.get(b.bookId);
    return el('li', {class: 'taste-fav-row'}, el('button', {class: 'taste-fav-main', disabled: !onMap && !book, onclick: () => onMap ? act.reveal(onMap.id) : act.startWith(book)},
      el('span', {class: 'taste-fav-title'}, b.title), el('span', {class: 'taste-fav-sub'}, `${b.author ? b.author + ', ' : ''}${onMap ? '지도에서 보기' : book ? '이 책에서 시작하기' : '이번 자료에 없음'}`)),
    el('button', {class: 'taste-fav-remove', 'aria-label': `${b.title} 관심 도서에서 빼기`, onclick: () => act.unlike(b)}, '빼기'));
  }))];
}
