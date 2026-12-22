const VERSION = "3a70fe98a6d0125998af3cc27e101bd88a51c75a5e75432167c228a296a00c67";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-3Qnj6xWE.js","5k1eRHjCbwfch5QkBDKkdUJcYrrvrjmiIYkMTlsoWZE="],["chunk-BW18bCSj.js","bHGoFGs4bbjqaMP5o5J9eGMMq7BfzOAAnoRX37BNstY="],["chunk-C0cPLqV4.js","ia93iNBnC/XYqCxb8/1Vx5rDGczO5FBas3MyjJ01gtA="],["chunk-C0s39SkT.js","D1tIMp2Cd4UjtuJAMGywSA6X+BLtDyJpz33md9kOV9c="],["chunk-C5PHJbO9.js","DExD3SjFXqSUNeV96yp4Hf2pvGbnTLCFp/S7JZz/zVc="],["chunk-C9kq20DS.js","6nnQOAC/Sx4zEO09E7oSndEbp4cLiTbqYOzMiOleMGg="],["chunk-CF4-uQ4p.js","fRflrl1KEWW+70MzJIl+EQQtxAObFtxWpSsU5+x0Tb4="],["chunk-Cie3n4li.js","9x4UZKgKZm1ihAMC5VA6k4NJGZBfP40bIfwEwOSlDX0="],["chunk-Cvn25k1T.js","2YJvjIPV6ltHN4SKdth5SZ9LTIgNRJJxMibQc8KTCkk="],["chunk-D2Bk1SG1.js","Dbii5inm/t4V05wW/Oij6H2Azb2nDGephp5f5MYEwcc="],["chunk-D5pPw8WN.js","kFc42J+5Dl86fChaBWE4PlzbnH8ChezrO0odknvf9xM="],["chunk-DBcEyXXF.js","AI+EAtzZUSUh5TlGRnw+vNaLs4Iee/rupnkuFfU4LL4="],["chunk-Db3iOTc8.js","G22gjLtVG2ZHjMqXBkGNOwkf5HHdv/x5n8RTUIDecCQ="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-G9PyLyEp.js","Z45057OwKf1JKe/zFt88jDtCHkcgADizqhgCQbwYjXo="],["chunk-k37ZAkBZ.js","KjpfjFXfOQZ2HKjDpAjRDFfXRLO4q8rVcN8tzsOYD2g="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","omBVGO1lq8H67ad6SB/VcdLtihPYTbv2h1LZrp3NoBI="],["main-HRFU5DF5.js","e4qCMgsnVgYxDcvmiOcesagnnaNmFRC7fA559YR86C4="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-OXPJLD5K.css","SZso2E5XotWFCv1bifNj9/2cfP5XSx4J3czNJllhCdY="]];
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
