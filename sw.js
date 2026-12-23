const VERSION = "09b9949a354c061575ca8fce5928535b7a29e1e9212adee5372be73fd73a3d68";
const ASSETS = [["3rdpartylicenses.txt","HzbcQWIiMm62o3jm58UFU2OZPyDyHLSu0VAwGUhmNkY="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk--WDUearm.js","LCPPvPL0L8Hap2v1P7n5xQNAF3t1kfcdmyhns2v4NbU="],["chunk-4cHJ29Zg.js","heqJBoGGduKvhtu1fmUGACnIAY++8u76o5PGnrRkb9E="],["chunk-BNWsbhht.js","lwlFkbrMGDnWuSBnmALqO+jJrv/MFdP5YUJSR0cp794="],["chunk-BXN9qX4B.js","Ip7Pp+5QhRiKUwfG5PlTqpqFq/TBfH028R9PoSwLoF0="],["chunk-CA5l0QLb.js","RQ8D/M0ASgxyajmN5gN0pZmhuy3yZYmzAvO20OtWWRY="],["chunk-Ccujta1p.js","V6YnOREM/ytDR846auoICUvKW+pwrisCvW0OVjo2lAI="],["chunk-CpYIP_It.js","ydjXpR4jFyD25rfD8iXjg6doXG0YhZlcoAvXLswGONc="],["chunk-CwBP2EB9.js","OAgxCeDYL6TWuw/rIPjZbGOrvaZHJ0onduEISr+GiVM="],["chunk-DawcAWzg.js","OJN9Q/P/xPAhzTVLIAc2yhbtcTuNkPTa3P0aS6ugB0I="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-DpO2oKV6.js","Rp+JtSFP276n48JzWMQ/Fm2h5dWJ/YHeyJY7JPQG9Bw="],["chunk-DyK0iVcH.js","grgpX+0qcGSzR/S1THMKXhtE9kI2N23RlJj+vzKXwB0="],["chunk-YYqK7Ndd.js","KIA6wzmPx7b/vw3KfYrvrOtuovDsOmr5I4xwV19AOxA="],["chunk-axYhRrac.js","bBHwkuJajp6FEjMh1+djG8sNrqaoOyzOevnMqvXMdXA="],["chunk-n0rsr6eZ.js","n8nwvh3K37CoWQWo83/R8iPz2jyxpBiUc28q0m4u2yI="],["chunk-u6FJs5Oq.js","yaK/GHurzXqkF6HjzlzdlVGPIojx8qPOIYQ1CKuVwWo="],["chunk-vRLm5b4n.js","tWdonszr6yfrlRo5Fk3vi1ZuVUPQBb9DxFFbd9mS9cU="],["chunk-yY_lMbGk.js","poGKRoumnAu80cdqBxhYKgRHgREdB1yvqfRO6D4ro1g="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","faip1iPo53cbE8gKseaJNhtEz2GrWqi0CcBPN9U2H3I="],["main-FRTS3ALQ.js","A4/U4gHQrBUSpSw/OSrRqIzqJIkETh23eaJ7WeT+lNI="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-OXPJLD5K.css","SZso2E5XotWFCv1bifNj9/2cfP5XSx4J3czNJllhCdY="]];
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
