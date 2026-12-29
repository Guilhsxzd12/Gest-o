const version = 'videira-shell-v3';
const shell = ['/', '/index.html', '/app.css', '/app.mjs', '/gestao.mjs', '/supabase.mjs',
  '/manifest.webmanifest', '/marca-videira.png', '/videira-ambiente.webp', '/icons.mjs', '/icone-180.png', '/icone-192.png', '/icone-512.png'];
const paths = new Set(shell);
self.addEventListener('install', event => event.waitUntil(caches.open(version).then(cache => cache.addAll(shell))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(names =>
  Promise.all(names.filter(name => name.startsWith('videira-shell-') && name !== version).map(name => caches.delete(name))))));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET' || !paths.has(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(async () =>
    (await caches.match(event.request, {ignoreSearch:true})) || Response.error()));
});
