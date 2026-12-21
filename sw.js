const VERSION = "e99b843e588d5df45d21a5be4420771c6b1a34427e9eaf582e7ed2a9f89a4abb";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-4BiLroci.js","/6hf71IN26piVEWjWsLZ9imSm2ChifyvCqvN3s3ducM="],["chunk-B4xBylr9.js","6t3ET0FpbodTtyV4fbSnLb5k7xoE9PdmStfgg9evj2g="],["chunk-B5feQst1.js","WMt+WxYq/LSsPDLCB1Jbf3VQCXJDpF3kpXaOVf6h5Ag="],["chunk-B6g8Ggfs.js","bVXl5EtfW8J64gqHjRBT8BSVT580AvuIy9tqJx27h+M="],["chunk-BBFzzeaf.js","Hg1sJ+E7J78jXsk99whOgmRB/mhAg5jFhmwKRgl9hPc="],["chunk-BHsLtYqy.js","eC6y2l66hDT7mlFMl4Dt0c67i8/Ae2H+Fvy73TpkhiE="],["chunk-BmferULR.js","iUsm2KFCgBwYoAFwDFjuPXB6Don4RZ+YvhB606XJxpU="],["chunk-CG2IgzO_.js","dWX92tjwdoJTzIHDRMz/Ghlx7OxOBkyMyalNbswXqfs="],["chunk-CP6BAcjO.js","+EJIrARQ6oOea6sqZoPPDJniYKHgHKdwzgk0ljFPA6c="],["chunk-CRfIas5A.js","5Z5LQQxV1dPylFvNbQ00FbooRwgKbSPUw2YJRvDXT+M="],["chunk-CU21XA-J.js","FYhqMV2tIjbLaihLJmDCzWwYmwSQJG7eXIEsVVmvJwk="],["chunk-CUsnH0Ge.js","x2bR17nrRdhoPUD23dj6H01lJhHYh4ESQzAzVNBEV6g="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-DzMFCOiC.js","mosoFCsEI6dHXpNaFpfQ9YYLoF3qlsS3qjiqfz79SrY="],["chunk-RcUJtBS2.js","PQjA7npK7mzPmsDS6qRjXyHMoSoYYAF8lAa40BfzDFA="],["chunk-tSgofgWt.js","oFKHapLoS9X/D9lrGv4/tTZrt3OhWGL4tl4TUIWR3xc="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","dAVHOd6RUIYImUIw4GCiDVXMaiPNOVrynb/7p/tmsHI="],["main-MA2J5IIS.js","/6yiBbtJyvGxboVuhPGFmwBOXTpXSKYmNBN55Ht3r7E="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-C767H643.css","WRSSZVpvj493bANbawGZ7dmDEfTlluRThnduHMyF1ec="]];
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
