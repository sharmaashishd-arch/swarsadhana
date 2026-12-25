const CACHE_VERSION = 'swarsadhana-v14';
const AUDIO_CACHE = 'swarsadhana-audio-v2';
const FONT_CACHE = 'swarsadhana-fonts-v1';
const scope = new URL(self.registration.scope);

const PRECACHE_URLS = [
  './',
  'index.html',
  'decomposer.html',
  'styles.css',
  'css/robot-riyaaz.css',
  'css/robot-guruji.css',
  'css/ear-practice.css',
  'css/song-decomposer.css',
  'css/taal-practice.css',
  'js/practice-defaults.js',
  'js/music-constants.js',
  'js/taal-definitions.js',
  'js/webaudiofont/WebAudioFontPlayer.js',
  'js/webaudiofont/0210_FluidR3_GM_sf2_file.js',
  'js/webaudiofont/0000_FluidR3_GM_sf2_file.js',
  'js/webaudiofont/0240_FluidR3_GM_sf2_file.js',
  'js/webaudiofont/0730_FluidR3_GM_sf2_file.js',
  'js/webaudiofont/1040_FluidR3_GM_sf2_file.js',
  'js/practice-instruments.js',
  'assets/soundfonts/instruments.json',
  'assets/soundfonts/Licenses.txt',
  'js/realistic-audio-engine.js',
  'js/yin-pitch.js',
  'js/song-decomposer.js',
  'js/song-decomposer-ui.js',
  'js/song-decomposer-worker.js',
  'js/robot-riyaaz.js',
  'js/raga-score.js',
  'js/robot-riyaaz-ui.js',
  'js/ear-practice.js',
  'js/ear-practice-ui.js',
  'js/taal-practice.js',
  'js/taal-practice-player.js',
  'js/taal-practice-ui.js',
  'js/robot-guruji.js',
  'assets/exercises/hindustani_class1.json',
  'assets/exercises/raga_scores.json',
  'assets/exercises/ear_practice.json',
  'assets/exercises/taal_practice.json',
  'manifest.json',
  'favicon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(
      PRECACHE_URLS.map(path => new Request(new URL(path, scope), { cache: 'reload' }))
    ))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const keepCaches = new Set([CACHE_VERSION, AUDIO_CACHE, FONT_CACHE]);
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => name.startsWith('swarsadhana-') && !keepCaches.has(name))
          .map((name) => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== 'GET') return;

  if (url.origin === scope.origin && url.pathname.startsWith(scope.pathname + 'assets/audio/')) {
    event.respondWith(cacheFirstAudio(event.request));
    return;
  }

  if (url.hostname.includes('fonts.googleapis.com') ||
      url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(networkFirstFont(event.request));
    return;
  }

  if (url.origin === scope.origin && url.pathname.startsWith(scope.pathname)) {
    event.respondWith(cacheFirstShell(event.request));
  }
});

async function cacheFirstShell(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  }
}

async function cacheFirstAudio(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(AUDIO_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('', { status: 503, statusText: 'Audio unavailable offline' });
  }
}

async function networkFirstFont(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(FONT_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    return cached || new Response('', { status: 503 });
  }
}
