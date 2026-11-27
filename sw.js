'use strict';
const CACHE='mieco-i1-v0.2',ASSETS=['./index.html','./store.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('mieco-i1-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{let u=new URL(e.request.url),scope=new URL(self.registration.scope);if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;if(e.request.mode==='navigate'){e.respondWith((async()=>{try{return await fetch(e.request)}catch{return await caches.match(new URL('index.html',scope).href)}})());return}if(ASSETS.some(a=>new URL(a,scope).href===u.href))e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));});
