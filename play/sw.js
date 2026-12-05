// Caches the app shell so Kin-Chat opens instantly and offline. Puzzles and results always come
// from the network (Supabase), never from here. Bump VERSION whenever a shell file changes.
const VERSION = 'kin-play-8';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/core.js', 'js/state.js', 'js/ui.js', 'js/config.js', 'js/backend.js', 'js/demo.js',
  'js/word.js', 'js/groups.js', 'js/closest.js',
  // The optional games (photos for Zoom Out load when they're needed, never up front).
  'js/games/registry.js', 'js/games/trio.js', 'js/games/explore.js', 'js/games/wordsShared.js',
  'js/games/order.js', 'js/games/emoji.js', 'js/games/truths.js', 'js/games/ladder.js', 'js/games/scramble.js',
  'js/games/twelve.js', 'js/games/rare.js', 'js/games/hotcold.js', 'js/games/zoom.js',
  'css/trio.css', 'css/order.css', 'css/emoji.css', 'css/truths.css', 'css/words.css', 'css/ladder.css',
  'css/scramble.css', 'css/twelve.css', 'css/explore.css', 'css/rare.css', 'css/hotcold.css', 'css/zoom.css',
  'data/ladder.json', 'data/hotcold.json',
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
