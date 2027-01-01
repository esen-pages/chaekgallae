// GenRank에 새 주 자료가 나왔는지, 오늘 다 받을 한도가 남았는지 판단한다. 자료를 받거나 파일을 바꾸지는 않는다.
const API = 'https://www.genrank.com/api/v2/';
const QUESTIONS = 60; // 질문 응답은 질문 수만큼 한도를 쓴다. 지금은 55개이고, 조금 늘어도 되게 잡았다.

/**
 * current: 지금 사이트가 쓰는 주. request: 테스트에서 가짜 응답으로 바꿔 끼우는 통신 함수.
 * 새로 받아도 되면 fresh가 true다. 그 밖의 경우는 이유를 message에 적고, 챙겨 볼 일이면 warn을 켠다.
 */
export async function checkWeek({current, key, request = fetch}) {
  if (!key) throw new Error('GENRANK_API_KEY가 없습니다. GitHub의 Settings → Secrets and variables → Actions에 등록해 주세요.');
  const get = path => request(API + path, {headers: {authorization: 'Bearer ' + key}, redirect: 'error', signal: AbortSignal.timeout(45000)});
  const stop = (message, warn = false) => ({fresh: false, message, warn});
  const read = async res => {
    if (res.ok) return res.json();
    const {code} = await res.json().catch(() => ({}));
    if (code === 'QUOTA_EXCEEDED') return null; // 한도를 다 쓴 것은 고장이 아니므로 다음 날 다시 확인한다
    throw new Error(`GenRank ${res.status} ${code ?? ''}`);
  };
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s);

  const res = await get('categories/content-books/rankings?language=ko&limit=1'), ranking = await read(res);
  if (!ranking) return stop('오늘 한도를 이미 다 썼습니다. 다음 확인 때 다시 봅니다.', true);
  const week = ranking.week_start;
  if (!isDate(week) || !(ranking.total > 0)) throw new Error('GenRank 순위 응답에서 측정 주나 전체 개수를 읽지 못했습니다.');
  if (current && week <= current) return stop(`새 주 자료가 없습니다. 지금 ${current} 주를 쓰고 있습니다.`);

  // 앞으로 쓸 한도: 측정 상태 1건, 질문 목록 1건, 질문 응답, 순위 100개마다 1건
  const need = 2 + QUESTIONS + Math.ceil(ranking.total / 100), left = name => res.headers.get(name);
  const day = left('x-quota-remaining'), month = left('x-quota-month-remaining');
  if (day === null) return stop('오늘 남은 한도를 알 수 없어 받지 않았습니다. 다음 확인 때 다시 봅니다.', true);
  if (Number(day) < need || (month !== null && Number(month) < need))
    return stop(`${week} 주 자료가 나왔지만 한도가 부족합니다. 필요 ${need}건, 오늘 ${day}건, 이번 달 ${month ?? '제한 없음'}. 다음 확인 때 다시 봅니다.`, true);

  // 측정이 끝나기 전의 숫자는 바뀔 수 있다.
  const status = await read(await get('runs?language=ko'));
  if (!status?.runs?.some(r => r.week_start === week && r.status === 'completed')) return stop(`${week} 주 측정이 아직 끝나지 않았습니다. 다음 확인 때 다시 봅니다.`);
  return {fresh: true, week, message: `새 자료: ${current ?? '없음'} → ${week} 주`, warn: false};
}

/**
 * 카페(cafes)와 음악(music) 가운데 하나를 새로 받아도 되는지 판단한다. 도서와 따로 확인해 한쪽이 막혀도 다른 쪽은 갱신된다.
 * need: 다 받는 데 필요한 한도. 이미 이번 주 자료라면 API를 부르지 않아 한도를 쓰지 않는다.
 */
export async function checkPlaces({part, current, need, key, now = new Date(), request = fetch}) {
  if (!key) throw new Error('GENRANK_API_KEY가 없습니다. GitHub의 Settings → Secrets and variables → Actions에 등록해 주세요.');
  const name = part === 'cafes' ? '카페' : '음악', stop = (message, warn = false) => ({fresh: false, message: `${name}: ${message}`, warn});
  // GenRank의 한 주는 한국 시각 일요일 0시에 시작한다. 이번 주 일요일의 날짜를 구한다.
  const kst = new Date(now.getTime() + 9 * 36e5);
  kst.setUTCDate(kst.getUTCDate() - kst.getUTCDay());
  if (current && current >= kst.toISOString().slice(0, 10)) return stop(`이번 주(${current}) 자료를 이미 쓰고 있습니다.`);

  // 카페는 지역별로, 음악은 전국으로 측정하므로 끝나는 때가 다를 수 있다.
  const res = await request(API + 'runs?language=ko' + (part === 'cafes' ? '&scope=regional' : ''),
    {headers: {authorization: 'Bearer ' + key}, redirect: 'error', signal: AbortSignal.timeout(45000)});
  if (!res.ok) {
    const {code} = await res.json().catch(() => ({}));
    if (code === 'QUOTA_EXCEEDED') return stop('오늘 한도를 이미 다 썼습니다. 다음 확인 때 다시 봅니다.', true);
    throw new Error(`GenRank ${res.status} ${code ?? ''}`);
  }
  const {runs} = await res.json();
  if (!Array.isArray(runs)) throw new Error('GenRank 측정 상태 응답을 읽지 못했습니다.');
  // 지금 측정 중인 주가 있으면 응답에 두 주가 섞일 수 있어 기다린다.
  if (runs.some(r => r.status === 'running')) return stop('새 주를 측정하고 있습니다. 다음 확인 때 다시 봅니다.');
  const week = runs.filter(r => r.status === 'completed' && /^\d{4}-\d{2}-\d{2}$/.test(r.week_start)).map(r => r.week_start).sort().at(-1);
  if (!week || (current && week <= current)) return stop(`새 주 자료가 없습니다. 지금 ${current} 주를 쓰고 있습니다.`);
  const day = res.headers.get('x-quota-remaining'), month = res.headers.get('x-quota-month-remaining');
  if (day === null || Number(day) < need || (month !== null && Number(month) < need))
    return stop(`${week} 주 자료가 나왔지만 한도가 부족합니다. 필요 ${need}건, 오늘 ${day ?? '알 수 없음'}, 이번 달 ${month ?? '제한 없음'}. 다음 확인 때 다시 봅니다.`, true);
  return {fresh: true, week, message: `${name}: ${current ?? '없음'} → ${week} 주`, warn: false};
}
