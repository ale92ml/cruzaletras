// Service worker: guarda la app para que funcione sin conexión una vez instalada.
// __VERSION__ lo sustituye el despliegue de GitHub Pages por el commit (fuerza la actualización).
const VERSION = 'cruzaletras-__VERSION__';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/main.js', 'js/nav.js', 'js/store.js', 'js/ui.js', 'js/text.js', 'js/sfx.js', 'js/data.js', 'js/songs.js',
  'js/canciones.js', 'js/pistas.js', 'js/memoria.js', 'js/rosco.js', 'js/repaso.js',
  'data/rosco.json', 'data/pistas.json', 'data/memoria.json',
  'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Las canciones del PC (modo Wi-Fi) no se guardan aquí.
  if (url.pathname.includes('/clips/') || url.pathname.endsWith('/songs.json')) return;

  const key = req.mode === 'navigate' ? './' : req;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const cached = await cache.match(key, { ignoreSearch: true });
    const fresh = fetch(req).then((res) => {
      if (res.ok) cache.put(key, res.clone());
      return res;
    }).catch(() => cached);
    return cached || fresh;
  }));
});
