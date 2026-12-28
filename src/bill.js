import { detailAmount } from "./money.js";
import template from "./template.js";
import { strFromU8, strToU8, zipSync, unzipSync } from "fflate";
import { entry, company, personal, getProfiles, stageProfiles, bytes } from "./local.js";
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
  let names=[],step=0, generation=0,initial=null;
  const val=k=>$("b_"+k)?.value.trim()||"";
  const add=(parent,k,title,value="",type="text")=>{
    names.push(k);return entry(parent,"b_"+k,title,type,value??"");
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
    const d=document.createElement("div");d.className="group-row";
    for(const [key,ph,value] of [["label","提报人员-店铺-等级",v.label||""],["qty","张数",v.qty??""],["amount","含税金额",v.amount!=null?format(v.amount):""]]){
      const input=document.createElement("input");input.dataset.group=key;input.placeholder=ph;input.setAttribute("aria-label",ph);input.value=value;input.maxLength=key==="label"?120:12;if(key==="amount")input.readOnly=true;
      input.oninput=()=>{
        const [label,qty,total]=d.querySelectorAll("input");
        total.value=detailAmount(label.value,qty.value);
        totalsPreview();$("verified").checked=false};d.append(input);
    }
    const b=document.createElement("button");b.type="button";b.setAttribute("aria-label","删除明细");b.textContent="×";b.onclick=()=>{d.remove();totalsPreview();$("verified").checked=false};d.append(b);$("groupRows").append(d);
  }
  function readGroups(){
    const out=[];
    for(const row of $("groupRows").children){
      const label=row.querySelector('[data-group=label]').value.trim(), q=row.querySelector('[data-group=qty]').value.trim(), a=row.querySelector('[data-group=amount]').value.trim();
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
  function fixedFill(v){for(const [k,value] of Object.entries(v))if($("b_"+k)&&value)$("b_"+k).value=value}
  function invoiceApply(text){
    const v=parseInvoice(text);fixedFill(v);
    $("invoiceStatus").textContent=Object.keys(v).length?"已识别 "+Object.keys(v).length+" 项，请对照原票逐项核对；未识别字段需自行填写。":"未识别到可靠字段，请手动填写或粘贴可复制的发票文字。";
    $("verified").checked=false;
  }
  function show(i){
    step=i;for(let j=0;j<3;j++)$("step"+j).hidden=j!==i;
    $("steps").replaceChildren(...["结算明细","发票与资料","核对导出"].map((x,j)=>{const span=document.createElement("span");span.textContent=x;if(j===i)span.className="current";return span}));
    $("back").hidden=i===0;$("next").hidden=i===2;$("download").hidden=i!==2;$("verifyWrap").hidden=i!==2;
    $("billMsg").textContent="";$("sheet").scrollTop=0;
    if(i===2){try{const v=values();$("reviewText").textContent=v.groups.length+" 组，共 "+v.qty+" 张，含税 ¥"+v.gross+"。"+(v.ticket?" 票面 ¥"+v.ticket+"，金额一致。":" 尚未填写票面金额。");$("missingText").textContent="待补项："+(["buyer","taxId","name","identity","personalBank","mobile","authority","invoice","issued","ticket","vat","rate","payment","files","delivered","acceptor","copies"].filter(k=>!v[k]).map(k=>$("b_"+k).closest("label").firstChild.textContent).join("、")||"无");}catch(e){$("billMsg").textContent=e.message}}
  }
  function values(){
    const v=Object.fromEntries(names.map(k=>[k,val(k)])),groups=readGroups();
    const qty=groups.reduce((n,x)=>n+x.qty,0),amount=groups.reduce((n,x)=>n+x.amount,0);
    if(!Number.isSafeInteger(amount)||amount>9999999999)throw Error("结算总额超出范围。");
    return {...v,groups,qty:String(qty),gross:format(amount)};
  }
  $("export").onclick=()=>{
    const {s,label,active}=getSummary(),now=chinaDay().slice(0,7),month=now.split("-").map(Number),last=new Date(Date.UTC(month[0],month[1],0)).toISOString().slice(0,10);
    generation++;initial=active&&s?.count&&!s.stale?s:null;names=[];$("billFields").replaceChildren();$("verified").checked=false;
    $("source").textContent=initial?(s.loading?"补读中，当前为快照。":s.complete?"":"部分核实，请先核对遗漏。")+label+" · 本人已完成 "+s.count+" 单，共 "+s.qty+" 张，含税 ¥"+format(s.amount):"未完整读取或监测已停止。请开启监测，或手动录入财务核对后的明细。";
    const p0=section(0),p1=section(1),p2=section(2);
    head(p0,"服务期间");add(p0,"start","开始日期",now+"-01","date");add(p0,"end","结束日期",last,"date");
    head(p0,"结算明细");para(p0,"按提报人员-店铺-等级汇总。同组无需逐单输入；缺失项请按实际资料补齐。");
    const hr=document.createElement("div");hr.className="group-row group-head";for(const t of ["服务内容","张数","含税金额",""]){const span=document.createElement("span");span.textContent=t;hr.append(span)}$(p0).append(hr);
    const group=document.createElement("div");group.id="groupRows";$(p0).append(group);
    const total=para(p0,"");total.id="groupTotal";
    if(initial?.groups?.length)initial.groups.forEach(addGroup);else addGroup();
    button(p0,"＋ 添加汇总行",()=>addGroup());totalsPreview();
    add(p0,"serial","结算单编号（如有）");
    head(p1,"导入本月发票");
    para(p1,"PDF文字在浏览器本地识别，原文件及发票内容不保存、不上传。图片与无文字扫描页按需加载本地 OCR，识别后请核对。");
    const file=document.createElement("input");file.type="file";file.accept=".pdf,application/pdf,.txt,text/plain,image/png,image/jpeg,image/webp";file.id="invoiceFile";file.setAttribute("aria-label","导入本月发票或截图");$(p1).append(file);
    const raw=document.createElement("textarea");raw.id="invoiceText";raw.placeholder="也可粘贴发票文字";raw.setAttribute("aria-label","发票文字");$(p1).append(raw);
    button(p1,"识别并填入",()=>invoiceApply(raw.value));
    const st=para(p1,"识别结果仅供核对。");st.id="invoiceStatus";
    file.onchange=async()=>{
      const f=file.files[0],gen=generation;if(!f)return;
      st.textContent="正在本地读取…";
      try{if(f.size>15*1024*1024)throw Error();const t=/^image\/(png|jpeg|webp)$/.test(f.type)?await (await import("./ocr.js")).recognize(f):/\.txt$/i.test(f.name)?(f.size<=1024*1024?await f.text():""):await extractPDF(f);if(gen!==generation)return;if(!t.trim())throw Error("没有可读取的文字");raw.value=t;invoiceApply(t)}
      catch{if(gen===generation)st.textContent="未能读取文字。请复制发票文字或手动填写，不会上传文件。"}
      finally{if(gen===generation)file.value=""}
    };
    const c=company(),person=personal(),profiles=getProfiles();
    head(p1,"公司资料");
    select(p1,"chooseCompany","公司历史",profiles.companies.map(v=>({label:v.buyer,value:v})),fixedFill);
    select(p1,"choosePerson","个人历史",profiles.people.map(v=>({label:v.name,value:v})),fixedFill);
    add(p1,"buyer","委托方（发票抬头）",c.buyer);add(p1,"taxId","委托方纳税人识别号",c.taxId);add(p1,"category","开票类目",c.category||"设计服务费");
    head(p1,"个人资料");
    for(const [k,t] of Object.entries({name:"本人姓名",identity:"身份证号码（发票通常未提供）",personalBank:"本人开户行及账号",mobile:"本人联系电话",authority:"代开税务机关（按票面填写）"}))add(p1,k,t,person[k]||"");
    button(p1,"带入固定资料管理（不自动保存）",()=>{stageProfiles(Object.fromEntries(names.map(k=>[k,val(k)])));st.textContent="已带入结算页的资料管理，需要另行加密保存。"});
    head(p1,"票面信息");add(p1,"sellerTaxId","销售方纳税人识别号（仅核对，不作为身份证号）");add(p1,"authorityCode","代开税务机关代码（票面有则填）");add(p1,"invoice","发票号码");add(p1,"issued","开票日期","","date");add(p1,"ticket","价税合计（元）");add(p1,"vat","增值税额（免征填0）");add(p1,"rate","征收率或免税标注");
    head(p2,"核对并补充");const rev=para(p2,"");rev.id="reviewText";const miss=para(p2,"");miss.id="missingText";
    add(p2,"payment","财务确认的实付金额（元）");add(p2,"files","实际源文件份数");add(p2,"delivered","交付验收日期","","date");add(p2,"acceptor","实际验收人");add(p2,"copies","结算单份数");
    para(p2,"未知项目可留空，由本人或财务确认；签字、盖章、付款流水不自动生成。");
    $("sheet").showModal();show(0);
  };
  $("back").onclick=()=>show(step-1);
  $("next").onclick=()=>{
    try{
      const v=values();
      if(!v.start||!v.end||v.start>v.end)throw Error("请核对服务日期。");
      if(initial&&(Number(v.qty)!==initial.qty||cents(v.gross)!==initial.amount)&&!confirm("明细合计与本次自动统计不同，确认使用人工核对后的金额？"))return;
      if(step===1&&v.ticket&&cents(v.ticket)!==cents(v.gross))throw Error("票面与结算相差 ¥"+format(Math.abs(cents(v.ticket)-cents(v.gross)))+"，请修改票面金额或返回明细。");
      show(step+1);
    }catch(e){$("billMsg").textContent=e.message}
  };
  $("close").onclick=()=>$("sheet").close();
  $("sheet").onclose=()=>{generation++;$("billFields").replaceChildren();names=[];initial=null};
  $("bill").onsubmit=e=>{
    e.preventDefault();if(step!==2)return;
    try{
      const v=values(),gross=cents(v.gross);
      if(!v.start||!v.end||v.start>v.end||!$("verified").checked)throw Error("请核对明细和日期。");
      if(v.ticket&&cents(v.ticket)!==gross)throw Error("票面价税合计与结算金额不一致");
      if((v.vat&&cents(v.vat)>gross)||(v.payment&&cents(v.payment)>gross))throw Error("票面税额或实付金额超过结算金额");
      if([v.files,v.copies].some(x=>x&&!/^\d{1,6}$/.test(x)))throw Error("份数请填整数");
      if(v.rate==="免税"||v.rate==="免征"){if(v.vat&&cents(v.vat)!==0)throw Error("免税标注与增值税额不一致")}
      const url=URL.createObjectURL(new Blob([makeDoc(v)],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"})),a=document.createElement("a");
      a.href=url;a.download="设计服务费结算单_"+v.start.slice(0,7)+".docx";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      $("billMsg").textContent="已请求下载。请检查 Word 排版及空白项后自行签字。";
    }catch(err){$("billMsg").textContent=err.message}
  };
}

