/* 团队进展同频 · Service Worker
   策略：先走网络（no-cache 校验），拿到就用最新的；网络失败或服务端 5xx 才回退缓存。
   —— 这样每次发版打开即新版；托管服务冷启动偶发 502 时，已装桌面的用户仍能正常打开。
   sharecode：所有静态资源需带鉴权参数才能访问 */
var CACHE = 'tp-v{{VER}}';
var SC = 'sharecode={{SHARECODE}}';
var ENTRY = './index.html?' + SC;
var ENTRY2 = './?' + SC;
var CORE = [
  ENTRY,
  ENTRY2,
  'styles.css?v={{VER}}&' + SC,
  'app.js?v={{VER}}&' + SC,
  'manifest.webmanifest?v={{VER}}&' + SC,
  'assets/wbcloud-sdk.js?v={{VER}}&' + SC,
  'assets/mark.png?' + SC,
  'assets/icon-192.png?' + SC,
  'assets/icon-512.png?' + SC
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(CORE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* 按顺序找缓存：精确 URL → 入口页 → 根路径 */
function fromCache(req) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    return caches.match(ENTRY).then(function (h2) {
      return h2 || caches.match(ENTRY2);
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;   // 云端数据/第三方请求一律不插手

  var isStatic = /\.(html|css|js|png|jpg|svg|webmanifest|ico)(\?|$)/i.test(url.pathname) || url.pathname === '/';
  if (!isStatic) return;

  // 网络优先：no-cache 表示每次都跟服务器校验（没变就 304，几乎不费流量）
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        return res;
      }
      // 服务端 5xx（托管服务冷启动常见的 502）：用缓存顶上，不让用户看到错误页
      if (res && res.status >= 500) {
        return fromCache(req).then(function (hit) { return hit || res; });
      }
      return res;
    }).catch(function () {
      return fromCache(req).then(function (hit) {
        return hit || caches.match(ENTRY2);
      });
    })
  );
});
