const VERSION = "6768cc9299450011995ed1b59b306c18cb7b3ea02689dc987a401f81e7b8cc35";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-BFlZVNqD.js","M5RO6BCMwXD1EZCrbwej/Jy81IDPbKNZsCPhsDsJybw="],["chunk-BUonrNTO.js","bMNC2V125DXkApTc+ZXe/GWo1RhiG0d0Lgqv8h2yMvQ="],["chunk-BWSRlddp.js","+2zDDCboJS3muDaJ1VDoHCUhIjbTCPvy7oTs71v28rM="],["chunk-BgBUerdN.js","2VlIk8jNr5/N1JChVDIDAWTq9RHA5kBT4WMm1BKbDKA="],["chunk-BoF0X59g.js","rOBKzuIplp5uLDS/1nUNEWFj7OTKYSwU8n1Y+G8IfgM="],["chunk-CoH2VBGp.js","3j0p74Zy6HRHO4uzQFVhGfjOX1Fv91xyBCF+UYm/r84="],["chunk-D1mZtzOL.js","sQdc68Qbu35/HftcvhC7oVJvRM+kvgGP7aun17DsJ2Q="],["chunk-DPKMGiVA.js","1fTqsiuOrFDPya7binYQgF3lc6xofL7oFyjhcxH2lqY="],["chunk-DVtRpfOV.js","d+IyFshacP7idsy1Ch5c6XuOZj5UFyCT37tDc96TKBM="],["chunk-DYHDQzW9.js","D718RumMJH4W4C7gpVRPLj0gC1PbIiuavKY5nmSVXUs="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-JuiFLkxV.js","7e3CNlaozPZ6yyeFye3cQ4l3fOTOL3yWHKLic6qy5jo="],["chunk-P9eFxUrV.js","HkKjOGrREMf2n2JIXN03uWNEtPEUoaP0BYlO9mJmWEc="],["chunk-tLfFXkCq.js","CorOBta0Ozb+jCCpCC7rLSSgAXzB3Rp+sOPEAsGK81s="],["chunk-vmQQrbAY.js","Anz7FZi0BMqPj7KbD7/ffm4y6TERz8tCWYWPRFoYH5s="],["chunk-zpRGM7fN.js","LNyQNguQvgxHpIRbmquh9Z/NQuGG55GCJ0OTws3FbnM="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","xAYlxmUe3qiUwR2AyolIDzn3q1GV1PjQZHAV3NTt/YQ="],["main-53WOR33Z.js","zSl39blmVmyZXYdG5eTLwPWy1+gOWFgUTQMEzJtD9Wk="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-CCVISYMP.css","0DpDjgCAMXBfZeNkLJeC0MS0RaULlVXKGbXHAVMJdhQ="]];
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
