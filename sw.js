const VERSION = "016bc0a7ec39f44fbc8e8fdbcefb93c9c275a39dab1bdd14dbd6d4b113d1bfcd";
const ASSETS = [["3rdpartylicenses.txt","44C9KYyqk1Ty6NWwN+2bhBCOpjwoFpjRVHqBZOdaCBc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-BNfoAVpK.js","fBzcHOqCf1J7oPH5uMDHC9CtnmUA46Lc94JvsliPweg="],["chunk-BPJbP_v2.js","4fkJTWEQQoaBItMzKT9rD9wh7lEfxyIy0jV9ojHio9k="],["chunk-BT1WLv0V.js","LAZjIW0JBb/uDFjpow41vO1CnnJeSb1BUC+LjINCvto="],["chunk-BlCrNSnV.js","XEUf1x1cAE8KMQq28rI4alP2vvkgc5TAGXqbGfUOHxA="],["chunk-BmPIfOQ6.js","iNuSCbPWwFfi5ig1aHJ9SLB9o/rrsLptq5X5VO4Sobw="],["chunk-BthnMOwF.js","HtT4w0Jj9YipP2wAhoYWinM3A+9hnAt2wncMu0hkNuI="],["chunk-C1CSv9Bj.js","Qv+rHuquOlQ9bwyeUpE+FnCgXVvgoJyeb/2CXWiyw2E="],["chunk-C74z3Zg6.js","j8raDf3G13uIj8nIs4X1Oqm9BQ3Zx8CtCLqeeMYc6yM="],["chunk-CDMH4skP.js","ytFGpkWSMrW5yvfWVLqwEHm9QpJIY+LGXM3lv/MYdQY="],["chunk-CUfvTJHe.js","SXd25WuFXk9WU8EpDeJx9Nrz2HcKpYKNtKxCN9RJH40="],["chunk-CuqLdt8L.js","fos3q1RAnTKsDcDyVK0erNbtjZbMkgJrtlAnF7F/qss="],["chunk-CxgfE9Tu.js","CgHu2wRepIX/li0/UbcoVsOy2DSvs/K+T+alizPsG0o="],["chunk-DGSLLzQb.js","Cnk3FUsXXHlxJla+35R2k+3gZCmotAXq15WF9VBuqj0="],["chunk-DLJkwlVg.js","/JZRinUp0kKGGfrugDEm9tiz10GtByCPTuZAYNbiIgM="],["chunk-DfTDACen.js","MRWzQoAdv/Ym6F7AcNSU5EPD6sSBJBIx7jBkTqInSNM="],["chunk-DhrQCVzp.js","dk9b1t31zCoWPlqy7Jax9+x1+ImIVF55oNBA1BcJQYo="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-oOWz4eqD.js","bMRZdv0U77z4+vI7BVMUf6WEewp2euA8TeOPAYy6REg="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","TyGGV4cjOVLWHIL7xzHLSI96wzByakUCr56hVD2KYd0="],["main-X6KO2X2X.js","BkMU7wj8NGPUZ82cE7iE3r5A19+ddP1U8ReJ5NMigX0="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-OXPJLD5K.css","SZso2E5XotWFCv1bifNj9/2cfP5XSx4J3czNJllhCdY="]];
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
