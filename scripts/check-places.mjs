// update.yml이 카페와 음악마다 한 번씩 실행한다. 쓰는 법: check-places.mjs cafes 또는 check-places.mjs music
import {appendFileSync, existsSync, readFileSync} from 'node:fs';
import {checkPlaces} from './lib/week.mjs';

const part = process.argv[2], read = file => JSON.parse(readFileSync(file, 'utf8'));
if (!['cafes', 'music'].includes(part)) throw new Error('cafes나 music을 적어 주세요.');
const old = existsSync(`src/${part}.json`) ? read(`src/${part}.json`) : null;
// 카페는 지역 질문에 지역 목록과 전국 순위 2건, 늘어날 지역 몫 3건을 더한다. 음악은 적어 둔 질문 수만큼이다.
const need = part === 'cafes' ? (old?.regions.length ?? 75) + 5 : new Set(read('data/moods.json').flatMap(m => m.music)).size;
const {fresh, week = '', message, warn} = await checkPlaces({part, current: old?.weekStart, need, key: process.env.GENRANK_API_KEY});
console.log((warn ? '::warning::' : '::notice::') + message); // Actions 실행 화면의 요약에 보이는 형식
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `fresh=${fresh}\nweek=${week}\n`);
