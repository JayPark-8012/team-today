# 오늘 할 일 — 데스크톱 (Windows)

노션 **팀 업무 관리**(작업·목표 DB)를 저장소로 쓰는 트레이 상주 앱. 크롬 확장과 같은 DB를 함께 쓸 수 있음.

## 기능
- **트레이 아이콘에 남은 개수** (빨강 = 지연/확인 필요, 초록 ✓ = 모두 완료)
- **미니 위젯**: 트레이 아이콘 클릭 또는 `Alt+Shift+T` — 항상 위, 화면 우하단
- **메인 창**: 목표 · 오늘 할 일 · 팀 현황 · 주간 보드 (닫아도 트레이에 남음, 종료는 트레이 메뉴)
- **확인할 때까지 반복**: 아침/저녁 시각 이후 확인 전까지 N분마다 알림 + 메인 창을 화면 맨 앞에 띄움. 창을 클릭하거나 [확인했어요]로 확인
- **윈도우 시작 시 자동 실행** (트레이로 조용히 시작)

## 설치 (팀원)
1. Releases에서 `TeamToday_x.x.x_x64-setup.exe` 다운로드 → 실행
2. "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행** (서명하지 않은 사내 앱이라 첫 설치 때 1회)
3. 처음 실행 시 설정 창이 열림 → 노션 키 입력 → 연결 테스트 → 내 이름 → 저장

## 빌드 (관리자)
- GitHub에 올리면 `.github/workflows/build-windows.yml`이 Windows에서 빌드해 Release에 설치 파일을 올림
- 새 버전: `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`의 version 올리고 `git tag v0.4.1 && git push --tags`
  (또는 Actions 탭 → Windows 빌드 → Run workflow)
- 로컬 빌드(Windows): Rust + Node 설치 후 `npm install && npm run build`

## 구조
- `app/` 화면 (크롬 확장과 같은 코드) + `shim.js`(chrome API → Tauri), `bg.js`(동기화·트레이·반복 확인)
- `src-tauri/` 트레이, 위젯 창, 단축키, 자동 실행, 창 띄우기 (Rust)
