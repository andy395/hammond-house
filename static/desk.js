const $=id=>document.getElementById(id);
const field=location.pathname.startsWith('/field/');
const prefix=field?'/field/':'/';
let key,pin,data,closed=false,busy=false,readId=0,changed=false;
const say=text=>$('status').textContent=text;
function end(){
 closed=true;data=null;
 document.querySelector('main').replaceChildren();
 document.querySelector('nav').remove();
 const h=document.createElement('h1'),p=document.createElement('p');
 h.textContent=field?'Preview closed':'Session ended';
 p.textContent=field?'Close this tab. Start a new preview from the owner desk.':'Reload this page to sign in again.';
 document.querySelector('main').append(h,p);
}
async function api(path,body){
 const res=await fetch(prefix+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 if(!res.ok)throw Object.assign(Error('Request failed'),{code:res.status});
 return res.json();
}
function fail(e){
 if(closed)return;
 if([401,403].includes(e.code))return end();
 if(e.code===409){
  say('The assignment or revision changed. Nothing was submitted. Review the current sheet.');
  refresh();return;
 }
 $('content').hidden=true;
 say('Unable to check access. Refresh when you are connected.');
}
async function perform(fn){
 if(busy||closed)return;
 busy=true;say('');
 try{await fn()}catch(e){fail(e)}finally{busy=false}
}
function button(label,click){
 const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=click;return b;
}
function text(tag,str){const n=document.createElement(tag);n.textContent=str;return n}
function pdf(k,r){return prefix+'sheet/'+k+'/'+r+'.pdf'}
function select(k,p){
 key=k;pin=p;
 const sheet=data.sheets[k];
 $('sheetid').textContent=sheet.label+' · Rev '+sheet.rev;
 $('title').textContent=sheet.title;
 $('selection').textContent=p+' · '+sheet.pins[p];
 $('pdf').href=pdf(k,sheet.rev);
 $('detail').style.display=k==='A'?'':'none';$('bracing').style.display=k==='B'?'':'none';
 const markers=$('pins');
 if(markers.dataset.layout!==k+sheet.rev){
  markers.dataset.layout=k+sheet.rev;markers.replaceChildren();
  for(const [id,title] of Object.entries(sheet.pins)){
   const b=button(id,()=>select(k,id));b.dataset.pin=id;b.title=title;
   b.setAttribute('aria-label',id+' · '+title);markers.append(b);
  }
 }
 for(const btn of markers.children)btn.setAttribute('aria-pressed',btn.dataset.pin===p);
 for(const btn of $('tabs').children)btn.setAttribute('aria-pressed',btn.dataset.key===k);
 const before=sheet.rev===sheet.first;
 if(field){
  $('revtitle').textContent='Rev '+sheet.rev+(data.received?' · Receipt recorded':' · Awaiting receipt');
  $('revnote').textContent=(before?'Four locations for review. ':sheet.change+' ')+'Receipt does not authorise work.';
  $('action').options[0].disabled=data.received;
  if(data.received&&!$('action').selectedIndex)$('action').selectedIndex=1;
 }else{
  $('revtitle').textContent=before?'Proposed change · Rev '+(sheet.rev+1):'Current issue · Rev '+sheet.rev;
  $('revnote').textContent=sheet.change+(before?' Open the proposed PDF before issuing.':' Earlier receipts stay with the previous revision.');
  $('other').href=pdf(k,before?sheet.rev+1:sheet.first);
  $('other').textContent=before?'Proposed PDF ↗':'Previous PDF ↗';
  $('issue').hidden=!before;
  $('scope').textContent='Open only Sheet '+k+' in a new tab for up to 30 minutes. A new preview replaces this browser’s previous one. No invitations are sent.';
  $('launch').elements.sheet.value=k;$('launch').elements.revision.value=sheet.rev;
 }
}
function render(next){
 const previous=data;
 data=next;
 const first=Object.keys(data.sheets)[0];
 if(!data.sheets[key]){key=first;pin=data.sheets[key].start}
 if(previous&&previous.sheets[key]?.rev!==data.sheets[key].rev){
  changed=true;
  say('Sheet '+key+' has changed. Check Rev '+data.sheets[key].rev+' before recording a new action.');
  $('action').selectedIndex=0;
 }
 if(!$('tabs').children.length)for(const [k,s] of Object.entries(data.sheets)){
  const tab=button('Sheet '+k,()=>{say('');select(k,s.start)});tab.dataset.key=k;$('tabs').append(tab);
 }
 if(!$('action').options.length)for(const a of data.actions)$('action').add(new Option(a,a));
 select(key,pin);
 if(!field){
  $('count').textContent=data.previews.length+' active';
  const sessions=$('sessions');sessions.replaceChildren();
  for(const item of data.previews){
   const card=document.createElement('div'),label=document.createElement('div');
   const when=new Date(item.created*1000).toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit',second:'2-digit'});
   label.append(text('strong','Sheet '+item.sheet+' · Rev '+data.sheets[item.sheet].rev),
    text('span',(item.received?'Received':'Awaiting receipt')+' · '+when));
   card.append(label,button('Withdraw',()=>perform(async()=>{
    await api('withdraw',{id:item.id});await refresh();say('Preview access withdrawn. Previously opened files may still be visible.');
   })));sessions.append(card);
  }
 }
 $('total').textContent=String(data.events.length);
 $('log').replaceChildren();
 if(!data.events.length)$('log').textContent='No activity yet.';
 for(const e of data.events){
  const row=document.createElement('div');
  const stamp=new Date(e.at*1000).toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
  const old=e.rev!==data.sheets[e.sheet].rev;
  const link=text('a','Sheet '+e.sheet+' · Rev '+e.rev+(old?' · Earlier issue':'')+' ↗');
  link.href=pdf(e.sheet,e.rev);link.target='_blank';link.rel='noopener';
  row.append(text('strong',e.pin+' · '+e.action),text('span',e.role+' · '+stamp),link);$('log').append(row);
 }
 $('content').hidden=false;
}
async function refresh(){
 if(closed)return;
 const id=++readId;
 try{
  const next=await api('state');
  if(id!==readId||closed)return;
  if(data&&data.session!==next.session)return end();
  if(next.field!==field)return end();
  if(JSON.stringify(data)!==JSON.stringify(next)||$('content').hidden)render(next);
 }catch(e){if(id===readId)fail(e)}
}
$('entry').onsubmit=e=>{
 e.preventDefault();
 const sheet=data.sheets[key],choice=$('action').value;
 const payload={sheet:key,revision:sheet.rev,session:data.session,pin,action:choice};
 perform(async()=>{
  if(changed&&!confirm('Confirm you reviewed Rev '+sheet.rev+' of Sheet '+key+' before recording this sample.'))return;
  changed=false;
  await api('record',payload);await refresh();if(!closed)say('Recorded for '+payload.pin+' · Sheet '+payload.sheet+' · Rev '+payload.revision+'.');
 });
};
if(!field){
 $('launch').onsubmit=()=>{say('Opening a separate preview. Keep this owner tab private.');setTimeout(refresh,1000)};
 $('issue').onclick=()=>perform(async()=>{
  const s=data.sheets[key];
  if(!confirm('Issue sample Sheet '+key+' Rev '+(s.rev+1)+'? Active previews will use the new revision and need a fresh receipt.'))return;
  await api('issue',{sheet:key,revision:s.rev});await refresh();
 });
}
$('refresh').onclick=()=>{say('');refresh()};
$('out').onclick=()=>perform(async()=>{await api('signout',{});if(field)end();else location.replace('/')});
window.addEventListener('pageshow',refresh);
window.addEventListener('pagehide',()=>{$('content').hidden=true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
let activeUntil=Date.now()+10*60000;
for(const event of ['pointerdown','keydown'])document.addEventListener(event,()=>{activeUntil=Date.now()+10*60000});
setInterval(()=>{if(!closed&&!busy&&!document.hidden&&Date.now()<activeUntil)refresh()},5000);
