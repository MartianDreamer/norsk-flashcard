const VERSION = "5da849e4c380502ec9703d7bb705037a2f0d0a7d2c44debae8d120f61d2a0f1d";
const ASSETS = [["3rdpartylicenses.txt","44C9KYyqk1Ty6NWwN+2bhBCOpjwoFpjRVHqBZOdaCBc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-0lgVkyXW.js","TsbYOCItD+0HHq6IFlB+wILTqKJw5FpEmfAmGn9rk6c="],["chunk-B8CWM_oe.js","1D9lCiWVEZUJsGCgqlexjOdaReJ++pLQTEenP6m3WOU="],["chunk-Befr6mbd.js","+AqoVxLekJetprf6zAXPBspuhSm9BfJblohoSVdDOEc="],["chunk-BiOkDDM6.js","v4CTmRGMPfqX91SfirUY+7eoMN3qZ1dlVEdqcpmxclQ="],["chunk-BkWCUaoz.js","19UVgslkk265gGxmCceTzAP8wG04W/zo50fzl9vbaB4="],["chunk-Blbg3k6Y.js","Dkw5Z513Vie0+lg0wy25/6apAKXbdAgX+2H/uUC77PQ="],["chunk-C-ViSO3D.js","jYNLwHEtQXLjgJE4vCFexyAjGLI3HzUBoc8TuZsqL6I="],["chunk-C5QeFKN8.js","bexStWET7tk7RZcA2RHTlipl7o93s4sjV6Ns4lsgWDM="],["chunk-C8JIsW4P.js","G6YYKVaexsIDT3thsdo8dTRpmeQHQDL2XUlfvD0vBfc="],["chunk-C_aU0UN_.js","E0TcGrz98FfI4u/XUYioFwz0pcub+9Klrb35rZmfaYg="],["chunk-CeaZntCd.js","t+0OnAUxMUy4OC9/gXTWK42Ev3u1Cf8dE7Zc1b2rIwY="],["chunk-Ck3Nxcoa.js","aCwwe5cBilvNtzgT/t6G/CujjU00F+ZjZF/xU6hRjeM="],["chunk-Cxekwku9.js","D4ijyo+V1C85bG4TZl5HVElQJTzpa5INbQXNiP71+9w="],["chunk-DaPHAkSo.js","l1aEKUY5EIE2hKoZjETSucDYtPlTmUmuieW8JEjX6Po="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-EnbDpdXt.js","n21bZSArKfQB1DNKEPlxcXrvK/qgqMAakNGwsHtW00s="],["chunk-SzMpPUOq.js","0wFMtiJpQOKPdFDiQZWcjPAgap5vRyvH6Zzc7Vry8ag="],["chunk-b9XPLpwF.js","PR4QJw/eOPfcHy6MOAu7uswhGeA2WzDkUd4gjHgP3DQ="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","AqTN7Nqd9L8R+JM20R7gqHELLm8iZ2topBhhwan9CtA="],["lofoten-fjord.jpg","EDhjo7c6aOX6wHYqb0vmO2Q2vtHherOnHFBxK60eVDo="],["main-PUOPGS7Y.js","+o9+mYueqCfOdy4qGIOE+9aZxXm19jWVTAN1BPkbbAI="],["manifest.webmanifest","s3qUOiMdkobkJKiII4jhseYWXE48FMyp+rWDaE3xQVs="],["styles-C4R6M6IK.css","QScVulStoWbSSEy3TP2vZCrQgu/aZKPxAf1bGvCZH6o="]];
"use strict";
const worker = globalThis;
const scope = new URL(worker.registration.scope);
const cachePrefix = `norsk-flashkort-shell:${scope.pathname}:`;
const cacheName = cachePrefix + VERSION;
const shell = new URL('index.html', scope).href;
const clientVersions = new Map();
worker.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(cacheName);
        try {
            await cache.addAll(ASSETS.map(([name, hash]) => new Request(new URL(name, scope), {
                cache: 'reload', integrity: `sha256-${hash}`
            })));
        }
        catch (error) {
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
    if (!earlier.length)
        return;
    const clients = await worker.clients.matchAll({ type: 'window' });
    const versions = clients.map(client => clientVersions.get(client.id));
    // A backgrounded client may still need lazy chunks from its original build.
    if (versions.includes(undefined))
        return;
    const inUse = new Set(versions.map(version => cachePrefix + version));
    await Promise.all(earlier.filter(name => !inUse.has(name)).map(name => caches.delete(name)));
    for (const id of clientVersions.keys()) {
        if (!clients.some(client => client.id === id))
            clientVersions.delete(id);
    }
}
worker.addEventListener('message', event => {
    if (event.data?.type === 'APPLY_UPDATE') {
        event.waitUntil(worker.skipWaiting());
    }
    else if (event.data?.type === 'CLIENT_VERSION' && event.source && 'id' in event.source && event.source.id && typeof event.data.version === 'string') {
        clientVersions.set(event.source.id, event.data.version);
        event.source.postMessage({ type: 'ACTIVE_VERSION', version: VERSION });
        event.waitUntil(removeUnusedCaches());
    }
});
async function cachedAsset(request) {
    const current = await caches.match(request, { cacheName });
    if (current)
        return current;
    for (const name of (await earlierCaches()).reverse()) {
        const response = await caches.match(request, { cacheName: name });
        if (response)
            return response;
    }
}
async function cachedAudioRange(response, range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2]))
        return new Response(null, { status: 416 });
    const data = await response.arrayBuffer();
    const size = data.byteLength;
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start > end)
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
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
    if (request.method !== 'GET' || !request.url.startsWith(scope.href))
        return;
    if (request.mode === 'navigate') {
        const url = new URL(request.url);
        if (url.pathname === scope.pathname || url.pathname === new URL(shell).pathname) {
            event.respondWith(caches.match(shell, { cacheName }).then(response => response ?? fetch(request)));
        }
        return;
    }
    event.respondWith((async () => {
        const cached = await cachedAsset(request);
        if (!cached)
            return fetch(request);
        const range = request.headers.get('Range');
        if (range && request.url.startsWith(new URL('audio/', scope).href))
            return cachedAudioRange(cached, range);
        return cached;
    })());
});
