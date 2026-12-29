const VERSION = "2d4cb131cad8686a3eeaa52174ca5c422a80172703438d5c9d672e8e75936a0b";
const ASSETS = [["3rdpartylicenses.txt","44C9KYyqk1Ty6NWwN+2bhBCOpjwoFpjRVHqBZOdaCBc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-B3XdCLmL.js","TYFmWCfiPLv0Q7mP7vRdVRrMz+CJY9Xi5DH5HqXwauU="],["chunk-BQe7nAlb.js","Wlfn7YijmNOIVVywVzC8KEOdL/GdReOnn8oYc6bB2HI="],["chunk-BRPKYW6X.js","tSMbN3tGUOtlXDnZGUzRV+IbLIFX75KsS4R5yHkjThk="],["chunk-BcB10Y9Z.js","P3uQgEsQ0Xs3jyFrFr2IDsDgg749Aj/HRFgAjho1Vqo="],["chunk-Bco1Fzbr.js","aW87jntXWTSOnKPf7p1xMz04331ioX4ePeNm8RmbPsk="],["chunk-BdCGyBEc.js","ePGTLpoAm0VM6Vr+SWiYW4LnoHoQf9gt1c/tF6WG1Rg="],["chunk-BfOSojM-.js","BdiuK38gGJXPuPLRXcFx9UNJcF6yFw4aMuL68Oh+tVg="],["chunk-Bm0Nj-tU.js","W+cirjxETl/BfEJRiAwfmXff8l6TuozXgn6OPDyLF0g="],["chunk-Buh6xFld.js","Mdf6eLGFwy6jcZcYb2zaOarpsgNDOiqRf50+RiyN0Co="],["chunk-CHfHNrUw.js","SkEmypO20V9+OUNrIOn+BoxHCijpmv/gO586NMvJlFo="],["chunk-CVqMjjT7.js","USai1DgiHvnqqKuxPcBb1G3SPuq7lRLU9alX6ywRG14="],["chunk-Crub8Plt.js","W/rprmF4da3dx/W0xkOScf2Jz0JmlYD/iQGqyT6i0pg="],["chunk-D2IHAU-m.js","AsB3XrV8Wu02zMhpyiiW4AKFkPHa0GMSE8wnNztxGlw="],["chunk-DYB9aWSI.js","ZgbQuftAK1A18GRwuUT3NHJOzal7k5EffeVzw0JWflg="],["chunk-DezuwaNp.js","X9eUieME43dKnSRHqRaxpgqfCf11Tyc93oDq6SHdHIQ="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-Duhcn5sx.js","WYxxN6T7/zB76UA2MeORhnmsymdlJCfcQmp9rL+fgIA="],["chunk-Re0j2UrG.js","xYB7IzUcPm5aTiGYbgerA0dEYbS5anUIyVPZeQc/k4Q="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","UQmmkqVNbRJ2L/WJg9JoLjinQ/9gIq/2I5vd3DimNtw="],["main-WRB2LOOF.js","/kJj/PudwDY3QACB69qZn6WIwdu/5EB8SXmx0d7vM5Y="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-OXPJLD5K.css","SZso2E5XotWFCv1bifNj9/2cfP5XSx4J3czNJllhCdY="]];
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
