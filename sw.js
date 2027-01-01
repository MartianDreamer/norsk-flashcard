const VERSION = "c46103197c4ea844b100e662de1a44541d82c64e342fd1f12999317e9ab0e20b";
const ASSETS = [["3rdpartylicenses.txt","44C9KYyqk1Ty6NWwN+2bhBCOpjwoFpjRVHqBZOdaCBc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-BIwdlMv8.js","BOYEAb2Cg9TEMWVoG16w00FUP9Ur4GQsOmBBDBlKRS8="],["chunk-BLg7gaCn.js","UsdtLSdSK8DCiALNCeG1Ar0mGSGqNsDJuudtfhKfZi4="],["chunk-BMc2y5kS.js","0Ik0kBBCbXsJgJ78QlQRK7EZLeImjJ0/oTCGHWMFTsg="],["chunk-BcEOdJfP.js","RvTx/xGZdEkd+DTDWC2n3zNIi1o9AICDK3w345lIXNQ="],["chunk-Byz3ki1y.js","K4HR6uI6OkXCVIM1v3snRrcziHfvIwARQWKY2+N/37s="],["chunk-C2AmURDq.js","vbPCfijHUs4RUSpjg1Sts42G54kbNV9SCkZY7oEAbXw="],["chunk-C7rOY6NI.js","WmUCfJMva7rMUJSdPfjLvtrT2zVckocJnsJVihWOj8E="],["chunk-CD4NZYx2.js","x5mNhffQ+O2gdakTfHGw4ZwugQbbdzxWLw0zuTETKH4="],["chunk-CMkhdVc-.js","xlgtHjynfL2IvSt0H+97u8ddESDnsw5CHAySjFiyjH4="],["chunk-CNGbKoYu.js","vmhvF4NSamYY8KDfBHgqZbIHrZefsF9wWt4E9VN/YcQ="],["chunk-CNgi9yjH.js","da6AQ8HkPyA1tS/YKj8dj7ASd+a9pqmTTrBJinlwuno="],["chunk-CY9UvNwz.js","+RGIEi/LHo0+5h/MF3/8mITwF3+uJup6TLCRayUruEM="],["chunk-CjeG8GDI.js","2JKkSKdjuqJktXwqAIAN0ZTTbFXHbZd9H9VHlRJEmPQ="],["chunk-D2KEtfBI.js","oguAjvI6uOFwYwU/noc7K2mcNab9otoJOLFVd/6bJ14="],["chunk-DCRdU6iP.js","3Go2FvqAn56i+Q3/pDU9HTfZRY8hojkilGKvVSCkZLo="],["chunk-DI76V6LS.js","BjFjw6UBtprZEomm7Zll7PoP3LXuxcbOBD7q9kH2Rcc="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-Dz6XhCmM.js","1QM4pH9p+I/49eWHWNsjgoZwlo2nv91BS+KxlCAVVoo="],["chunk-NXyuqMOn.js","W8C1gADwr6Du1d/pFXX5tOS4XbxMwA8CYAjoG82X4q8="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","vIrswpi6VVzrovumB0DzMpGLZ5df/6m9asTeqIUdUnw="],["lofoten-fjord.jpg","EDhjo7c6aOX6wHYqb0vmO2Q2vtHherOnHFBxK60eVDo="],["main-QY2SNBSX.js","aP5lyqC3MhL7D757Mhv9Q6AA6k8/eFx6jhYtOArTR6Y="],["manifest.webmanifest","s3qUOiMdkobkJKiII4jhseYWXE48FMyp+rWDaE3xQVs="],["styles-6S22B454.css","CzPz9X1IGqw/T2cR8cfR2kIV0rwKZFAHwqaBhuLLXkM="]];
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
