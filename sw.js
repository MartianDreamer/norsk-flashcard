const VERSION = "2c09df976aacd26484e88cf8605b3dd16b85e6c30543312fbdab31c4357ab952";
const ASSETS = [["assets/fsrs-3-CNP_jdPc.js","wcUSkwnD/yamIYdsxOijjagcxT+OUsDnmo8TRqe6pTs="],["assets/fsrs-4-DEbXngIV.js","Gm0g71WEH9jJixBCUbDE3wFOkR2tBFnfyJc8OybbpRM="],["assets/fsrs-4dot5-B8o-5bP3.js","pCk0GijtDyZmo+doyyGtu+OtnW7wjg95mRiAbEnidRg="],["assets/fsrs-5-CL3K5veY.js","qiODWTDHS302R60ZLD+nUc/gFxeV8euRWkyqidZ+isE="],["assets/fsrs-6-C1vdeDla.js","K2yd1PFSrHySaIiAD/f78lJKgQMGbQJbGQKJvoVtDuA="],["assets/fsrs-7-TaFpUTuv.js","dnYZVg4DlXGsDYQNF0X558hN8ERXNL6TPKS6wqSkIxM="],["assets/index-B9dt5vlT.js","fWV0OUBqqgBFLyJIZP3Kse3cmj55bVmeCDfsGd9ln18="],["assets/index-LN25DaZr.css","bh6Ih/f4ofqWuFZEEEMJRvl2lF/3PY4mJDEt4SDTtFo="],["assets/universal-single-thread-BbjUXSLf.js","z9l/t4wwD75q444XDdtLfsXNgbPYYmZKv3i306Dy/rs="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","oUYvS6aPZCdzO2Ttxc5N6zHZaAaoDuCIDGzSHyIUdMM="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["ui/audioengine.js?v=N7xiHKLYrmem7UUhDfyoNzMz0zL7HUE3BQTUsB9VFec","N7xiHKLYrmem7UUhDfyoNzMz0zL7HUE3BQTUsB9VFec="],["ui/core.js?v=cNBibAjGMDxtGTr6uL6dA_9WZQEyZ4KMmnuDsh6oqXk","cNBibAjGMDxtGTr6uL6dA/9WZQEyZ4KMmnuDsh6oqXk="],["ui/settings.js?v=YgycZPO5j3-bwop5xnoyKB4AfXQ0zFuszckIIBnrEBk","YgycZPO5j3+bwop5xnoyKB4AfXQ0zFuszckIIBnrEBk="],["ui/study.js?v=G_UxqLsg6JJrdP555b_DCzvHjZJvprwPYtHjf5q6pxc","G/UxqLsg6JJrdP555b/DCzvHjZJvprwPYtHjf5q6pxc="],["ui/swipe.js?v=7H9WKimFDoioo6z8Ivheeh35TEmjxR2OiS0M7nKgMvE","7H9WKimFDoioo6z8Ivheeh35TEmjxR2OiS0M7nKgMvE="],["ui/read.js?v=JCAEEAt4ylkAhWbwJAgrC1w2TnXIFu8RoNq_UPfrZvY","JCAEEAt4ylkAhWbwJAgrC1w2TnXIFu8RoNq/UPfrZvY="],["ui/words.js?v=qhG0dNKT7U787iNtHI79nRdPwqnqWB-Th5FkoSFF76U","qhG0dNKT7U787iNtHI79nRdPwqnqWB+Th5FkoSFF76U="],["ui/addword.js?v=IqWfG5UIxXP1kmuMT-5LJQ2Muqm-ccY9DBPBNOsrdd4","IqWfG5UIxXP1kmuMT+5LJQ2Muqm+ccY9DBPBNOsrdd4="],["ui/achievements.js?v=SZ08--DnwdYKoVlWXwtflykSu6S0Qm3XSaneKczVjDs","SZ08++DnwdYKoVlWXwtflykSu6S0Qm3XSaneKczVjDs="]];
/* VERSION and ASSETS are generated from the production build. */
const scope = new URL(self.registration.scope);
const cachePrefix = `norsk-flashkort-shell:${scope.pathname}:`;
const cacheName = cachePrefix + VERSION;
const shell = new URL('index.html', scope).href;
const clientVersions = new Map();

self.addEventListener('install', event => {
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

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function earlierCaches() {
  const names = await caches.keys();
  const index = names.indexOf(cacheName);
  // The cache for a waiting update was created after the active worker's cache.
  return index < 0 ? [] : names.slice(0, index).filter(name => name.startsWith(cachePrefix));
}

async function removeUnusedCaches() {
  const earlier = await earlierCaches();
  if (!earlier.length) return;
  const clients = await self.clients.matchAll({ type: 'window' });
  const versions = clients.map(client => clientVersions.get(client.id));
  // A backgrounded client may still need lazy chunks from its original build.
  if (versions.includes(undefined)) return;
  const inUse = new Set(versions.map(version => cachePrefix + version));
  await Promise.all(earlier.filter(name => !inUse.has(name)).map(name => caches.delete(name)));
  for (const id of clientVersions.keys()) {
    if (!clients.some(client => client.id === id)) clientVersions.delete(id);
  }
}

self.addEventListener('message', event => {
  if (event.data?.type === 'APPLY_UPDATE') {
    event.waitUntil(self.skipWaiting());
  } else if (event.data?.type === 'CLIENT_VERSION' && event.source?.id) {
    clientVersions.set(event.source.id, event.data.version);
    event.source.postMessage({ type: 'ACTIVE_VERSION', version: VERSION });
    event.waitUntil(removeUnusedCaches());
  }
});

async function cachedAsset(request) {
  const current = await caches.match(request, { cacheName });
  if (current) return current;
  for (const name of (await earlierCaches()).reverse()) {
    const response = await caches.match(request, { cacheName: name });
    if (response) return response;
  }
}

async function cachedAudioRange(response, range) {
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

self.addEventListener('fetch', event => {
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
