import {allRecords,users,textVal,withTimeout} from "./core.js";

// Never turn a display name or a local screenshot into an authenticated identity.
export function setupIdentity(get, retry){
  const el=id=>document.getElementById(id);
  let url, generation=0;
  el("identify").onclick=()=>el("identityDialog").showModal();
  el("identityClose").onclick=()=>el("identityDialog").close();
  el("identityRetry").onclick=()=>{el("identityDialog").close();retry()};
  el("identityDialog").onclose=()=>{
    generation++;
    if(url)URL.revokeObjectURL(url);
    el("reference").removeAttribute("src");
    el("referenceFile").value=el("alias").value=el("historyResult").textContent="";
  };
  el("referenceFile").onchange=()=>{
    if(url)URL.revokeObjectURL(url);
    const file=el("referenceFile").files[0];
    if(file && /^image\/(png|jpeg|webp)$/.test(file.type))el("reference").src=url=URL.createObjectURL(file);
  };
  el("matchHistory").onclick=async()=>{
    const {table,fields}=get(),name=el("alias").value.trim(),gen=++generation;
    const out=el("historyResult");
    if(!name||!table){out.textContent="请连接数据表并填写画师名称。";return}
    out.textContent="正在核对已完成记录…";
    try{
      const data=await withTimeout(allRecords(table),15000), matches=new Map();
      if(gen!==generation||get().table!==table)return;
      for(const r of data){
        if(textVal(r.fields[fields.s])!=="已完成")continue;
        try{
          const a=users(r.fields[fields.a]);
          if(a.length===1 && a[0].name===name)matches.set(a[0].id,(matches.get(a[0].id)||0)+1);
        }catch{}
      }
      out.textContent=matches.size ? [...matches].map(([id,n])=>"ID 尾号 "+id.slice(-6)+" · "+n+" 单").join(" / ") : "没有可确认的同名记录。";
    }catch{if(gen===generation)out.textContent="读取历史订单失败，请检查连接和权限。"}
  };
}
