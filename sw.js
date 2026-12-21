const VERSION = "0c70ceb67586b004c51575fd6c210410c298f65dcaf60b6f56a53301c15a49fb";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-7xeOqutO.js","P1C7P4/6NDBodrfLdeWX1E6B/2CAnA+hFbMsHaQ5gic="],["chunk-BA6hpZTG.js","xzYSGZ4diZpMHf4CjpObF8i3xnHX81n6e0ysIqspGCM="],["chunk-BUnsPp2Z.js","jDcT0LI/wDA+/JVdZwAKGqTLpmSCB1k5TlxxCMHwDdY="],["chunk-BrYbuXW7.js","QrU/Q08Su1IcSl59XytuIQcFATujj5+IvJWCERgtWzc="],["chunk-C4ijLZcc.js","bBBopJQvg4SLVwjFpVyLG2ARDxWCvBhbYkK82R86lBk="],["chunk-CL0I994S.js","rgWeT7EEnoI2gMTVotPOXJO6a41Y4VBSsl/dpDd6W1c="],["chunk-CtsnJiBd.js","3dMRExRDdCpqVxIW51MiMM51kNDPw18xJB0UjnJ9gYk="],["chunk-DGCxPakH.js","8D+uGmWSqsgHiAJRHNDsUskpNpSWRCJ99DH5gGbIrr4="],["chunk-DLufdCo1.js","WYDFVfk1R5Flp9DgnLZbVEJIeHyfhZXSsFusTFQFRKo="],["chunk-DP7o5nzL.js","zyLcRq3uWhDWVlq85O+8TDnusiPA0aNuOWHAA19hZhQ="],["chunk-Dj3JCZj0.js","lxyDzn1trb0uGnBYddciJ9dFGbKXskyNq2GnQ5AJqPs="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-NpZTCqOp.js","z5jxwAK2TF5InogFN56T6UpyXBSrl1k+/ZaHrujb36s="],["chunk-RXIlkf9J.js","IzWH9HN4gtNfaeeCL7r5muOq7w9ejJMmOmMeYn6Ft6g="],["chunk-jpOFYIOi.js","qmSgNer8pOQvjt2sjkAPdkMVS7C1Cs0sHaVsq/ZY90k="],["chunk-k0JLniZQ.js","i3UfVk0fXEVzNakRUMG0e9IeiMjiEfWsbPqcjKr/2n8="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","lU+sWHKNHfnHdWPNrVjZcgoCQfCRwI/30jHsnq1JxaQ="],["main-E3V36UDO.js","Wll+clCs8D5PXQ+TgpzIja9Pc8L9ZIi33sPfnUCBo7c="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-C767H643.css","WRSSZVpvj493bANbawGZ7dmDEfTlluRThnduHMyF1ec="]];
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
