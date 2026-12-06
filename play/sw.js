// Caches the app shell so Kin-Chat opens instantly and offline. Puzzles and results always come
// from the network (Supabase), never from here. Bump VERSION whenever a shell file changes.
const VERSION = 'kin-play-19';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/core.js', 'js/state.js', 'js/ui.js', 'js/config.js', 'js/backend.js', 'js/demo.js',
  'js/word.js', 'js/groups.js', 'js/closest.js', 'js/push.js',
  // The optional games (photos for Zoom Out load when they're needed, never up front).
  'js/games/registry.js', 'js/games/trio.js', 'js/games/explore.js', 'js/games/wordsShared.js',
  'js/games/order.js', 'js/games/emoji.js', 'js/games/truths.js', 'js/games/ladder.js', 'js/games/scramble.js',
  'js/games/twelve.js', 'js/games/rare.js', 'js/games/hotcold.js', 'js/games/zoom.js',
  'css/trio.css', 'css/order.css', 'css/emoji.css', 'css/truths.css', 'css/words.css', 'css/ladder.css',
  'css/scramble.css', 'css/twelve.css', 'css/explore.css', 'css/rare.css', 'css/hotcold.css', 'css/zoom.css',
  'data/ladder.json', 'data/hotcold.json', 'data/countries-110m.json',
  'js/share-card.js', 'js/league-share.js', 'js/games/worldmap.js',
  'js/chat.js', 'js/chatStore.js', 'js/chatDemo.js', 'css/chat.css',
  'js/plays/registry.js', 'js/plays/word.js', 'js/plays/groups.js', 'js/plays/closest.js', 'js/plays/order.js', 'js/plays/emoji.js',
  'js/plays/ladder.js', 'js/plays/truths.js', 'js/plays/scramble.js', 'js/plays/rare.js', 'js/plays/twelve.js', 'js/plays/hotcold.js', 'js/plays/zoom.js',
  'js/plays/playsA.js', 'js/plays/playsB.js', 'css/plays-a.css', 'css/plays-b.css', 'css/plays-c.css',
  'vendor/preact-htm.js', 'vendor/supabase.js', 'data/words.json',
  'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Same-origin files: straight from the cache when we have them (fast), refreshed in the background
// so the next open gets any new version. Anything else (Supabase, Google) is never touched.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  const navigation = event.request.mode === 'navigate';
  const key = navigation ? 'index.html' : event.request;
  event.respondWith(caches.open(VERSION).then(async (cache) => {
    const cached = await cache.match(key, { ignoreSearch: navigation });
    const network = fetch(event.request).then((response) => {
      if (response.ok) cache.put(key, response.clone());
      return response;
    });
    if (cached) { event.waitUntil(network.catch(() => {})); return cached; }
    return network;
  }));
});

// ---------------------------------------------------------------------------------------------
// Alerts (Web Push). The push function sends { title, body, tag, renotify, url }: `tag` replaces an
// earlier alert about the same thing, and `url` is the web app with ?open= (what it's about) and ?group=.

self.addEventListener('push', (event) => {
  let alert = {};
  try { alert = event.data?.json() ?? {}; } catch { alert = { body: event.data?.text() }; }
  const options = { body: alert.body || '', icon: 'icons/icon-192.png', data: { url: alert.url || '' } };
  if (alert.tag) Object.assign(options, { tag: alert.tag, renotify: !!alert.renotify });
  event.waitUntil(self.registration.showNotification(alert.title || 'Kin-Chat', options));
});

// Opens this copy of the app (whatever address it's served from) with the alert's ?open= and ?group=,
// focusing a Kin-Chat window that's already open rather than starting another.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(self.registration.scope);
  url.search = new URL(event.notification.data?.url || '', self.registration.scope).search;
  event.waitUntil((async () => {
    const open = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = open.find((c) => c.url.startsWith(self.registration.scope));
    if (!win) return clients.openWindow(url.href);
    win.postMessage({ kin: 'open', url: url.href });
    await win.focus().catch(() => {});
  })());
});

// The browser replaced the subscription: make the new one now; the app registers it with the
// server next time it opens (the old one then reads as gone and is removed).
self.addEventListener('pushsubscriptionchange', (event) => {
  const options = event.oldSubscription?.options;
  if (options) event.waitUntil(self.registration.pushManager.subscribe(options).catch(() => {}));
});
