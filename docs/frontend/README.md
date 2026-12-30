# 책갈래 화면 연동 v1

성현은 이 폴더의 [adapter.mjs](adapter.mjs)와 [catalog.json](catalog.json)을 같은 경로에 복사하면 된다. 예시 화면은 서버 키, 모델, npm 패키지 없이 실행된다. [examples.json](examples.json)은 여섯 가지 입력과 예상 반환값을 담은 화면 테스트 자료다. 제목과 저자를 제외한 수치·평가·추천 문구는 화면 개발용 예시다. 실제 GenRank 측정값으로 인용하지 않는다.

## 바로 연결하기

프로젝트 루트에서 아래 명령으로 필요한 두 파일만 가져올 수 있다. 같은 경로에 작업 중인 파일이 없는 상태에서 실행한다.

~~~sh
git fetch origin docs/frontend-contract
git restore --source=FETCH_HEAD -- docs/frontend/adapter.mjs docs/frontend/catalog.json
~~~

정적 서버로 연 HTML에서 아래 모듈을 사용한다. 예시는 HTML 옆에 docs 폴더가 있을 때 기준이다. 빌드할 때 두 파일을 함께 복사한다. JSON 주소는 모듈 위치를 기준으로 계산해 GitHub Pages의 /chaekgallae/ 경로에서도 쓸 수 있다.

~~~html
<script type="module">
  import { loadCatalog, searchBooks, getReasons, recommend } from './docs/frontend/adapter.mjs';
  const data = await loadCatalog();
  const [start] = searchBooks(data, '데 미 안');
  const reasons = getReasons(data, start.id);
  const result = recommend(data, {
    bookId: start.id, reasonId: reasons[0].id,
    mapBookIds: [start.id], history: []
  });
  console.log(result.items.map(item => item.book.title), result.emptyReason);
</script>
~~~

첫 결과는 수레바퀴 아래서, 싯다르타, 어린 왕자 순이다. 화면에서는 이 함수 네 개만 호출한다. 실제 데이터로 교체할 때 성준이 같은 반환 형식을 유지한다. 기존 로컬 데모의 /api/next 호출은 필요 없다.

## 입력

| 함수 | 입력 및 반환 |
| --- | --- |
| loadCatalog() | 최초 한 번 호출하는 비동기 함수. 반환된 data를 메모리에서 재사용한다. |
| searchBooks(data, query) | 제목·저자 부분 일치. 띄어쓰기와 영문 대소문자를 무시한다. 빈 문자열은 예시 책, 검색 실패는 빈 배열이다. |
| getReasons(data, bookId) | 해당 책에서 고를 수 있는 이유 목록. 각 항목은 문자열 id와 label을 갖는다. 값은 화면에 고정하지 않는다. |
| recommend(data, input) | 동기 함수. 한 번에 출발 책 하나와 이유 하나를 선택한다. |

input의 bookId와 reasonId는 필수 문자열이다. ID는 작품 단위로 안정적으로 유지하며 제목이나 배열 인덱스로 대체하지 않는다. mapBookIds는 지도에 등록된 모든 책 ID 배열이다. 읽을 예정과 완독만 포함하고 미선택·하트만 누른 책은 제외한다. history는 완독 순서대로 {bookId, reasonId}를 담는다. reasonId는 그 책을 고른 당시의 이유다. 이유가 없는 시작 책은 생략한다. 두 배열의 기본값은 빈 배열이다. 예시 모듈은 history를 받으며 개인화 반영은 실제 로직 단계에서 추가한다.

## 출력과 화면 처리

- 검색 결과와 items[].book은 같은 구조다. id, title, author는 문자열이다. coverUrl과 sourceUrl은 없으면 null이다. source는 도서 정보 출처다. pagePath는 배포 루트 기준 상대 경로이며 예시에는 표지와 실제 상세 페이지가 없다.
- 반환값의 bookId, reasonId는 입력값이다. revision은 데이터 버전 문자열, isMock은 예시 여부, weekStart는 YYYY-MM-DD 측정 주 시작일, genrankUrl은 출처 링크다. isMock이 true면 예시 표시를 유지한다.
- items는 순서가 정해진 0~3개 카드다. 화면에서 다시 정렬하지 않는다. 각 항목에는 bookId, book, why(연결 이유), fit(high/medium/low), difficulty(easier/similar/harder 또는 null), exposure가 있다. 난도 null은 정보 부족이다. 등급을 만족 확률로 바꾸지 않는다.
- exposure.scope는 질문 범위, mentions는 언급 응답 수, responses는 유효 응답 수다. 상태별 표시는 아래 표를 따른다. 카드에는 측정 주와 genrankUrl에 연결한 ‘출처 GenRank.com’을 함께 표시한다. 원문은 textContent로 넣는다.

| exposure.status | 표시 |
| --- | --- |
| measured | 유효 응답 중 언급 횟수. 예시 36개 중 2개. |
| unobserved | 충분한 표본에서 0회. ‘이번 표본에서 미관측’으로 표시한다. |
| pending | mentions가 null이다. ‘판단 보류’와 cause에 따른 사유를 표시한다. ambiguous_title은 제목 매칭 불확실, insufficient_sample은 표본 부족이다. 0회로 바꾸지 않는다. |

emptyReason은 결과가 있으면 null이다. no_match면 다른 이유를 제안한다. all_on_map이면 이미 추가한 책이나 이전 추천으로 이동시킨다. 로드 실패 시 다시 시도 버튼을 보여준다. INVALID_SELECTION은 현재 책과 이유를 다시 고르도록 안내한다. 버전 불일치나 MISSING_BOOK은 기존 기록을 보존하고 새 데이터를 다시 불러온다.

## 지도와 이력 저장 예시

브라우저 localStorage에 사용자별 기록을 둔다. 사용자의 독서 기록은 서버로 전송하지 않는다. 다음은 저장 구조 제안이다.

~~~js
const state = {
  version: 1,
  nodes: [{ bookId: 'demian', status: 'read' }],
  edges: [],
  rounds: [{ id: 'r1', createdAt: new Date().toISOString(), result }],
  favorites: [{ roundId: 'r1', bookId: 'wheel' }]
};
~~~

추천이 끝날 때마다 선택 전 결과 전체를 새 회차로 저장한다. 기록을 열 때는 재계산하지 않는다. 선택 시 nodes에 planned로 추가하고 edges에 {from, to, roundId}를 기록한다. 완독하면 read로 바꾸고 다음 추천을 허용한다. 이미 지도에 있는 책은 기존 노드로 이동한다. 하트는 선택과 독립적이다. 미선택은 접어 두며 다시 펼칠 수 있다. 실행 취소는 변경 전 상태를 한 단계 복구한다.

## 확인 방법과 담당 범위

프로젝트 루트에서 node docs/frontend/check.mjs를 실행한다. [예시 입출력](examples.json)의 first, other_reason, next, pending, no_match, all_on_map을 비교하고 작품 참조와 노출 상태를 검사한다.

성준은 도서 출처 검토, 작품 매칭, 관련 질문과 표본 기준, 노출도·적합도 계산, 실데이터 파일과 모듈을 맡는다. 성현은 화면과 브라우저 상태를 맡는다. 현재 main의 응답 비율 방식과 복합 가중치 실험은 같은 출력 형식으로 비교한다. 계산식과 미관측작의 순위 처리는 화면에 넣지 않는다. 정적 파일에는 원본 응답, 전체 순위, 비밀 키를 포함하지 않는다.
