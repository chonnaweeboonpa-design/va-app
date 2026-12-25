// Service worker: network-first with cache fallback for same-origin GET requests.
// Only same-origin requests are handled; api.github.com and every other origin pass through untouched.
// All URLs are relative so the app works under a GitHub Pages sub-path (/<repo>/).
const CACHE_PREFIX = 'va-app-';
const CACHE_NAME = 'va-app-v37';

const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './src/store.js',
  './src/core/autosync.js',
  './src/core/buildview.js',
  './src/core/dates.js',
  './src/core/debt.js',
  './src/core/events.js',
  './src/core/export.js',
  './src/core/history.js',
  './src/core/import.js',
  './src/core/mascotmood.js',
  './src/core/meowjot.js',
  './src/core/money.js',
  './src/core/moneyplan.js',
  './src/core/monthtasks.js',
  './src/core/navseries.js',
  './src/core/networth.js',
  './src/core/plan.js',
  './src/core/portfolio.js',
  './src/core/renderdecision.js',
  './src/core/rewards.js',
  './src/core/settings.js',
  './src/core/steps.js',
  './src/core/units.js',
  './src/storage/github.js',
  './src/storage/local.js',
  './src/ui/app.js',
  './src/ui/balances.js',
  './src/ui/checkin.js',
  './src/ui/coinrow.js',
  './src/ui/dashboard.js',
  './src/ui/debt.js',
  './src/ui/dom.js',
  './src/ui/donut.js',
  './src/ui/historychart.js',
  './src/ui/home.js',
  './src/ui/money.js',
  './src/ui/moneyicons.js',
  './src/ui/moneyplan.js',
  './src/ui/nav.js',
  './src/ui/navchart.js',
  './src/ui/networthchart.js',
  './src/ui/mascot.js',
  './src/ui/rain.js',
  './src/ui/record.js',
  './src/ui/rewardcard.js',
  './src/ui/rewardmap.js',
  './src/ui/settings.js',
];

// Only this app's own old caches; GitHub Pages shares Cache Storage across a user's project sites.
function cachesToDelete(names, current, prefix = CACHE_PREFIX) {
  return names.filter((k) => k.startsWith(prefix) && k !== current);
}

function shouldHandle(method, url, origin) {
  if (method !== 'GET') return false;
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(cachesToDelete(keys, CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!shouldHandle(req.method, req.url, self.location.origin)) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))),
  );
});
