// raw/places의 가장 최근 폴더를 읽어 화면에 쓸 src/cafes.json과 src/music.json을 만든다.
// 쓰는 법: build-places.mjs [cafes|music|all]. 카페와 음악은 따로 저장한다. 한쪽 자료가 잘못되어도 다른 쪽은 만든다.
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {artistsOf, cafesOf, GENRES, isChain} from './lib/places.mjs';

const ROOT = 'raw/places/', DIR = ROOT + readdirSync(ROOT).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().at(-1);
const read = file => JSON.parse(readFileSync(file, 'utf8')), moods = read('data/moods.json');
const songs = read('data/songs.json'); // 아티스트마다 한 곡. AI 답변에 그 아티스트와 함께 적힌 노래만 사람이 골라 적었다
const results = name => readdirSync(DIR).filter(f => new RegExp(`^${name}-\\d+\\.json$`).test(f)).flatMap(f => read(`${DIR}/${f}`).results);

// 가장 새로운 주의 응답만 쓴다. 아직 측정하지 않은 질문은 빼되, 열에 하나보다 많이 빠지면 멈춰 지난 자료를 지킨다.
function latest(list, expected, what) {
  const weekStart = list.map(r => r.week_start).filter(Boolean).sort().at(-1);
  const ready = list.filter(r => r.week_start === weekStart && answers(r));
  if (!weekStart || ready.length < expected * 0.9) throw new Error(`${what} 질문 ${expected}개 중 ${ready.length}개만 준비됐습니다.`);
  if (ready.length < expected) console.log(`${what} 질문 ${expected}개 중 ${expected - ready.length}개는 아직 측정되지 않아 뺐습니다.`);
  return {weekStart, ready};
}
const answers = r => r.responses.filter(a => a.status === 'ok').length;

function buildCafes() {
  const list = results('cafes'), regions = read(DIR + '/regions.json').regions;
  const top = read(DIR + '/cafes-national.json').rankings.map(r => r.name ?? r.entity.name);
  const expected = regions.filter(r => r.leaves.some(l => l.key === 'places-cafes' && l.published)).length;
  const {weekStart, ready} = latest(list, expected, '카페');
  return {
    source: 'GenRank.com', weekStart,
    national: {top: top.length, chains: top.filter(isChain).length}, // 전국 카페 순위 상위권의 프랜차이즈 수
    regions: ready.map(r => {
      const region = regions.find(x => x.id === r.question.region_id);
      return {id: region.slug, name: region.name_ko, parent: regions.find(x => x.id === region.parent_id)?.name_ko ?? null,
        question: r.question.slug, text: r.question.text, of: answers(r), cafes: cafesOf(r, moods)};
    }).sort((a, b) => a.id < b.id ? -1 : 1),
  };
}

function buildMusic() {
  const want = [...new Set(moods.flatMap(m => m.music))], all = results('music');
  const {weekStart, ready} = latest(want.map(slug => all.find(r => r.question.slug === slug)).filter(Boolean), want.length, '음악');
  const questions = ready.map(r => ({slug: r.question.slug, text: r.question.text, genre: GENRES[r.question.categories[0].replace('content-music-', '')] ?? '음악', of: answers(r), artists: artistsOf(r).map(a => songs[a.slug] ? {...a, song: songs[a.slug]} : a)}))
    .filter(q => q.artists.length);
  const empty = moods.filter(m => !m.music.some(slug => questions.some(q => q.slug === slug)));
  if (empty.length) throw new Error('음악이 없는 분위기: ' + empty.map(m => m.label).join(', '));
  return {source: 'GenRank.com', weekStart, questions};
}

const part = process.argv[2] ?? 'all';
for (const [name, build] of [['cafes', buildCafes], ['music', buildMusic]].filter(([name]) => part === 'all' || part === name)) {
  const file = `src/${name}.json`;
  try {
    writeFileSync(file, JSON.stringify(build()));
    console.log(file + '을 만들었습니다.');
  } catch (e) {
    console.error(`${file}은 지난 자료를 그대로 둡니다. ${e.message}`);
    process.exitCode = 1;
  }
}
