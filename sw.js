'use strict';
const VERSION='mieco-i2-v0.2';
const CACHE=VERSION+'|'+self.registration.scope;
const assets={
  "anomaly.js?v=i2-02": "sha256-KCVK/MQGoL5Ed+wCBoT0/3cUK3CVqDxqkF1VN772CmM=",
  "index.html": "sha256-h2ltOGMi/MzI9i8PttCfQVmAHiI5KY+lAu1KNDRTIps=",
  "store.js?v=i2-02": "sha256-GVc6UyVNSBbNVKToRzwuCQuQPYv4fm6+7YeNHoex69c=",
  "smart.js?v=i2-02": "sha256-3jPgjroR3zMN6AQKIJVPnMJr5QuU+D/EogRJjuZEalw=",
  "interpreter.js?v=i2-02": "sha256-X5appee60XL4mcePk3YyROrPbAFA+7tdAv3C+nWWTKM=",
  "manifest.webmanifest": "sha256-FN2G9DknjTM6TdgSkkq+gyxoUDwR9m1Ew/1RPZzv1wk=",
  "icon-192.png": "sha256-KzFuzShh8ETNlFeidn/DOW3B/CHxmI+hzoWT/7IDyPI=",
  "icon-512.png": "sha256-29Fj5Us16rsE505gvc3vh7M3t0yrA7MMO0G46zJXpuk="
};
const scope=self.registration.scope;
const entries=Object.entries(assets).map(([path,integrity])=>{
  const document=path==='index.html';
  // La clave de caché es estable; el documento se obtiene directamente de la raíz del ámbito.
  const key=new URL(path,scope).href;
  const source=document ? scope : key;
  const request=new Request(source,{mode:'same-origin',redirect:'error',cache:'reload',integrity});
  return {key,request,integrity,document};
});

async function validResponse(entry,response) {
  if(!response || response.status!==200 || response.redirected || response.url!==entry.request.url) return false;
  const media=(response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
  const path=new URL(entry.key).pathname;
  const allowed=entry.document ? ['text/html'] : path.endsWith('.js') ?
    ['text/javascript','application/javascript','application/x-javascript'] : path.endsWith('.png') ?
    ['image/png'] : ['application/manifest+json','application/json','application/octet-stream'];
  if(!allowed.includes(media)) return false;
  const bytes=await response.clone().arrayBuffer();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return 'sha256-'+btoa(String.fromCharCode(...new Uint8Array(hash)))===entry.integrity;
}
async function download(entry) {
  const response=await fetch(entry.request);
  if(!await validResponse(entry,response)) throw Error('Recurso de la versión no válido.');
  return response;
}
async function install() {
  const responses=await Promise.all(entries.map(download));
  const cache=await caches.open(CACHE);
  await Promise.all(entries.map((entry,i)=>cache.put(entry.key,responses[i])));
}
async function cached(entry) {
  const cache=await caches.open(CACHE);
  const hit=await cache.match(entry.key);
  if(await validResponse(entry,hit)) return hit;
  const response=await download(entry);
  await cache.put(entry.key,response.clone());
  return response;
}
self.addEventListener('install',event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await Promise.all(['mieco-i2-v0.1','mieco-i2-v0.1.1'].map(previous=>caches.delete(previous+'|'+scope)));
  await self.clients.claim();
})()));
self.addEventListener('message',e=>{if(e.data==='mieco-version')e.ports[0]?.postMessage(VERSION)});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET') return;
  const url=new URL(request.url);
  const document=entries.find(entry=>entry.document);
  if(request.mode==='navigate' && (url.origin+url.pathname===scope || url.origin+url.pathname===document.key)) {
    event.respondWith(cached(document));return;
  }
  const asset=entries.find(entry=>entry.key===url.href);
  if(asset) event.respondWith(cached(asset));
});
