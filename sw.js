const VERSION = "4b45b7d339f709179a9d2c45d97821110642edbb6ac70f13915331e7effdb2a9";
const ASSETS = [["3rdpartylicenses.txt","44C9KYyqk1Ty6NWwN+2bhBCOpjwoFpjRVHqBZOdaCBc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-BLOKDRpP.js","6B7StViWsiwz/djnSCROVo/mTwEMe6m6j88vmazNNm0="],["chunk-BNmpznOe.js","Pklt7nVbh476wYWEwJU5c+nJ8bkr0JRoqrHrMcobx4Y="],["chunk-BiMUeh3j.js","FyLSrm4KsGTueCdTaRnkl9h7R/kHBZ3cIZ5wiur840k="],["chunk-BtLnLLov.js","O/BzD9bAPHoCHKUer3SxwcWJrllGeUamw1ocjm7Dm7M="],["chunk-CBDP-y7o.js","Ff1/Jxp72M1yQ1y8z4bYYRJs7NiMogmNm5P4O6mpD48="],["chunk-CS0zGHPN.js","oW3VWi0nTBBUJkTDIj8Xno/JiH6OgjAZqAXX8FVGc68="],["chunk-CTdekAja.js","9Ppw0Sy+PoS8NhbJnajny32jc+5qVHp0vQAKZn4jkN4="],["chunk-C_-jeS2S.js","G4UecT+t39LivChL/kYc6p3g5k7PRE6Vg0qBhWkqqww="],["chunk-CeRjZ0o9.js","GwxSgawhG+8t+Onyrbd0kzJ6lWr5FGqCjX2qyCg9UQs="],["chunk-CfP_DqYN.js","WGkKMr8fQ9d/Whpp3Ga/+Ot4Jj4oumWszGtbbjXpcFg="],["chunk-Cp1B28RA.js","FUqxfJVJTeC9zM/I4wHu6dYOhIzsKC/ZOH60fdTf/OI="],["chunk-Cu9nE2NZ.js","If6yRm4DKJaduWKhIlxUHJILz3kCcMrsKTo6g0Jzm+Y="],["chunk-DFN27UvU.js","+yTm6KSmBpS78XE24gqNuf3qA1GwBcG/c+l1dnJGpu4="],["chunk-DlkDkTBX.js","PDPTa6xCwnls4ALLEWsXoAIH2yEcmeZ3VGBxLGswQlY="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-P9QKK9IT.js","LC5IepN01YrosvmelTsnm3z5OcPjBmH00agU9S5BlLg="],["chunk-dpodzP3X.js","FFYFp106QScpDIgCnD5sHnU4dYIjP/+Wd/kkdH6sgI0="],["chunk-wvPWaCmn.js","0ikvFe/kEKKQZl+2MM6WORuVPk4sIgcFUfKwx2j6ei8="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","OHQLfhlkli35IuReNizcHNWFZrwQhZ1odISzFKuCG5Q="],["main-CJLGCGAB.js","P9eItPJkk7JDy6jOKqhFX5Auvz+kCj/UIycysjxjcQ8="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-OXPJLD5K.css","SZso2E5XotWFCv1bifNj9/2cfP5XSx4J3czNJllhCdY="]];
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
