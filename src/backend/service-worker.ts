/* VERSION and ASSETS are generated from the production build. */
declare const VERSION: string;
declare const ASSETS: readonly [name: string, hash: string][];

const worker = globalThis as unknown as ServiceWorkerGlobalScope;
const scope = new URL(worker.registration.scope);
const cachePrefix = `norsk-flashkort-shell:${scope.pathname}:`;
const cacheName = cachePrefix + VERSION;
const shell = new URL('index.html', scope).href;
const clientVersions = new Map<string, string>();

worker.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      await cache.addAll(ASSETS.map(([name, hash]) => new Request(new URL(name, scope), {
        cache: 'reload', integrity: `sha256-${hash}`
      })));
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

worker.addEventListener('activate', event => event.waitUntil(worker.clients.claim()));

async function earlierCaches() {
  const names = await caches.keys();
  const index = names.indexOf(cacheName);
  // The cache for a waiting update was created after the active worker's cache.
  return index < 0 ? [] : names.slice(0, index).filter(name => name.startsWith(cachePrefix));
}

async function removeUnusedCaches() {
  const earlier = await earlierCaches();
  if (!earlier.length) return;
  const clients = await worker.clients.matchAll({ type: 'window' });
  const versions = clients.map(client => clientVersions.get(client.id));
  // A backgrounded client may still need lazy chunks from its original build.
  if (versions.includes(undefined)) return;
  const inUse = new Set(versions.map(version => cachePrefix + version));
  await Promise.all(earlier.filter(name => !inUse.has(name)).map(name => caches.delete(name)));
  for (const id of clientVersions.keys()) {
    if (!clients.some(client => client.id === id)) clientVersions.delete(id);
  }
}

worker.addEventListener('message', event => {
  if (event.data?.type === 'APPLY_UPDATE') {
    event.waitUntil(worker.skipWaiting());
  } else if (event.data?.type === 'CLIENT_VERSION' && event.source && 'id' in event.source && event.source.id && typeof event.data.version === 'string') {
    clientVersions.set(event.source.id, event.data.version);
    event.source.postMessage({ type: 'ACTIVE_VERSION', version: VERSION });
    event.waitUntil(removeUnusedCaches());
  }
});

async function cachedAsset(request: Request) {
  const current = await caches.match(request, { cacheName });
  if (current) return current;
  for (const name of (await earlierCaches()).reverse()) {
    const response = await caches.match(request, { cacheName: name });
    if (response) return response;
  }
}

async function cachedAudioRange(response: Response, range: string) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return new Response(null, { status: 416 });
  const data = await response.arrayBuffer();
  const size = data.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? 'audio/mp4',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1)
    }
  });
}

worker.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope.href)) return;
  if (request.mode === 'navigate') {
    const url = new URL(request.url);
    if (url.pathname === scope.pathname || url.pathname === new URL(shell).pathname) {
      event.respondWith(caches.match(shell, { cacheName }).then(response => response ?? fetch(request)));
    }
    return;
  }
  event.respondWith((async () => {
    const cached = await cachedAsset(request);
    if (!cached) return fetch(request);
    const range = request.headers.get('Range');
    if (range && request.url.startsWith(new URL('audio/', scope).href)) return cachedAudioRange(cached, range);
    return cached;
  })());
});
