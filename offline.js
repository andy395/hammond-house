// Opt-in presentation snapshots only. Resolve all paths relative to this Pages project.
const files={"exterior-826e41ad77.js":"826e41ad778d0d1398d3fa0926b5208548ba1396343f5d27aae2e75446bb3ec8","grounds-8473353f7c.js":"8473353f7cccb0c749b95a9bbf58e77b8210d20064df3551ec5342ce66601c7a","house-0.webp":"97ec7ff78520194e704db9f94e05c6276757e8658aa5b0313e3f4bb96f0f5f1b","house-1.webp":"ae5296ad7f84823d82603fbf06a4642a67f3c044163cc49a440be34a203d1219","house-2.webp":"c444375454c0a9e3bf8f03e8670900023deadebf659c565f15f1683fad0a9d66","house-3.webp":"2ed28780f22df548dc8de01e2f3d0ffbc38eb9e459be9b2c8dde83e5fe1f96d9","index.html":"c55b6da591d4edc81e76d1ff9ed5faca418f84ed317412032f62c4693c1501ae","inside-2a78d33d42.js":"2a78d33d426f37a44e33f90e5089e7ae2c64b3434d71adac9b304e9e6a8118da","inside.html":"0afa3b0edecef08913c5af0136151b12305a2086f65bab4e627307b207c69cfe","stage-0.webp":"f38605a0a68041f08636ed321fda6aaad564d3fae4a8f54dcaafa9e52119ce88","stage-1.webp":"59ea163fd82a6ba2c6838dd457a60d7bb50fc9f86b917e3bdedb78361c2ce32d","stage-2.webp":"59436cc4be44b110e039d22e84a5b736ebd0b9f4db58951b7c49039c25e9f6dc","stage-3.webp":"363cbb100c57d965f60a96ff1e1d1a7094bd2da8a23f6ac6945c03feb66a6932","stage-4.webp":"dcf24322b8826a35e192b4ab778c0b7faf07937f42d4a7f27cae4d2d409a08bf","stage-5.webp":"bfc7f3fb2bb4b5704a948e0c4afb2105840408d0fd3203cede4f087baec945bf","stills.html":"9e540c9756db71b4ee5a2274090ae92950614fa019b7be8f634e141695628dee","structure-3f3e8baf12.js":"3f3e8baf128fc2a54811bf4d695da4eb82cc11ff9677a7172d818625df252ad8"};
const scope=self.registration.scope,prefix='hh-visual-'+new URL(scope).pathname+'-',key=prefix+'a5b90c238cedaf39';
const url=name=>new URL(name,scope).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(key);
 try{
 // Download and verify everything before replacing the previous working copy.
 const entries=Object.entries(files);
 for(let i=0;i<entries.length;i+=4){
  const batch=await Promise.allSettled(entries.slice(i,i+4).map(async([file,digest])=>{
   const path=url(file);
   const res=await fetch(path+'?snapshot=a5b90c238cedaf39',{credentials:'omit',cache:'no-store',redirect:'error'});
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
