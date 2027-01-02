// '추천 원리' 전체 화면과 '취향 계산 방법' 창의 내용. 추천 원리는 책 하나가 아니라 추천 방법 전체를 설명한다.
import {el, outLink} from './dom.mjs';
import {profileFact, weekFacts} from './facts.mjs';
import {choices} from './store.mjs';
import {profileOf} from './taste.mjs';

const part = (title, ...body) => el('section', {class: 'how-part'}, el('h3', {}, title), ...body);
const p = (...text) => el('p', {}, ...text);
const pct = n => Math.round(n * 100) + '%';
const source = (data, week) => el('p', {class: 'ai-mention-source'}, outLink('', data.genrankUrl, '출처 GenRank.com'), week ? `, ${week} 주` : '');

/** 점수를 이루는 항목과, 100점으로 바꿨을 때 가장 많이 움직이는 점수. 계산식과 같은지 테스트로 확인한다. */
export const SCORE_ITEMS = [
  {name: '겹치는 주제', max: 67, text: '두 책의 주제가 닮을수록 높아요. 드문 주제가 겹치면 더 크게 쳐요.'},
  {name: '이유가 뚜렷함', max: 17, text: '고른 이유가 그 책에서 특히 두드러지면 더해요.'},
  {name: '고른 주제', max: 10, text: '고른 이유에 담긴 주제를 함께 다루면 더해요.'},
  {name: 'AI가 덜 말한 책', max: 12, text: 'AI 답변에 적게 나온 책일수록 더해요. 한 번도 안 나왔거나 판단을 보류한 책은 절반만 더해요.'},
  {name: '지금까지의 취향', max: 10, text: '앞서 고른 책들과 주제가 맞으면 더해요. 한 권이 바꾸는 점수는 2점을 넘지 않아요.'},
  {name: '다른 분야', max: -3, text: '소설과 비소설을 넘나들면 조금 빼요.'},
];

const signed = n => (n < 0 ? '−' : '+') + Math.abs(n) + '점';
/** 실제 추천 하나의 점수를 항목마다 더해 보인다. 예시는 빌드할 때 scripts/lib/worked.mjs가 만든다. */
const scoreExample = x => [el('h4', {}, `예시: 『${x.from}』에서 『${x.to}』로`), p(`『${x.from}』의 ‘${x.reason}’ 면이 좋았다고 골랐을 때예요.`),
  el('ol', {class: 'how-scores how-sum'}, x.rows.map(r => el('li', {}, el('strong', {}, r.name), el('span', {class: 'how-max'}, r.value ? signed(r.value) : '0점'), el('span', {class: 'how-text'}, r.text))),
    el('li', {class: 'is-total'}, el('strong', {}, '추천 점수'), el('span', {class: 'how-max'}, x.total + '점'), el('span', {class: 'how-text'}, '모두 더한 값이에요. 지도에서는 앞서 고른 책의 취향 점수가 더해져 조금 다를 수 있어요.')))];
const pickExample = x => [el('h4', {}, `예시: 『${x.from}』에서 고른 세 권`),
  el('ol', {class: 'how-scores'}, x.picks.map(b => el('li', {}, el('strong', {}, b.title), el('span', {class: 'how-max'}, b.points + '점'), el('span', {class: 'how-text'}, `${b.genre}. ${b.why}`)))),
  x.skipped.length > 0 && p(`점수가 더 높은 『${x.skipped[0].title}』(${x.skipped[0].points}점)${x.skipped.length > 1 ? ` 등 ${x.skipped.length}권은` : ' 한 권은'} 첫 책과 장르(${x.genre})가 같아 건너뛰었어요.`)];

