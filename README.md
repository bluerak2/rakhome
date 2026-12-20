# 락홈 (RakHome) v1.2.2

부부 2인 전용 생활관리 PWA — 캘린더·가계부, 월급·자산·구독, 냉장고·식품(주간 반찬 플래너), 집·소모품 케어(건강검진·생리·주기·영양제), 혜택 매칭, 문화·게임·일기장, 육아수첩, 추억 폴라로이드 · Android 홈 화면 위젯.

- 공개 배포본에는 **개인정보가 전혀 포함되지 않습니다.** 기본 상태는 빈 템플릿이며, 모든 기록은 사용자의 기기(localStorage)에만 저장됩니다.
- 사이트: https://bluerak2.github.io/rakhome/
- 검색엔진 색인 차단: `meta robots noindex`, `robots.txt Disallow: /`, `_headers` X-Robots-Tag.
- 정책·반찬·영양제·육아·가전 케어 공개 참고 데이터는 `data/*.json`으로 분리되어 있으며, 앱 코드 수정 없이 갱신할 수 있습니다.
- 개인 초기 시드는 공개 저장소에 포함되지 않습니다(로컬 전용).
- **미니멀리즘(v1.2.0)**: 지출/수입 추가의 큰 분류 라벨을 짧게 줄여 잘림 없이 표시하고 `분류 검색`(키워드·별칭 포함)을 추가, `쓰임새`·`나누기` 카드의 긴 설명은 한 줄 요약 + 접힘(`기준 ›`/`설명 보기`)으로 정리, `더보기` 서랍은 3개 그룹 헤더 + 한 줄 요약, `받을 수 있는 혜택`·`육아수첩`·`기록 추가` 화면의 조건/기본정보/태그/별점을 압축했습니다. 계좌번호는 화면에서 가려 표시합니다.
- **금리·물가 자동 갱신**: `.github/workflows/update-macro.yml`이 매일 09:15 KST(`cron: '15 0 * * *'`, 수동 실행 `workflow_dispatch`)에 `scripts/update_macro.py`를 돌려 한국은행·OECD·세계은행·ECB/ExchangeRate-API의 **공개 자료만** 모아 `data/macro_latest.json`으로 커밋합니다. 개인정보·비밀 키는 쓰지 않습니다.

## 기술
정적 HTML/CSS/JS(ES Modules) PWA · Service Worker 오프라인 캐시 · 선택적 Supabase 연동 어댑터 슬롯.
