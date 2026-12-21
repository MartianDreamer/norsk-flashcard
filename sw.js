const VERSION = "29bc7cc64df1f3e2f99ecbe530115c82629871d8d1d498abe2aaa0d848f2f7bb";
const ASSETS = [["3rdpartylicenses.txt","WvLaZKgr4Qm+ZkRAIePK1qHdaC9pk3rKTiG8Eoo6RO4="],["audio/breeze-1.m4a","nDc9bYMaXIqNT/57aq4jTXdP0DivLetlhGcCOV84XD8="],["audio/breeze-2.m4a","yR3pFTMTZCpZxtZqILu9pg5uAc/lzGkwzHzZL1cFlAo="],["audio/breeze-3.m4a","Cdbn8+DoNaoqaseJu2vEEq8wTXxxhsOUPs/ow7T799w="],["audio/breeze-4.m4a","FPTc2EG/YoNB1FRpoz7DXEQB/4tGCDMYO1Nw8nnr+3k="],["audio/breeze-silent.m4a","eLmKwetkh3rQHxBhuw/NCLPOQrHqtzxRwXaPI5ibxow="],["chunk-6N3oLdIB.js","opZTXHalUDUMQkCl58HzvVBlmmX1vxZKDkIX9mBJiqk="],["chunk-8tD-3UDM.js","tBciHqunIWIZgnVOKe4dJ5bLL5rqJEi9OxQ39pOO5Q0="],["chunk-BTrKrhZ8.js","kX2TTQIQs1Ds2VlIB/cYs46RTP1uL7jBjCqMIdwcwSc="],["chunk-Bdd61Mu0.js","GiEnzfy6Gi/QaGtRAc/ofq9nq5K0Ny1RqDi3U6U7Q24="],["chunk-BfImlrG6.js","xJ8ATbOYLdEcCMtfUS3r8JMz/6q7nF/ASPEe7jhc0nI="],["chunk-CJ33SSwg.js","zhDH8v5UtICuLGqf2O3bjtZ37fUSRmTru7eJ2Aob4J0="],["chunk-CP4SIxo8.js","H53M85n/PjZkL6QL22OxM0cRgyiQaOdnjeAoPJ77+t8="],["chunk-Cib5wpj6.js","NohwET6Z9PeaqUWu6/smiyyudvj05YxS/xrP8urosFI="],["chunk-Cl7IjU9u.js","jQ9JtivYdK7VhrT/v5sV0a/E3Tu7IEvpb8uJLfuo0so="],["chunk-Coily98Y.js","0Yof9z1mkQPrKRtoWJVf2hEI9+kST/MabbXlVMnf7uU="],["chunk-DbgtCnjw.js","qMpSyWfznak7M0c5tkKJmsXz+5OzIXXfsht+mi9bdAQ="],["chunk-DlnwnYPG.js","/kSVcv9ol4DpXcrGlVMWNvcQLqlKNJ+EXs1wuMFZRVw="],["chunk-JNsdCNit.js","mic6rPJm1aecfjgcAGSNQIEnvty5torffVjIyY81jVY="],["chunk-Mba87I_d.js","vu36biUl9JB51D/mDxQXgOACRQdWrmDxjyLuA+PexD0="],["chunk-PpF_o7qG.js","27SpKcDgcgRix40SbZ28PpBZE4qMYqsAS8OuDJGcExQ="],["chunk-xFGCN1BB.js","cCrtmb6RFivsNmjtCIjDnKw+RVCr4JJCUi7arvnLkYU="],["favicon.ico","qE0yChWdPp3zqnnoPIkgsyp9GGrkEv7rGix8UdOp+1o="],["icon-180.png","Nhy3wwcYBgoIjkxlW7hDTAx5qe6c7CoYawjsBhuhGDI="],["icon-192.png","socLkK2DQMB8VWIylTUxt3sKk7hcvOiFJLCKsM3xBEo="],["icon-512.png","zOApcTuF6SIrsL0/Iz+LKcwBDD8Jsvdt1ftphIhZfIw="],["index.html","G6ExnvDLq6HAlxI70KO7ubyoeUeJtJmdoxQQBNgeLpQ="],["main-NTMNYUVZ.js","Bpx7ZjFPxjqEgNk1hGgU1Bc8dY1P4G4nybSeotvVkzc="],["manifest.webmanifest","WokcadGwT0DdHHgMP6+R9eCq4aWwdW8wK7oviK2piwI="],["styles-C767H643.css","WRSSZVpvj493bANbawGZ7dmDEfTlluRThnduHMyF1ec="]];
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
