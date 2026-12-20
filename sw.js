const VERSION = "6d0b5c25e566d79470258da39a67ed160b448f3130997fd4c071142a3eb0eadd";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-6r9FcsIk.js","n3Sy9mlRbEfpuU7iiVeN2zH0kC6OAykaG+wmzrGkaB4="],["chunk-Br6NjBHx.js","tUwRUrl9DqV9Q0p32+01YD0kzF1QTJYApIWp3HafT9c="],["chunk-C7JzVzYo.js","EePZxjeaO6m2ztgO8PqgWfc8J92hdcAAV/F7rokjLF0="],["chunk-C7b12Jl0.js","vSA1ZHNE+oWohjFDLUDNZSSWFA2Lo8bEfaSOsQhrdvg="],["chunk-CI8xFp7C.js","lDaR4aDK+nvbkb+ZxSNYTqKzLB3wZ/2a5m9sEiVII3E="],["chunk-CuFOYMD-.js","QLnyspXu5GmxKvdLFlkSaARggQNrYIkA6kTGsKqWOpA="],["chunk-CxyIdhxI.js","hKxK3OxuuOzGjppn5gtdD4VAwWJQbze6nS5PdJWusxE="],["chunk-DBa3kCIV.js","0KqKIqVVDm6O9DOmeIpSWw5LCTCmzVxs7bN75SCZ5U0="],["chunk-DJuGu1f9.js","2QNyqBu56ci0BSJJO/205USRixnj/nKO9K7Jwn2zIBk="],["chunk-DReHy9CZ.js","jbHZ9g67fjpMjAwyH88zMtPdBk2TgXX9HPAid8ZkQ6k="],["chunk-DRxVSYvo.js","0OJjOIDfKo0RzUseeXwKIYTbNxlDqHQCrzwAkvnlibU="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-Doknze5r.js","LNYpDm1pUdudu/H5Np/Fe88wvX8+IvyRxWeK4FymjyM="],["chunk-Dr1fmm2L.js","b8wIb11CK18I1vLSrQyEHgqPkFm637E6muYl7rHadyM="],["chunk-IycNpoEP.js","twSQZIo7SKibnYKOR5xrp6JvlFio34J3KuC/4wKmCHk="],["chunk-mmvUOVhU.js","vOgsmJESAy1RLNoaxmA+D8Cg+gfSS3fh9cMG8jxjfSI="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","hJSQfDeYjpQQNYAN9IYMyQDjVWyPwB5TqlNlAcj//qg="],["main-H23EVDGF.js","v1JMpiRQDnJD3Kq/I/c08Xl/6AGndwKF4WVwxapVdWw="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-CCVISYMP.css","0DpDjgCAMXBfZeNkLJeC0MS0RaULlVXKGbXHAVMJdhQ="]];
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
