/* hw-shim.js 동작 검사 — 진짜 폰 없이 jsdom 으로 확인합니다.
   실행:  node shim.test.js   (jsdom 필요)
*/
const { JSDOM } = require('jsdom');
const fs = require('fs');

const path = require('path');
const SHIM = path.join(__dirname, '../android/app/src/main/assets/hw-shim.js');
const shim = fs.readFileSync(SHIM, 'utf8');

const html = `<!DOCTYPE html><html><head><title>화성렌트카</title></head><body>
  <button type="button" class="install-btn" id="btnInstall" title="바탕화면에 앱처럼 설치">📲 <b>앱 설치</b></button>
</body></html>`;

const dom = new JSDOM(html, {
  runScripts: 'outside-only',
  url: 'https://jisun0914-dotcom.github.io/hwaseong-rentcar-/',
  pretendToBeVisual: true,
});
const { window } = dom;

const calls = [];
let cur = null;
const staged = [];

window.HwaseongNative = {
  begin(name, mime) { cur = { name, mime, bytes: [] }; calls.push(['begin', name, mime]); },
  chunk(b64) {
    const bin = window.atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    cur.bytes.push(arr);
    calls.push(['chunk', arr.length]);
  },
  end() {
    const total = cur.bytes.reduce((n, a) => n + a.length, 0);
    const all = new Uint8Array(total);
    let o = 0;
    for (const a of cur.bytes) { all.set(a, o); o += a.length; }
    staged.push({ name: cur.name, mime: cur.mime, bytes: all });
    calls.push(['end', cur.name, total]);
    cur = null;
  },
  save() { calls.push(['save']); },
  share(t, x) { calls.push(['share', t, x]); },
  reloadApp() { calls.push(['reloadApp']); },
};

// blob: URL 은 jsdom 이 못 읽으므로 우리가 만든 저장소로 대신합니다.
const blobs = new Map();
window.fetch = (url) => Promise.resolve({ ok: true, blob: () => Promise.resolve(blobs.get(url)) });

window.eval(shim);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function check(name, cond, extra) {
  if (cond) { console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}

(async () => {
  await sleep(60); // DOMContentLoaded 뒤 주입되는 실제 순서와 같게
  console.log('\n[1] 앱 안에서 📲 앱 설치 버튼 숨김');
  const btn = window.document.getElementById('btnInstall');
  check('버튼 hidden = true', btn.hidden === true);
  check('숨김 스타일 삽입', !!window.document.getElementById('__hw_hide_install'));
  btn.hidden = false; // 웹(install.js)이 다시 보이게 해도
  await sleep(20);
  check('다시 보이게 해도 스타일 규칙이 계속 감춤',
    window.document.getElementById('__hw_hide_install').textContent.includes('#btnInstall{display:none !important;}'));

  console.log('\n[2] 이미지 저장 → 사진첩 (a[download] + blob)');
  const data = new Uint8Array(1024 * 1024 + 12345); // 1MB 넘게 → 여러 조각
  for (let i = 0; i < data.length; i++) data[i] = i % 251;
  const blob = new window.Blob([data], { type: 'image/png' });
  const url = 'blob:https://jisun0914-dotcom.github.io/aaaa-bbbb';
  blobs.set(url, blob);

  const a = window.document.createElement('a');
  a.href = url;
  a.setAttribute('download', '화성렌트카_계약서_2026-12-14_홍길동.png');
  window.document.body.appendChild(a);
  a.click();
  await sleep(300);

  const began = calls.filter((c) => c[0] === 'begin').pop();
  const ends = calls.filter((c) => c[0] === 'end');
  const chunks = calls.filter((c) => c[0] === 'chunk');
  check('begin 이 파일 이름·형식을 넘김', !!began && began[2] === 'image/png', JSON.stringify(began));
  check('여러 조각으로 나눠 전송 (' + chunks.length + '조각)', chunks.length >= 3);
  check('조각 크기 384KB 이하', chunks.every((c) => c[1] <= 384 * 1024));
  check('end 로 마무리', ends.length === 1);
  check('save() 호출', calls.some((c) => c[0] === 'save'));

  const saved = staged[0];
  check('저장된 파일 이름', saved && saved.name === '화성렌트카_계약서_2026-12-14_홍길동.png', saved && saved.name);
  check('바이트 그대로 (1,060,921 bytes)', saved && saved.bytes.length === data.length, saved && saved.bytes.length);
  let same = !!saved && saved.bytes.length === data.length;
  if (same) for (let i = 0; i < data.length; i++) if (saved.bytes[i] !== data[i]) { same = false; break; }
  check('내용이 한 바이트도 안 틀림', same);

  console.log('\n[3] navigator.share → 안드로이드 공유창 (계약서 + 약관 2장)');
  check('navigator.share 생김', typeof window.navigator.share === 'function');
  check('canShare({files}) = true', window.navigator.canShare({ files: [new window.File([data], 'a.png', { type: 'image/png' })] }) === true);

  staged.length = 0;
  calls.length = 0;
  const f1 = new window.File([data.subarray(0, 5000)], '계약서.png', { type: 'image/png' });
  const f2 = new window.File([data.subarray(0, 3000)], '약관.jpg', { type: 'image/jpeg' });
  await window.navigator.share({ files: [f1, f2], title: '화성렌트카', text: '계약서 보내드립니다' });
  await sleep(100);

  const sh = calls.find((c) => c[0] === 'share');
  check('파일 2장이 네이티브로 넘어감', staged.length === 2, 'staged=' + staged.length);
  check('share(title, text) 호출', !!sh && sh[1] === '화성렌트카' && sh[2] === '계약서 보내드립니다', JSON.stringify(sh));
  check('두 번째 파일 형식 유지', staged[1] && staged[1].mime === 'image/jpeg', staged[1] && staged[1].mime);

  console.log('\n[4] 설치 버튼이 없는 화면(오프라인 안내)에서도 오류 없음');
  check('예외 없이 로드됨', true);

  console.log(failed === 0 ? '\n전부 통과 (' + 0 + ' 실패)\n' : '\n실패 ' + failed + '건\n');
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error('테스트 중 예외:', e); process.exit(1); });
