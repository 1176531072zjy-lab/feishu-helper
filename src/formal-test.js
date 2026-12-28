// Explicitly selected records in the authorized work table. One local test budget
// per account/base/table for this candidate release; no silent daily reset.
export const FORMAL_TEST_LIMIT=2;
export const FORMAL_TEST_NAME="外包需求表";
const KEY="formal-controlled-test-v461";
export function readFormalAttempts(storage){
  if(!storage)throw Error("本地测试记录不可用");
  const raw=storage.getItem(KEY);
  if(raw===null)return [];
  const data=JSON.parse(raw);
  if(!Array.isArray(data)||data.length>FORMAL_TEST_LIMIT||data.some(x=>typeof x!=="string"||!x.trim())||new Set(data).size!==data.length)throw Error("正式测试额度记录异常");
  return data;
}
// Must be called under the existing per-scope navigator.locks lock.
export function reserveFormalAttempt(storage,id){
  const used=readFormalAttempts(storage);
  if(typeof id!=="string"||!id.trim()||used.includes(id)||used.length>=FORMAL_TEST_LIMIT)return false;
  const next=[...used,id];
  storage.setItem(KEY,JSON.stringify(next));
  return JSON.stringify(readFormalAttempts(storage))===JSON.stringify(next);
}
export function formalSelectionAllowed({name,scope,consent,recordId,active,visible,day}){
  return name===FORMAL_TEST_NAME&&!!scope&&!!consent&&consent.scope===scope&&consent.day===day&&active&&visible&&consent.ids instanceof Set&&consent.ids.has(recordId);
}
export function chooseFormalRows(candidates,remaining,tableName){
  const d=document.getElementById("formalTestDialog"),list=document.getElementById("formalTestRows"),ok=document.getElementById("formalTestOK"),note=document.getElementById("formalTestNote");
  if(d.open||!remaining||!candidates.length)return Promise.resolve([]);
  note.textContent="当前表："+tableName+"。请选择公司允许用于自动领取测试的订单，最多 "+remaining+" 单。请保持页面前台并观察；飞书非原子写入，仍可能与他人同时领取发生冲突。";
  list.replaceChildren();let selected=new Set();
  for(const r of candidates){
    const row=document.createElement("label"),box=document.createElement("input"),text=document.createElement("span");
    box.type="checkbox";box.value=r.id;
    text.textContent=r.g+" · "+r.n+" 张"+(r.ordinal?" · 组内第 "+r.ordinal+" 行":"")+" · 记录尾号 "+r.id.slice(-6);
    row.className="check";row.append(box,text);list.append(row);
    box.onchange=()=>{if(box.checked&&selected.size>=remaining){box.checked=false;return}if(box.checked)selected.add(r.id);else selected.delete(r.id);ok.disabled=!selected.size;};
  }
  ok.disabled=true;
  return new Promise(resolve=>{
    let result=[];
    ok.onclick=()=>{result=[...selected];d.close()};
    document.getElementById("formalTestCancel").onclick=document.getElementById("formalTestClose").onclick=()=>d.close();
    d.onclose=()=>resolve(result);d.showModal();
  });
}
