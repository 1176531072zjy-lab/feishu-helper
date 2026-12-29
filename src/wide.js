// No SDK access or write permission is needed by this standalone window.
export const wideToken=()=>/^#settlement=([a-f0-9-]{36})$/.exec(location.hash)?.[1];
export function openWide({s,label,active,vault},fallback){
  let child;
  const token=crypto.randomUUID?.();
  if(!token)return fallback();
  const url=new URL(location.href);url.hash="settlement="+token;
  try{child=window.open(url.href,"_blank","popup,width=1120,height=820");}catch{}
  if(!child)return fallback();
  let sent=false;
  const snap=s?{count:s.count,qty:s.qty,amount:s.amount,groups:s.groups,loading:s.loading,complete:s.complete,stale:s.stale}:null;
  const listener=e=>{
    if(e.origin!==location.origin||e.source!==child||e.data?.token!==token||e.data?.kind!=="settlement-ready")return;
    if(sent)return;sent=true;clearTimeout(timer);window.removeEventListener("message",listener);
    child.postMessage({kind:"settlement-data",token,snapshot:{s:snap,label,active,vault}},location.origin);
  };
  window.addEventListener("message",listener);
  const timer=setTimeout(()=>{window.removeEventListener("message",listener);if(!sent){try{child.close()}catch{}fallback()}},5000);
}
export function receiveWide(open){
  const token=wideToken(),parent=window.opener;
  if(!token||!parent){document.body.textContent="请从接单助手重新打开结算窗口。";return}
  const listener=async e=>{
    if(e.origin!==location.origin||e.source!==parent||e.data?.token!==token||e.data?.kind!=="settlement-data")return;
    window.removeEventListener("message",listener);clearTimeout(timer);window.opener=null;
    try{await open(e.data.snapshot)}catch{document.body.textContent="结算窗口加载失败，请返回助手重试。"}
  };
  window.addEventListener("message",listener);
  const timer=setTimeout(()=>{window.removeEventListener("message",listener);document.body.textContent="未收到结算快照，请返回助手重新打开。"},10000);
  parent.postMessage({kind:"settlement-ready",token},location.origin);
}
