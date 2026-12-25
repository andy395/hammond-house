// Opt-in presentation snapshots only. Resolve all paths relative to this Pages project.
const files={"exterior-fad7447047.js":"fad7447047ec78dc754cea23f5cb037c764cb30dd9a6218b62817008a186af51","grounds-8473353f7c.js":"8473353f7cccb0c749b95a9bbf58e77b8210d20064df3551ec5342ce66601c7a","house-0.webp":"e81b660f0db2dbf211acf04eed16c70255dae62537136f38a2392ab901e03ace","house-1.webp":"6a2029544ca8488be620c0323a64deac48c8000a86f09b723471ed1197ea7da0","house-2.webp":"52c84e64171349be7a3adb05377e50eb8c203a206112bbdd7b089b1cedc3d2ae","house-3.webp":"cccbbf6251e55963a2460f2f7274199a882e2510205f8a23660b9ddaeb17f380","house-4.webp":"e3442e956c6ff5632a211224c93f96374b5914b796490acebdac72e8118ed43b","house-5.webp":"d5bceaafcba6bbfc91062fe9fab11d3804090efc1a6a2bef376d8c674f8061bd","index.html":"cdb28114d47a8b5d9b78c6ac2be68e798bae7a44f2d953e853ce6beaec9af49a","inside-b2ba1c8b36.js":"b2ba1c8b36d83658d1c51d37ac0e9906b0c96ba5c440560b4ccc3ff3404623ee","inside.html":"3566c30d2b90349ed8e9d17a4ebf64448014b22386243859a05239140dca0813","rooms-46ebb110c2.js":"46ebb110c25f127340fde52391e706af6ffad5f77285f95dca485b69d2e82c9d","stage-0.webp":"f38605a0a68041f08636ed321fda6aaad564d3fae4a8f54dcaafa9e52119ce88","stage-1.webp":"59ea163fd82a6ba2c6838dd457a60d7bb50fc9f86b917e3bdedb78361c2ce32d","stage-2.webp":"59436cc4be44b110e039d22e84a5b736ebd0b9f4db58951b7c49039c25e9f6dc","stage-3.webp":"363cbb100c57d965f60a96ff1e1d1a7094bd2da8a23f6ac6945c03feb66a6932","stage-4.webp":"dcf24322b8826a35e192b4ab778c0b7faf07937f42d4a7f27cae4d2d409a08bf","stage-5.webp":"b835d366cd3a2c6760b381357b7eb562c41bd87cc6a0d1c9786cb3bce0fcb8d8","stills.html":"0b5e2a2205b972d510df1a8a19c4fe7776a6466a097ed623e6d2f222776d9054","structure-cce2f1234f.js":"cce2f1234fa22422bb2d7618d052ea3e4e57ddd42d7c156c703104619ebfc427","surfaces-72b41653b3.js":"72b41653b3101d1004e8da0fc334f0aedba5b99f513c0ba8f14cfcd1ef96c32f"};
const scope=self.registration.scope,prefix='hh-visual-'+new URL(scope).pathname+'-',key=prefix+'a123230e0fe87574';
const url=name=>new URL(name,scope).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(key);
 try{
 // Download and verify everything before replacing the previous working copy.
 const entries=Object.entries(files);
 for(let i=0;i<entries.length;i+=4){
  const batch=await Promise.allSettled(entries.slice(i,i+4).map(async([file,digest])=>{
   const path=url(file);
   const res=await fetch(path+'?snapshot=a123230e0fe87574',{credentials:'omit',cache:'no-store',redirect:'error'});
   if(!res.ok)throw Error('Missing '+file);
   const bytes=await res.clone().arrayBuffer();
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
   if(hash!==digest)throw Error('Release still updating '+file);
   await cache.put(path,res);
  }));
  if(batch.some(x=>x.status==='rejected'))throw Error('Incomplete public snapshot');
 }
 await cache.put(url('saved-at'),new Response(new Date().toISOString()));
 }catch(error){await caches.delete(key);throw error}
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==key)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||req.headers.has('Range'))return;
 const u=new URL(req.url);u.hash='';u.search='';
 if(!u.href.startsWith(scope))return;
 const file=u.href.slice(scope.length)||'index.html';
 if(!Object.hasOwn(files,file))return;
 event.respondWith((async()=>{
  const cached=async()=>caches.match(url(file),{cacheName:key});
  if(file.endsWith('.js')){const hit=await cached();if(hit)return hit}
  try{
   const response=await fetch(req);
   return response.status>=500?(await cached()||response):response;
  }catch(e){
   const hit=await cached();if(hit)return hit;throw e;
  }
 })());
});
self.addEventListener('message',event=>{
 if(event.data!=='status'||!event.ports[0])return;
 event.waitUntil((async()=>{
  const cache=await caches.open(key);
  const saved=await cache.match(url('saved-at')),all=await cache.keys();
  const found=new Set(all.map(r=>r.url));
  event.ports[0].postMessage(saved&&Object.keys(files).every(k=>found.has(url(k)))?await saved.text():'');
 })());
});
