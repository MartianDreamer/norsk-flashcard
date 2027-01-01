const VERSION = "dc9164a1b5eff36a76a45b1baee9d0eec962a0107665bc3d3cad2fb0a2560dbc";
const ASSETS = [["3rdpartylicenses.txt","Afm62qTAoJ3ZcNMcF9StC7PtfCuHtVpqbdm6QQyeGGc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-4M_88pmg.js","1U96txLLx9jJzKZn94/bAccqXeF2wLtzItKbXqesZ8o="],["chunk-6IOSij6p.js","bWsNomfUmHXpw9oWbXqtkzB6oMdI3GtvSBWy37Q7L9c="],["chunk-BEdHJTgF.js","P+fHGEzCs0/67kDOPORCZXDfHFDW93Ewu2T9zu8dtmI="],["chunk-BK6HfDYI.js","StzR5s88xo6h6r3lmprUSAFhbu8MJsgj6yw4Tfqe7Gc="],["chunk-BK6xXO_R.js","yOJKIDW758HMkV56Q6R4W5CXYSwvGixcTYkLbUviD2g="],["chunk-Bcn3-iYk.js","Rj0gNBmvBe3JIaeOAmo7zIx1nCDxfQkOk+ueO/XT6Xs="],["chunk-BnxPTsaD.js","1uetqohi/eqxjsBMFaMO7+j2FcfHUqROXzL2Kgwk3k0="],["chunk-Bwm1aIGZ.js","ZPXliHStciMrsLvNj5tGeIlmmCz6UbiaxPH2mwwPTKY="],["chunk-C09iigjT.js","qBdbqfb6g/Pc9IYMKkUvRBQmZYP9ejv3/UfwNBI2GY4="],["chunk-C821Xx-E.js","Y5JJeb7lF0+4YPEWcHx+fMFCzzxyo4dJn76i6R7yZ0k="],["chunk-CX6flvqo.js","xePwxy9yOcG/tvoKeDjke6SKOH1hgEM/66gIdzSc8Ko="],["chunk-Crfzzmr7.js","0unn1E6AvAKuUKw3J1F/Ja1LtOVt8N5fwWdThQl50+I="],["chunk-DaGFVEWm.js","WM81Zuw0X2aOS3nSjEXvK+C0lsplVwyy2m4JAZ6+sK8="],["chunk-DfyydC-Q.js","QUtyss1XKY93Cgj4pu4cH+7/YAyHofAFH8A/xYCJLd4="],["chunk-Di8YcIXc.js","/YII3xdVDWCVZZzff76/ONnljcLSAx+BpuWAhi9tzmg="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-U_esbST0.js","+AEKy2Psme6m2XtQnKo+h2KdKyW3UBX3L0pkL218rOo="],["chunk-bUJC24xo.js","Fcssa7cA4UWrJaENfjH6Ye6kMnxlm28DE+dxL8+M+9c="],["chunk-bdIH4x6W.js","FjZQk6GVb8YG8bwo5FuVYHGoCI9PmPk+obMQ8LnyJQ4="],["chunk-rvGRdDC5.js","/jpT1xfILT3A37vCzT2iYa2jOHmVywAERXZaMpoZY5c="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","Zf71QMu6GuC19zBVQNnxAJnlFrN2DInEfM4YItiCcwY="],["lofoten-fjord.jpg","EDhjo7c6aOX6wHYqb0vmO2Q2vtHherOnHFBxK60eVDo="],["main-PXUT4KWJ.js","6ayrx7mZU8SOr+FbTr9ds2UkGSdan3woBAv/4SQlMLI="],["manifest.webmanifest","s3qUOiMdkobkJKiII4jhseYWXE48FMyp+rWDaE3xQVs="],["styles-C4R6M6IK.css","QScVulStoWbSSEy3TP2vZCrQgu/aZKPxAf1bGvCZH6o="]];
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
