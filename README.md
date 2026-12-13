# 화성렌트카 통합 업무 (hwaseong-rentcar)

㈜화성렌트카 사무실 업무용 웹앱. 휴대폰과 PC에서 같은 주소로 열어 씁니다.

- **화성** : ① 계약서 사진 촬영·업로드 → ② AI 인식 → ③ 보험청구서·세금계산서 자동 채움 → ④ 보험보증 리스트 저장
- **롯데 / SK** : ① 차량 선택 → ② 고객 이름 → ③ 날짜·시간 → ④ 큰 서명 패드 → ⑤ 저장 + 최근 내역
- **차량현황** : 사무실 클립보드와 같은 3열 표 (화성 26 / 롯데 19 / SK 27 + SOS·장기렌트)
- **To Do** : 한 줄 할 일 + 직원별 체크표 (Supabase로 직원 간 공유)
- **관리자** : 직원 추가·이름 변경·초대 링크·삭제

2026-12-14 개편으로 종이 계약서 입력 폼(화성·롯데·SK)은 모두 없앴습니다.
화성은 계약서 사진을 AI가 읽어 청구서를 채우고, 롯데·SK는 차량·고객·날짜·시간·서명만 저장합니다.

## 구성

| 파일 | 설명 |
| --- | --- |
| `index.html` | 화면 (5탭 + 관리자) |
| `assets/style.css` | 기본 스타일 (Pretendard 자체 호스팅) |
| `assets/quick.css` | 2026-12-14 개편분 — AI 인식 카드 · 빠른 계약 · 서명 패드 |
| `assets/data.js` | 사업자 정보·차량 81대·보험보증 12월 30건 시드 |
| `assets/config.js` | Supabase URL과 공개(publishable/anon) 키만 |
| `assets/db.js` | Supabase REST 데이터 계층 (실패 시 localStorage로 계속 동작) |
| `assets/app.js` | 앱 로직 (AI 인식·청구서·리스트·빠른 계약·차량·할일·이미지/팩스/인쇄) |
| `supabase/functions/ocr-rentcar-contract/` | 계약서 사진 AI 인식 Edge Function |
| `supabase/sql/rentcar_quick_contracts.sql` | 롯데·SK 빠른 계약 저장 테이블 정의 |
| `sw.js` | Service Worker — 네트워크 우선, 끊겼을 때만 캐시로 대신 응답 (앱 설치 요건) |
| `assets/install.js` | 바탕화면 설치(PWA) — Service Worker 등록 · 📲 앱 설치 버튼 · 설치 안내 창 |
| `assets/icon-maskable-192.png` / `-512.png` | 안드로이드가 동그라미·네모로 잘라 쓸 때용 아이콘 (안전 영역 안에 배치) |
| `preview-390.html` | 개발용 — 앱을 390px 폰 폭으로 띄워 보는 미리보기 (앱 동작과 무관) |
| `vendor/` | html-to-image, html2canvas, SheetJS (오프라인 동작용 자체 호스팅) |

## 데이터 (Supabase)

**업무 데이터 — 프로젝트 `aitzwkshtgmvoyympoep`**

- `rentcar_staff` — 직원 (이름·역할·관리자 여부·초대코드·활성)
- `rentcar_todos` — 할 일 (`checks` jsonb: 직원 id → true)
- `rentcar_vehicles` — 차량 81대 (사업체·차종·번호·상태코드·메모)
- `rentcar_insurance_list` — 화성 보험보증 리스트 (2026-12 30건 시드)

**AI 인식 함수 · 롯데·SK 빠른 계약 — 프로젝트 `ppiidimdbncxfkdbivzc`**

- `ocr-rentcar-contract` (Edge Function) — 사진 → 청구서 필드 JSON. `GEMINI_API_KEY` 시크릿 사용
- `rentcar_quick_contracts` — 롯데·SK 계약 저장 (차량·고객·날짜·시간·서명 PNG)

두 프로젝트 모두 RLS 켜짐 + `anon, authenticated` 허용 정책이라 로그인 없이 동작합니다.
사무실 내부용 구성이라, 외부 공개가 걱정되면 Supabase Auth 도입 후 정책을 좁히면 됩니다.

## AI 인식 함수 배포 (처음 한 번)

```bash
# Supabase CLI + 액세스 토큰(대시보드 → Account → Access Tokens)
export SUPABASE_ACCESS_TOKEN=sbp_...
supabase functions deploy ocr-rentcar-contract \
  --remote=ppiidimdbncxfkdbivzc --no-verify-jwt

# 빠른 계약 테이블 (SQL 편집기에서 supabase/sql/rentcar_quick_contracts.sql 실행, 또는)
curl -X POST https://api.supabase.com/v1/projects/ppiidimdbncxfkdbivzc/database/query \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "content-type: application/json" \
  -d "$(python3 -c 'import json,sys;print(json.dumps({"query":open("supabase/sql/rentcar_quick_contracts.sql").read()}))')"
```

## 배포

GitHub Pages 는 **`gh-pages` 브랜치**를 서빙합니다. 소스는 `main` 에서 관리하고, 수정 후 두 브랜치에 모두 올립니다.

```bash
git push origin HEAD:main
git push origin HEAD:gh-pages
```

주소: `https://jisun0914-dotcom.github.io/hwaseong-rentcar-/` — 휴대폰 캐시 때문에 `?v=20261214-8` 같은 버전 쿼리를 붙여 안내합니다.

## 바탕화면에 앱으로 설치 (PWA)

상단 오른쪽 **📲 앱 설치** 버튼을 누르면 됩니다. 이미 앱으로 열려 있으면(standalone) 버튼은 자동으로 숨습니다.

- 크롬 · 삼성인터넷: 설치 창이 바로 뜨고 **설치**를 누르면 끝
- 카톡 · 피클 등 인앱 브라우저: 오른쪽 위 ⋮ → **크롬으로 열기** → 다시 📲 앱 설치
- 아이폰 사파리: 아래 **공유** → **홈 화면에 추가**

`sw.js` 는 네트워크 우선(network-first)이라, 앱을 고쳐 배포하면 다음 번 열 때 바로 반영됩니다. 캐시는 인터넷이 끊겼을 때만 쓰입니다. Supabase 등 외부 주소 요청은 캐시하지 않습니다.
