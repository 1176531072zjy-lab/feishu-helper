import { prices } from "./money.js";
import { currentUser, withTimeout } from "./core.js";

const valid=(g,n)=>Object.hasOwn(prices,g)&&Number.isSafeInteger(n)&&n>0&&n<=9999999;
export function reconcile(rows,me,storage){
  const issues=[], adjusted=[];
  const data=rows.map(r=>{
    // Unknown ownership/status is a scan diagnostic, never a personal income issue.
    if(!me||r.s!=="已完成"||r.statusUnknown||r.artistUnknown||r.a?.length!==1||r.a[0].id!==me)return r;
    let fix;
    try{fix=JSON.parse(storage?.getItem("fix:"+r.id)||"null")}catch{}
    if(fix&&valid(fix.g,fix.n)){
      const changed=(Object.hasOwn(prices,r.g)&&r.g!==fix.g)||(r.n>0&&r.n!==fix.n);
      // Acknowledge the exact source values seen during correction, but report future changes.
      const alreadySeen=fix.sourceG===r.g&&fix.sourceN===r.n;
      if(changed&&!alreadySeen)issues.push({...r,editable:true,reason:"与本地修正不同",fix});
      adjusted.push(r.id);
      return {...r,g:fix.g,n:fix.n};
    }
    if(!valid(r.g,r.n))issues.push({...r,editable:true,reason:!Object.hasOwn(prices,r.g)?"等级读取失败":"张数读取失败"});
    return r;
  });
  return {data,issues,adjusted};
}

export async function contextMatches(sdk,user,scope,key){
  const [ctx,id]=await withTimeout(Promise.all([sdk.base.getSelection(),currentUser(sdk.bridge)]),6000);
  return !!user&&!!key&&user===id&&scope(id,ctx.baseId,ctx.tableId)===key;
}

export function reviewRows(root,list,open,apply){
  root.replaceChildren();
  const el=(tag,text="",cls="")=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
  const action=(title,fn,cls="")=>{const b=el("button",title,cls);b.type="button";b.onclick=fn;return b};
  if(!list.length){root.append(el("p","全部核对完成","empty"));return}
  for(const r of list){
    const row=el("div","","issue"), meta=el("div","","issue-meta");
    meta.append(el("b",r.ordinal?"第 "+r.ordinal+" 行":"订单 …"+r.id.slice(-6)),el("small",r.reason,"flag"));
    row.append(el("small","已完成 / 本人","issue-date"),meta);
    if(r.date)row.append(el("small",r.date,"issue-date"));
    const bar=el("div","","issue-display");row.append(bar);
    function show(){
      const g=r.fix?.g||r.g,n=r.fix?.n||r.n;
      const desc=el("span",(g||"—")+" · "+(n||"—")+" 张"+(valid(g,n)?"  ¥"+prices[g]*n:""));
      const actions=el("div","","issue-actions");
      actions.append(action("定位",()=>open(r)),action("编辑",edit));
      if(r.fix)actions.append(action("使用表格值",()=>apply(r,null)));
      bar.replaceChildren(desc,actions);bar.className="issue-display";
    }
    function edit(){
      const grid=el("div","","issue-edit"),g=el("select"),n=el("input"),amount=el("strong");
      g.add(new Option("请选择",""));for(const grade of Object.keys(prices))g.add(new Option(grade,grade));
      g.value=r.fix?.g||r.g||"";n.type="number";n.min="1";n.max="9999999";n.step="1";n.value=r.fix?.n||r.n||"";
      const field=(title,input)=>{const l=el("label",title,"entry");l.append(input);return l};
      const confirm=action("确认并计入",async()=>{if(!valid(g.value,+n.value))return;confirm.disabled=true;const ok=await apply(r,{g:g.value,n:+n.value,sourceG:r.g,sourceN:r.n,at:Date.now()});if(!ok)confirm.disabled=false},"primary");
      const update=()=>{const ok=valid(g.value,+n.value);amount.textContent=ok?"¥"+prices[g.value]*Number(n.value):"—";confirm.disabled=!ok};
      g.onchange=n.oninput=update;grid.append(field("等级",g),field("张数",n),amount);
      const actions=el("div","","issue-edit-actions");actions.append(action("取消",show,"secondary"),confirm);
      bar.className="";bar.replaceChildren(grid,actions);update();g.focus();
    }
    show();root.append(row);
  }
}
