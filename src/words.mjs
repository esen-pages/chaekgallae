/** 받침이 있으면 앞의 조사, 없으면 뒤의 조사를 붙인다. */
export function josa(word, [withFinal, without]) {
  const c = word.replace(/[^가-힣]+$/u, '').charCodeAt(word.replace(/[^가-힣]+$/u, '').length - 1) - 0xAC00;
  return word + (c >= 0 && c % 28 ? withFinal : without);
}
/** 자아, 방황 → 자아와 방황. ‘과학과 윤리’처럼 이미 이어진 말이 있으면 쉼표로 잇는다. */
export const joinWords = list => list.some(w => /[과와] /.test(w)) ? list.join(', ') : list.map((w, i) => i < list.length - 1 ? josa(w, ['과', '와']) : w).join(' ');
