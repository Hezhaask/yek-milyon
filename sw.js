/* Service worker: یارییەکە بەبێ ئینتەرنێتیش کار دەکات. لەگەڵ هەر وەشانێکی نوێدا VERSION بگۆڕە. */
const VERSION = 'ym-2.1.0';
const FILES = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/lang.js', 'js/audio.js', 'js/stage.js', 'js/store.js', 'data/questions.dat', 'fonts/kufi-arabic.woff2', 'fonts/kufi-latin.woff2', 'fonts/naskh-arabic.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'manifest.webmanifest', 'ar/', 'ar/index.html', 'ar/data/questions.dat', 'ar/manifest.webmanifest'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('ym-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const { request: r } = e;
  if (/admin/.test(new URL(r.url).pathname)) return; // بەڕێوەبردن هەرگیز کاش ناکرێت
  if (/\.mp4$/.test(new URL(r.url).pathname)) return; // ڤیدیۆ ڕاستەوخۆ لە تۆڕەوە، بۆ ئەوەی Safari بەشبەش بیخوێنێتەوە
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // فۆنت و وێنە: سەرەتا لە کاشەوە. کۆد و پرسیار: سەرەتا لە تۆڕەوە، تا هەمیشە یەک وەشان بن.
  const fixed = /\.(woff2|png|svg)$/.test(new URL(r.url).pathname);
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = () => cache.match(r, { ignoreSearch: true });
    if (fixed) { const h = await hit(); if (h) return h; }
    try {
      const res = await Promise.race([fetch(r), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))]);
      if (res.ok) cache.put(r, res.clone());
      return res;
    } catch (err) { const h = await hit(); if (h) return h; throw err; }
  })());
});
