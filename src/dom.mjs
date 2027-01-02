// 화면 요소를 만드는 작은 도구. 글자는 항상 textContent로 넣어, 외부 자료에 태그가 섞여 있어도 실행되지 않는다.
export const $ = id => document.getElementById(id);

/** el('a', {class: '이름', href}, '글자', 다른 요소). on으로 시작하는 함수는 누를 때의 동작으로 붙인다. null인 자식은 건너뛴다. */
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  if (tag === 'button') e.type = 'button';
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return e;
}
/** 새 창으로 여는 바깥 링크 */
export const outLink = (cls, href, ...children) => el('a', {class: cls, href, target: '_blank', rel: 'noopener noreferrer'}, ...children);

const PATHS = {
  close: 'M18 6 6 18M6 6l12 12', plus: 'M12 5v14M5 12h14', external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  pin: 'M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z', play: 'M7 4.5v15l12-7.5Z',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1.1-1-1.1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z',
};
export function svg(tag, attrs, ...children) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}
export const icon = name => svg('svg', {class: 'icon icon-sm', viewBox: '0 0 24 24', 'aria-hidden': 'true'}, svg('path', {d: PATHS[name]}));
