## 독서 나무 로컬 데모

Node.js 24 이상에서 실행한다. 기존 GenRank 키는 로컬 .env의 GENRANK_API_KEY에만 설정한다. 모델과 원본 응답은 raw/ 아래에만 보관한다.

1. npm ci --ignore-scripts
2. npm run model
3. node scripts/check-forks.mjs --fetch
4. node -p "require('./raw/batch0.json').results.find(x=>x.week_start).week_start" 로 주차를 확인하고 node scripts/get-week.mjs YYYY-MM-DD 에 그 날짜를 넣는다. 3~4단계는 GenRank 할당량을 사용하며 기존 파일은 재사용한다. 주차가 섞이면 실행을 중단한다.
5. npm run tree 로 시작하고 http://127.0.0.1:43127/ 에 접속한다. 같은 자료로 다시 실행할 때는 이 단계만 필요하다.
6. 별도 터미널에서 node scripts/test-live.mjs 로 실시간 검색과 연속 추천을 확인한다. 데미안이 관측된 2026-12-27 주차 기준 테스트다.

한국어 위키백과에서 온라인으로 작품 소개와 분류를 조회한다. 제시한 분류에서 최대 4개 분류별로 20개씩 조회하며 전체 도서 검색은 아니다. [GenRank.com](https://www.genrank.com/ko-kr/c/content-books) 주간 순위와 질문 응답의 추출 항목에서 한글·영문 제목을 대조한다. 번역명 누락과 동명 도서 오인 가능성이 있다. 52개 질문은 테스트 주차 기준이다.

[다국어 MiniLM](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2)으로 로컬에서 소개와 분류, 독서 이유를 벡터화한다. 현재 이유 55%, 시작 작품 30%, 완독한 책을 고른 최근 이유 최대 3개 15%로 유사도를 합산한다. 이력이 없으면 현재 이유를 재사용한다. 앞서 고른 후보와 비슷하면 감점하고 작가 분류가 다른 후보를 우선한다. 가중치는 실험값이다. 깊이와 난도는 아직 검증하지 않았다.

지도는 해당 브라우저에 저장된다. SVG는 그림으로만 내보낸다. 한 단계 취소는 현재 탭을 새로고침하기 전까지만 가능하다.