/** 추천 방법 전체: 이번 주 자료에서 찾은 사실을 먼저 보이고, 책을 고르는 차례대로 설명한다. example이 없으면 예시만 뺀다. */
export function howBody({data, tables}, example = null) {
  const novels = data.books.filter(b => b.kind === 'fiction').length, facts = weekFacts(data, tables.cafes);
  return [
    el('h1', {class: 'taste-oneliner how-lead'}, '좋아한 이유와 맞는 책을 먼저 찾고, 비슷하게 맞으면 AI가 덜 말한 책을 앞에 둬요.'),
    facts.length > 0 && part('이번 주 자료에서 찾은 사실', p(`GenRank의 AI 답변과 책갈래가 정리한 책 ${data.books.length}권을 견줘 찾았어요. 자료가 바뀌면 이 숫자도 매주 바뀌어요.`),
      el('ul', {class: 'how-facts'}, facts.map(f => el('li', {}, el('strong', {}, f.text), el('p', {}, f.how), source({genrankUrl: f.url}, f.week))))),
    part('1. 책마다 주제를 정리해요', p(`소설 ${novels}권과 비소설 ${data.books.length - novels}권에 ‘자아’, ‘방황’ 같은 주제와 두드러진 점을 적어 두었어요. 추천은 이 책들 안에서만 해요.`)),
    part('2. 고른 이유로 후보를 모아요', p('‘어떤 점이 좋았나요?’에서 고른 이유가 뚜렷한 책만 후보가 돼요. 주제가 거의 겹치지 않는 책은 빼요.')),
    part('3. 점수를 매겨요', p('아래 항목을 더한 값이 추천 점수예요. 100점을 넘으면 100점으로 적어요.'),
      el('ul', {class: 'how-scores'}, SCORE_ITEMS.map(i => el('li', {}, el('strong', {}, i.name), el('span', {class: 'how-max'}, i.max < 0 ? `−${-i.max}점` : `최대 ${i.max}점`), el('span', {class: 'how-text'}, i.text)))),
      p('책의 완성도나 인기를 매긴 점수가 아니에요. 같은 책도 어디에서 이어졌는지에 따라 달라져요.'), ...(example ? scoreExample(example) : [])),
    part('4. 세 권을 골라요', p('첫 권은 점수가 가장 높은 책이에요. 나머지 두 권은 되도록 앞에 나온 책과 장르가 다른 책 중에서 점수가 높은 순서로 골라요. 두 권 모두 지금 책과 같은 분야(소설 또는 비소설)면, 세 번째는 40점 이상인 다른 분야의 책에 내줘요.'),
      data.maxUnconfirmed && p(`AI 답변 어디에도 나오지 않은 책은 한 번에 ${data.maxUnconfirmed}권까지만 넣어요. 이미 지도에 있는 책은 빼고, 맞는 책이 모자라면 억지로 세 권을 채우지 않아요.`), ...(example ? pickExample(example) : [])),
    part('AI 언급은 이렇게 세요', p('GenRank.com이 매주 여러 AI에게 같은 질문을 하고 모은 답변에서 세요. 책과 갈래가 맞는 질문만 보고, 한 답변에 여러 번 나와도 한 번으로 세요. 안 나왔다고 해서 AI가 절대 추천하지 않는 책이라는 뜻은 아니에요.'), source(data, data.weekStart)),
    part('카페와 노래', p('책의 주제를 ‘조용한’, ‘활기찬’ 같은 분위기로 바꾼 뒤, 범위에 걸친 지역에서 분위기가 가장 잘 맞는 카페 한 곳을 골라요. 비슷하면 AI 답변에 더 많이 나온 곳을 골라요.'),
      p('노래도 같은 분위기로 아티스트를 고르고, 그 아티스트를 말한 AI 답변에 적힌 곡을 골라요. 카페와 노래, 내 위치와 범위는 책의 점수와 순서를 바꾸지 않아요.'), source(data, tables.cafes?.weekStart)),
    p(el('a', {class: 'footer-under-link is-block', href: './about/'}, '한계와 데이터 출처 자세히 보기')),
  ].filter(Boolean);
}

/** 내 취향의 막대 네 개와 AI 독립 지수를 계산한 방법 */
export function tasteBody({data, map}) {
  const t = map && profileOf(data, choices(map));
  if (!t?.ready) return [p('책을 세 권 고르면 계산한 방법을 볼 수 있어요.')];
  const sum = key => t.counted.reduce((s, c) => s + c[key], 0);
  return [part('취향 밸런스', p('소설과 비소설은 고른 책의 수로 셌어요. 내면과 사회, 일상과 모험은 고른 책의 주제를 나눠 셌고, 좋았다고 고른 주제는 더 크게 쳤어요. 어느 쪽에도 들지 않는 주제는 뺐어요.')),
    t.independence !== null && part(`AI와 다름 ${t.independence}%`, p(profileFact(data, t)), p(`내 책이 AI 답변에 나온 비율의 합(${pct(sum('rate'))})을, 같은 장르에서 AI가 가장 자주 말한 다섯 권의 평균을 더한 값(${pct(sum('regular'))})과 견줬어요. 높다고 더 좋은 취향이라는 뜻은 아니에요.`),
      el('ul', {class: 'ai-q-list'}, t.counted.map(c => el('li', {class: 'ai-q-row'}, el('a', {class: 'ai-q-text', href: './' + c.book.pagePath}, c.book.title), el('span', {class: 'ai-q-count'}, `답변 ${c.responses}개 중 ${c.mentions}개`)))), source(data, t.weekStart))].filter(Boolean);
}
