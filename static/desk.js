const $=id=>document.getElementById(id);
const field=location.pathname.startsWith('/field/');
const guest=document.body.dataset.guest==='yes';
const prefix=field?'/field/':'/';
let pairedId;
let key,pin,data,closed=false,busy=false,readId=0,changed=false;
const say=text=>$('status').textContent=text;
function end(){
 if(closed)return;
 if(field&&data)for(const item of stored())try{localStorage.removeItem(item.id)}catch{}
 closed=true;data=null;
 document.querySelector('main').replaceChildren();
 document.querySelector('nav').remove();
 const h=document.createElement('h1'),p=document.createElement('p');
 h.textContent=field&&!guest?'Preview closed':'Session ended';
 p.textContent=guest?'This test is closed. You can create a new test from the owner desk.':field?'Close this tab. Start a new preview from the owner desk.':'Reload this page to sign in again.';
 document.querySelector('main').append(h,p);
}
async function api(path,body,token){
 const res=await fetch(prefix+path,body?{method:'POST',headers:{'Content-Type':'application/json',...(token?{'X-Check-Id':token}:{})},body:JSON.stringify(body)}:{cache:'no-store'});
 if(!res.ok)throw Object.assign(Error('Request failed'),{code:res.status});
 return res.json();
}
// Only fictional pin choices are retained. No drawing, credential or email is stored.
const queuePrefix='hh.sample.pending.v1.';
let disconnected=false,syncing=false;
function stored(){
 try{
  const rows=[];
  for(const id of Object.keys(localStorage).filter(id=>id.startsWith(queuePrefix))){
   const item=JSON.parse(localStorage.getItem(id));
   if(!item||!(item.until>Date.now()/1000)){localStorage.removeItem(id);continue}
   if(item.payload.session===data.session)rows.push({...item,id});
  }
  return rows;
 }catch{return []}
}
function queueStatus(){
 if(!field||closed||!data)return;
 const rows=stored(),box=$('pending');box.replaceChildren();
 $('network').textContent=disconnected?'Offline · pending checks stay on this browser until access expires. Reconnect to verify.':
  rows.length?rows.length+' awaiting sync or review':'Connected · sample checks can be queued offline';
 for(const item of rows){
  const p=item.payload,old=data.sheets[p.sheet]?.rev!==p.revision;
  const row=text('p',p.pin+' · Rev '+p.revision+' · '+p.action+' — '+(old?'Earlier issue. Select the current pin and check the new PDF.':item.warning||'Pending connection'));
  row.append(button('Discard',()=>{if(confirm('Discard this pending sample check?')){localStorage.removeItem(item.id);queueStatus();updateEntry()}}));
  box.append(row);
 }
}
function queueCheck(payload,token){
 try{
  const id=queuePrefix+token;
  localStorage.setItem(id,JSON.stringify({payload,until:data.expires}));
  disconnected=true;queueStatus();updateEntry();
  say('Pending on this browser. Reopen this assignment online before it expires to sync.');
 }catch{say('Browser storage unavailable. Keep your original and retry online.')}
}
async function flush(){
 if(!field||!data||closed||syncing||disconnected)return;
 syncing=true;
 try{
  for(const item of stored()){
   const p=item.payload;
   if(item.warning||data.sheets[p.sheet]?.rev!==p.revision||!data.reasons.includes(p.action))continue;
   try{
    await api('record',p,item.id.slice(queuePrefix.length));localStorage.removeItem(item.id);
    say('Synced '+p.pin+' · Rev '+p.revision+'.');await refresh();
   }catch(e){
    if([401,403].includes(e.code))return end();
    if(![400,409,412,429].includes(e.code)){disconnected=true;break}
    item.warning='Check the current issue and existing checks before retrying.';
    localStorage.setItem(item.id,JSON.stringify(item));
   }
  }
 }finally{syncing=false;queueStatus();if(data&&!closed)updateEntry()}
}
if(field){
 addEventListener('online',refresh);
 addEventListener('offline',()=>{disconnected=true;queueStatus()});
 setInterval(()=>{if(data&&!closed&&Date.now()/1000>=data.expires)end()},1000);
}
if($('restoreFile'))$('restoreFile').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';
 if(!file||file.size>125000)return say('Choose a small Hammond sample recovery JSON file.');
 let checkpoint;
 try{checkpoint=JSON.parse(await file.text())}catch{return say('Unable to read this sample file.')}
 if(!data?.canRestore||!confirm('Restore the fictional drawings, checks and activity into this empty trial? Access and sign-ins stay separate.'))return;
 perform(async()=>{
  try{await api('restore',{session:data.session,checkpoint})}
  catch(e){if(e.code===400)return say('File rejected. Use an unmodified recovery file from this sample version.');throw e}
  await refresh();say('Restored sample history. Open the PDFs again before recording new checks.');
 });
};

