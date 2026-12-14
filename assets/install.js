/* ============================================================
   화성렌트카 통합 업무 — 바탕화면 바로 설치(PWA)
   ------------------------------------------------------------
   · Service Worker 를 등록해 크롬 · 삼성인터넷의 "앱 설치" 를 켭니다.
   · 상단 📲 앱 설치 버튼은 이미 앱으로 열려 있으면(standalone) 숨깁니다.
   · beforeinstallprompt 가 잡히면 버튼 한 번에 네이티브 설치 창을 띄우고,
     카톡·피클 같은 인앱 브라우저나 아이폰 사파리처럼 자동 창이 안 뜨는
     곳에서는 "어디를 눌러야 하는지" 2단계 안내를 띄웁니다.
   ============================================================ */
(function () {
  'use strict';

  var URL_TEXT = 'jisun0914-dotcom.github.io/hwaseong-rentcar-/';

  /* ---------------- 1. Service Worker 등록 ---------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' })
        .catch(function (err) { console.warn('Service Worker 등록 실패', err); });
    });
  }

  /* ---------------- 2. 설치 버튼 ---------------- */
  var btn = document.getElementById('btnInstall');
  if (!btn) return;

  var deferred = null;
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isInApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|FB_IAB|Line\/|Daum|everytimeApp|Pickle|pickle|inapp/i.test(ua);

  /* 화성렌트카 안드로이드 앱(Capacitor) 안에서 열렸는지 — 앱 안에서는 설치 버튼이 필요 없습니다. */
  var isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

  function isStandalone() {
    if (navigator.standalone === true) return true;
    if (!window.matchMedia) return false;
    var modes = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];
    for (var i = 0; i < modes.length; i++) {
      if (window.matchMedia('(display-mode: ' + modes[i] + ')').matches) return true;
    }
    return false;
  }

  function showBtn() { if (!isStandalone()) btn.hidden = false; }
  function hideBtn() { btn.hidden = true; }

  function flash(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(flash._t);
    flash._t = setTimeout(function () { t.classList.remove('show'); }, 3000);
  }

  if (isNativeApp || isStandalone()) hideBtn(); else showBtn();

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    if (!isNativeApp) showBtn();
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    hideBtn();
    flash('바탕화면에 화성렌트카 앱이 추가되었습니다');
  });

  if (window.matchMedia) {
    var mq = window.matchMedia('(display-mode: standalone)');
    var onChange = function () { if (isStandalone()) hideBtn(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  btn.addEventListener('click', function () {
    if (deferred) {
      var ev = deferred;
      deferred = null;
      ev.prompt();
      if (ev.userChoice && ev.userChoice.then) {
        ev.userChoice.then(function (choice) {
          if (choice && choice.outcome === 'accepted') flash('설치를 시작했습니다 — 잠시만 기다려 주세요');
        }).catch(function () { /* 무시 */ });
      }
      return;
    }
    openGuide();
  });

  /* ---------------- 3. 안내 창 ---------------- */
  var SYM = '<span class="sym">⋮</span>';   // 점 3개 (글꼴에 없을 때를 대비해 "점 3개"를 함께 적음)

  function steps() {
    if (isInApp) {
      if (isIOS) {
        return {
          lead: '지금은 카톡 같은 앱 안의 브라우저로 열려 있어 설치 창이 뜨지 않습니다.',
          steps: [
            ['오른쪽 위 <b>' + SYM + ' 점 3개</b> → <b>Safari로 열기</b>', '카톡이면 오른쪽 위 메뉴에서 Safari로 열기'],
            ['Safari 아래쪽 <b>공유</b> 버튼 → <b>홈 화면에 추가</b> → <b>추가</b>', '한 번만 하면 다음부터는 아이콘으로 바로 열립니다']
          ],
          url: true
        };
      }
      return {
        lead: '지금은 카톡 같은 앱 안의 브라우저로 열려 있어 설치 창이 뜨지 않습니다.',
        steps: [
          ['오른쪽 위 <b>' + SYM + ' 점 3개</b> → <b>크롬으로 열기</b>', '카톡이면 "다른 브라우저로 열기"를 고르세요'],
          ['크롬 오른쪽 위 <b>' + SYM + ' 점 3개</b> → <b>앱 설치</b> (또는 <b>홈 화면에 추가</b>)', '한 번만 하면 다음부터는 아이콘으로 바로 열립니다']
        ],
        url: true
      };
    }
    if (isIOS) {
      return {
        lead: '아이폰은 사파리의 공유 버튼으로 홈 화면에 추가합니다.',
        steps: [
          ['아래쪽 <b>공유</b> 버튼 누르기', 'Safari 주소창 아래 가운데, 네모에서 화살표가 나오는 모양'],
          ['목록에서 <b>홈 화면에 추가</b> → 오른쪽 위 <b>추가</b>', '한 번만 하면 다음부터는 아이콘으로 바로 열립니다']
        ],
        url: false
      };
    }
    return {
      lead: '두 단계면 바탕화면에 앱처럼 설치됩니다.',
      steps: [
        ['오른쪽 위 <b>' + SYM + ' 점 3개</b> 누르기', '크롬 · 삼성인터넷 모두 같습니다'],
        ['<b>앱 설치</b> (또는 <b>홈 화면에 추가</b>) → <b>설치</b>', '한 번만 하면 다음부터는 아이콘으로 바로 열립니다']
      ],
      url: false
    };
  }

  function openGuide() {
    var g = steps();
    var back = document.createElement('div');
    back.className = 'modal-back center install-sheet';
    back.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-label="바탕화면에 앱 설치">' +
        '<div class="modal-head"><h3>📲 바탕화면에 앱 설치</h3>' +
        '<button type="button" class="x" aria-label="닫기">✕</button></div>' +
        '<div class="modal-body">' +
          '<p class="install-lead">' + g.lead + '</p>' +
          '<ol class="install-steps">' + g.steps.map(function (s) {
            return '<li><span class="num"></span><div class="txt"><b>' + s[0] + '</b><span>' + s[1] + '</span></div></li>';
          }).join('') + '</ol>' +
          (g.url ? '<div class="install-url"><code>' + URL_TEXT + '</code>' +
            '<button type="button" class="btn sm" data-act="copy">주소 복사</button></div>' : '') +
          '<p class="install-note">설치하면 주소창 없이 앱처럼 열리고, 바탕화면 아이콘으로 바로 시작합니다.</p>' +
        '</div>' +
        '<div class="modal-foot"><span class="spacer"></span>' +
          '<button type="button" class="btn primary" data-act="ok">확인</button></div>' +
      '</div>';
    document.body.appendChild(back);
    document.documentElement.classList.add('modal-open');

    var nums = back.querySelectorAll('.install-steps .num');
    for (var i = 0; i < nums.length; i++) nums[i].textContent = String(i + 1);

    function close() {
      if (back.parentNode) back.parentNode.removeChild(back);
      document.documentElement.classList.remove('modal-open');
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    back.querySelector('.x').addEventListener('click', close);
    back.addEventListener('click', function (e) { if (e.target === back) close(); });
    var ok = back.querySelector('[data-act="ok"]');
    if (ok) ok.addEventListener('click', close);

    var copy = back.querySelector('[data-act="copy"]');
    if (copy) {
      copy.addEventListener('click', function () {
        var text = 'https://' + URL_TEXT;
        var done = function () { copy.textContent = '복사됨 ✓'; };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(fallback);
        } else fallback();
        function fallback() {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          try { ta.select(); document.execCommand('copy'); done(); } catch (e) { /* 무시 */ }
          document.body.removeChild(ta);
        }
      });
    }
  }
})();
