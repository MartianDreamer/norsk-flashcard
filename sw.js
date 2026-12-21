const VERSION = "758baa9ee111fc8fa2671e02fca5ad5ce9ff962f39df311ab689ca03509f2411";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-4-ohdrBx.js","DfASD0EWdzsDGp1wGWn/lLULefiklW9cTepKENHFESE="],["chunk-BEXysZiD.js","hXDX29Npe70eROgki28+Gv6KpHGz8zYcf7gI/MjRa3w="],["chunk-BcqUqn6P.js","XD1shb2lmK7UWTYy32XcP1LeyVOEMFIzdRIP4ybHcmI="],["chunk-C-38Xev7.js","mGr0wDKkZ/inCFL0kXc2yPnvpUpqnVNSGVDp8jPLRFw="],["chunk-CV98DFGJ.js","TAWFUQjH05y8UGeXzuouQrFjKM1ETbWF+i10W1Csm8c="],["chunk-Cb0I-Rxy.js","qt5KSSJPu+gq4snL3NH40O2XaSihXkqqFNPOB4xvg5A="],["chunk-ChTJs0Iv.js","IHG95jdPAZ+bYvk+exP1Ztt1RiatuHnho7MmKbmWdk8="],["chunk-CuApi7GT.js","CGjbT1lMib3LydocUR/gtXwKKD2tJZUM2w4+3Of+oz4="],["chunk-CvEvVmi0.js","5eN83mxFc6FPnX1mWErlMMRnL+phdt+Vkq/DxMiQO4k="],["chunk-CzwF3lKJ.js","+w9z/mbUYvUAIxYpHxwp/GvbLiwp0t9J2S9+/MlOOEk="],["chunk-DISukfCt.js","EChe8e18jkffNhhF3HHO5rSDqw17KGh4cBNxqnQtKfU="],["chunk-DK_QkSTy.js","ED1TyUbX2mhoUANPv21oIRjTjVwAEuxglD+yu0xGk0Y="],["chunk-DTYJZmsH.js","BoEAauaeaVYQhh8mIijtRyjoilKhlX4JNB0k65NuX4c="],["chunk-DjV_yG6U.js","55FXC3Yw8t3GdqB94/4rWfSFajfZ1SK41gKW22q3tbA="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-aBMXBRvk.js","S7Qgd1eWALCM/kJL892Je4Yo9bjNsI6654K3grQOQLw="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","PBeZar/RLh9hR60FGoCo3VDZMQRoi5yum++xU/okDw8="],["main-SFDJ22R2.js","lmxV7WHzEpeo6aS7jW5tVzbApHUSBJLZDD6y2ctsZI0="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-C767H643.css","WRSSZVpvj493bANbawGZ7dmDEfTlluRThnduHMyF1ec="]];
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
