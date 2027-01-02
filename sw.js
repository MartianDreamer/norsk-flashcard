const VERSION = "79e92a5b2c702d68ebb48fc2505f6464c7325b6ce9d824f6d1234582d29bb772";
const ASSETS = [["3rdpartylicenses.txt","Afm62qTAoJ3ZcNMcF9StC7PtfCuHtVpqbdm6QQyeGGc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-3C32MRCt.js","7CBGtLcCSqVinciEfDxnHhb2eZYDkVyKsbjWk2KwfWA="],["chunk-B-XdF9PQ.js","KFrtqW3vN4mFIP4UJRdIMzGyU7Buhkh9sMXwz2jBZ8E="],["chunk-B2cczgy_.js","wDiqdXbVXgEeUgNzoUAPjCR3SdOrCp8yJCQSUC7m07I="],["chunk-B5_sCQtl.js","gsYYMDEQEXU1qbhb/9of9jE6HZyZEmat+3iwmfmoGW4="],["chunk-BPw76usA.js","eY3X+BNFLlRGG7E0Z+8pUGpmfLg7AeQyu2m7rAmcpW4="],["chunk-BqRdVLBZ.js","PKW6/dtlgJBOynpZvL5g7L7+VrTyVdTlG1KuIza+GHA="],["chunk-Bqb1t9zc.js","1P7O9GwQb/iDGeEEp9oLMHO+RW+sOeYtotd1pD5TiSg="],["chunk-BuzTuUmo.js","tKcdpfM1bt0nWP6FqA1qvYCsGuemJEOEQAbprHiXLNQ="],["chunk-CKHmCS8C.js","aCRHx4hpHh8HzCO3xdWupbWabKWftk9SDyQ7CxO8mhY="],["chunk-CMiACvCJ.js","ax5LggPAhqJF+uxB4LqVs5Cemst2cWVBHVNdI22rnGc="],["chunk-CSaqk07l.js","0pX+TZD3bS6m5Zb1n8yCveAFLqDhWFeeo4z/BGJrffQ="],["chunk-CbEWkpMD.js","IkqRxdemUiPxT5z+4PY9AFG4prFMfd6nWBgMBI5p/Y8="],["chunk-CrDwJQ6v.js","qeGTV/foXCyV37qDkFunZCv7KtsxjiRCN6hvtqWKm2s="],["chunk-D-D2s8V9.js","SiMw3Ca0A+9D9sxQVKUtuW1LMQe+8roqlpFVwNH5aE4="],["chunk-D6UOTCO0.js","Bdh1h4zwzVAh9+CiWJcrnl0K19h4rKsqyw54U3kFy6c="],["chunk-DLii2Zug.js","0h7GIBfcx7JsQxy0hwU03waFuZbv9Pf30LSGRI3BbeA="],["chunk-De5_AujH.js","oeianWVO4JEdLLxB+onMFU20wVrBtb07bEAV4kOaFto="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-TTdLO_vy.js","L/UnMkkew1QxqZVxbtz18mSVhC/KPsl8OF3GGQ/uVOY="],["chunk-_vazr6qr.js","tToXdU2l1TVP9iTiB2ULT4NSvofAq1VgWrAAvtho0BY="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","pMK7CUbxGzI2gDqn27Tz+5Wibs1TESety7NuojPl+Bg="],["lofoten-fjord.jpg","EDhjo7c6aOX6wHYqb0vmO2Q2vtHherOnHFBxK60eVDo="],["main-T73DXQUY.js","rOaOdtbF9TcYU1+6su3akq1mXzrOEmjRYm8vYGMlurI="],["manifest.webmanifest","s3qUOiMdkobkJKiII4jhseYWXE48FMyp+rWDaE3xQVs="],["styles-C4R6M6IK.css","QScVulStoWbSSEy3TP2vZCrQgu/aZKPxAf1bGvCZH6o="]];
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
