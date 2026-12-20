const VERSION = "d2593d1f5bf66338c24bcba2e6c2c96fda6dea2b71fbbb5ce9a19916df3d533e";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-BDZp3u15.js","s5uJghrQA2gMdMirIJ46gfxI3Q7K/aZBvEsXhmD59Ww="],["chunk-BNH9AMCY.js","9iExMPcPcI0mhEExBv4+v2nev9FC8x5bosK/yn6WCyU="],["chunk-BRp5aXDD.js","LeiwT5Ofpq2rpJ8q0D6KkrnnqpNd3wUZHg17LPMUqkE="],["chunk-B_h0IKb0.js","olyip8+AwAtLIDcwFSD5nXVX2N/d4ITw9DEaQQdQItU="],["chunk-BaPHNnIC.js","oeGSqzC8h7HiQCXrNOzaQSa2MFsUJ5TqkVu3fki9i/M="],["chunk-BuYJUOei.js","1YHIiWq+YrUTrFBmRLp1SpFMkA1KOp/ZZhFZ+Cq22cY="],["chunk-C2xrqkTe.js","NC/8BNBQuOVqqwZOubeyMnEY9pHboz7drF4QqvK946M="],["chunk-C5VrPFBC.js","uy3d7bvrwovptuGjpBXYfQbtathmlR2fFIhtEtt/S3M="],["chunk-CNwrUQq7.js","sMVe4Ow6wyrAx4tNE2QsITMoSSGNkDVN1hRDJhHCz/8="],["chunk-CeGj0rJl.js","z/OFOAxPB/em35mcEqK79f/RqriXN80lDymDwn2kZn8="],["chunk-DLa-tYM5.js","xjFTuzHjw0rHwRdjj4pGo5qX1wGAbAVKMVgG6FxyzWo="],["chunk-DQCA4Vku.js","nD4VyiM8fU3NpkaoQmRIDxF7iUa1Tg/mQPIEYZBPXvQ="],["chunk-DhU5wHsJ.js","19pfzFCRbj1OHIB4MGZ5QT/CjGYRD+60x6BrWAyv3RQ="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-j-jO1mtH.js","fVD11OdlpmupsPpnWLQp2vceDCOXPjfLprQkfZ8sxEg="],["chunk-wVsMFHPr.js","jsTGvGQi1YtRHO1Xh261u5XOUxqEEB4ncarWzWYiFZw="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","sMko39LshtDcugThJpGfxVXahQuRxW21Yyv9X1KdAr4="],["main-K4CNK2K5.js","PL8J/N04WZUtZ3oJoU8fxrBhnXGLLOcuC7K+zBYFTXA="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-CCVISYMP.css","0DpDjgCAMXBfZeNkLJeC0MS0RaULlVXKGbXHAVMJdhQ="]];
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
