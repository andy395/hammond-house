const statusText=document.querySelector('#status'),sign=document.querySelector('#sign'),pair=document.querySelector('#pair');
window.addEventListener('load',()=>{
 if(!window.google?.accounts?.id){statusText.textContent='Google sign-in could not load. Refresh to try again.';return}
 const ready=()=>!pair||/^[0-9]{8}$/.test(pair.value);
 const sync=()=>{sign.hidden=!ready()};
 if(pair)pair.addEventListener('input',sync);
 const retry=message=>{
  statusText.textContent=message;
  sign.hidden=true;
  if(pair){pair.value='';pair.disabled=true}
  const again=document.createElement('button');
  again.type='button';again.textContent='Try again';again.onclick=()=>location.reload();
  statusText.append(document.createElement('br'),again);
 };
 google.accounts.id.initialize({client_id:sign.dataset.client,nonce:sign.dataset.challenge,auto_select:false,callback:async({credential})=>{
  if(!ready())return;
  statusText.textContent='Checking access…';
  const body=pair?{credential,code:pair.value}:{credential};
  if(pair)pair.value='';
  try{
   const r=await fetch('/signin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(r.ok)return location.replace(pair?'/field/':'/');
   retry(r.status===403?(pair?'Check the code and second Google account. If the code expired, create a new test from the owner desk.':'Access unavailable for this account or sign-in expired.'):'Could not check your account.');
  }catch{retry('Connection interrupted.')}
 }});
 google.accounts.id.renderButton(sign,{type:'standard',theme:'outline',size:'large',text:'signin_with',width:Math.min(300,sign.clientWidth)});
 sync();
 if(statusText.textContent==='Loading Google sign-in…')statusText.textContent='';
});
