const statusText=document.querySelector('#status'),sign=document.querySelector('#sign');
window.addEventListener('load',()=>{
 if(!window.google?.accounts?.id){statusText.textContent='Google sign-in could not load. Refresh to try again.';return}
 google.accounts.id.initialize({client_id:sign.dataset.client,nonce:sign.dataset.challenge,auto_select:false,callback:async({credential})=>{
  statusText.textContent='Checking access…';
  try{
   const r=await fetch('/signin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential})});
   if(r.ok)return location.replace('/');
   statusText.textContent=r.status===403?'Access unavailable for this account or sign-in expired. Refresh to try again.':'Could not check your account. Refresh to retry.';
  }catch{statusText.textContent='Connection interrupted. Refresh to retry.'}
 }});
 google.accounts.id.renderButton(sign,{type:'standard',theme:'outline',size:'large',text:'signin_with',width:Math.min(300,sign.clientWidth)});
 statusText.textContent='';
});
