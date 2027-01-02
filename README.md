# 책갈래

재밌게 읽은 책을 덮고 다음 책을 고르는 주말, 좋아한 점을 따라 AI가 덜 말한 책과 읽기 좋은 카페까지 이어 드려요.

배포 주소: https://esen-pages.github.io/chaekgallae/

[GenRank.com 개발·영상 공모전 2027](https://www.genrank.com/ko-kr/contest) 개발 트랙 출품작입니다. 기획은 [PRD.md](PRD.md), 일정은 [docs/ROADMAP.md](docs/ROADMAP.md)에 있습니다.

## 무엇을 하나요
재밌게 읽은 책과 내 위치, 범위를 정하면 실제 지도 위에 취향 지도가 열립니다. 좋아한 이유를 고르면 이어지는 책이 최대 3권 뻗고, 고른 책에서 다시 가지를 이어 갑니다. 책마다 분위기가 어울리는 카페 한 곳과 노래 한 곡을 곁들입니다.

- 소설 225권과 비소설 123권에서 추천하고, 장르를 섞어 보여 줍니다.
- 지도에는 고른 책이 보이고, 책을 누르면 이어진 책과 후보, 추천 점수, AI 언급 수, 카페와 음악이 보입니다.
- 추천받은 책은 교보문고에서 바로 찾아볼 수 있습니다.
- 추천 원리에서 이번 주 자료로 찾은 사실과 점수를 매기는 과정을 볼 수 있습니다.
- 세 권을 고르면 독서 성향과 AI 독립 지수가 보입니다.
- 지도, 위치, 관심 도서는 쓰는 사람의 브라우저에만 저장됩니다.
- 지도 배경은 OpenStreetMap에서 받고, 지도 도구 Leaflet 1.9.4는 `src/vendor/leaflet`에 두었습니다.

## 추천과 출처 직접 확인하기

- [첫 화면](https://esen-pages.github.io/chaekgallae/)의 두 책 제목은 각각 별도 상세 페이지로 연결됩니다. 가운데 ‘지도 열기’로 기존 추천을 이어 갈 수 있습니다.
- 각 수치 아래 ‘대표 질문’은 집계에 포함된 질문 한 건입니다. 제목을 눌러 전체 질문과 답변 수를 확인하세요. [도서 목록](https://esen-pages.github.io/chaekgallae/books/) · [마션의 근거](https://esen-pages.github.io/chaekgallae/book/w1311946/#questions)
- 예시의 교보문고 링크는 추천 책 검색, 카페 지도는 종로구에서 출발한 예시의 장소 검색입니다. 개인 위치는 실제 지도에서 선택합니다.
- 저장된 데이터로 확인하려면 키 없이 `npm ci --ignore-scripts`, `npm run build`, `node scripts/verify-pages.mjs`, `node scripts/serve.mjs` 순서로 실행합니다. 첫 HTML, 도서별 근거, 공유 이미지와 링크 생성을 검사합니다. 외부 사이트의 응답은 별도 확인이 필요합니다.

## 어떻게 추천하나요
고른 이유와 주제가 잘 맞는 책을 먼저 찾습니다. 비슷하게 잘 맞는 책끼리는 GenRank 자료에서 AI가 덜 언급한 책에 가산점을 줍니다. 계산식과 예시는 [PRD의 추천 알고리즘](PRD.md#추천-알고리즘)에 있습니다.

## 실행 방법
```bash
npm ci --ignore-scripts
cp .env.example .env   # GenRank 키 입력
npm run sync           # GenRank 데이터 받기 (키 필요)
npm run catalog        # 추천 계산 → src/catalog.json
npm run sync:places    # 카페와 음악 데이터 받기 (키 필요)
npm run places         # 카페와 음악 정리 → src/cafes.json, src/music.json (곡은 data/songs.json)
npm test
npm run dev            # dist/ 생성 후 로컬 미리보기
```

책 정보(영어 제목, 분류, 문서 주소)는 `data/books.json`에 저장해 두었습니다. `data/books.psv`에 책을 더하거나 제목을 고쳤을 때만 `npm run collect`로 위키백과에서 다시 받습니다.

## 쓴 GenRank API
[GenRank API v2](https://www.genrank.com/api/v2/docs.md)의 경로 6개를 `GET`으로 호출합니다. 주소는 모두 `https://www.genrank.com`으로 시작합니다.

| 경로 | 받는 것 | 쓰는 곳 |
| --- | --- | --- |
| `/api/v2/categories/content-books/questions` | 도서 질문 목록 | 응답을 받을 질문 고르기 |
| `/api/v2/questions/results` | 도서·지역별 카페·음악 질문의 AI 응답과 측정 주 | 책마다 AI 답변 몇 개 중 몇 개에 나왔는지 세기. 화면의 언급 수와 추천 점수에 들어갑니다. 카페와 아티스트도 같은 방법으로 셉니다 |
| `/api/v2/categories/content-books/rankings` | 도서 주간 순위 | 관련 질문의 답변에 없던 책이 순위에는 나왔는지 확인하기, 새 주 자료가 나왔는지 확인하기 |
| `/api/v2/categories/places-cafes/rankings` | 전국 카페 순위 상위 10곳 | 프랜차이즈가 몇 곳인지 세기 |
| `/api/v2/regions` | 지역 이름과 지역마다 측정하는 업종 | 카페 질문이 있는 지역 고르기 |
| `/api/v2/runs` | 주마다 측정이 끝났는지 | 자동 갱신을 시작해도 되는지 확인하기 |

호출은 [scripts/sync-genrank.mjs](scripts/sync-genrank.mjs)(도서), [scripts/sync-places.mjs](scripts/sync-places.mjs)(카페와 음악), [scripts/lib/week.mjs](scripts/lib/week.mjs)(새 주 확인)가 합니다. 도서와 카페·음악은 받기, 저장, 재시도를 맡은 [scripts/lib/genrank.mjs](scripts/lib/genrank.mjs)를 함께 씁니다. 언급 수는 [scripts/lib/exposure.mjs](scripts/lib/exposure.mjs)가 셉니다. 계산한 결과만 `src/catalog.json`, `src/cafes.json`, `src/music.json`에 저장하므로 브라우저는 API를 부르지 않습니다. API 키와 원본 응답은 저장소에 올리지 않습니다.

## 매주 자동 갱신
[update.yml](.github/workflows/update.yml)이 매일 오전 7시 17분쯤(한국 시각) GenRank에 새 주 자료가 나왔는지 확인합니다. GitHub 사정으로 조금 늦게 시작할 수 있습니다.

- **새 자료가 없으면** 확인만 하고 끝납니다. 커밋과 배포는 하지 않습니다.
- **새 주의 측정이 끝났으면** GenRank 자료를 새로 받아 다시 계산합니다. 테스트와 빌드를 통과하면 계산한 파일만 커밋하고 배포합니다.
- **커밋 전에 실패하면** 커밋과 배포를 하지 않아 지난주 자료와 사이트가 그대로 남고, 다음 날 다시 확인합니다.
- **도서, 카페, 음악은 따로 갱신합니다.** 한쪽이 실패해도 나머지는 갱신됩니다.
- **한도가 부족하면** 자료를 받지 않고 다음 날로 미룹니다. 도서는 약 86건, 카페는 77건, 음악은 42건이 들어서, 기본 키(하루 100건)로는 사흘에 나눠 갱신됩니다.

GitHub의 Actions → update → Run workflow로 바로 실행할 수도 있습니다. API 키는 저장소의 Actions 비밀 값 `GENRANK_API_KEY`에서만 읽습니다.

## 데이터 출처
- 출처 GenRank.com
- 한국어 위키백과 (CC BY-SA 4.0)

## AI 도구 사용 범위
- Claude: 기획 정리, 추천 로직과 화면 코드, 책 표와 책 소개의 초안
- Gemini (AI Studio): 화면 디자인과 화면 코드 초안
