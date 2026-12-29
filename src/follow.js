import {confirmClaim} from "./claim.js";
import {users,normalize} from "./core.js";

export function setupFollowUp({context,open,log,notify,onChange=()=>{},resolveAuto=()=>{},describe=()=>""}){
  const $=id=>document.getElementById(id);
  let target, issue, checking=false, session=0, draft={};
  const note=text=>{$("claimNote").hidden=!text;$("claimNote").textContent=text};
  function showIssue(value){
    issue=value;
    $("resolve").hidden=!issue;
    $("claimIssueDetail").textContent=issue?[issue.g,issue.n?issue.n+" 张":"",issue.reason].filter(Boolean).join(" · "):"";
    onChange();
  }
  function reset(){
    session++;checking=false;target=null;draft={};note("");
    $("follow").hidden=true;$("confirmNative").disabled=false;$("resolution").close();
    let stored=null;try{stored=JSON.parse(context().storage?.getItem("pending")||"null")}catch{}
    showIssue(stored);
  }
  function offer(row){
    if(issue||checking)return;
    target=row;$("follow").hidden=false;$("target").textContent=row.g+" · "+(row.n||"—")+" 张";
  }
  $("dismissNative").onclick=()=>{$("follow").hidden=true;target=null};
  $("confirmNative").onclick=async()=>{
    if(!target||checking||issue)return;
    const c=context(),row=target, at=Date.now(),token=session;
    if(!c.user||!c.active||!c.storage){note("请启动监测并确认身份和本地存储。");return}
    const valid=()=>token===session&&c.user===context().user&&c.storage===context().storage;
    checking=true;$("follow").hidden=true;
    let last="未读取",state="未读取";
    note("正在核对飞书结果…");
    try{
      await confirmClaim(async()=>{
        if(!valid()||!await c.verify())throw Error();
        const [owner,status]=await Promise.all([c.table.getCellValue(c.fields.a,row.id),c.table.getCellString(c.fields.s,row.id)]);
        if(!valid())throw Error();
        const people=users(owner);
        last=!people.length?"空":people.length===1&&people[0].id===c.user?"本人":"其他或多人";
        state=normalize(status);
        return {owner,status};
      },c.user,()=>{if(valid())note("等待状态联动，仍在核对…")},{threshold:4000,interval:800});
      if(!valid())return;
      note("");notify("领取成功","已核实本人归属与状态","success",row.id);
    }catch(e){
      if(!valid())return;
      const reason=e?.message==="画师归属冲突"?"画师归属冲突":last==="本人"?"状态联动超时":"领取结果待核对";
      showIssue({id:row.id,g:row.g,n:row.n,at,last,state,reason});
      note("");
      try{c.storage.setItem("pending",JSON.stringify(issue))}catch{note(reason+" · 本地未保存，请现在核对")}
      notify("领取异常",reason,"conflict",row.id);
    }finally{if(valid()){checking=false;target=null;onChange()}}
  };
  const reasons=()=>Array.from(document.querySelectorAll?.('input[name="failureReason"]')||[]);
  const sync=()=>{const failed=$("noClaim").checked;$("failureReasons").hidden=!failed;$("reason").hidden=!failed||!reasons().some(x=>x.checked&&x.value==="其他原因");$("resolutionError").textContent=""};
  $("yesClaim").onchange=$("noClaim").onchange=sync;
  for(const r of reasons())r.onchange=sync;
  $("resolve").onclick=()=>{
    if(!issue)return;
    $("resolutionText").textContent=[issue.g,issue.n?issue.n+" 张":"",issue.reason,describe(issue.id)].filter(Boolean).join(" · ");
    $("yesClaim").checked=draft.result==="yes";$("noClaim").checked=draft.result==="no";
    for(const r of reasons())r.checked=r.value===draft.reason;
    $("reason").value=draft.text||"";sync();$("resolution").showModal();
  };
  $("resolutionLocate").onclick=()=>{if(issue)open(issue.id)};
  function remember(){draft={result:$("yesClaim").checked?"yes":$("noClaim").checked?"no":"",reason:reasons().find(x=>x.checked)?.value,text:$("reason").value}}
  $("later").onclick=$("resolutionClose").onclick=()=>{remember();$("resolution").close()};
  $("resolution").oncancel=remember;
  $("confirmResult").onclick=()=>{
    if(!issue)return;
    remember();const {result,reason,text}=draft;
    if(!result||result==="no"&&(!reason||reason==="其他原因"&&!text.trim())){$("resolutionError").textContent="请选择实际领取结果及失败原因。";return}
    try{if(issue.auto)resolveAuto(issue,result);context().storage.removeItem("pending")}catch{note("保存失败，请稍后处理");return}
    log("本人反馈 · "+(result==="yes"?"已领取成功":"未领取成功 · "+(reason==="其他原因"?text.trim():reason)),issue.id);
    draft={};$("resolution").close();showIssue(null);note("");
  };
  return {reset,offer,recordIssue:value=>{showIssue(value);try{context().storage?.setItem("pending",JSON.stringify(value))}catch{note("异常未保存，请现在核对")}},currentIssue:()=>issue,isPending:id=>issue?.id===id||checking&&target?.id===id,hasPending:()=>!!issue||checking};
}
