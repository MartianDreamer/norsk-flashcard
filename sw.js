const VERSION = "a869e426d21e248e79d7d440ba7c365d66af714d4955121437dd59ffdbff864a";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-4WFfsTVm.js","dBMOCoJXrPCdstj123VjdUqX8NpmI+R7kyIZRnxxVd4="],["chunk-710oTA_V.js","mEV5SfUGZb3szwQca6TlDkpAuMXGpfmVMwFT1JA02oI="],["chunk-B4g88g5b.js","F2JrrOQjrH6SwkfyRqHqRgJ/w5rgDOkM2/OVnRv12ig="],["chunk-BJkkyGAq.js","B3zDJcm3SV7Q2pw7gxs75XLqoIPFgfT3yeziDXjIuc0="],["chunk-BzvqfG7x.js","LR3y/fZxRANqn2ZkgBn83Ty0sYmLNkwRVXFfMCa+5qU="],["chunk-C44ZFwiG.js","R3JTKgoIPY+IhbNWkBTbtWrPMhqjuVaCcL7qGnQD1KU="],["chunk-C76Cbxbx.js","yThzQtL4+XZED6VKe/OFy5oKd6eivUjjX0pab6n8TgA="],["chunk-CdnplaNW.js","eBWdumm3l2K29nNttwufNBfAa8T47tTxnXXsyltZ8bk="],["chunk-D2U0qYYC.js","gR5/Mws7s6oVctn4PQUd/+ulPc20O33zH8eT2PVkpTw="],["chunk-Dap40nx9.js","aN14OwmlIO6q3P3wzfB3u4JwW8OplSRT3xlJmZtUv5s="],["chunk-DcUgr-KB.js","87Dk9DdYaD39QKR9oI7nGU0QUhHQFGc2eqa/ArtISJs="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-QCiu0u_9.js","KhacvfqxhbFfqcQKPsoMRMmc+VCdO4GcZDvdlDnCcec="],["chunk-WVmpzrGj.js","nt0mJqQFuZbO2quFTIESao89ktSJfhg1U92BtFW1ALs="],["chunk-YppMpmig.js","DedcITqnkDj4Lo+aQmbsCy3bbDo73tr4G6KJtoV0sBY="],["chunk-dT7NAxb3.js","9yXx8RmiJXouySDTIx6geuRXrPOAjTD0VcFqOZR2ncM="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","Zlt3zVGIm3LgyjQ6kGy2ffMMaIo8iFRwAAGmk4T4xgk="],["main-Z4GASFPZ.js","n4YbiRTZzfDue35HlQrOtIOWSdXPW4QYYoLY7SJZ2MM="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-OXPJLD5K.css","SZso2E5XotWFCv1bifNj9/2cfP5XSx4J3czNJllhCdY="]];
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
