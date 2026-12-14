/* ============================================================
   화성렌트카 앱 — 웹 화면에 얹는 작은 다리(assets/hw-shim.js)
   ------------------------------------------------------------
   앱은 라이브 웹을 그대로 불러오므로, 웹은 앱이 있다는 걸 모릅니다.
   여기서 웹과 안드로이드(HwaseongNative.java)를 이어 줍니다.

     1) 📲 앱 설치 버튼 숨기기 (이미 앱으로 열려 있으니까요)
     2) 이미지 저장(a.download) → 사진첩/다운로드 폴더에 저장
     3) navigator.share → 안드로이드 공유창(카톡·문자·모바일팩스)

   웹 코드는 한 줄도 바꾸지 않습니다. 브라우저에서 열면 이 파일은 쓰이지 않습니다.
   ============================================================ */
(function () {
  if (window.__hwShimLoaded) return;
  window.__hwShimLoaded = true;

  function run() {
    if (window.__hwShimReady) return;
    var N = window.HwaseongNative;
    if (!N) return;
    window.__hwShimReady = true;

    var CHUNK = 384 * 1024; // 한 번에 넘기는 바이트 수

    function toBase64(bytes) {
      var s = '';
      var step = 0x8000;
      for (var i = 0; i < bytes.length; i += step) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + step, bytes.length)));
      }
      return btoa(s);
    }

    function sendFile(name, mime, buffer) {
      try {
        var bytes = new Uint8Array(buffer);
        N.begin(String(name || 'file'), String(mime || 'application/octet-stream'));
        for (var i = 0; i < bytes.length; i += CHUNK) {
          N.chunk(toBase64(bytes.subarray(i, Math.min(i + CHUNK, bytes.length))));
        }
        N.end();
      } catch (e) {
        console.warn('[화성렌트카 앱] 파일 전달 실패', e);
      }
    }

    function readBuffer(blob) {
      return new Promise(function (resolve, reject) {
        var r = new FileReader();
        r.onload = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error || new Error('read error')); };
        r.readAsArrayBuffer(blob);
      });
    }

    /* ---------- 1. 설치 버튼 숨기기 ---------- */
    function hideInstall() {
      var head = document.head || document.documentElement;
      if (head && !document.getElementById('__hw_hide_install')) {
        var st = document.createElement('style');
        st.id = '__hw_hide_install';
        st.textContent = '#btnInstall{display:none !important;}';
        head.appendChild(st);
      }
      var btn = document.getElementById('btnInstall');
      if (btn) btn.hidden = true;
    }
    hideInstall();
    try {
      new MutationObserver(hideInstall).observe(document.documentElement, { childList: true, subtree: false });
    } catch (e) { /* 무시 */ }

    /* ---------- 2. 이미지 저장 → 사진첩 ---------- */
    var rawClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      try {
        var href = this.getAttribute('href') || '';
        var name = this.getAttribute('download');
        if (name && (href.indexOf('blob:') === 0 || href.indexOf('data:') === 0)) {
          var self = this;
          fetch(href)
            .then(function (r) { return r.blob(); })
            .then(function (blob) {
              return readBuffer(blob).then(function (buf) {
                sendFile(name, blob.type, buf);
                N.save();
              });
            })
            .catch(function (e) {
              console.warn('[화성렌트카 앱] 저장 실패', e);
              try { rawClick.call(self); } catch (_) { /* 무시 */ }
            });
          return; // 웹뷰 기본 다운로드(아무 일도 일어나지 않음) 대신 네이티브로
        }
      } catch (e) { /* 평소처럼 동작 */ }
      return rawClick.apply(this, arguments);
    };

    /* ---------- 3. 공유 → 안드로이드 공유창 ---------- */
    if (!navigator.share) {
      navigator.canShare = function (data) {
        return !!(data && data.files && data.files.length);
      };
      navigator.share = function (data) {
        return new Promise(function (resolve, reject) {
          var files = data && data.files ? Array.prototype.slice.call(data.files) : [];
          if (!files.length) {
            reject(new Error('공유할 파일이 없습니다'));
            return;
          }
          var chain = Promise.resolve();
          files.forEach(function (f) {
            chain = chain.then(function () {
              return readBuffer(f).then(function (buf) {
                sendFile(f.name, f.type || 'image/png', buf);
              });
            });
          });
          chain
            .then(function () {
              N.share(String((data && data.title) || ''), String((data && data.text) || ''));
              resolve();
            })
            .catch(reject);
        });
      };
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
    setTimeout(run, 1200); // DOMContentLoaded 를 놓친 경우 대비
  } else {
    run();
  }
})();
