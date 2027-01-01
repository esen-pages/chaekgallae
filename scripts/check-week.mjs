// update.yml이 가장 먼저 실행한다. 새 주 자료가 있는지 GitHub Actions의 다음 단계에 알려 준다.
import {appendFileSync, readFileSync} from 'node:fs';
import {checkWeek} from './lib/week.mjs';

const {weekStart} = JSON.parse(readFileSync('src/catalog.json', 'utf8'));
const {fresh, week = '', message, warn} = await checkWeek({current: weekStart, key: process.env.GENRANK_API_KEY});
console.log((warn ? '::warning::' : '::notice::') + message); // Actions 실행 화면의 요약에 보이는 형식
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `fresh=${fresh}\nweek=${week}\n`);
