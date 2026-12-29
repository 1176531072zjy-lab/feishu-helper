// Non-blocking, keyboard-accessible confirmation. Never suspends monitoring.
export function ask(message){
  const $=id=>document.getElementById(id);
  const d=$("confirmDialog");
  if(d.open)return Promise.resolve(false);
  $("confirmMessage").textContent=message;
  return new Promise(resolve=>{
    let accepted=false;
    const finish=value=>{accepted=value;d.close()};
    $("confirmOK").onclick=()=>finish(true);
    $("confirmCancel").onclick=$("confirmClose").onclick=()=>finish(false);
    d.onclose=()=>resolve(accepted);
    d.showModal();
  });
}

// One top-centered message per document; show in the currently active modal if any.
let toastTimer;
export function message(text,error=false){
  clearTimeout(toastTimer);
  const old=document.getElementById("globalMessage");old?.remove();
  const el=document.createElement("div");el.id="globalMessage";el.className="global-message"+(error?" error":"");el.setAttribute("role",error?"alert":"status");
  const mark=document.createElement("span");mark.textContent=error?"!":"✓";mark.setAttribute("aria-hidden","true");const label=document.createElement("span");label.textContent=text;el.append(mark,label);
  const active=[...document.querySelectorAll("dialog[open]")].at(-1);(active||document.body).append(el);
  toastTimer=setTimeout(()=>el.remove(),2500);
}
// Handler returns empty string on success or an actionable error. Passwords never persist.
export function passwordPrompt({title,create=false,verify}){
  const $=id=>document.getElementById(id),d=$("passwordDialog"),p=$("password"),c=$("passwordConfirm"),form=$("passwordForm"),err=$("passwordError");
  if(d.open)return Promise.resolve(false);
  $("passwordTitle").textContent=title;p.value=c.value="";p.autocomplete=create?"new-password":"current-password";c.autocomplete="new-password";
  $("passwordConfirmEntry").hidden=!create;c.required=create;err.textContent="";
  return new Promise(resolve=>{
    let accepted=false,busy=false;
    const finish=()=>{if(!busy)d.close()};
    $("passwordCancel").onclick=$("passwordClose").onclick=finish;
    d.oncancel=e=>{if(busy)e.preventDefault()};
    d.onclose=()=>{p.value=c.value="";form.onsubmit=null;resolve(accepted)};
    form.onsubmit=async e=>{e.preventDefault();if(busy)return;
      if(p.value.length<8&&create){err.textContent="密码至少8位。";return}
      if(create&&p.value!==c.value){err.textContent="两次输入的密码不一致。";return}
      busy=true;$("passwordOK").disabled=true;
      try{const failure=await verify(p.value);if(failure){err.textContent=failure;return}accepted=true}
      catch{err.textContent="本地操作失败，请重试。"}
      finally{busy=false;$("passwordOK").disabled=false;if(accepted)d.close()}
    };
    d.showModal();p.focus();
  });
}
