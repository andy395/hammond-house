// Opt-in presentation snapshots only. Resolve all paths relative to this Pages project.
const files={"exterior-1f4a41bf7c.js":"1f4a41bf7c44a1a1fd7ceff320c45c9e348d67b6406d65f9f6e66cfe5cb34e7b","grounds-8473353f7c.js":"8473353f7cccb0c749b95a9bbf58e77b8210d20064df3551ec5342ce66601c7a","house-0.webp":"97ec7ff78520194e704db9f94e05c6276757e8658aa5b0313e3f4bb96f0f5f1b","house-1.webp":"ae5296ad7f84823d82603fbf06a4642a67f3c044163cc49a440be34a203d1219","house-2.webp":"c444375454c0a9e3bf8f03e8670900023deadebf659c565f15f1683fad0a9d66","house-3.webp":"2ed28780f22df548dc8de01e2f3d0ffbc38eb9e459be9b2c8dde83e5fe1f96d9","index.html":"027b3b4ee426375789c33c5b5e1a166141f971d60d069f9e816ca6de72e8c51c","inside-565c881495.js":"565c8814953a59152aa262f07a839dbdf566fbe6f16f042f19aee72f54f5f6b9","inside.html":"e568af279b2f8af7dad329572aee5578db10c0ab70599037c704ae4a11a177a8","stage-0.webp":"3d42d033c7fd33c0d74bfa847e875c4de93058fd6aca2127a7ee748dc8c3d65a","stage-1.webp":"28a5c8b5424213b093c49bf6045272f922aa0de4e10520313749b86e45c67565","stage-2.webp":"19fae650bb26616b8e2671e3376967f02620e9abbf419951aa8a3466afa33ce3","stage-3.webp":"9bffa9177b832e29cfa80d2d395b4c5d18fce99a27592f7920d24ded7f6b1ed1","stage-4.webp":"7c77312d66676a5629ebf989c7175117a942aa0a0504769b40a31824a150f164","stage-5.webp":"0ee9157493902c7ca991ab6e996e2779bf1d544c523d90b56dc09f6a08435481","stills.html":"5ffcbeb0ddb0513dd1a0176c94724cafe1e50d1de30e58aea8fb5dd715869dca","structure-3f3e8baf12.js":"3f3e8baf128fc2a54811bf4d695da4eb82cc11ff9677a7172d818625df252ad8"};
const scope=self.registration.scope,prefix='hh-visual-'+new URL(scope).pathname+'-',key=prefix+'8464a1b6c73f3d00';
const url=name=>new URL(name,scope).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(key);
 try{
 // Download and verify everything before replacing the previous working copy.
 const entries=Object.entries(files);
 for(let i=0;i<entries.length;i+=4){
  const batch=await Promise.allSettled(entries.slice(i,i+4).map(async([file,digest])=>{
   const path=url(file);
   const res=await fetch(path+'?snapshot=8464a1b6c73f3d00',{credentials:'omit',cache:'no-store',redirect:'error'});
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
