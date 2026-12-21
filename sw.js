const VERSION = "ffbd63a728017d0c2f3dd0318f9a7686123fe15c0bd9af8da32f7e7ef619dc92";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-B9Vk4eEx.js","Jq2XDennhjInFeYOpN4WMQdMJYfdW6OxlmkxmyL0Vy8="],["chunk-BGSE5sYB.js","dy4Svz6B/GGaawdT6GnXRJsCOCfx1i9PhuTuTUy4oyA="],["chunk-BkNpzBrX.js","bh8j9rfywQsLVr4NoCq0QmCL+36pZNop1Ql7DRO7NM8="],["chunk-BlNz581p.js","4fJSvD60cnKMwwlr3mFP87wX/lnsfEd/Koeh03bw70c="],["chunk-BoJQLddR.js","F4WwDYuhuEo3rq4TOPsJUIHWgbLpc3NA+KSUJf1A4mw="],["chunk-Br79Luwl.js","CH7VByP4jdnRjBjdrTL6Uw2nuVIg72eaKjKBLeieftc="],["chunk-D53LCp7K.js","H6Wk1fgvxjXr9X0Ph6FE+z/LAB7L4CsBNDd6N460oJU="],["chunk-D6_aLy1k.js","DpsxHKZubdU0+ZnPfNpxZflOYZEmItOd2p94YlU0T5g="],["chunk-DCCK7Pyt.js","Vymd4MLLZ+ZKDnYo4vE0XGozugMufh77OPNSNdhO/9Y="],["chunk-DFFnPpoq.js","1RtOO5tXDO7bVceeSIzR/DP2czvEAthdcp0qvS9cjt4="],["chunk-DefUFepP.js","jtCzwjC+zcoA04eiuHoExcnkH4OY1e3/m58tiqwRvNk="],["chunk-DidkG2mu.js","Man9rZkcft9/k5Y03dUNsMWOE42i+mGUrk7FBcU7hCI="],["chunk-Dk2vxMtD.js","fk32YVBRvmdQIOqVjPRkrYBDxuOR6+Unt8xWZwMuSwI="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-Dp5zXNxg.js","fyPoHTnTcKvqiDuRhA0H2jzwF3HIXTf3YcbDEa590yI="],["chunk-zGCKr4Uj.js","yHJZDJFVBTbIufaHnPwN+YTBswSKKQVTl2SasawEY0k="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","DZYqlDLizViYR75Zkhxcc6fO3E3Y0/s7L/oIxlz0gXw="],["main-WOAXNKPO.js","PtitCHcuiK3il4OY74+jwvFS7xbym+lOJYIlqUav7sE="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-C767H643.css","WRSSZVpvj493bANbawGZ7dmDEfTlluRThnduHMyF1ec="]];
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
