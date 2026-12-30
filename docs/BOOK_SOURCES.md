# 책갈래 도서 데이터 출처 검토 · 2026-12-31

**제안** — 국립중앙도서관 ISBN 서지정보를 국내 판본의 기준으로 쓰고, Wikidata의 작품 ID·장르를 결합한다. 추천 순서는 GenRank의 질문별 노출을 반영한다. 도서관 대출 이력 없이 시작할 수 있다. 이 문서는 도입 검토용이며 실제 데이터 교체는 아직 진행하지 않았다.

## 빌드와 공개 범위

| 출처 | 빌드용 자료 | 공개할 범위와 남은 조건 |
| --- | --- | --- |
| [국립중앙도서관 ISBN API](https://www.nl.go.kr/NL/contents/N31101030500.do) | 제목·저자·출판사·ISBN·판사항, 제공되는 KDC·DDC·주제. 인증키 필요 | [공공데이터포털](https://www.data.go.kr/data/3078982/openapi.do)은 무료, 이용허락범위 제한 없음으로 표시한다. 사실형 서지 필드와 분류를 정규화해 사용하고 출처를 표시한다. 인증키 발급 시 추가 조건과 일일 한도를 확인한다. |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | 구조화된 작품 ID, 작가, 장르, 주제, 원제 | 구조화 데이터는 CC0여서 저장·변환·재배포와 상업적 사용이 가능하다. 연결된 표지나 위키백과 본문에는 적용되지 않는다. [공식 접근 안내](https://www.wikidata.org/wiki/Wikidata:Data_access)에 따라 소량씩 조회한다. |
| [도서관 정보나루](https://www.data4library.kr/apiUtilization) | ISBN별 keywordList에서 핵심어와 가중치 제공. 대출 내역 없이 호출 가능 | [가입 약관 제11·12조](https://www.data4library.kr/joinPage)는 무단 외부 사용·변경·목적 외 복제·제3자 제공을 제한한다. [인기대출도서](https://www.data4library.kr/loanDataL)의 BY 표시는 별도 자료다. keywordList의 가공·보관·공개 조건은 확인 전 보류한다. 하루 500건 이상은 서버 IP 등록, [등록 시 하루 3만 건 공지](https://www.data4library.kr/noticeV?cn=194)가 있다. |
| [위키백과](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use/en) | 설명이 부족한 작품의 보조 검토 자료 | 본문을 재사용하면 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 등 해당 문서별 조건을 확인하고 기여자·문서 링크·라이선스·수정 사실을 표시한다. 공개하는 각색물은 동일조건을 검토한다. 임베딩의 법적 성격을 단정하지 않고 초기 공개본에서는 본문·벡터를 제외한다. |
| [GenRank 약관 제3조](https://www.genrank.com/terms?hl=ko) | 키 한도 내 API 조회·보관 및 서비스 활용 가능 | 추천에 필요한 통계만 제공한다. 지수 전부나 상당 부분을 별도 DB로 제공하려면 서면 허락이 필요하다. 공개 저장소·배포 파일에 키, 전체 순위와 응답을 넣지 않는다. [공모전 요건](https://www.genrank.com/ko-kr/contest)에 따라 화면에 출처 GenRank.com과 해당 페이지 링크를 넣고 관측 주를 명시한다. |

[공공데이터 이용정책](https://www.data.go.kr/ugs/selectPortalPolicyView.do)과 [국립중앙도서관 저작권정책](https://www.nl.go.kr/NL/contents/N70600000000.do)에 따라 제3자 저작물 권리를 별도로 본다. ISBN API의 표지 URL은 표지 복제·공유 이미지 사용권을 입증하지 않는다. 책소개·서평 파일 URL도 2021년 2월까지 생성된 데이터에 한한다. 표지 권리 확인 전에는 coverUrl을 null로 두고 제목과 저자로 카드를 만든다.

## 기존 후보에서 제외할 서비스

- **네이버 개발자센터** — [책 검색 종료 공지](https://developers.naver.com/notice/article/32564)와 [약관 부칙 제2조 ③](https://developers.naver.com/products/intro/terms/terms.md/)에 따라 2026년 7월 31일 종료됐다. 검색 특별조건 2.1~2.4는 독립적 원형 표시를 요구하며 AI 입력, 파생물 저장 및 재배포를 제한한다. 개인화 캐시는 24시간과 새 질의 중 빠른 시점까지, 서버 이력 조회는 최대 21일이다. 원문을 최종 화면에서 빼더라도 사전 임베딩에 쓸 근거가 되지 않는다.
- **알라딘 TTB** — [종료 공지 링크](https://blog.aladin.co.kr/cscenter/17483675)의 본문은 직접 열리지 않았다. [클라이언트 유지관리자 기록](https://github.com/jongwoo328/aladin-client)과 [관련 보도](https://www.techm.kr/news/articleView.html?idxno=158236)에서 2026년 10월 종료를 교차 확인했다. 일반 공개 API 기준이다.
- **카카오 Daum 책 검색** — [공식 공지](https://devtalk.kakao.com/t/daum-api-daum-search-api-new-usage-suspension-and-end-of-service/152877)에 책 검색이 포함된다. 2027년 1월 2일 신규 이용 중단, 4월 2일 종료 예정이라 유지보수에 부적합하다.

## 실제 표본 확인과 다음 실험

한국어 위키백과의 문서 연결 ID로 Wikidata 작품 항목을 조회했다. [데미안](https://www.wikidata.org/wiki/Q860577), [어린 왕자](https://www.wikidata.org/wiki/Q25338), [채식주의자](https://www.wikidata.org/wiki/Q24082770), [아몬드](https://www.wikidata.org/wiki/Q85981899), [돈키호테](https://www.wikidata.org/wiki/Q480)에서 저자 P50과 장르 P136은 5/5, 주제 P921은 1/5, ISBN P212 또는 P957은 0/5였다. 판본 항목에 ISBN이 있을 수 있다. 한국 도서 전체를 대표하는 값은 아니다.

1. [국립중앙도서관 인증키](https://www.nl.go.kr/NL/contents/N31101020000.do)를 확보한 뒤 기존 5권과 최근 국내 소설을 조회한다. 이번 조사에서 인증 조회는 하지 않았다. 판본별 ISBN과 KDC·주제의 결측률을 측정하고 주제 필드가 실제로 서술형인지 검사한다.
2. 원제·저자·번역명을 함께 대조한다. 작품 ID 아래 여러 판본 ISBN을 묶고 동명이거나 불확실하면 매칭을 보류한다. KDC만으로 내면 갈등, 문체, 난도를 추정하지 않는다.
3. 근거가 있는 장르·주제만 임베딩한다. 주제가 빈약하면 정보나루에 다음 범위를 확인한다. 키워드와 가중치를 로컬에 저장하고 벡터화할 수 있는가? 원문과 벡터를 비공개로 유지하고 추천 ID·공통 키워드·근거 문장만 공개 저장소 및 정적 사이트에 게시할 수 있는가? 상업 전환 시 추가 조건은 무엇인가?
4. 같은 후보 풀에서 5권 × 2개 이유로 추천 방식을 비교한다. 자료 보강이 어려운 작품에는 근거 부족을 표시하고 억지로 세 권을 채우지 않는다. [연동 v1](frontend/README.md)의 반환 형태를 유지한다.
