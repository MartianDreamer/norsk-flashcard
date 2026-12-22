const VERSION = "91a7dc69d436c1ce662df9d859e69fe2c94e631baa111d2d5ee5cc69199c1152";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-BBvaAiZu.js","9z3vB7DikMWlVqgSNpE1GSprz/MH+sfti6o4LIg43L4="],["chunk-BsCm-yf8.js","pQZNGvOfxvpyvwvbKc4OW93kvDl9r9vuo6lKTuvLuK0="],["chunk-C-i-5Nbk.js","rTI9NFQmikEG+2HpR01TiXZFnoouH8Pq29NzfZ2d3w8="],["chunk-C9sm2dDp.js","6qHNmEamLAZCuDYefhAPn8G5UdyqC2UAfQnIHaXleB0="],["chunk-CIdHLG11.js","x7vqO1CaFERplWkSJmrlFN32zSDy9R2MniPl5l/rWWw="],["chunk-CJXeEviJ.js","ScC6QuLJ1bwwgRG0nX/SXD4lFdf5FPH3+A6qCzbF/iM="],["chunk-CUKcGy4f.js","Yw9hSP2oKByHnsxjnYk3Wz3aiuo3FR7edpEH7nTgaxY="],["chunk-CW6gdf0H.js","MVyqr/lMPgwOTlN6zlU3++Wu//Zk3ZbgdyfT8fwISDg="],["chunk-DjO5FjfA.js","n03J19Q9AcBisiKj776/l1ogo5M7Mm7BXLyx5V0Yvhs="],["chunk-DkRsn1T9.js","eri41Qto3zu2qUPDBho5+INS1TAX485rfIPzJ9MHUpg="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-DoGHbcTi.js","nNBL7HNNSys/AZBiObUeExZvZ1dHEaBe6lZNeraiA60="],["chunk-W5nTtsE1.js","qSdkEN7BJegT3SG1Z9uOD4ulSLUZFZAWNGi+TwicYIw="],["chunk-clr_0mTC.js","cN79ZVPKomZ5GeaMUJAK3499AtrfRK02XADp0f/o2xs="],["chunk-sD5P32lN.js","wtK+3HcvOaUfCV7wECbwKHxjWaH6Uekx/FLfexGcQxw="],["chunk-v1D8MB9L.js","Ire3985k9vOcrwEe5CI72BM8PL6o8xeLdJF6DgjO5m4="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","aHESBSAr37oO0MTG2xoeoL88CcKjrdpQ6ssRznD99TQ="],["main-MDXQK344.js","JNFUdZltyXnSGui+CM0ChHjio8+RoDmn2z73TN4dSVE="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-C767H643.css","WRSSZVpvj493bANbawGZ7dmDEfTlluRThnduHMyF1ec="]];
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
