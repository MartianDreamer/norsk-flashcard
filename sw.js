const VERSION = "e64f61445d9ed1e19bdef2b41a557cea301e5198c8e8c374d7a39dbe7b02658f";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-1o9k12fQ.js","jHzXTNH3DQl16NlAJfaZaHihvhJkt2/MwVaRSOAnNPY="],["chunk-BJ0kQLUV.js","zRbX8Ehzm4J/pgigDoDhFq0d6WrhhDu9RYKbkDpnsIM="],["chunk-BNQIrajt.js","Nl8c/C6KDNg7ji9a84Xb+NgHJYEpbf6HAHRT6OuOILU="],["chunk-Bu6KDuKo.js","UJB5HZXEuVQSrrm8Ez+l4c6XBuprBNMXNqksFcQcJiU="],["chunk-CEE1oqnI.js","AmfyoQCm92gLCx6DQfc9NgiFo9BruC+T2Jgnz5C2ReU="],["chunk-CZ3l6i0f.js","mAFz6wUf+147rbLL0/lBgnEPes9ulj1D5VcJ+ZSOWcs="],["chunk-CjkDeSUs.js","JdLA+az4R/kbPFKWSs3AonFvtcPPrNcMO9x+4KTeM88="],["chunk-D5eeveXp.js","l2kKOk7keFA04DJC2j/+owiFHy5QUc+0/ll+DFtsD8M="],["chunk-DTooVthU.js","QsyVlIGJIhRxAuYpLE+z/1Dne+7FbJ8D0p34SoupqUw="],["chunk-Dfj4uIJ-.js","OzCJQzPxbVfCIZ0g0C7R3Zd8ebfVZ+9dnstLD4eWQ+U="],["chunk-Dgqcc3qc.js","WvS2gX0ssZ2rSC/aWlRzl72ne6CLO03O3dRlTJaZE7c="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-Dp_b-d3L.js","MANhgETnP3eFiC+blV5eF8xxKS0jtB5lhavzOHUC9Hc="],["chunk-KTbJ2eUE.js","pkG4t3fq7BLvTdCUEoY/dKDDeO/w7P443Wz48PplXdA="],["chunk-fV_AsprI.js","q0xQCNwKo3oLGFPrcT642lRngnmqbi/H7rUuIrvWxkg="],["chunk-n140QSJN.js","REnbLWNdDI9f3+dEG7QFduYrnGFeFfVNZEZrK/grdw0="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","YcX4KFuPXDDxYmLoJrOWsF5TNbD9JNxAnsD0f16mAJ8="],["main-CAAGKX76.js","GJTBHQiY0AaZEC8SVUnnl0YpctJ4rlhI/hZBlDV7y0g="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-CCVISYMP.css","0DpDjgCAMXBfZeNkLJeC0MS0RaULlVXKGbXHAVMJdhQ="]];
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
