# 화성렌트카 통합 업무 (hwaseong-rentcar)

㈜화성렌트카 사무실 업무용 웹앱. 휴대폰과 PC에서 같은 주소로 열어 씁니다.

- **화성** : 본사 임대계약서 → 보험청구서·세금계산서 → 보험보증 리스트 (연결됨)
- **롯데 / SK** : 각 렌터카 임대차계약서 (서명·이미지·문자·팩스·인쇄)
- **차량현황** : 사무실 클립보드와 같은 3열 표 (화성 26 / 롯데 19 / SK 27 + SOS·장기렌트)
- **To Do** : 한 줄 할 일 + 직원별 체크표 (Supabase로 직원 간 공유)
- **관리자** : 직원 추가·이름 변경·초대 링크·삭제

## 구성

| 파일 | 설명 |
| --- | --- |
| `index.html` | 화면 (5탭 + 관리자) |
| `assets/style.css` | 스타일 (Pretendard 자체 호스팅) |
| `assets/data.js` | 사업자 정보·차량 81대·보험보증 12월 30건 시드 |
| `assets/config.js` | Supabase URL과 공개(publishable/anon) 키만 |
| `assets/db.js` | Supabase REST 데이터 계층 (실패 시 localStorage로 계속 동작) |
| `assets/app.js` | 앱 로직 (계약서·청구서·리스트·차량·할일·서명·이미지/팩스/인쇄) |
| `vendor/` | html-to-image, html2canvas, SheetJS (오프라인 동작용 자체 호스팅) |

## 데이터 (Supabase)

프로젝트 `aitzwkshtgmvoyympoep` 안에 앱 전용 테이블만 사용합니다.

- `rentcar_staff` — 직원 (이름·역할·관리자 여부·초대코드·활성)
- `rentcar_todos` — 할 일 (`checks` jsonb: 직원 id → true)
- `rentcar_vehicles` — 차량 81대 (사업체·차종·번호·상태코드·메모)
- `rentcar_insurance_list` — 화성 보험보증 리스트 (2026-12 30건 시드)

모든 표는 RLS 켜짐 + `anon, authenticated`에 `ALL` 정책/권한이 걸려 있습니다. 사무실 내부용으로
로그인 없이 쓰는 구성이므로, 외부 공개가 걱정되면 Supabase Auth 도입 후 정책을 좁히면 됩니다.

## 상태 코드 (클립보드 오른쪽 칸)

`''`(빈칸=대여중) · `office`(○ 사무실) · `gravel`(● 자갈) · `team`(△ 팀장) · `ceo`(★ 대표님) · `memo`(직접입력)

## 배포

GitHub Pages (`main` 브랜치 루트). `https://jisun0914-dotcom.github.io/hwaseong-rentcar/`
