const VERSION = "fa66b26357cd076688277a3c5c6b573f289e534545752578eb7d958af63be99b";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-0IaNi-fK.js","AX0b1sed2MCL1EF84VwRMZ1r9W8taUkDwkE1SiDzDX4="],["chunk-B76QuGY5.js","SNLVe71LLdvnGgSO60/lRMjkKEnhJ2Bx+zzwnk8xL14="],["chunk-BU59Ldno.js","kJwUYCDqu44MUuSMGZWABMR2UbYbFd+TgyjqiaI3pos="],["chunk-BU74anTF.js","qlSsI2r8K7tU9l7akbfAtLkfdam83Vc+CXAdDS/0vrY="],["chunk-BVRn2yZN.js","nQnnq2+qrr9VmkipugqaP0ky6oXI7BnwD3GO9/umt0M="],["chunk-CXBvEbMn.js","sta219hfRan3O9WyddjV/O+MIkorfcLRR+Z+DECT8LU="],["chunk-CdwIOB-g.js","7+P9dyCmrJir2qer5vkEY6AbfuPcl39pDaFRE1NknzY="],["chunk-Col7qUGX.js","NiRDGWUhb3b6yYKvdqlTEUUSAbgwMAjTqMOOfY3DBbs="],["chunk-D3GQjfqz.js","lKoRPqAt9IxoinLwv0h9w6OVzEVE+VCLTQspNMvqEXg="],["chunk-DAxjKeg6.js","bP4jc5bM5ebwaVc5BqqTxMPQbvPawE98FAjlWRUT3U0="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-Dxdm5soz.js","7EgETW7GPry0AP23+bS5OaRgWIpK8tPUE7J9QO1Cvto="],["chunk-UV7eucfp.js","eL+Q4F4UsV61i1f0ehwTIBu7RJGJHuzCgtJGeQ2KqgI="],["chunk-W6sc0jFa.js","rUrBxe2aOLMFJBd24BLZp0UivHQ9FKV8LheYzxMrwFU="],["chunk-w0Q3mmvq.js","P6mMfVpmw08S+MjyhKpIRGNL/4vdknpfpBU/v6hNaCU="],["chunk-wjkKDlnA.js","StDEV7XZ50x2LiQHo3HJKkJgTTdAXxtoYEjASTCivqQ="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","cZQZDNrd62/0Zl57LKCQmObhcrl+CnutsZIALSaObJw="],["main-VLBYNJFT.js","zyCN0CgqsNuWYtqyTawPXYGukC8WPH4+NYilfANB6oo="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-CCVISYMP.css","0DpDjgCAMXBfZeNkLJeC0MS0RaULlVXKGbXHAVMJdhQ="]];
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
