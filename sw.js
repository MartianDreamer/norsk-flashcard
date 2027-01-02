const VERSION = "794bebe82049bf336b7a8cde980ed1366fa437f4da9e5267b33b4b1d232a0995";
const ASSETS = [["3rdpartylicenses.txt","Afm62qTAoJ3ZcNMcF9StC7PtfCuHtVpqbdm6QQyeGGc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["chunk-1Tmgo-SZ.js","j0NVU+Yd/nB2MZ6z36kIV6s+/39CpKMd7cPW8SGJ1ZA="],["chunk-85TPtGOP.js","QKN7Wf3qscfE5bm3iaPLJNXVtJ5sb42sYrI04XAPOGY="],["chunk-B5yLebBA.js","Q7oKKS0zFwb+1b/JKjn1XDuxohgdZ0J0crrX8LiSa/I="],["chunk-B7-Q3XZ3.js","p33FYt9OifOAh7awm+XHM2WAUMzsnzyQg78SiCL+gBs="],["chunk-BSN-ef2u.js","CHhfYxl32ofGRP2JnHXvvSZZvbELLX+0IP9esKQ91TM="],["chunk-BizFFsOu.js","eDqQZ7zbeQHBImRkMTlAZOEWNIs684E7iJCbhdks0+Q="],["chunk-Byra6mNR.js","utIBRiDjgsB1nrcAdeF9qj1DdDl0+fCq7bYLmN88bAc="],["chunk-C0A4n8PU.js","GEv0qguEJGD/AjBOkZs2Hped4bQQTjrBAQVBMo4Hxb0="],["chunk-C6Im4xKq.js","bi/kSrmevuZ7dWxhDl51b55w5moAiBUjp/PjLYTKLao="],["chunk-CLjcX-q-.js","QOd18rqOJ5Nn6K6lwIe1uJPDEkUga7GIy2aEEHQGVTY="],["chunk-CU-8lFD4.js","wHHRJ2JmvrYzwac1usTkQsP9fxbaOnuJH2rAVm/Jm+U="],["chunk-Cn7CH34g.js","0UxuFit2Elp9q6FwQDQHmaKkE2mpY06G2QHtLWuRXvg="],["chunk-CzOxQKIj.js","YQZ4BM71cg2hPsgpDk0KM2+LPNQ2cKgfi1GRoXTmQYg="],["chunk-D8uVZXrI.js","9xJ6bNbYw3w+9JAVSoxTgx+lWri5ERxh0VozEZIa0fk="],["chunk-DDANLfjW.js","We7Sme1OS7mZZpExO/9wNqhSGhi3oyVGQ2NgMUtxvVE="],["chunk-DItk6QjB.js","MZU3G0/lUPB956bE6UAQMehUtHTpt1vjYMSpSXt36d4="],["chunk-DRfbBBBL.js","/VP+exnfBB6sCQAsceIRtVjoeoXjSBJ6MvY709eWUjw="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-ENy6JauT.js","YykCJlWWnkLTwRcxTMIPIaJJJAOhbJrgtxiqvq3JFN4="],["chunk-fQoDH-rL.js","M/gsLAcESYt5vzuBvkIBbVlLt5VCFN4GeLuVZ02SlSo="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","d6p99WU8+hUR18m0BjsVzYZR1Q/3OgmuEeKCJj0BaBk="],["lofoten-fjord.jpg","EDhjo7c6aOX6wHYqb0vmO2Q2vtHherOnHFBxK60eVDo="],["main-LKHIBK3S.js","mYOwY9yLBPlwGdWEkAPzviJJNWGJPPEtxKpkXDWyldM="],["manifest.webmanifest","s3qUOiMdkobkJKiII4jhseYWXE48FMyp+rWDaE3xQVs="],["styles-C4R6M6IK.css","QScVulStoWbSSEy3TP2vZCrQgu/aZKPxAf1bGvCZH6o="]];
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
