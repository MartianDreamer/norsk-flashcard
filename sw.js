const VERSION = "7d89ab32555c277cc0be5c7f4849f897dc2e665e8768b96e668821c9797991ac";
const ASSETS = [["3rdpartylicenses.txt","44C9KYyqk1Ty6NWwN+2bhBCOpjwoFpjRVHqBZOdaCBc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-BAnml6SF.js","l0VZaYbAZ2ADap+1YLkI/jyJa03hpTwvDN70H2bPxyE="],["chunk-BmuLriNO.js","e2GbOQJf5DGSnxbOcDiZnJIyvI5+lFQp/Lb7nOpztws="],["chunk-BzaAa1q7.js","fGWngwKHrfVDujpl0nX7zcx98cu2RrhLPBJd7Yi2lws="],["chunk-CClh-90Q.js","9NI6hcRH8D5RzVDFRN7csPL3YesZVPYzg0UrOq3pyzk="],["chunk-CFCCbEQw.js","/1/rmBhWpgcnPT2XMzU86fwOB1iCJwqAu3lEgSz9zpI="],["chunk-CodSH-2u.js","785WESVjRy/JJVmkTdNctVnFcl0Uypw8jI+AWA+j5+E="],["chunk-CuEycolp.js","hjc/+q2S/o2t2D+X1MaJR2T5P5kpSnzCLZoQEFENrXE="],["chunk-CweEoFPa.js","X2h3I8K7Op9FtJAHaRmHZAB1HYjKE7iGZCZLiG/G/Qk="],["chunk-DNRCgL7S.js","NYCRs9/l1Zs3NixaMb4p1lprJb0iQgoJN36YSMfOAoE="],["chunk-DQJTOxUo.js","3m2OkUkVRibibATqX9KhzyvSlM34jUuHQXeD6L/EX6A="],["chunk-DV-joagd.js","JweP+8ILFLK5e7lbPKe7blIOtMpOfw+UnN0LlIEzYeg="],["chunk-DZslvS0q.js","Xk0KNWeNo1cxdK8VGPsVeCsIxG3a+keuB4WBxm4Bi9k="],["chunk-DcWX4RuI.js","JKwfzYW7Zb/JA9xGXBw54/hiiEORvJtHGgvU1J4XC9M="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-DnENOXty.js","qbWrOqKd6RdqS6VT18nUClT09+FwE/BrBcGCa+PdaM8="],["chunk-DzR7GxLs.js","XRHguGN/mhQyr/4kzXZKSAglAgPixWmfnSyVqCHIp2Q="],["chunk-W6_p3H_3.js","K+wdI+nRNL21vejVr/Czx34QhVpaJQtmsQHhbVUp+sQ="],["chunk-p9_G8P2j.js","zCvzplo0z3BUkdylcREgbEuOdejBN3PHpuaD2JWDavE="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","120AupC6JNg2pAoiWHssbBWVK040/VNtjUJkyob/i/U="],["main-MWMWR35M.js","lVoQOwM+Rxm1Ww67ejZXGGsjc6GRQyQyn2WVJShVg5w="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-BVHBWEJ7.css","kU+LSqOVWUcjcEhv7Nn6SsfNsZZAES9Rrp8lvb0eeec="]];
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
