import { prices } from "./money.js";
import { currentUser, withTimeout } from "./core.js";

const valid=(g,n)=>Object.hasOwn(prices,g)&&Number.isSafeInteger(n)&&n>0&&n<=9999999;
export function reconcile(rows,me,storage){
  const issues=[], adjusted=[];
  const data=rows.map(r=>{
    if(!me || (r.s!=="已完成" && !r.statusUnknown))return r;
    if(r.a?.length && !r.artistUnknown && !r.a.some(a=>a.id===me))return r;
    if(r.statusUnknown || r.artistUnknown || r.a?.length!==1 || r.a[0].id!==me){
      issues.push({...r,reason:r.statusUnknown?"状态待核对":"归属待核对"});
      return r;
    }
    let fix;
    try{fix=JSON.parse(storage?.getItem("fix:"+r.id)||"null")}catch{}
    if(fix && valid(fix.g,fix.n)){
      const changed=(Object.hasOwn(prices,r.g)&&r.g!==fix.g)||(r.n>0&&r.n!==fix.n);
      if(changed)issues.push({...r,editable:true,reason:"与本地修正不同",fix});
      adjusted.push(r.id);
      return {...r,g:fix.g,n:fix.n};
    }
    if(!valid(r.g,r.n))issues.push({...r,editable:true,reason:"计价待核对"});
    return r;
  });
  return {data,issues,adjusted};
}

export async function contextMatches(sdk,user,scope,key){
  const [ctx,id]=await withTimeout(Promise.all([sdk.base.getSelection(),currentUser(sdk.bridge)]),6000);
  return !!user && !!key && user===id && scope(id,ctx.baseId,ctx.tableId)===key;
}

export function reviewRows(root, list, open, apply){
  root.replaceChildren();
  const el=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
  const action=(icon,title,fn)=>{
    const b=el("button",icon);b.title=title;b.setAttribute("aria-label",title);b.onclick=fn;return b;
  };
  list.forEach(r=>{
    const row=el("div","");row.className="issue";
    const tag=el("small",r.reason);tag.className="flag";
    row.append(el("b",r.ordinal?"第"+r.ordinal+"行":"订单 …"+r.id.slice(-6)),tag);
    if(r.date)row.append(el("small"," "+r.date));
    const bar=el("div","");bar.className="issueBar";row.append(bar);
    function show(){
      const text=valid(r.g,r.n)?r.g+" · "+r.n+" 张 · ¥"+prices[r.g]*r.n:(r.g||"—")+" · "+(r.n||"—")+" 张";
      bar.replaceChildren(el("span",text),action("◎","定位订单",()=>open(r)));
      if(r.editable)bar.append(action("✎","本地编辑",edit));
      if(r.fix)bar.append(action("↶","改用表格数据",()=>apply(r,null)));
    }
    function edit(){
      const g=el("select",""),n=el("input",""),amount=el("span","");
      g.setAttribute("aria-label","等级");n.setAttribute("aria-label","张数");
      g.add(new Option("等级",""));
      for(const grade of Object.keys(prices))g.add(new Option(grade,grade));
      g.value=r.fix?.g||r.g||"";n.type="number";n.min="1";n.value=r.fix?.n||r.n||"";
      const update=()=>amount.textContent=valid(g.value,+n.value)?"¥"+prices[g.value]*Number(n.value):"—";
      g.onchange=n.oninput=update;update();
      bar.replaceChildren(g,n,amount,action("✓","确认本地修正",()=>{
        if(valid(g.value,+n.value))apply(r,{g:g.value,n:+n.value,at:Date.now()});
      }),action("×","取消",show));
    }
    show();root.append(row);
  });
}
