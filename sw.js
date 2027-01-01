const VERSION = "fc68db74fc7cdc6589a194a0545d40284eaa1cec9d59572258da2ba5c206f847";
const ASSETS = [["3rdpartylicenses.txt","Afm62qTAoJ3ZcNMcF9StC7PtfCuHtVpqbdm6QQyeGGc="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-5NRfYKxt.js","8lyIzJ61waHD6zrvc0Q0Jr8dGy2jss9ulxAtVGsmcRI="],["chunk-B-K1iMYQ.js","rQcO+UihW98Kjq0I74nwLnw11l4gyrKRv5IiMqsy6J8="],["chunk-B-lgja8u.js","dR/RB+qGJcukCZTQH1XugZ0nCmnzrM0FPWVvlcsrciQ="],["chunk-BKnc6Azh.js","m6q4//otzBGYUhuWfrSdAmAnsKx/DvbIxtQXJfAUbbM="],["chunk-Bkgid6Sg.js","hBH0SqVAWx6uc8x64IwgmBC4w1fU6cIQkiUpNeiLGlY="],["chunk-C2Q270r8.js","8h7Yj/n2nt0zA/s1sI4sehzHPtbe+H0Qi0Zfm0Rl7Vs="],["chunk-C3dhT5rl.js","sB9QxSL7tXzO3cOXjUd9atdsEL7255uMMgkRC6qXp08="],["chunk-C3wFgNuj.js","PeQMiJzNvpZGW6Du2JoTH9tdI0X9M5DsXyXhe4uVKwI="],["chunk-CFqevJCX.js","rXjRoaM/We4v22EVpq9yDQfS1QW2ntEUBgpydxTdaIU="],["chunk-CJSKTeHh.js","yOuMjbaijpFsT1IdnbrJrtU+h3NYppprgWfIe4j/Bh0="],["chunk-CSqD3UCL.js","eLMuWci/eCQD233uA+2F3s29S9TGP63zC2DLhYHHOHg="],["chunk-CWN1RDwB.js","X+9mE4tcw7JofyetwXJJTZrClPlZnxxjOdwxTZ5k9YA="],["chunk-CbXcY_pD.js","QuW1l8zaYhfBpN5jkj/aepqB3V6zE/BTSnjSFVbrpf8="],["chunk-Ck1dS6oA.js","9aQePvq65hJDcog/PI3242jH1JfadQDqmtB/POkYUiA="],["chunk-Ck7_ttc2.js","Vq7NkBBditmPaZljd9qMJcjF7/KWocbJJxSjT3xwsfA="],["chunk-CldAgmP6.js","/d9Mh+Sn5SGtQSbfo+loYJvfN7Eiq5RSNiUe6edrihU="],["chunk-DAOsnAQj.js","5GofM3wJts//0QNp9we1Duyk97c4qQ4uOHgk6KQ4CR8="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-DqLBriAQ.js","geOXWfl3RxOuc3Df4bPFtdfUradUvFLsGUv3XHkP++U="],["chunk-uQQZbijo.js","oJ39nl2PPBxxMsm48BYq3mFgIFp5wkIznx7+9LOTyk8="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","vjYTnDA+tFSjVKSleFIbghEOXlla/B0PHmPRZDvXZd0="],["lofoten-fjord.jpg","EDhjo7c6aOX6wHYqb0vmO2Q2vtHherOnHFBxK60eVDo="],["main-WIA5WM4K.js","LS5sYyqwJ5wl0lWUfjHxGr41177xhXUo6mMfkfWzbX4="],["manifest.webmanifest","s3qUOiMdkobkJKiII4jhseYWXE48FMyp+rWDaE3xQVs="],["styles-C4R6M6IK.css","QScVulStoWbSSEy3TP2vZCrQgu/aZKPxAf1bGvCZH6o="]];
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