function fail(e){
 if(closed)return;
 if([401,403].includes(e.code))return end();
 if(e.code===400||e.code===429){say('Check the entry. The trial also limits assignments and site checks.');return}
 if(e.code===412){say('Open the matching PDF in this session first.');refresh();return}
 if(e.code===409){
  say('The issue, check or assignment may have changed. Review the refreshed desk before trying again.');
  refresh();return;
 }
 if(field&&data&&!e.code){disconnected=true;queueStatus();return}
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
function updateEntry(){
 const choice=$('action').value,receipt=choice===data.actions[0],check=data.reasons.includes(choice);
 const sheet=data.sheets[key],done=field&&data.received;
 const queued=field&&check&&stored().some(({payload:p})=>p.pin===pin&&p.sheet===key&&p.revision===sheet.rev&&p.action===choice);
 const duplicate=check&&data.checks.some(c=>c.mine&&c.sheet===key&&c.rev===sheet.rev&&c.pin===pin&&c.reason===choice&&!c.reviewed);
 $('record').disabled=(receipt&&done)||((receipt||check)&&!sheet.opened)||duplicate||queued;
 $('record').textContent=check?'Raise site check':'Record sample';
 $('receiptHelp').textContent=receipt&&done?'Receipt recorded. Select another action if needed.':
  queued?'This check is pending on this browser.':duplicate?'You already have this check awaiting review here.':
  (receipt||check)&&!sheet.opened?'Open the current PDF above, then return here.':
  receipt?'Confirm only if you received this revision. Receipt does not authorise work.':
  check?'For '+pin+' · Sheet '+key+' · Rev '+sheet.rev+'. The owner can review this check.':'Activity log only. Choose a site check to request owner review.';
}
function view(angled){
 $('diagram').classList.toggle('angled',angled);
 $('angle').setAttribute('aria-pressed',angled);
 $('flat').setAttribute('aria-pressed',!angled);
 $('frame').setAttribute('transform',angled?'matrix(.84 .32 -.64 .43 108 1)':'translate(0 0)');
}
$('flat').onclick=()=>view(false);
$('angle').onclick=()=>view(true);
function drawChecks(){
 const pending=c=>!c.reviewed&&c.rev===data.sheets[c.sheet].rev;
 const active=data.checks.filter(pending);
 $('pendingCount').textContent=active.length+' awaiting review';
 const list=$('checkList');
 const order=[...data.checks].sort((a,b)=>Number(pending(b))-Number(pending(a)));
 const signature=JSON.stringify([order,Object.values(data.sheets).map(s=>[s.rev,s.opened])]);
 if(list.dataset.render===signature)return;
 list.dataset.render=signature;list.replaceChildren();
 for(const c of order){
  const sheet=data.sheets[c.sheet],old=c.rev!==sheet.rev;
  const item=document.createElement('article'),buttons=document.createElement('div');
  item.className='check'+(pending(c)?' pending':'');
  const when=t=>new Date(t*1000).toLocaleString('en-AU',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
  const label='Sheet '+c.sheet+' · Rev '+c.rev+' · '+c.pin;
  item.append(text('strong','#'+c.id+' · '+c.reason),text('span',label+(old?' · Earlier issue':'')),
   text('span',c.role+' · '+when(c.raised)),text('span',c.reviewed?'Reviewed by owner · '+when(c.reviewed):old?'Unreviewed on earlier issue':'Awaiting owner review'));
  const link=text('a','Open Rev '+c.rev+' PDF ↗');
  link.href=pdf(c.sheet,c.rev);link.target='_blank';link.rel='noopener';
  buttons.append(link);
  if(!old)buttons.append(button('Locate '+c.pin,()=>{
   select(c.sheet,c.pin);
   const marker=document.querySelector('#pins [aria-pressed=true]');
   marker.focus({preventScroll:true});marker.scrollIntoView({block:'center'});
  }));
  if(!field&&pending(c)){
   const review=button('Mark reviewed',()=>perform(async()=>{
    if(!confirm('Mark check #'+c.id+' reviewed for '+label+'? This does not authorise work.'))return;
    await api('review',{sheet:c.sheet,revision:c.rev,pin:c.pin,id:c.id,session:data.session});
    await refresh();if(!closed)say('Check #'+c.id+' marked reviewed for '+label+'.');
   }));
   review.disabled=!sheet.opened;
   if(review.disabled)item.append(text('span','Open this PDF before marking it reviewed.'));
   buttons.append(review);
  }
  item.append(buttons);list.append(item);
 }
}
$('action').onchange=updateEntry;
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
 for(const btn of markers.children){
  const id=btn.dataset.pin,waiting=data.checks.some(c=>c.sheet===k&&c.rev===sheet.rev&&c.pin===id&&!c.reviewed);
  btn.setAttribute('aria-pressed',id===p);
  btn.classList.toggle('waiting',waiting);
  btn.setAttribute('aria-label',id+' · '+sheet.pins[id]+(waiting?' · awaiting review':''));
 }
 $('pinHint').textContent=p+' selected';
 drawChecks();
 for(const btn of $('tabs').children)btn.setAttribute('aria-pressed',btn.dataset.key===k);
 const before=sheet.rev===sheet.first;
 if(field){
  $('revtitle').textContent='Rev '+sheet.rev+(data.received?' · Receipt recorded':' · Awaiting receipt');
  $('revnote').textContent=(before?'Four locations for review. ':sheet.change+' ')+'Receipt does not authorise work.';
  $('action').options[0].disabled=false;
 }else{
  $('revtitle').textContent=before?'Proposed change · Rev '+(sheet.rev+1):'Current issue · Rev '+sheet.rev;
  $('revnote').textContent=sheet.change+(before?' Open the proposed PDF before issuing.':' Earlier receipts stay with the previous revision.');
  $('other').href=pdf(k,before?sheet.rev+1:sheet.first);
  $('other').textContent=before?'Proposed PDF ↗':'Previous PDF ↗';
  $('issue').hidden=!before;
  $('issue').disabled=!sheet.proposalOpened;
  if(before&&sheet.proposalOpened)$('revnote').textContent=sheet.change+' Check the proposed drawing before you issue it.';
  $('scope').textContent='Open only Sheet '+k+' in a new tab for up to 30 minutes. A new preview replaces this browser’s previous one. No invitations are sent.';
  if($('grant'))$('grantNote').textContent='Only Sheet '+k+' Rev '+sheet.rev+' for up to 30 minutes. Use your own Gmail or Google Workspace address. No email is sent.';
  $('launch').elements.sheet.value=k;$('launch').elements.revision.value=sheet.rev;
 }
 updateEntry();
}
function render(next){
 const previous=data;
 data=next;
 $('restored').hidden=!data.restored;
 if(data.restored)$('restored').textContent='Includes imported sample history from '+new Date(data.restored*1000).toLocaleString('en-AU')+'.';
 if($('restoreFile'))$('restoreFile').disabled=!data.canRestore;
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
 if(!$('action').options.length){
  const options=$('action');
  options.add(new Option(data.actions[0],data.actions[0]));
  for(const [name,entries] of [['Site checks for review',data.reasons],['Activity log only',data.actions.slice(1).filter(a=>!data.reasons.includes(a))]]){
   const group=document.createElement('optgroup');group.label=name;
   for(const a of entries)group.append(new Option(a,a));
   options.append(group);
  }
 }
 select(key,pin);
 if(!field){
  $('count').textContent=data.previews.filter(x=>!x.pending).length+' active'+(data.previews.some(x=>x.pending)?' · '+data.previews.filter(x=>x.pending).length+' pending':'');
  const sessions=$('sessions');sessions.replaceChildren();
  if($('grant')){
   const test=data.previews.find(x=>x.email);
   $('grant').hidden=!!test;
   $('pairing').hidden=!test?.pending;
   if(!test?.pending||test.id!==pairedId){
    $('testcode').textContent='';pairedId=undefined;
   }
   $('testUrl').textContent=location.host+'/test';
   $('pairHint').textContent=pairedId?'The code works once. Keep it private.':'The code is shown once. Withdraw this test to create a new one.';
  }
  for(const item of data.previews){
   const card=document.createElement('div'),label=document.createElement('div');
   const when=new Date(item.expires*1000).toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
   label.append(text('strong','Sheet '+item.sheet+' · Rev '+data.sheets[item.sheet].rev),
    text('span',(item.pending?'Code expires':item.received?'Received · Ends':'Awaiting receipt · Ends')+' '+when));
   if(item.email)label.append(text('span',(item.pending?'Waiting for sign-in · ':'Signed in · ')+item.email));
   card.append(label,button('Withdraw',()=>perform(async()=>{
    await api('withdraw',{id:item.id});await refresh();say('Access withdrawn. Previously opened files may still be visible.');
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
  disconnected=false;
  if(JSON.stringify(data)!==JSON.stringify(next)||$('content').hidden)render(next);
  if(field){queueStatus();await flush()}
 }catch(e){if(id===readId)fail(e)}
}
$('entry').onsubmit=e=>{
 e.preventDefault();
 const sheet=data.sheets[key],choice=$('action').value;
 const payload={sheet:key,revision:sheet.rev,session:data.session,pin,action:choice};
 perform(async()=>{
  if(changed&&!confirm('Confirm you reviewed Rev '+sheet.rev+' of Sheet '+key+' before recording this sample.'))return;
  changed=false;
  const token=field&&data.reasons.includes(choice)?crypto.randomUUID():null;
  try{await api('record',payload,token)}catch(e){
   if(token&&!e.code&&!closed)return queueCheck(payload,token);
   throw e;
  }
  await refresh();if(!closed)say('Recorded for '+payload.pin+' · Sheet '+payload.sheet+' · Rev '+payload.revision+'.');
 });
};
if(!field){
 if($('grant'))$('grant').onsubmit=e=>{
  e.preventDefault();
  const email=$('address').value.trim(),revision=data.sheets[key].rev;
  if(!confirm('Test '+email+' with Sheet '+key+' Rev '+revision+'? Use only your own second account. No email will be sent.'))return;
  perform(async()=>{
   const result=await api('grant',{email,sheet:key,revision});
   if(closed)return;
   pairedId=result.id;
   $('testcode').textContent=result.code;
   $('address').value='';await refresh();say('Code created. Follow the steps under Test on another device.');
  });
 };
 $('launch').onsubmit=()=>{say('Opening a separate preview. Keep this owner tab private.');setTimeout(refresh,1000)};
 $('issue').onclick=()=>perform(async()=>{
  const s=data.sheets[key];
  const count=data.checks.filter(c=>c.sheet===key&&c.rev===s.rev&&!c.reviewed).length;
  if(!confirm((count?count+' open check(s) will remain on the earlier issue. ':'')+'Issue sample Sheet '+key+' Rev '+(s.rev+1)+'? Previews will need a new receipt. Any independent access to this sheet will end.'))return;
  await api('issue',{sheet:key,revision:s.rev});await refresh();
 });
}
$('refresh').onclick=()=>{say('');refresh()};
$('out').onclick=()=>perform(async()=>{await api('signout',{});if(field)end();else location.replace('/')});
window.addEventListener('pageshow',refresh);
window.addEventListener('focus',()=>{if(!busy)refresh()});
window.addEventListener('pagehide',()=>{$('content').hidden=true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
let activeUntil=Date.now()+10*60000;
for(const event of ['pointerdown','keydown'])document.addEventListener(event,()=>{activeUntil=Date.now()+10*60000});
setInterval(()=>{if(!closed&&!busy&&!document.hidden&&Date.now()<activeUntil)refresh()},5000);
