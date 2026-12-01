const CACHE='nexo-mobile-shell-r23';
const ASSETS=['./icon-192.png','./icon-512.png','./card.png?v=23'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('nexo-mobile-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;
 if(e.request.mode==='navigate'||u.pathname.endsWith('/manifest.webmanifest')){
  e.respondWith(fetch(e.request,{cache:'no-store'}).catch(()=>new Response('NEXO necesita conexión para abrirse. Conéctate y vuelve a abrir el icono.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}})));return;
 }
 if(ASSETS.some(x=>new URL(x,self.registration.scope).href===u.href))e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});