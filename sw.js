const VERSION = "fe5ba28fbbdee08ecff0db3792c3c71be44cea726eb5d551db5afe48e0962764";
const ASSETS = [["3rdpartylicenses.txt","Afm62qTAoJ3ZcNMcF9StC7PtfCuHtVpqbdm6QQyeGGc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-B0LOrxD1.js","kOBMUyJ6VWbR3S7ft2B7P1N9AJ81WttOT4k7cfDcOjc="],["chunk-BaxupKRn.js","WKkX8N0CJpTucb6dIICX3M8QOPIa0OJvScBzHruVsp0="],["chunk-BwU8yE2j.js","p18eKvoH7BC0FiECCllTqeMR3YbRiise7xVcGO8ShHs="],["chunk-CWds8Y-1.js","QZPZxk9ktGL8ByJDo3L4h7Mysg/6F4g0b+zSXn6/O9w="],["chunk-Cjhqv4En.js","JdJM+cOfsS4/mDg9nJT69Vm5V8LsZCJ973+MzMrLfi0="],["chunk-CobpKfaP.js","5Sg5R6viLnGBZZ7yChSKpbjsb5iVkvNHSjf6UPcKHt8="],["chunk-CuIWtTpb.js","+gKW8zRUgyBIaR7uJW7skvo4jeCKd6v4U6UGO53pPIw="],["chunk-CvsDFXW9.js","NXSUDnjQTqZzPl/5fjgzzdbf+uOmjGxelVnUKOVk52k="],["chunk-CxFTkVJG.js","4AunwocKxKzBqQL1ou9zitW3NOxvoWbrWaT7oaybwaA="],["chunk-DA3dx6B9.js","4vwYtSeyo2v1+DE1LotIuJk7cfmQUaAEnc20xiEa+ow="],["chunk-DEAY7FMY.js","ALJ/L1XvYvx6heBMuHQ+Bp5GXANIsQ3S0xV6PIqLlNA="],["chunk-DRbGQDb6.js","usMMO9YMX41hWS42M1El9/OgUvKk9EU59nNLvFEsD08="],["chunk-D_-WNpqK.js","eAb0AzYHd0HZzV0I5Kq07EKeoMIhxZaxAy29LU2UKuQ="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-EY0OYX49.js","ZVQOVcKWEoBLul/0MpJe8z4GHyjcAtg5L6A+lE9YPoU="],["chunk-HKzZ5I5I.js","TMZbGpV/WWyUaRFOkBG0rNtrbiat8xfCf4QOVNJYd1Y="],["chunk-awU_YFG3.js","QzOFPaWy04LzY8a6ooi6/+mD76lYqoem3xtcKKyqXJM="],["chunk-lODiGFli.js","OFD/mkfacI1xNc6ZODtHneJ8VWNCl9HzmSC1cGHisnE="],["chunk-t1tNlxFz.js","DMhJPTwnMw9SEgUVgW4eHytLiIT5xENF9Wvz6LbuFPQ="],["chunk-xCHZoDYI.js","yic5zOuGvK+yae1H1SdVb9UnCAHFj1ZbSAN+ZnP4Nd8="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","Gwih2Gl8fPoxeKc30Qj9XlSxFv8OjiW/vGL6MFYvEe0="],["lofoten-fjord.jpg","EDhjo7c6aOX6wHYqb0vmO2Q2vtHherOnHFBxK60eVDo="],["main-5WLFOOS4.js","/S6tS1bR7+3DukViFx69vbZrScevDzisqNCqw14Xx6E="],["manifest.webmanifest","s3qUOiMdkobkJKiII4jhseYWXE48FMyp+rWDaE3xQVs="],["styles-C4R6M6IK.css","QScVulStoWbSSEy3TP2vZCrQgu/aZKPxAf1bGvCZH6o="]];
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
