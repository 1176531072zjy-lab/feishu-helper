import {confirmClaim} from "./claim.js";
import {users,normalize} from "./core.js";

// The native dialog can be cancelled. Only check a submitted claim on explicit request.
export function setupFollowUp({context,open,log,notify}){
  const $=id=>document.getElementById(id);
  let target, issue, checking=false, session=0;
  const note=text=>{$("claimNote").hidden=!text;$("claimNote").textContent=text};
  function showIssue(value){
    issue=value;
    $("resolve").hidden=!issue;
    if(issue)note(issue.reason+" · 仅核对，不会再次提交");
  }
  function reset(){
    session++;checking=false;target=null;note("");showIssue(null);
    $("follow").hidden=true;$("confirmNative").disabled=false;$("resolution").close();
    try{showIssue(JSON.parse(context().storage?.getItem("pending")||"null"))}catch{}
  }
  function offer(row){
    if(issue||checking)return;
    target=row;
    $("follow").hidden=false;
    $("target").textContent=row.g+" · "+(row.n||"—")+" 张";
  }
  $("dismissNative").onclick=()=>{$("follow").hidden=true;target=null};
  $("confirmNative").onclick=async()=>{
    if(!target||checking||issue)return;
    const c=context(), row=target, at=Date.now(), token=session;
    if(!c.user||!c.active||!c.storage){note("请启动监测并确认身份和本地存储。");return}
    const valid=()=>token===session && c.user===context().user && c.storage===context().storage;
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
      const reason=e?.message==="画师归属冲突"?"画师归属冲突":"领取结果待核对";
      showIssue({id:row.id,at,last,state,reason});
      try{c.storage.setItem("pending",JSON.stringify(issue))}catch{note(reason+" · 本地未保存，请现在核对")}
      notify("领取异常",reason,"conflict",row.id);
    }finally{if(valid()){checking=false;target=null}}
  };
  $("resolve").onclick=()=>{
    if(!issue)return;
    $("resolutionText").textContent=[issue.reason,new Date(issue.at).toLocaleString(),issue.last,issue.state].join(" · ");
    $("resolution").showModal();
  };
  $("resolutionLocate").onclick=()=>open(issue.id);
  $("later").onclick=()=>$("resolution").close();
  for(const name of ["yesClaim","noClaim"])$(name).onclick=()=>{
    if(!issue)return;
    try{context().storage.removeItem("pending")}catch{note("保存失败，请稍后处理");return}
    const reason=$("reason").value.trim();
    log("本人反馈 · "+(name==="yesClaim"?"已领取成功":"未领取成功"+(reason?" · "+reason:"")),issue.id);
    $("reason").value="";$("resolution").close();showIssue(null);note("");
  };
  return {reset,offer};
}
