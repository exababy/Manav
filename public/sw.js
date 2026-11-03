// Uygulama önbelleği. Sunucu, CACHE adına dosyaların sürüm kodunu yazar;
// sürüm değişince yeni service worker kurulur ve eski önbellek silinir.
const CACHE = 'yns-dev';
const IMAGES = 'yns-img'; // ürün resimleri sürümden bağımsız saklanır

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request('./', { cache: 'reload' }))).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== IMAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(req, name) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) c.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;

  // Ürün resimleri (dosya adları benzersiz) ve sürümlü dosyalar (?v=...) asla değişmez: önce önbellek
  if (url.pathname.includes('/uploads/')) return e.respondWith(cacheFirst(e.request, IMAGES));
  if (url.searchParams.has('v')) return e.respondWith(cacheFirst(e.request, CACHE));

  // Sayfa ve diğer dosyalar: önce ağ (tarayıcı önbelleğini atlayarak), çevrimdışıysa önbellek
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./'))),
  );
});
