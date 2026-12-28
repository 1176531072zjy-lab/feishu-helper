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
