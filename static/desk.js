const $=id=>document.getElementById(id);
let key='A',pin='A1',data;
async function api(path,body){
 const r=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 if(r.status===401){location.replace('/');throw Error()}
 if(!r.ok)throw Error();
 return r.json()
}
function show(k,p){
 key=k;pin=p;
 const [title,number,,rev]=data.sheets[k];
 $('sheetid').textContent=number+' · '+rev;
 $('title').textContent=title;
 $('selection').textContent=pin+' · Sheet '+key;
 $('detail').style.display=k==='A'?'':'none';$('bracing').style.display=k==='B'?'':'none';
 for(const btn of document.querySelectorAll('[data-pin]'))btn.setAttribute('aria-pressed',btn.dataset.pin===pin);
 for(const btn of $('tabs').children)btn.setAttribute('aria-pressed',btn.dataset.key===key);
}
async function refresh(){
 data=await api('/state');
 $('content').hidden=false;
 $('preview').textContent=data.preview?'Return to owner':'Builder preview';
 $('role').textContent=data.preview?'Builder preview · Assigned sheet only':'Owner · Access trial';
 $('tabs').replaceChildren();
 for(const [k,parts] of Object.entries(data.sheets)){
  const tab=document.createElement('button');tab.textContent='Sheet '+k;tab.dataset.key=k;tab.onclick=()=>show(k,parts[2]);$('tabs').append(tab);
 }
 if(!$('action').options.length)for(const action of data.actions)$('action').add(new Option(action,action));
 $('log').replaceChildren();
 if(!data.events.length)$('log').textContent='No sample activity yet.';
 for(const e of data.events){
  const row=document.createElement('p');row.textContent=e.pin+' · '+e.action;
  const stamp=document.createElement('span');stamp.textContent='Sheet '+e.sheet+' · '+new Date(e.at*1000).toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
  row.append(stamp);$('log').append(row);
 }
 if(!data.sheets[key])show('A','A1');else show(key,pin)
}
const run=fn=>async e=>{
 e?.preventDefault();$('status').textContent='';
 try{await fn()}catch{$('status').textContent='Connection or access changed. Reload the page to check your session.'}
};
for(const btn of document.querySelectorAll('[data-pin]'))btn.onclick=()=>show(key,btn.dataset.pin);
$('entry').onsubmit=run(async()=>{await api('/record',{sheet:key,pin,action:$('action').value});await refresh();$('status').textContent='Sample recorded for '+pin+'.'});
$('refresh').onclick=run(refresh);
$('preview').onclick=run(async()=>{await api('/preview',{});await refresh()});
$('out').onclick=run(async()=>{await api('/signout',{});location.replace('/')});
window.addEventListener('pageshow',run(refresh));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)run(refresh)()});
