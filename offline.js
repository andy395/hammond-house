// Opt-in presentation snapshots only. Resolve all paths relative to this Pages project.
const files={"exterior-fcb92f21fe.js":"fcb92f21fe3ae748949466eedd063113c96611a4ed32372ed2c3577987fc7b3a","grounds-8473353f7c.js":"8473353f7cccb0c749b95a9bbf58e77b8210d20064df3551ec5342ce66601c7a","house-0.webp":"0c14c7f5799a0f05d26d31a5087d7ea00bab687055774227842dfdf92a942d9b","house-1.webp":"65f2be16082d96f2f3f43ac069124b6bb597061a79228d780cfd9b4eeb7ce2e1","house-2.webp":"b606e76dd8d39354d9dc06ccf7a6f9d5f7ed210aa718ab3bc9be7118dd54066f","house-3.webp":"a6d4eba1c1b6ffcb5a83d497e178331a071ebf0422380b741fdc9423bd2cbb01","house-4.webp":"385b5d90d5be1832791b3894b4c16a1106608eef9f12b1c77360178df1ded9f8","house-5.webp":"aaba408a50b250716aa464d4c5250a3930db560e028ccb550499e35766fb0355","index.html":"6511db51d04dce8bd0213a3fc74e5f2e70639e24a7b36d89a5b6acf0e78a9491","inside-eba8ad874c.js":"eba8ad874c17d35d81e00585352a98e8c4417f89038d7eee99be5c91b71505ae","inside.html":"abd050d23b9846b2d95c6afbdcc147c0cd193c693a4c10b85602eb4d2219c5b2","rooms-46ebb110c2.js":"46ebb110c25f127340fde52391e706af6ffad5f77285f95dca485b69d2e82c9d","stage-0.webp":"f38605a0a68041f08636ed321fda6aaad564d3fae4a8f54dcaafa9e52119ce88","stage-1.webp":"59ea163fd82a6ba2c6838dd457a60d7bb50fc9f86b917e3bdedb78361c2ce32d","stage-2.webp":"59436cc4be44b110e039d22e84a5b736ebd0b9f4db58951b7c49039c25e9f6dc","stage-3.webp":"363cbb100c57d965f60a96ff1e1d1a7094bd2da8a23f6ac6945c03feb66a6932","stage-4.webp":"dcf24322b8826a35e192b4ab778c0b7faf07937f42d4a7f27cae4d2d409a08bf","stage-5.webp":"b835d366cd3a2c6760b381357b7eb562c41bd87cc6a0d1c9786cb3bce0fcb8d8","stills.html":"acc02cd825c8131858b77f31ddcba636a14c8f0f13632db5617aa3e122de3499","structure-cce2f1234f.js":"cce2f1234fa22422bb2d7618d052ea3e4e57ddd42d7c156c703104619ebfc427"};
const scope=self.registration.scope,prefix='hh-visual-'+new URL(scope).pathname+'-',key=prefix+'bf275fc71bb5ac1e';
const url=name=>new URL(name,scope).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(key);
 try{
 // Download and verify everything before replacing the previous working copy.
 const entries=Object.entries(files);
 for(let i=0;i<entries.length;i+=4){
  const batch=await Promise.allSettled(entries.slice(i,i+4).map(async([file,digest])=>{
   const path=url(file);
   const res=await fetch(path+'?snapshot=bf275fc71bb5ac1e',{credentials:'omit',cache:'no-store',redirect:'error'});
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
