const VERSION = "c7a602716a68c2684ecbde5d40eabc50b24a8308b00d34137ba9af3b9642123a";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-B3fKaB5G.js","oVxQszi8i5mFhdSZSfb0TzzQAsu3R+qBPMGrWUDM9Ko="],["chunk-BoG7-dFo.js","PQda0Tj8tNn9wCjWU6TgJl9+O8dI1HoUOXJU8Ak6eek="],["chunk-CIe4dhI-.js","ToMuO7v9r3/wHogLNul6dkPCKEIm1yE4ADqUZ7lwDHg="],["chunk-CUK8skaX.js","o2bJEOPWuIaEYBBdLdqPL0adFaIuHORMLo1TM6wXzqU="],["chunk-CYkfl7wu.js","ookTsXvjcrqPhcwgW9iyFuJHffcebPmmAO9CTUsnbDw="],["chunk-Cl97uQWS.js","pIr0cq2dAMrS5eRRqgVkQ2TKlLdB7x8eAJmd3cBl0uM="],["chunk-Cp1ZFw2h.js","xdo8OmoaAO4I90zeloO0lgnh8OOlrfLXVJmq4IuBWAY="],["chunk-Cvi1e7WH.js","OcPx+b1OURdtQ2iEVKnPeVlsIOo719Z00Fnk4aeD8qI="],["chunk-DRHZ-Vxz.js","/+o0Hryn/2gZRxGyIbG5wrrdrYcGPwbUcKZEqg7pPZ8="],["chunk-Dg_JjoHl.js","Sz0qX96xLwT+Z1vlydkgqDHiE2ljoa9RO64/Q+iX0Es="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-Dod2bgB7.js","FpvYQ52fgs3ebbKsn9HzZXIQTjynBfvcQu8jYTgrzV8="],["chunk-DuUlYul2.js","nSgY7C5SjtNhX7YqWZLVuuqfMexslM9KRW7Lsu2WVjQ="],["chunk-Harjbca5.js","PchgbyqNGgydh0Yuk4YhyeyAN6xZV630PwE6x5JfYlA="],["chunk-_biZLo3k.js","Xz8qmuFzSMhb+8rxlRxL13WWWeQ+mLViASvx9tMl/QM="],["chunk-tKMxP_C7.js","uuzvMB0CCCys+QmwoETTJi5Pypca6pocp7jF8A/R0eY="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","SuGcEynqCyFxyRdVJqhOQeHohfDKFsOBD6Z034pY3ZI="],["main-RHWYVH2S.js","Y4skJ758H8/iiKzxbwpQnrz5/Z3pNIK/ALtTz4njyYE="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-C767H643.css","WRSSZVpvj493bANbawGZ7dmDEfTlluRThnduHMyF1ec="]];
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
