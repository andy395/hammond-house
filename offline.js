// Opt-in presentation snapshots only. Resolve all paths relative to this Pages project.
const files={"exterior-c3604ab7e7.js":"c3604ab7e7505b156f415970467d645372139c74d5e21857294e207d46638d23","grounds-8473353f7c.js":"8473353f7cccb0c749b95a9bbf58e77b8210d20064df3551ec5342ce66601c7a","house-0.webp":"c2b6cf8d6edb828734a0ec1062c4dca89fc8bd2d3e295c9db9408b5590cc6651","house-1.webp":"ced32768b52bcffbcadb30ff68ab49254845296898414bb5df7bcf0135917887","house-2.webp":"02a88eb4248645b258c739df12e3dd2a957d67a3e7f9949830d8a0a7d6773136","house-3.webp":"a0774d66333f71ecd37cfa2c5c9399d974d118a973077a3717ea3b0d974cf82c","house-4.webp":"32cab613c70f90fa67ae7348bac2ca52017cdc2427a58ef5aea087b5361cf272","house-5.webp":"d5897beccd0833aaae12e780b01f0d74d4851d4b5c0ffa51b64b763b6c086827","index.html":"a6553fd5e55a075cefdebf580228bfe658ff2d05e11620aa9acfc2539de21f90","inside-101472806e.js":"101472806e235ec311a087f2855c649217d246ddde1d096a81a87b6256c1d734","inside.html":"347076343d9e8c6e6c1a535cadab7127073731d35670dc0f0cfe964999d78e25","rooms-46ebb110c2.js":"46ebb110c25f127340fde52391e706af6ffad5f77285f95dca485b69d2e82c9d","stage-0.webp":"f38605a0a68041f08636ed321fda6aaad564d3fae4a8f54dcaafa9e52119ce88","stage-1.webp":"59ea163fd82a6ba2c6838dd457a60d7bb50fc9f86b917e3bdedb78361c2ce32d","stage-2.webp":"59436cc4be44b110e039d22e84a5b736ebd0b9f4db58951b7c49039c25e9f6dc","stage-3.webp":"363cbb100c57d965f60a96ff1e1d1a7094bd2da8a23f6ac6945c03feb66a6932","stage-4.webp":"dcf24322b8826a35e192b4ab778c0b7faf07937f42d4a7f27cae4d2d409a08bf","stage-5.webp":"b835d366cd3a2c6760b381357b7eb562c41bd87cc6a0d1c9786cb3bce0fcb8d8","stills.html":"10591a65066041841811c3fab75532eae9a5499c125834d1f3d00f4a4ceac400","structure-cce2f1234f.js":"cce2f1234fa22422bb2d7618d052ea3e4e57ddd42d7c156c703104619ebfc427"};
const scope=self.registration.scope,prefix='hh-visual-'+new URL(scope).pathname+'-',key=prefix+'fdaecdccee9a1aec';
const url=name=>new URL(name,scope).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(key);
 try{
 // Download and verify everything before replacing the previous working copy.
 const entries=Object.entries(files);
 for(let i=0;i<entries.length;i+=4){
  const batch=await Promise.allSettled(entries.slice(i,i+4).map(async([file,digest])=>{
   const path=url(file);
   const res=await fetch(path+'?snapshot=fdaecdccee9a1aec',{credentials:'omit',cache:'no-store',redirect:'error'});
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
