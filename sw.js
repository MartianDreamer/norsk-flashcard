const VERSION = "ddf458e2d4e1fa2d79970e6c003ee024f98aabc1b39da980a28bb50ffe08ea0f";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-0N-90O2a.js","IPimi3yvnfIbm279670lpnJreMr0mO5CiOXWTRys0WE="],["chunk-8us_AuHK.js","UTkl2MIH1ZNZvG0B5lDxDzA99VVxhy71p+tgAQC6+pU="],["chunk-B42m7DlX.js","K3/lZjOUWzN1I/hnvv9nZ7M0w4OHpHYD3KevjCrcBjE="],["chunk-BEeQgD2D.js","7pnUpbC/QKEDYTbnPbKFIrTti3DKyVNx3X0PLryLDVw="],["chunk-BNkluI-B.js","nmSdNRm+7f0q9qSm6YHsqF23FLa+XXm6hB+PTacxxX4="],["chunk-CEKM4EcJ.js","LTpDEgR1sh1Fr+DssPxWWxMtVTCw7Hn3t4V479XbPR8="],["chunk-CSNOSpBD.js","GaYRGxwaqh536LO5TFRYbfy0VUy1kprdm2JSanCx0Fk="],["chunk-CxXtxxnl.js","K88Bb4fiMMw4J9QNgQmWIrgfebnDSfW03/D3FRocioc="],["chunk-DAHGtGXF.js","xBjOrfLHf60HESDZwUdmaDM8cWF3OWDIKmlaISb6QW0="],["chunk-DRGbDHpI.js","stG+mnCwWfpCuqBew8L6uqRvbx5ulRtuy4415J+0AV0="],["chunk-DRgxH_Cn.js","Z4BQisfqE5hxnb08ixANdAG5+LOa6cdEUA92qqmLrsM="],["chunk-DaTaRT38.js","PrnvyoUfmNpmAC92QcDY6yhZ/rHj9lvOA9glSY/99fo="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-KcdSQbF8.js","mQFOSO9UGIQmy/3qIo6L/EgzznIkiREIjXSa9ygiIhg="],["chunk-gfS5QwLB.js","Uhb/FyiJWkivfS+pMcHrYWp1SRkOzNAOqLFiv5NhsMA="],["chunk-sARo2XNF.js","a1oprkMPQNQ8pQW7aq9RXVOAdhbUzefUvUqrVeRRxQo="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","0JioFrS/2jUccGWyqUeNuU97S7XKHFmdcvdQm+jMBgA="],["main-XFYQCP57.js","Fvwd7FPLNLjdN2HOOPJY/o+mfPXl33TrhoExwoMT3g4="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-OXPJLD5K.css","SZso2E5XotWFCv1bifNj9/2cfP5XSx4J3czNJllhCdY="]];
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
