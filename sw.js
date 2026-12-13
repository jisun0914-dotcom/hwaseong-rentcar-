/* ============================================================
   화성렌트카 통합 업무 — Service Worker
   ------------------------------------------------------------
   목적
     · 크롬 · 삼성인터넷이 "앱 설치(홈 화면에 추가)" 를 정식으로
       허용하도록 fetch 핸들러를 갖춘 Service Worker 를 둡니다.
     · 네트워크 우선(network-first): 새 파일이 있으면 항상 그것을
       먼저 받으므로, 앱을 고쳐 배포하면 다음 번 열 때 바로 반영됩니다.
       (캐시는 인터넷이 끊겼을 때만 대신 쓰는 비상용입니다.)

   캐시하지 않는 것
     · Supabase 등 다른 주소(origin)로 가는 요청 — 업무 데이터는
       항상 실시간으로 읽고 써야 하므로 손대지 않습니다.
     · GET 이 아닌 요청, Range 요청.
   ============================================================ */

var VERSION = '20261214-8';
var CACHE = 'hwaseong-rentcar-' + VERSION;
var PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './assets/style.css',
  './assets/quick.css',
  './assets/config.js',
  './assets/data.js',
  './assets/db.js',
  './assets/app.js',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './apple-touch-icon.png',
  './assets/fonts/PretendardVariable.woff2'
];

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // 파일 하나가 없어도 설치 자체는 실패하지 않게 합니다.
      return Promise.all(PRECACHE.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
      }));
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE && key.indexOf('hwaseong-rentcar-') === 0) return caches.delete(key);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;   // Supabase 등 외부는 그대로 통과
  if (req.headers.has('range')) return;              // 영상 · 음원 조각 요청

  event.respondWith(networkFirst(req));
});

function networkFirst(req) {
  return caches.open(CACHE).then(function (cache) {
    return fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        cache.put(req, copy).catch(function () { return null; });
      }
      return res;
    }).catch(function () {
      return cache.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') {
          return cache.match('./index.html', { ignoreSearch: true }).then(function (page) {
            return page || cache.match('./', { ignoreSearch: true });
          });
        }
        return Response.error();
      });
    });
  });
}
