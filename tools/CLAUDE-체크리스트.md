# 팀 투데이 체크리스트 규칙 (CLAUDE.md 에 붙여넣기)

이 저장소의 작업은 노션 **체크리스트**(팀 투데이 앱의 프로젝트 보드)의 항목 ID(A01, B12 …)와 연결돼 있다.

- 작업을 시작하면: `node <경로>/tt-check.mjs start <ID> --note "시작: 무엇부터"`
- 항목의 **통과 기준**을 채웠으면 완료로 바꾸지 말고 컨펌을 요청한다:
  `node <경로>/tt-check.mjs request <ID> --note "통과 기준 기준으로 무엇을 확인했는지" --evidence "영상·로그·캡처·커밋 링크 또는 파일 경로"`
- 막히면: `node <경로>/tt-check.mjs block <ID> --note "막힌 이유 · 누구 결정이 필요한지"`
- 항목 내용·통과 기준 확인: `node <경로>/tt-check.mjs show <ID>` · 내 채널 목록: `node <경로>/tt-check.mjs list --who <채널> --open`
- **완료 처리는 하지 않는다.** 완료는 책임자(사람)가 앱에서 증거를 보고 [컨펌]을 눌러야 된다. 반려되면 `show <ID>`의 '반려 사유'를 보고 고친 뒤 다시 request 한다.
- 증거 없는 request 는 반려될 수 있다. 통과 기준에 적힌 방법(영상·로그·쿼리 결과 등)으로 남긴다.

환경 변수 (각 PC에서 한 번):
- `TT_NOTION_TOKEN` — 팀 투데이 설정의 노션 토큰
- `TT_BY` — 이 채널 이름, 예: `Claude Code · tablet`
- (선택) `TT_PROJECT` — 프로젝트 이름 일부, 예: `스테디아이`
