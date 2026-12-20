const VERSION = "7b1f45902232cceb16b3405b20022e52cc141f5f67177a9507cbc09ffbf974db";
const ASSETS = [["3rdpartylicenses.txt","lRXqJUu4eQIoxZOdx/VmA3XgWc9hxjFp9XxQS5x0gzY="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-B0JjFFW1.js","lgBgmQGG1YBNMNSfWqPFO0jcSkRG8x3XaEmAXnaSH8A="],["chunk-B5EPfYMX.js","odSMt1sRE872TTPLn8+hyFCrQfIL+aE6AodOY66tjYI="],["chunk-BGHSEbmI.js","zxufrppsZYH6iAkV/qwjwOoSZkhnEoyiGdGTUKk+5eI="],["chunk-BaJ-KXD1.js","ftNNmkfy4U3EKPtrBze0dEGvxcMjBZfwgvzUAB/FlZk="],["chunk-BfU5KPsn.js","VIxS3LK9nT3RIyGwd71YW+RLhyRAPvhssm9DGxDyhyE="],["chunk-BwqDFydr.js","Xiy8F+6WNhtWU8xJHwpPbnI2UYRSGnroDEhhd3iKfS0="],["chunk-CDfHXnoM.js","mNn6UW22gj7PTRaSVWmFzciIFe4/JpelDwXof2V/5jo="],["chunk-CQWc4xoM.js","Nia60eFiB8pWGdrz6lxxvisYBIvSRtIUIE2/worn8OA="],["chunk-CSD_qOa3.js","YkdqzfP9BcmAJ2RxsCw7HZQZifqWWnNjTmWDxIyMBFw="],["chunk-CXZkf8Vx.js","1JIjO+xNJzkdEDQSDI6VfV5+9Te8mvB2kmGRFhPa93s="],["chunk-Cs5SNpIV.js","x+qAB9Xieb9gzPHMVeEaBmCxOkEbRMTontF0aT2T6mw="],["chunk-CykVmzPy.js","HGIwK3p8p9YeVj8ItQkqBaftPVje7PWiyQxra1clgTA="],["chunk-D1hFRxYX.js","UVCVhtlAr/XHDwxKLGxkzXZeYdY4yklq0CTjQFNf8wc="],["chunk-D9_XB27-.js","Tw1qLQkwyv0qDKnWNSfiI5QBALR3CVLBzSEUXsP29c0="],["chunk-DEvEkvaR.js","XJf6ksNkgQJ+5AnkQzuL9Fi7H/t2jnfRklvRun1/Jik="],["chunk-DF36ueAF.js","QmHDaHI4f7lMBlu8Mzud3lkDow7SMFj26fusnzp248A="],["chunk-DGL71xn9.js","KSgfOGW4G4xwdIPoci0i1ZToByCmp08YGH2fg5O9Brw="],["chunk-N-VzQL6t.js","blMs9iHo+fxLDWKaa4syChQmaBJnpmpYQX/Uut/2d3E="],["chunk-gXFub-OF.js","ymjt4kKDTfOgzDd8A2fkzogLcoU1Hb8RHS/EhwNjnEg="],["chunk-vM4Xx6zf.js","EjklN843pwqSm6RzCFLUn4dCiI22XKAaZBEX9/toVys="],["chunk-z-2HXZea.js","Xu3x9zOkp9WniulAdQMTVUfGjrBdVD0nZU8sF0h4EeA="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","V8Iw5vm/qmKvEOTtd4DXA4DqArbyoUCB6zWBf7ciZzc="],["main-J5D5FOLI.js","clvM1yimUEm4+LEFzUdzfPkEUaczKgXl9N+7CQppt9E="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-CCVISYMP.css","0DpDjgCAMXBfZeNkLJeC0MS0RaULlVXKGbXHAVMJdhQ="]];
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
