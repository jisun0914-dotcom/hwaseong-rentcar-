# 화성렌트카 안드로이드 앱 (설치 파일 `.apk`)

신랑님과 직원들이 카톡으로 APK 를 받아 눌러 설치하는 **사내 업무용 앱**입니다.
앱은 화면을 직접 갖고 있지 않고, 이미 돌아가고 있는 라이브 웹을 그대로 불러옵니다.

```
앱 실행 → https://jisun0914-dotcom.github.io/hwaseong-rentcar-/ 를 WebView 로 엽니다
```

그래서 **웹을 고치면 앱은 다시 설치하지 않아도** 다음에 열 때 최신 화면이 뜹니다.
(웹 배포는 지금처럼 `gh-pages` 브랜치에 올리면 끝)

| 항목 | 값 |
|---|---|
| 앱 이름 | 화성렌트카 |
| 패키지명 | `kr.hwaseong.rentcar` |
| 버전 | 1.0.0 (versionCode 1) |
| 최소 안드로이드 | 8.0 (API 26) |
| 서명 키 | `hwaseong-release.jks` (별칭 `hwaseong-upload`) — 저장소에 없음 |
| 서명 방식 | v2 + v3 (`apksigner verify` 통과) |

---

## 앱이 웹 위에 얹는 것 (웹만으로는 안 되는 3가지)

웹 코드는 그대로 두고, 앱이 화면에 작은 다리(`assets/hw-shim.js`)를 넣습니다.

1. **📲 앱 설치 버튼 숨김** — 이미 앱으로 열려 있으니 필요 없습니다.
   (웹 쪽 `assets/install.js` 도 `window.Capacitor.isNativePlatform()` 을 보고 스스로 숨깁니다)
2. **계약서 이미지 보내기** — 웹은 `navigator.share` 로 카톡·문자를 열려고 하는데
   WebView 에는 그 기능이 없습니다. 앱이 `navigator.share` 를 대신 만들어
   **안드로이드 공유창**(카카오톡·문자·모바일팩스 등)을 띄웁니다. 계약서+약관 2장도 함께 넘어갑니다.
3. **이미지 저장** — 웹의 `a[download]`(blob) 저장은 WebView 에서 아무 일도 일어나지 않습니다.
   앱이 대신 받아 **사진첩(`Pictures/화성렌트카`)** 또는 **다운로드(`Download/화성렌트카`)** 에 저장합니다.

그 밖에 `tel:` · `sms:` · `kakaotalk:` 링크는 Capacitor 가 알아서 외부 앱으로 열고,
`<input type="file">`(계약서 촬영·앨범·엑셀)은 Capacitor 기본 파일 선택기를 씁니다.
카메라 권한은 **일부러 선언하지 않았습니다**(선언하면 런타임 허용 전까지 촬영 인텐트가 막힘).

오프라인일 때는 `www/offline.html` 안내 화면이 뜨고 **다시 시도** 버튼이 있습니다.

---

## 폴더

```
hwaseong-app/
├── capacitor.config.json        서버 주소(라이브 웹)·errorPath·앱 ID
├── package.json                 Capacitor 9.2.0
├── www/
│   ├── index.html               (라이브 웹이 안 열릴 때의 대체 페이지)
│   └── offline.html             오프라인 안내 + 다시 시도
├── android/
│   ├── app/src/main/AndroidManifest.xml
│   ├── app/src/main/java/kr/hwaseong/rentcar/
│   │   ├── MainActivity.java        화면이 그려질 때 hw-shim.js 주입
│   │   └── HwaseongNative.java      저장·공유·다시 열기(자바)
│   ├── app/src/main/assets/hw-shim.js   웹과 안드로이드를 잇는 코드
│   └── app/src/main/res/…               아이콘·스플래시(남색 #0F2438)
└── tools/
    ├── generate-icons.py        아이콘·스플래시 다시 만들기
    └── shim.test.js             hw-shim.js 동작 검사(jsdom)
```

---

## APK 다시 뽑는 법

준비물: JDK 21, Android SDK(compileSdk 37 / build-tools 37.0.0), Node 22+

```bash
cd hwaseong-app
npm install                     # @capacitor/android 설치
npx cap sync android            # www → android/app/src/main/assets/public

cd android
# keystore.properties (아래 3줄) 을 둡니다 — 저장소에는 없습니다
#   storeFile=/절대경로/hwaseong-release.jks
#   storeType=PKCS12
#   storePassword=…
#   keyAlias=hwaseong-upload
#   keyPassword=…
./gradlew assembleRelease
```

결과물: `android/app/build/outputs/apk/release/app-release.apk`
검증:

```bash
apksigner verify --print-certs app-release.apk   # Verifies
aapt dump badging app-release.apk | head -3      # package: kr.hwaseong.rentcar
```

PC 없이 GitHub 에서 뽑고 싶으면 `WORKFLOW_TO_PASTE.yml` 을 참고하세요(서명 시크릿 4개 필요).

> 서명 키(`hwaseong-release.jks`)와 `keystore.properties` 는 저장소에 올리지 않습니다.
> **키를 잃으면 같은 앱으로 업데이트할 수 없고, 기존 설치본을 지우고 다시 깔아야 합니다.**
> 백업 위치: 워크스페이스 `hwaseong-release-keys/` (KEYSTORE_INFO.txt 에 비밀번호)

---

## 웹만 고칠 때

APK 는 그대로 두고 `hwaseong-rentcar` 저장소의 `gh-pages` 에 배포하면 끝입니다.
(앱은 열 때마다 인터넷에서 최신 화면을 받아 옵니다. Service Worker 는 network-first 라
 다음 실행에 바로 반영됩니다)

---

## 알려진 한계

- 앱은 웹을 불러오므로 **인터넷이 없으면** 오프라인 안내 화면만 보입니다(업무 데이터는 원래도 서버에 있음).
- 웹 주소·패키지를 바꾸면 APK 를 다시 만들어야 합니다.
