# 책갈래

좋아한 점은 이어 가고, 평소 AI 추천에서 놓치기 쉬운 책도 만나 보세요.

[GenRank.com 개발·영상 공모전 2027](https://www.genrank.com/ko-kr/contest) 개발 트랙 출품작입니다. 기획은 [PRD.md](PRD.md), 일정은 [docs/ROADMAP.md](docs/ROADMAP.md)에 있습니다.

## 무엇을 하나요
재밌게 읽은 책을 입력하면 마인드맵이 열립니다. 좋아한 이유를 고르면 이어지는 책이 최대 3권 뻗고, 고른 책에서 다시 가지를 이어 갑니다. 고르지 않은 책도 지도에 남습니다.

## 실행 방법
```bash
npm ci --ignore-scripts
npm run collect        # 책 표에 적은 책의 정보를 위키백과에서 받기
cp .env.example .env   # GenRank 키 입력
npm run sync           # GenRank 데이터 받기 (키 필요)
npm run catalog        # 추천 계산 → src/catalog.json
npm test
npm run dev            # dist/ 생성 후 로컬 미리보기
```

## 쓴 GenRank API
도서 질문별 AI 응답과 주간 순위를 씁니다. 호출 경로는 [scripts/sync-genrank.mjs](scripts/sync-genrank.mjs)에 있습니다. (아직 실제 데이터를 연결하지 않았습니다)

## 데이터 출처
- 출처 GenRank.com
- 한국어 위키백과 (CC BY-SA 4.0)
- 국립중앙도서관 Open API (예정)

## AI 도구 사용 범위
- Claude: 기획 정리, 추천 로직과 화면 코드, 책 표의 주제어 초안
- Gemini (AI Studio): 화면 디자인과 화면 코드 초안
