import { ask, message } from "./dialog.js";
import { detailAmount } from "./money.js";
import template from "./template.js";
import { strFromU8, strToU8, zipSync, unzipSync } from "fflate";
import { entry, company, personal, getProfiles, stageProfiles, bytes, unlockDialog } from "./local.js";
import { format, cents, upper, prices } from "./money.js";
import { chinaDay } from "./core.js";
import {parseInvoice,extractPDF} from "./invoice.js";
const $ = (id) => document.getElementById(id);
const date = (s) =>
  s ? s.replace(/(\d{4})-(\d{2})-(\d{2})/, "$1年$2月$3日") : "____年__月__日";
const blank = "__________";
export function makeDoc(v) {
  const gross = cents(v.gross),
    tax = v.vat === "" ? null : cents(v.vat);
  const files = unzipSync(bytes(template)),
    path = "word/document.xml";
  const dom = new DOMParser().parseFromString(
    strFromU8(files[path]),
    "application/xml",
  );
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const p = dom.getElementsByTagNameNS(ns, "p");
  if (p.length !== 58) throw Error("模板不匹配");
  function put(i, s, index = 0) {
    p[i].getElementsByTagNameNS(ns, "t")[index].textContent = s.replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,
      "",
    );
  }
  function replace(i, pattern, val) {
    if (val)
      put(
        i,
        p[i]
          .getElementsByTagNameNS(ns, "t")[0]
          .textContent.replace(pattern, () => val),
      );
  }
  replace(1, /_+/, v.serial);
  [
    v.buyer,
    v.taxId,
    v.name,
    v.identity,
    v.personalBank,
    v.mobile,
    date(v.start) + " 至 " + date(v.end),
    [v.authority,v.authorityCode?"（代码："+v.authorityCode+"）":""].filter(Boolean).join(""),
  ].forEach((value, i) => replace(i + 3, /【.*】|_+/, value));
  put(33, "￥" + format(gross));
  const rate = v.rate
    ? /^\d+(\.\d+)?$/.test(v.rate)
      ? v.rate + "%"
      : v.rate
    : blank + "%";
  put(
    34,
    "其中：不含税金额 ￥" +
      (tax === null ? blank : format(gross - tax)) +
      "　增值税额 ￥" +
      (tax === null ? blank : format(tax)) +
      "　征收率 / 税率 " +
      rate +
      "（以代开发票票面载明为准）",
  );
  put(39, "人民币（大写）" + upper(gross) + "　（小写）￥" + format(gross));
  put(
    41,
    "发票号码：" +
      (v.invoice || blank) +
      "　开票日期：" +
      date(v.issued) +
      "　价税合计：￥" +
      (v.ticket ? format(cents(v.ticket)) : blank) +
      "　税额：￥" +
      (tax === null ? blank : format(tax)),
  );
  if (v.category)
    put(41, "项目名称：" + v.category + "（以财务确认及发票票面为准）", 1);
  if (v.payment) replace(43, /_+/, format(cents(v.payment)));
  put(
    47,
    "1. 成果（设计成果 " +
      v.qty +
      " 件、源文件 " +
      (v.files || "____") +
      " 份）已于 " +
      date(v.delivered) +
      "交付并验收合格，验收人：" +
      (v.acceptor || blank) +
      "。",
  );
  replace(57, /_+/, v.copies);
  const tbl=dom.getElementsByTagNameNS(ns,"tbl")[1];
  const trs=Array.from(tbl.getElementsByTagNameNS(ns,"tr"));
  const model=trs[1].cloneNode(true), anchor=trs[4];
  for(let i=0;i<Math.max(3,v.groups.length);i++){
    const g=v.groups[i], tr=i<3?trs[i+1]:model.cloneNode(true);
    if(i>=3)tbl.insertBefore(tr,anchor);
    const cells=Array.from(tr.getElementsByTagNameNS(ns,"tc"));
    const values=[String(i+1),g?g.label:"设计服务（具体内容）：____________",g?"张":"项/张",g?String(g.qty):"____",g?"￥"+format(g.amount):"￥__________"];
    for(let j=0;j<cells.length;j++){
      const ts=cells[j].getElementsByTagNameNS(ns,"t");
      ts[0].textContent=values[j];for(let k=1;k<ts.length;k++)ts[k].textContent="";
    }
  }
  files[path] = strToU8(new XMLSerializer().serializeToString(dom));
  return zipSync(files);
}
export function setupBill(getSummary) {
  let names=[],step=0,generation=0,initial=null,editing=null,approvedDifference="",previewUrl="";
  const val=k=>$("b_"+k)?.value.trim()||"";
  const add=(parent,k,title,value="",type="text")=>{
    names.push(k);const mandatory=["buyer","taxId","name","identity","personalBank","mobile","category","invoice","issued","ticket","vat","rate"].includes(k);const el=entry(parent,"b_"+k,title+(mandatory?" *":""),type,value??"");if(mandatory)el.setAttribute("aria-required","true");return el;
  };
  function section(i) {
    const node=document.createElement("div");node.id="step"+i;$("billFields").append(node);return node.id;
  }
  function head(parent,s){const h=document.createElement("h3");h.textContent=s;$(parent).append(h)}
  function para(parent,s){const p=document.createElement("p");p.className="hint";p.textContent=s;$(parent).append(p);return p}
  function button(parent,title,fn){const b=document.createElement("button");b.type="button";b.textContent=title;b.onclick=fn;$(parent).append(b);return b}
  function select(parent,id,label,options,fn){
    const l=document.createElement("label");l.className="entry";l.textContent=label;
    const s=document.createElement("select");s.id=id;s.add(new Option("选择已解锁的历史资料",""));
    options.forEach((v,i)=>s.add(new Option(v.label,String(i))));s.onchange=()=>{if(s.value!=="")fn(options[Number(s.value)].value)};
    l.append(s);$(parent).append(l);
  }
  function addGroup(v={}){
    const d=document.createElement("div");d.className="group-summary-row";
    d.dataset.label=v.label||"";d.dataset.qty=String(v.qty??"");
    const render=()=>{
      const info=document.createElement("div");info.className="group-info";
      const title=document.createElement("b");title.textContent=d.dataset.label||"明细待补充";
      const detail=document.createElement("small");
      const amount=detailAmount(d.dataset.label,d.dataset.qty);
      detail.textContent=(d.dataset.qty||"—")+" 张"; const grade=document.createElement("span");grade.textContent=d.dataset.label.split("-").at(-1)||"—";const money=document.createElement("strong");money.textContent=amount?"¥"+amount:"—";
      info.append(title);
      const edit=document.createElement("button");edit.type="button";edit.textContent="编辑";edit.onclick=()=>openGroup(d);
      const del=document.createElement("button");del.type="button";del.textContent="删除";del.onclick=()=>{d.remove();totalsPreview();$("verified").checked=false};
      d.replaceChildren(info,grade,detail,money,edit,del);
    };
    d.renderGroup=render;render();$("groupRows").append(d);return d;
  }
  function openGroup(row=null){
    editing=row;
    $("groupTitle").textContent=row?"编辑结算明细":"新增结算明细";
    const parts=(row?.dataset.label||"").split("-");
    $("groupReporter").value=parts.length>=3&&!parts[0].includes("待补")?parts[0]:"";
    $("groupStore").value=parts.length>=3&&!parts.slice(1,-1).join("-").includes("待补")?parts.slice(1,-1).join("-"):"";
    $("groupGrade").replaceChildren(new Option("请选择",""),...Object.keys(prices).map(g=>new Option(g,g)));
    $("groupGrade").value=parts.at(-1)||"";
    $("groupQty").value=row?.dataset.qty||"";
    $("groupError").textContent="";updateGroup();$("groupDialog").showModal();
  }
  function updateGroup(){
    const result=detailAmount("x-y-"+$("groupGrade").value,$("groupQty").value);
    $("groupAmount").textContent=result?"¥"+result:"—";
  }
  $("groupGrade").onchange=$("groupQty").oninput=updateGroup;
  $("groupCancel").onclick=$("groupClose").onclick=()=>$("groupDialog").close();
  $("groupForm").onsubmit=e=>{
    e.preventDefault();
    const reporter=$("groupReporter").value.trim(),store=$("groupStore").value.trim(),grade=$("groupGrade").value,qty=$("groupQty").value;
    const label=[reporter,store,grade].join("-");
    if(!reporter||!store||!detailAmount(label,qty)){ $("groupError").textContent="请完整填写人员、店铺、等级与有效张数。";return; }
    const row=editing||addGroup();row.dataset.label=label;row.dataset.qty=qty;row.renderGroup();
    totalsPreview();$("verified").checked=false;$("groupDialog").close();
  };
  function readGroups(){
    const out=[];
    for(const row of $("groupRows").children){
      const label=row.dataset.label.trim(),q=row.dataset.qty.trim(),a=detailAmount(label,q);
      if(!label||label.includes("待补")||label.split("-").length<3||!/^[1-9]\d{0,6}$/.test(q))throw Error("请逐组核对提报人员、店铺、等级与张数。");
      const grade=label.split("-").at(-1).trim();
      const p=Object.hasOwn(prices, grade) ? prices[grade] : undefined;
      if(!p)throw Error("明细末尾请填写有效等级。");
      if(cents(a)!==Number(q)*p*100)throw Error("明细金额须与等级单价 × 张数一致。");
      out.push({label,qty:Number(q),amount:cents(a)});
    }
    if(!out.length)throw Error("请添加至少一条结算明细。");

    return out;
  }
  function totalsPreview(){
    try {const rows=readGroups(),qty=rows.reduce((n,x)=>n+x.qty,0),gross=rows.reduce((n,x)=>n+x.amount,0);$("groupTotal").textContent=rows.length+" 组 · "+qty+" 张 · ¥"+format(gross);}
    catch{$("groupTotal").textContent="明细待核对"}
  }
  function fixedFill(v,onlyEmpty=true){
    let filled=0,conflicts=0;
    for(const [k,value] of Object.entries(v)){
      const el=$("b_"+k);if(!el||value==null||value==="")continue;
      if(onlyEmpty&&val(k)){if(val(k)!==String(value))conflicts++;continue}
      el.value=value;el.removeAttribute("aria-invalid");filled++;
    }
    return {filled,conflicts};
  }
  function invoiceApply(text){
    const v=parseInvoice(text);const result=fixedFill(v,true);
    $("invoiceStatus").textContent=Object.keys(v).length?"已识别 "+Object.keys(v).length+" 项，填充 "+result.filled+" 项"+(result.conflicts?"；"+result.conflicts+" 项与已有值不同，请对照原票核对":"；未识别字段可自行填写")+"。":"未识别到可靠字段，请手动填写或粘贴可复制的发票文字。";
    $("verified").checked=false;
  }
  function drawPreview(){
    try{
      const v=values(),root=$("wordPreview");if(!root)return;
      root.replaceChildren();
      const h=document.createElement("h2");h.textContent="设计服务费结算单";root.append(h);
      const para=(label,value)=>{const p=document.createElement("p");p.textContent=label+"："+(value||"—");root.append(p)};
      para("服务期间",v.start+" 至 "+v.end);para("结算单编号",v.serial);para("委托方",v.buyer);para("服务方",v.name);
      const t=document.createElement("table");for(const row of [["服务内容","单位","数量","含税金额"],...v.groups.map(g=>[g.label,"张",g.qty,"¥"+format(g.amount)]),["合计","张",v.qty,"¥"+v.gross]]){const tr=t.insertRow();for(const x of row)tr.insertCell().textContent=x}root.append(t);
      for(const [k,label] of [["taxId","委托方税号"],["category","开票类目"],["invoice","发票号码"],["issued","开票日期"],["ticket","发票价税合计"],["vat","增值税额"],["rate","征收率"],["sellerTaxId","销售方税号"],["authority","代开税务机关"],["authorityCode","机关代码"],["identity","身份证号"],["personalBank","收款账户"],["mobile","联系电话"],["payment","实付金额"],["files","源文件份数"],["delivered","交付验收日期"],["acceptor","验收人"],["copies","份数"]])para(label,v[k]);
      para("签字与盖章","________________");
    }catch{}
  }
  function show(i){
    step=i;$("source").hidden=i!==0;for(let j=0;j<3;j++)$("step"+j).hidden=j!==i;
    $("steps").replaceChildren(...["结算明细","发票与资料","核对导出"].map((x,j)=>{const span=document.createElement("span");span.textContent=x;if(j===i)span.className="current";return span}));
    $("back").hidden=i===0;$("next").hidden=i===2;$("download").hidden=i!==2;$("verifyWrap").hidden=true;
    $("billMsg").textContent="";$("sheet").scrollTop=0;
    if(i===2)drawPreview();
  }
  function values(){
    const v=Object.fromEntries(names.map(k=>[k,val(k)])),groups=readGroups();
    const qty=groups.reduce((n,x)=>n+x.qty,0),amount=groups.reduce((n,x)=>n+x.amount,0);
    if(!Number.isSafeInteger(amount)||amount>9999999999)throw Error("结算总额超出范围。");
    return {...v,groups,qty:String(qty),gross:format(amount)};
  }
  const openBill=()=>{
    const {s,label,active}=getSummary(),now=chinaDay().slice(0,7),month=now.split("-").map(Number),last=new Date(Date.UTC(month[0],month[1],0)).toISOString().slice(0,10);
    generation++;approvedDifference="";initial=active&&s?.count&&!s.stale?s:null;names=[];$("billFields").replaceChildren();$("verified").checked=false;
    $("source").textContent=initial?(s.loading?"补读中，当前为快照。":s.complete?"":"部分核实，请先核对遗漏。")+label+" · 本人已完成 "+s.count+" 单，共 "+s.qty+" 张，含税 ¥"+format(s.amount):"未完整读取或监测已停止。请开启监测，或手动录入财务核对后的明细。";
    const p0=section(0),p1=section(1),p2=section(2);
    head(p0,"服务期间");add(p0,"start","开始日期",now+"-01","date");add(p0,"end","结束日期",last,"date");
    head(p0,"结算明细");para(p0,"按提报人员-店铺-等级汇总。同组无需逐单输入；缺失项请按实际资料补齐。");
    const group=document.createElement("div");group.id="groupRows";$(p0).append(group);
    const total=para(p0,"");total.id="groupTotal";
    if(initial?.groups?.length)initial.groups.forEach(addGroup);
    button(p0,"＋ 添加明细",()=>openGroup());totalsPreview();
    add(p0,"serial","结算单编号（如有）");
    const columns=document.createElement("div");columns.className="invoice-columns";const left=document.createElement("section");left.id="invoiceColumn";const right=document.createElement("section");right.id="invoiceFields";columns.append(left,right);$(p1).append(columns);
    head(left.id,"导入本月发票");
    para(left.id,"PDF文字在浏览器本地识别，原文件及发票内容不保存、不上传。图片与无文字扫描页按需加载本地 OCR，识别后请核对。");
    const file=document.createElement("input");file.type="file";file.accept=".pdf,application/pdf,.txt,text/plain,image/png,image/jpeg,image/webp";file.id="invoiceFile";file.setAttribute("aria-label","导入本月发票或截图");left.append(file);
    const raw=document.createElement("textarea");raw.id="invoiceText";raw.placeholder="也可粘贴发票文字";raw.setAttribute("aria-label","发票文字");left.append(raw);
    button(left.id,"识别并填入",()=>invoiceApply(raw.value));
    const st=para(left.id,"识别结果仅供核对。");st.id="invoiceStatus";
    const previewBox=document.createElement("div");previewBox.className="invoice-file-preview";left.insertBefore(previewBox,raw);
    file.onchange=async()=>{
      const f=file.files[0],gen=generation;if(!f)return;
      if(previewUrl)URL.revokeObjectURL(previewUrl);previewBox.replaceChildren();
      if(f.size<=15*1024*1024&&(/image\/(png|jpeg|webp)/.test(f.type)||/\.pdf$/i.test(f.name))){previewUrl=URL.createObjectURL(f);const el=document.createElement(f.type.startsWith("image/")?"img":"iframe");el.src=previewUrl;el.title="发票原件预览";if(!f.type.startsWith("image/"))el.setAttribute("sandbox","");previewBox.append(el);const a=document.createElement("a");a.href=previewUrl;a.target="_blank";a.rel="noopener";a.textContent="查看原发票";previewBox.append(a)}
      st.textContent="正在本地读取…";
      try{if(f.size>15*1024*1024)throw Error();const t=/^image\/(png|jpeg|webp)$/.test(f.type)?await (await import("./ocr.js")).recognize(f):/\.txt$/i.test(f.name)?(f.size<=1024*1024?await f.text():""):await extractPDF(f);if(gen!==generation)return;if(!t.trim())throw Error("没有可读取的文字");raw.value=t;invoiceApply(t)}
      catch{if(gen===generation)st.textContent="未能读取文字。请复制发票文字或手动填写，不会上传文件。"}
      finally{if(gen===generation)file.value=""}
    };
    const c=company(),person=personal(),profiles=getProfiles();
    head(right.id,"历史资料");
    button(right.id,"解锁并自动填充",async()=>{
      const gen=generation;
      if(!await unlockDialog("解锁历史资料",false)||gen!==generation)return;
      const profiles=getProfiles();let conflicts=0;
      for(const [id,list,key] of [["chooseCompany",profiles.companies,"buyer"],["choosePerson",profiles.people,"name"]]){
        const sel=$(id);sel.replaceChildren(new Option("选择已解锁的历史资料",""),...list.map((v,i)=>new Option(v[key],String(i))));
        sel.onchange=()=>{if(sel.value!==""){const result=fixedFill(list[Number(sel.value)],true);message(result.conflicts?"已填充空白项，请核对不同的已有值":"已填充历史资料")}};
        if(list.length){sel.value="0";conflicts+=fixedFill(list[0],true).conflicts}
      }
      message(conflicts?"已解锁并填充；请核对不同的已有值":"已解锁并填充");
    });
    head(right.id,"公司资料");
    select(right.id,"chooseCompany","公司历史",profiles.companies.map(v=>({label:v.buyer,value:v})),v=>fixedFill(v,true));
    select(p1,"choosePerson","个人历史",profiles.people.map(v=>({label:v.name,value:v})),v=>fixedFill(v,true));
    add(right.id,"buyer","委托方（发票抬头）",c.buyer);add(right.id,"taxId","委托方纳税人识别号",c.taxId);add(right.id,"category","开票类目",c.category||"设计服务费");
    head(p1,"个人资料");
    for(const [k,t] of Object.entries({name:"本人姓名",identity:"身份证号码（发票通常未提供）",personalBank:"本人开户行及账号",mobile:"本人联系电话",authority:"代开税务机关（按票面填写）"}))add(p1,k,t,person[k]||"");
    if(!document.body.classList.contains("settlement-window"))button(p1,"带入固定资料管理（不自动保存）",()=>{stageProfiles(Object.fromEntries(names.map(k=>[k,val(k)])));st.textContent="已带入结算页的资料管理，需要另行加密保存。"});
    head(right.id,"票面信息");add(right.id,"sellerTaxId","销售方纳税人识别号（仅核对，不作为身份证号）");add(right.id,"authorityCode","代开税务机关代码（票面有则填）");add(right.id,"invoice","发票号码");add(right.id,"issued","开票日期","","date");add(right.id,"ticket","价税合计（元）");add(right.id,"vat","增值税额（免征填0）");add(right.id,"rate","征收率或免税标注");
    head(p1,"其他结算信息（按实际填写）");
    add(p1,"payment","财务确认的实付金额（元）");add(p1,"files","实际源文件份数");add(p1,"delivered","交付验收日期","","date");add(p1,"acceptor","实际验收人");add(p1,"copies","结算单份数");
    const preview=document.createElement("div");preview.className="bill-preview";const content=document.createElement("div");content.id="wordPreview";preview.append(content);$(p2).append(preview);
    $("sheet").showModal();show(0);
  };
  $("back").onclick=()=>show(step-1);
  $("next").onclick=async()=>{
    try{
      const v=values();
      if(!v.start||!v.end||v.start>v.end)throw Error("请核对服务日期。");
      if(initial&&(Number(v.qty)!==initial.qty||cents(v.gross)!==initial.amount)){
        const key=v.qty+":"+v.gross;
        if(approvedDifference!==key){
          if(!await ask("明细合计 ¥"+v.gross+"，自动统计 ¥"+format(initial.amount)+"。确认使用人工核对后的金额？"))return;
          approvedDifference=key;
        }
      }

      if($("sheet").open)show(step+1);
    }catch(e){$("billMsg").textContent=e.message}
  };
  $("close").onclick=()=>$("sheet").close();
  $("bill").addEventListener("input",e=>{e.target.removeAttribute?.("aria-invalid");$("verified").checked=false;drawPreview()});
  $("verified").addEventListener("input",e=>e.stopPropagation());
  $("sheet").onclose=()=>{if($("groupDialog").open)$("groupDialog").close();generation++;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl="";$("billFields").replaceChildren();names=[];initial=null};
  function invalidFields(keys,text,at=1){
    show(at);
    keys.forEach(k=>$("b_"+k)?.setAttribute("aria-invalid","true"));
    const first=$("b_"+keys[0]);first?.focus();first?.scrollIntoView({block:"center"});
    message(text,true);$("billMsg").textContent=text;
    return false;
  }
  $("bill").onsubmit=e=>{
    e.preventDefault();if(step!==2)return;
    try{
      const v=values(),gross=cents(v.gross);
      if(!v.start||!v.end||v.start>v.end)return invalidFields(["start","end"],"请核对服务期间",0);
      // Actual invoice file is optional; the core fields of the supplied template are required.
      const required=["buyer","taxId","name","identity","personalBank","mobile","category","invoice","issued","ticket","vat","rate"];
      const missing=required.filter(k=>!val(k));
      if(missing.length)return invalidFields(missing,"还有 "+missing.length+" 项必填信息未填写");
      try{if(cents(v.ticket)!==gross)return invalidFields(["ticket"],"发票金额与结算金额不一致")}catch{return invalidFields(["ticket"],"请填写有效发票金额")}
      try{if(cents(v.vat)>gross)return invalidFields(["vat"],"税额不能超过结算金额")}catch{return invalidFields(["vat"],"请填写有效税额")}

      if((v.vat&&cents(v.vat)>gross)||(v.payment&&cents(v.payment)>gross))throw Error("票面税额或实付金额超过结算金额");
      if([v.files,v.copies].some(x=>x&&!/^\d{1,6}$/.test(x)))throw Error("份数请填整数");
      if(v.rate==="免税"||v.rate==="免征"){if(v.vat&&cents(v.vat)!==0)throw Error("免税标注与增值税额不一致")}
      const url=URL.createObjectURL(new Blob([makeDoc(v)],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"})),a=document.createElement("a");
      a.href=url;a.download="设计服务费结算单_"+v.start.slice(0,7)+".docx";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      $("billMsg").textContent="已请求下载。请检查 Word 排版及空白项后自行签字。";
    }catch(err){$("billMsg").textContent=err.message}
  };
  return openBill;
}
