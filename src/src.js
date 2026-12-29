import {message} from "./dialog.js";
import {readAvatar,saveAvatar} from "./avatar.js";
import {openWide, receiveWide, wideToken} from "./wide.js";
import { readIgnored, readLiked, clickPreference, visibleDemand, preference, orderPriority, canClaimOrder, interested } from "./interest.js";
import { FORMAL_TEST_LIMIT, FORMAL_TEST_NAME, readFormalAttempts, reserveFormalAttempt, formalSelectionAllowed, chooseFormalRows } from "./formal-test.js";
import { createExperimentalTestAssign } from "./test-writer.js";
import { allowedTestTable, experimentalTestAssign } from "./test-writer.js";
import { ask } from "./dialog.js";
import { setupFollowUp } from "./follow.js";
import { setupIdentity } from "./identity.js";
import { reviewRows, contextMatches } from "./review.js";
import { scopeKey, localScope, failure, cachedIncome } from "./scope.js";
import { prices } from "./money.js";
import { host } from "./host.js";
import { calculateIncome, incomeDisplay } from "./income.js";
import { locate, modeReason } from "./assist.js";
import { assignOnce } from "./claim.js";
import { setupCompany, audioControls, encryptedVaultSnapshot, setBillVaultSnapshot } from "./local.js";

let bitable,
  tableId = "",
  accountSummary = null,
  revision = 0;

import {
  GRADES,
  normalize,
  eligible,
  mapFields,
  currentUser,
  withTimeout,
  changes,
  candidateSnapshot,
  readRows,
  users,
  CAP,
  chinaDay,
  readLedger,
  quota,
  blocked,
  canAttempt,

  viewOrdinals,
} from "./core.js";
import "./style.css";
import {LOG_KEY,readLogs,appendLog,pruneLogs,describeOrder} from "./logs.js";
const $ = (id) => document.getElementById(id);
let config = { grades: [...GRADES], audio: true, desktop: true, muteFull: true };
try {
  const t = JSON.parse(
    localStorage.getItem("personal-grade-watch-v41") ||
      localStorage.getItem("personal-grade-watch-v4") ||
      "{}",
  );
  config = {
    grades: Array.isArray(t.grades)
      ? t.grades.filter((x) => GRADES.includes(x))
      : [...GRADES],
    audio: t.audio !== false,
    found:t.found!==false,success:t.success!==false,conflict:t.conflict!==false,
    desktop: t.desktop !== false,
    muteFull: t.muteFull !== false,
    preferenceMode:t.preferenceMode==="liked"?"liked":"priority",
  };
} catch {}
const save = () => {
  try {
    localStorage.setItem("personal-grade-watch-v41", JSON.stringify(config));
  } catch {}
};
let table,
  fields,
  tableName = "",
  selfId = "",
  testOnly = false,
  mode = "notice",
  active = false,
  busy = false,
  pending = false,
  timer,
  unsubs = [],
  rows = [],
  previous = null,
  scanned = false,
  writeBusy = false,
  epoch = 0,
  lastUnknown = -1,
  day = chinaDay(),
  ledgerBase = "",
  storageOK = false, ordinals = new Map(), connecting = false;
const { enable: enableAudio, play: beep } = audioControls(config);
// Formal tests only for explicitly selected, authorized records, in foreground.
let testConsent=false, formalConsent=null;
const formalTable=()=>!testOnly&&tableName===FORMAL_TEST_NAME;
function formalUsed(){try{return readFormalAttempts(scoped)}catch{return null}}
const formalCap=()=>formalUsed()?.length??FORMAL_TEST_LIMIT;
const formalValid=id=>formalSelectionAllowed({name:tableName,scope:ledgerBase,consent:formalConsent,recordId:id,active:active&&mode==="auto"&&testConsent,visible:!document.hidden,day:chinaDay()});
const formalAssign=createExperimentalTestAssign((id,name)=>id===tableId&&name===FORMAL_TEST_NAME&&!!formalConsent);
const assign=(request)=>{
  const personal=testOnly, consent=formalConsent, scope=ledgerBase, token=epoch;
  return (personal?experimentalTestAssign:formalAssign)(request,{sdk:bitable,table,scope,scopeKey,valid:()=>!pendingClicks.size&&interested(scoped,request.recordId)&& (config.preferenceMode!=="liked"||preference(scoped,request.recordId)==="liked")&&testConsent&&active&&writeBusy&&mode==="auto"&&selfId===request.identity&&tableId===request.tableId&&scope===ledgerBase&&token===epoch&&(personal?testOnly:consent===formalConsent&&formalValid(request.recordId))});
};
function autoReason(l){
  if(!testOnly&&!formalTable())return "非指定测试表禁止自动接单";
  if(formalTable()&&(!formalUsed()||formalCap()>=FORMAL_TEST_LIMIT))return "正式表两单测试额度已用完或不可用";
  if(formalTable()&&document.hidden)return "请保持正式表在前台";
  if(!active||!scanned||!selfId)return "等待首次完整扫描";
  if(formalTable()&&(!fields?.n||!fields?.size||!fields?.shape))return "正式表需求字段尚未确认";
  if(!storageOK||!l||!readIgnored(scoped)||!readLiked(scoped))return "本地额度或订单偏好不可用";
  if(rows.noTotal||rows.some(r=>r.s==="待领取"&&r.artistUnknown&&!r.artistSkipped))return "候选记录不完整";
  if(blocked(l)||follow.hasPending())return "领取结果待核对";
  if(quota(l)>=CAP)return "今日额度已满";
  return "";
}
let billReady;
let incomeJob = null, issuePageOpen = false;
function initBill() {
  billReady ??= import("./bill.js").then(({ setupBill }) => {
    return setupBill(() => ({ s: accountSummary, label: tableName, active }));
  }).catch(() => {
    billReady = undefined;
    $("summary").textContent = "结算模块加载失败，请检查网络后重试。";
  });
  return billReady;
}
$("export").onclick = async () => {
  const open=await initBill();open?.();
};
$("exportWide").onclick=()=>openWide({s:accountSummary,label:tableName,active,vault:encryptedVaultSnapshot()},async()=>{const open=await initBill();open?.()});
const ledgerKey = (d = day) => ledgerBase + ":" + d;
function ledger(d = day) {
  if (!storageOK) throw Error("本地额度或跨标签页锁不可用");
  return readLedger(localStorage, ledgerKey(d));
}
function storeLedger(value, d = day) {
  localStorage.setItem(ledgerKey(d), JSON.stringify(value));
}
let logCache=[], scoped;
const expandedLogs=new Set();
function changeScope(key) {
  ledgerBase=key;
  expandedLogs.clear();
  scoped=null;
  logCache=[];
  $("logNote").textContent=key?"当前表 · 最近 72 小时":"等待身份及表格确认";
  try { if(key) scoped=localScope(localStorage,key); } catch {}
  follow.reset();
  reloadLogs();
}
function drawLogs(){
  const target=$("log");target.replaceChildren();let last="";
  for(const entry of logCache){
    const date=chinaDay(new Date(entry.at));
    if(date!==last){const h=document.createElement("div");h.className="log-day";h.textContent=date;target.append(h);last=date}
    const d=document.createElement("div");d.className="log";
    const t=document.createElement("time");t.textContent=new Date(entry.at).toLocaleTimeString("zh-CN",{timeZone:"Asia/Shanghai"});
    const text=document.createElement("div");text.className="log-text";
    const msg=document.createElement("div");msg.textContent=entry.message;text.append(msg);
    const snapshot=entry.detail||"";
    const current=!snapshot&&entry.recordId?describeOrder(rows.find(r=>r.id===entry.recordId)):"";
    const detail=snapshot|| (current?"当前订单信息 · "+current:entry.recordId?"历史订单信息未记录 · 尾号 "+entry.recordId.slice(-6):"");
    const content=document.createElement("div");content.className="log-content";content.append(text);
    if(detail){const p=document.createElement("div");p.className="log-order";p.textContent=detail;content.append(p)}
    const key=entry.at+":"+entry.message+":"+ (entry.recordId||"");
    d.append(t,content);
    if((entry.message+" "+detail).length>45||detail.includes("\n")){
      const btn=document.createElement("button");btn.type="button";btn.className="log-expand";
      const setExpanded=open=>{content.classList.toggle("collapsed",!open);btn.textContent=open?"收起":"展开";btn.setAttribute("aria-expanded",String(open));if(open)expandedLogs.add(key);else expandedLogs.delete(key)};
      btn.onclick=()=>setExpanded(!expandedLogs.has(key));setExpanded(expandedLogs.has(key));d.append(btn)
    }
    target.append(d);
  }
  if(!logCache.length)target.textContent="暂无日志";
}
function reloadLogs(){
  if(!scoped){drawLogs();return}
  try {logCache=readLogs(scoped);if(scoped.getItem(LOG_KEY)!==JSON.stringify(logCache))scoped.setItem(LOG_KEY,JSON.stringify(logCache))}
  catch {logCache=pruneLogs(logCache);$("logNote").textContent="本地存储不可用，日志仅本次有效"}
  drawLogs();
}
function log(message, recordId, detail="") {
  detail=detail||(recordId?describeOrder(rows.find(r=>r.id===recordId)):"");
  if(!scoped)return;
  try {logCache=appendLog(scoped,message,Date.now(),recordId,detail)}
  catch {logCache=pruneLogs([{at:Date.now(),message,recordId,detail},...logCache]);$("logNote").textContent="本地存储不可用，日志仅本次有效"}
  drawLogs();
}
reloadLogs();
setInterval(reloadLogs,60000);
let companyReady = false;
function setupCompanyOnce() {
  if (!companyReady) {
    setupCompany();
    companyReady = true;
  }
}
function timings(){
  const metrics=[["首屏",performance.getEntriesByName("first-contentful-paint")[0]?.startTime],
    ...["sdk","connection","scan","subtotal","income"].map((k,i)=>[["SDK加载","连接","首次扫描","首个小计","首次核算"][i],performance.getEntriesByName(k)[0]?.duration]),
    ["入口资源",Math.max(0,...performance.getEntriesByType("resource").filter(x=>/\.(css|js)$/.test(x.name)&&x.startTime<(performance.getEntriesByName("sdk")[0]?.startTime??0)).map(x=>x.responseEnd))]];
  $("timings").textContent=metrics.map(([k,v])=>k+" "+(v?Math.round(v)+" ms":"—")).join(" · ");
}
function showTab(tab){
  if(tab==="settings") timings();
  issuePageOpen=tab==="income";
  for(const id of ["monitor","logs","settlement","settings","income","avatar"]) $(""+id+"Page").hidden=id!==tab;
  for(const btn of document.querySelectorAll("[data-tab]")) {if(btn.dataset.tab===((tab==="logs"||tab==="avatar")?"settings":tab==="income"?"monitor":tab))btn.setAttribute("aria-current","page");else btn.removeAttribute("aria-current")}
  if(tab==="logs"){reloadLogs();$("logTitle").focus({preventScroll:true});window.scrollTo(0,0)}
  if(tab==="income")drawIncomeReview();
  if(tab==="settlement") { initBill(); setupCompanyOnce(); }
}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
$("openLogs").onclick=()=>showTab("logs");
$("logsBack").onclick=()=>{showTab("settings");$("openLogs").focus()};


function powerUI(){
  const label=active?"停止监测": "启动监测";
  $("toggle").title=label;$("toggle").setAttribute("aria-label",label);$("toggle").setAttribute("aria-pressed",String(active));
  $("toggle").disabled=connecting;
}
function state(s, cls = "") {
  $("state").textContent = s;
  $("state").className = "pill " + cls;
}
function setMode(m) {
  mode = m;
  if(m!=="auto"){testConsent=false;formalConsent=null;}
  $("modeSelect").value=m;
  render();
}
function rollDay() {
  const d = chinaDay();
  if (day !== d) {
    if(formalConsent){setMode("notice");log("正式表测试跨日，已停止。")}
    day = d;
    lastFingerprint="";
    log("新的一天，自动额度已刷新。");
  }
}
function popup(title, body) {
  try {
    if (config.desktop && window.Notification?.permission === "granted") {
      new Notification(title, { body, silent: true });
      return true;
    }
  } catch {}
  return false;
}
function notify(title, body, kind = "found", recordId, detail="") {
  log(title + "：" + body,recordId,detail);
  if(mode==="auto" && kind==="found" && config.muteFull){try{if(quota(ledger())>=CAP)return}catch{}}
  popup(title, body);
  if (config[kind] !== false && config.audio && !beep(kind))
    log("请点击测试提醒启用内置声音。");
}
setupIdentity(()=>({table,fields}),connect);
async function openRecord(recordId){
  try{
    if(!await contextMatches(bitable,selfId,scopeKey,ledgerBase))throw Error();
    if(await bitable.ui.showRecordDetailDialog({tableId,recordId})===false)throw Error();
  }catch{log("定位失败，请在当前表核对记录。",recordId)}
}
const follow=setupFollowUp({describe:id=>describeOrder(rows.find(r=>r.id===id)),onChange:()=>render(),resolveAuto:(issue,result)=>{
  const d=issue.day||day,l=ledger(d);
  if(!l[issue.id]||!["pending","failed"].includes(l[issue.id].state))throw Error("额度记录不存在");
  l[issue.id].state=result==="yes"?"confirmed":"skipped";storeLedger(l,d);
},context:()=>({storage:scoped,user:selfId,table,fields,active,verify:()=>contextMatches(bitable,selfId,scopeKey,ledgerBase)}),open:openRecord,notify,log});
let locating = false;
function warnClaim(message){
  $("claimNote").hidden=false;
  $("claimNote").textContent=message;
  log("定位未完成，请核对订单。");
}
const heartMarkup='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg>';
const brokenHeart='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5.7C6-1 0 6 4 12l8 9 8-9c4-6-2-13-8-6.3l-2 4 4 2-3 4"/></svg>';
const pendingClicks=new Map();
function applyPreference(id,kind){
 if(writeBusy||locating)return;
 try{const state=clickPreference(scoped,id,kind);render();message(state==="liked"?"已标记感兴趣":state==="disliked"?"已标记不感兴趣":"已恢复普通");if(active)changed()}catch{message("本地偏好保存失败",true)}
}
function heartButton(btn,id){
 const pref=preference(scoped,id);
 btn.type="button";btn.className="interest-heart";btn.dataset.pref=pref;
 btn.innerHTML=pref==="disliked"?brokenHeart:heartMarkup;
 btn.title=(pref==="disliked"?"不感兴趣":pref==="liked"?"感兴趣":"普通")+" · 单击不感兴趣，双击感兴趣；重复恢复";
 btn.setAttribute("aria-label",btn.title);btn.setAttribute("aria-pressed",String(pref!=="normal"));
 btn.disabled=writeBusy||locating||!readIgnored(scoped)||!readLiked(scoped);
 btn.onclick=e=>{
   const key=ledgerBase+":"+id,prior=pendingClicks.get(key),scope=scoped,epochAt=epoch;
   if(prior){clearTimeout(prior);pendingClicks.delete(key);applyPreference(id,"double");return}
   if(e.detail===0){applyPreference(id,"single");return}
   pendingClicks.set(key,setTimeout(()=>{pendingClicks.delete(key);if(scope===scoped&&epochAt===epoch)applyPreference(id,"single")},320));
 };
 btn.onkeydown=e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();applyPreference(id,e.key==="ArrowLeft"?"single":"double")}};
 return btn;
}
function render() {
  const ignored=readIgnored(scoped);
  let waiting=rows.filter(r=>r.s==="待领取"&&!r.statusUnknown&&!r.artistUnknown&&Array.isArray(r.a)&&!r.a.length&&!follow.isPending(r.id));
  let all=waiting.filter(visibleDemand);
  let candidates=all.filter(r=>!ignored?.has(r.id)), deferred=all.filter(r=>ignored?.has(r.id));
  const issue=follow.currentIssue(), issueIgnored=!!issue&&!!ignored?.has(issue.id);
  const alertRow=$("claimAlertRow");alertRow.hidden=!issue;alertRow.classList.toggle("ignored",issueIgnored);
  $("claimAlertHome").append(alertRow); // unresolved claim is always visible
  if(issue)heartButton($("claimHeart"),issue.id);
  $("ignoredSection").hidden=false;
  $("ignoredCount").textContent=deferred.length;
  candidates.sort((a,b)=>(ordinals.get(a.id)??Infinity)-(ordinals.get(b.id)??Infinity));
  candidates=orderPriority(candidates,scoped);
  const liked=candidates.filter(r=>preference(scoped,r.id)==="liked");
  $("likedCount").textContent=liked.length;$("normalCount").textContent=candidates.length-liked.length;
  const excluded=waiting.length-all.length;const unknown=waiting.filter(r=>r.demandState==="unknown"||r.gradeUnknown).length;
  $("demandNote").hidden=!excluded;$("demandNote").textContent="已过滤 "+excluded+" 条空白或未完整记录"+(unknown?"（"+unknown+" 条读取待核实）":"");
  let l = null;
  try {
    l = ledger();
  } catch {}
  $("identify").hidden=!!selfId||!table;
  $("total").textContent = scanned ? rows.length : "—";
  $("available").textContent = scanned ? candidates.length : "—";
  const display = incomeDisplay(accountSummary, selfId);
  $("income").textContent = display.value;
  $("settlementIncome").textContent = display.value;
  $("captext").textContent = !table ? "等待读取" : display.hint;
  $("summary").textContent = display.detail;
  if(accountSummary?.stale) $("captext").textContent="缓存 · 上次小计";
  else if(accountSummary?.complete) $("captext").textContent="实时 · 当前表";
  $("income").closest("article").querySelector("label").textContent = "本月预计收入";
  powerUI();
  const issues=accountSummary?.issues||[];
  $("incomeReview").hidden=!issues.length||!!accountSummary?.stale||!!accountSummary?.loading;
  $("incomeBadge").textContent=issues.length>99?"99+":String(issues.length);
  $("incomeReview").setAttribute("aria-label",issues.length+" 笔收入待核对");
  $("incomeCard").classList.toggle("needs-review",!$("incomeReview").hidden);
  if(issuePageOpen){$("issueAmount").textContent=accountSummary?"¥"+(accountSummary.amount/100).toFixed(2):"—";$("issueCount").textContent=issues.length+" 笔待核对";}
  if(accountSummary?.adjusted?.length) $("captext").textContent="含本地修正";
  const block = modeReason({active, scanned, identity:selfId}, "manual");
  const autoBlock = autoReason(l);
  $("review").hidden = writeBusy || (!testOnly&&!formalTable()) || !l || !blocked(l);
  $("review").disabled = writeBusy || busy;
  const formal=formalTable(), used=formalUsed();
  $("daily").parentElement.querySelector("label").textContent=formal?"正式测试次数":"今日自动接单";
  $("daily").textContent = (formal?(used?used.length:"—"):(l?quota(l):"—"))+" / "+(formal?FORMAL_TEST_LIMIT:CAP);
  $("quotaProgress").max=formal?FORMAL_TEST_LIMIT:CAP;
  $("quotaProgress").value=formal?(used?.length||0):(l?quota(l):0);
  $("quota-note").textContent = formal&&used?.length>=FORMAL_TEST_LIMIT?"正式表两单测试额度已用完，自动写入已停止。":mode==="auto"&&l&&quota(l)>=CAP?"今日自动额度已满，手动领取不受限。":mode === "manual" && !block ? "定位后可在飞书中领取并核对结果。" : "";
  if (accountSummary && !accountSummary.stale && !accountSummary.complete && accountSummary.count) {
    $("captext").textContent = display.hint + (accountSummary.loading ? " · 补读中" : " · 待核对");
  }
  $("write-note").textContent = !table ? "请在飞书侧边栏连接数据表。"
    : !selfId ? "无法识别本人，收入和领取已暂停。"
    : formalTable() ? (mode==="auto"?"正式表受控测试 · 仅选定订单 · 保持前台":"正式表 · 自动测试需选定订单并确认")
    : !testOnly ? "插件只读，领取由本人在飞书完成。"
    : mode==="auto"?"测试表自动领取 · 无跨账号原子保护":"个人测试表 · 可手动测试。";
  $("queue-count").textContent = candidates.length + " 条";
  for (const option of $("modeSelect").options) {
    option.disabled = option.value === "auto" ? !!autoBlock : option.value === "manual" && !!block;
    if(option.value==="auto")option.textContent=testOnly?"自动接单（测试）":formalTable()?"自动接单（正式表两单测试）":"自动接单（未开放）";
  }
  renderMode();
  const q = $("queue");
  q.replaceChildren();$("likedQueue").replaceChildren();$("ignoredQueue").replaceChildren();
  if (!candidates.some(r=>preference(scoped,r.id)!=="liked")) {
    let p = document.createElement("p");
    p.className = "empty";
    p.textContent = scanned ? "暂无已确认符合条件的订单" : "等待表格数据";
    q.append(p);
  }
  for (const r of [...candidates,...deferred]) {
    const dim=ignored?.has(r.id),ready=canClaimOrder(r,config.grades,eligible),pref=preference(scoped,r.id);
    let item = document.createElement("div");
    item.className = "item"+(dim?" ignored":"")+(pref==="liked"?" liked":"");
    let b = document.createElement("b");
    b.textContent = r.g||"—";
    let label = document.createElement("span");
    label.textContent =
      Number.isSafeInteger(r.n) && r.n>0 ? r.n+" 张"+(prices[r.g]?" · ¥"+(prices[r.g]*r.n):"") : "张数待填写";
    let size = document.createElement("small");
    size.textContent = ordinals.has(r.id) ? "待领取 · 视图组内第 " + ordinals.get(r.id) + " 条" : "待领取 · 行号未核实";
    if(!ready)size.textContent=r.g&&!config.grades.includes(r.g)?"等级未选中":!prices[r.g]?"等待定级":"等待完善张数";
    if(r.cat||r.size||r.shape)size.textContent=[r.size,r.shape||r.cat,size.textContent].filter(Boolean).join(" · ");
    label.append(size);
    item.append(heartButton(document.createElement("button"),r.id,dim),b, label);
    const btn=document.createElement("button");
    btn.textContent="定位"; btn.title="定位订单"; btn.setAttribute("aria-label","定位订单 "+r.g+" 级");
    btn.disabled=!!block||locating||dim;
    btn.onclick=()=>ready?manual(r,!testOnly&&mode==="manual"):openRecord(r.id);
    item.append(btn);
    if(testOnly && (mode==="manual"||mode==="auto")){
      const claimButton=document.createElement("button");claimButton.className="primary";
      claimButton.textContent="领取";claimButton.title="打开飞书详情并手动提交，不自动写入";
      claimButton.disabled=!!block||locating||follow.hasPending()||dim||!ready;
      claimButton.onclick=()=>manual(r,true);
      item.append(claimButton);
    }
    (dim?$("ignoredQueue"):pref==="liked"?$("likedQueue"):q).append(item);
  }
}
let lastLoggedAmount=null;
function drawIncomeReview(){
  const scope=ledgerBase,user=selfId,store=scoped,snapshot=accountSummary;
  const verify=async()=>scope===ledgerBase&&store&&await contextMatches(bitable,user,scopeKey,scope)&&scope===ledgerBase;
  $("issueAmount").textContent=snapshot?"¥"+(snapshot.amount/100).toFixed(2):"—";
  $("issueCount").textContent=(snapshot?.issues?.length||0)+" 笔待核对";
  $("issueNote").textContent="仅修正本地统计，不修改表格。";
  reviewRows($("issueRows"),(snapshot?.issues||[]).map(r=>({...r,ordinal:ordinals.get(r.id)})),async r=>{
    try{if(!await verify())throw Error();await bitable.ui.showRecordDetailDialog({tableId,recordId:r.id})}
    catch{$("issueNote").textContent="无法定位，请确认当前表。"}
  },async(r,fix)=>{
    try{
      if(!active||!await verify())throw Error();
      const [a,status]=await withTimeout(Promise.all([table.getCellValue(fields.a,r.id),table.getCellString(fields.s,r.id)]),5000);
      if(!active||scope!==ledgerBase||users(a).length!==1||users(a)[0].id!==user||normalize(status)!=="已完成")throw Error();
      if(fix)store.setItem("fix:"+r.id,JSON.stringify(fix));else store.removeItem("fix:"+r.id);
      store.removeItem("income");lastFingerprint="";
      await refreshSummary(rows);log("已更新本地收入核对。");
      if(issuePageOpen&&scope===ledgerBase)drawIncomeReview();
      return true;
    }catch{$("issueNote").textContent="无法核实账号、订单或本地存储，请启动监测后重试。";return false}
  });
}
$("incomeReview").onclick=()=>showTab("income");
$("issuesClose").onclick=()=>showTab("monitor");
let modeMenuOpen=false;
function renderMode(){
  const label={notice:"监测中",manual:"辅助接单中",auto:"自动接单中"};
  $("modeLabel").textContent=active?label[mode]:"已停止";
  $("modeTrigger").classList.toggle("inactive",!active);
  $("modeTrigger").classList.toggle("warning",active&&!scanned&&$("state").classList.contains("err"));
  $("modeTrigger").setAttribute("aria-expanded",String(modeMenuOpen));
  $("modeMenu").hidden=!modeMenuOpen;
  if(!modeMenuOpen)return;
  $("modeMenu").replaceChildren(...Array.from($("modeSelect").options,o=>{
    const b=document.createElement("button");b.type="button";b.disabled=o.disabled;
    b.setAttribute("aria-current",String(o.value===mode));b.textContent=o.textContent+(o.value===mode?"  ✓":"");
    b.onclick=()=>{modeMenuOpen=false;$("modeSelect").value=o.value;$("modeSelect").onchange();renderMode()};return b;
  }));
}
$("modeTrigger").onclick=()=>{modeMenuOpen=!modeMenuOpen;renderMode()};
document.addEventListener("pointerdown",e=>{if(modeMenuOpen&&!$("modeWrap").contains(e.target)){modeMenuOpen=false;renderMode()}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&modeMenuOpen){modeMenuOpen=false;renderMode();$("modeTrigger").focus()}});
let lastFingerprint = "",
  lastSummaryTime = 0;
function refreshSummary(fresh) {

  const done = fresh.filter((r) => r.s === "已完成" || r.statusUnknown);
  const fingerprint = JSON.stringify([
    selfId, !!fresh.noTotal, done.map((r) => [
      r.id,
      r.s,
      r.statusUnknown,
      r.g,
      r.n,
      r.artistUnknown,
      r.reporter,r.store,
      r.a.map((a) => a.id),
    ]),
  ]);
  if (
    lastFingerprint === fingerprint &&
    (accountSummary?.loading || Date.now() - lastSummaryTime < (accountSummary?.complete ? 60000 : 15000))
  )
    return;
  lastFingerprint = fingerprint;
  const rev = ++revision;
  const valid = () => rev === revision && active;
  const started = performance.now();
  const job=calculateIncome(done, table, fields, selfId, valid, (result) => {
    if(result.loading && (accountSummary?.stale || accountSummary?.timedOut) && accountSummary.count>result.count) return;
    if(result.loading && !performance.getEntriesByName("subtotal").length) performance.measure("subtotal",{start:started});
    accountSummary = fresh.noTotal ? { ...result, complete: false } : result;
    if(accountSummary.adjusted?.length && accountSummary.complete)accountSummary={...accountSummary,local:true};
    if (!result.loading) {
      lastSummaryTime = Date.now();
      if(scoped && accountSummary.complete && !accountSummary.local) {
        const {count,amount,qty}=accountSummary;
        try {scoped.setItem("income",JSON.stringify({count,amount,qty,at:lastSummaryTime,month:chinaDay().slice(0,7)}))} catch {}
      }
      performance.measure("income", { start: started });
      if(result.timedOut)log("收入补读 · 达到总时限，保留小计");
      if (accountSummary.complete && accountSummary.amount !== lastLoggedAmount) {
        log("本人已完成收入统计已更新。");
        lastLoggedAmount = accountSummary.amount;
      }
    }
    render();
    if(issuePageOpen&&!$("issueRows").querySelector("input,select"))drawIncomeReview();
  },18000,scoped,(name,e)=>log(failure("补读 "+name,e)));
  incomeJob=job;
  job.finally(()=>{if(incomeJob===job)incomeJob=null});
  return job;
}
function schedule(delay = 15000) {
  clearTimeout(timer);
  if (active && table) timer = setTimeout(scan, delay);
}
let firstEvent = 0,scanFailures=0,retryAt=0;
function changed() {
  if (!active) return;
  if(Date.now()<retryAt){schedule(retryAt-Date.now());return}
  if (busy || writeBusy) pending = true;
  else {
    firstEvent ||= Date.now();
    schedule(Math.max(0, Math.min(180, firstEvent + 500 - Date.now())));
  }
}
async function scan() {
  firstEvent = 0;
  if (!active || !table || busy || writeBusy) return;
  if(Date.now()<retryAt){schedule(retryAt-Date.now());return}
  if(incomeJob){schedule(750);return;}
  rollDay();
  let token = epoch, stage="扫描 getSelection / getFieldMetaList";
  busy = true;
  render();
  try {
    const started = performance.now();
    const probe=async (name,fn)=>{try{return await withTimeout(fn(),8000)}catch(e){stage="扫描 "+name;throw e}};
    const [selection, meta, identity] = await withTimeout(Promise.all([
      probe("getSelection",()=>bitable.base.getSelection()), probe("getFieldMetaList",()=>table.getFieldMetaList()), currentUser(bitable.bridge),
    ]), 12000);
    if (!active || token !== epoch) return;
    if (!identity || identity !== selfId) {
      revision++;
      accountSummary = null;
      selfId = "";
      testOnly = false;
      storageOK = false;
      rows = [];
      scanned = false;
      setMode("notice");
      changeScope("");
      log("扫描 getBaseUserId · 身份变化或不可用，重新连接。");
      state("身份待确认", "err");
      $("detail").textContent = "账号已变更或读取失败，正在重新连接。";
      await connect();
      return;
    }
    if (!selection?.tableId) throw Error("当前数据表未就绪");
    if (selection.tableId !== tableId || (ledgerBase && selection.baseId && scopeKey(identity,selection.baseId,tableId)!==ledgerBase)) {
      switchTable();
      return;
    }
    stage="扫描 getFieldMetaList";
    const currentFields = mapFields(meta);
    if (JSON.stringify(currentFields) !== JSON.stringify(fields)) {
      revision++;
      accountSummary = null;
      lastFingerprint = "";
      if(mode==="auto") setMode("notice");
      fields = currentFields;
      log("字段有变化，已重新匹配。");
    }
    stage="扫描 getRecordsByPage";
    const fresh = await withTimeout(readRows(table, fields, config.grades, () => active && token===epoch && performance.now()-started<44000, name=>{stage="扫描 "+name}), 45000);
    if (!active || token !== epoch) return;
    performance.measure("scan", { start: started });
    rows = fresh;scanFailures=0;retryAt=0;
    ordinals = new Map();
    // Row lookup is read-only and does not delay scanning or claim decisions.
    viewOrdinals(table,selection,fresh,fields,selfId).then(v=>{if(active&&token===epoch&&rows===fresh){ordinals=v;render()}});
    scanned = true;
    refreshSummary(rows);
    const unknown = rows.filter(
      (r) => r.s === "待领取" && r.artistUnknown && !r.artistSkipped,
    ).length;
    if (unknown !== lastUnknown) {
      if (unknown)
        log("有 " + unknown + " 条记录状态或画师无法可靠读取，已排除。");
      else if (lastUnknown > 0) log("候选画师字段已恢复识别。");
      lastUnknown = unknown;
    }
    if (previous === null) log("基线完成，存量订单不弹提醒。");
    else {
      let matched = changes(previous, rows.filter(r=>canClaimOrder(r,config.grades,eligible)), config.grades).filter(r=>!follow.isPending(r.id)&&interested(scoped,r.id));
      if (matched.length) {
        let counts = {};
        for (let r of matched) counts[r.g] = (counts[r.g] || 0) + 1;
        notify(
          "发现可领取订单",
          matched.length +
            " 条：" +
            Object.entries(counts)
              .map(([g, n]) => g + " × " + n)
              .join("、"),
          "found",undefined,matched.map(describeOrder).filter(Boolean).join("\n").slice(0,4000),
        );
      }
    }
    const snap = candidateSnapshot(rows.filter(r=>canClaimOrder(r,config.grades,eligible)), config.grades);
    for (const r of rows)
      if (
        (r.statusUnknown || (r.artistUnknown && !r.artistSkipped)) &&
        previous?.has(r.id)
      )
        snap.set(r.id, previous.get(r.id));
    previous = snap;
    state(
      unknown || fresh.noTotal ? "部分监测" : "监测中",
      unknown || fresh.noTotal ? "" : "ok",
    );
    $("detail").textContent =
      "最近检查 " +
      new Date().toLocaleTimeString("zh-CN") +
      " · " +
      (testOnly ? "测试数据表" : formalTable()&&mode==="auto"?"正式表受控测试":"只读监测") +
      (unknown ? " · 已排除 " + unknown + " 条未知候选" : "");
    if (fresh.noTotal && mode === "auto") setMode("notice");
    if (mode === "auto" && (testOnly||formalConsent) && testConsent && !follow.hasPending()) {
      const l = ledger();
      if (blocked(l)) setMode("notice");
      else if(formalConsent&&(formalCap()>=FORMAL_TEST_LIMIT||document.hidden||formalConsent.day!==day)){setMode("notice");log("正式表受控测试已停止。")}
      else if(quota(l)>=CAP){if(formalConsent)setMode("notice")}
      else if (!unknown&&(!formalConsent||(fields?.size&&fields?.shape&&fields?.n))) {
        const next = pendingClicks.size?null:orderPriority(rows,scoped,config.preferenceMode==="liked").find(
          (r) => canClaimOrder(r,config.grades,eligible) && canAttempt(l, r.id, "auto") && (testOnly||(formalValid(r.id)&&!formalUsed()?.includes(r.id))),
        );
        if (next) await claim(next.id, "auto", token);
        else if(formalConsent&&!pendingClicks.size){setMode("notice");log("选定测试订单已处理或不再符合领取条件，停止自动测试。");}
      } else {
        setMode("notice");
        log("候选归属读取异常，已停止自动测试。");
      }
    }
  } catch (e) {
    if (token === epoch) {
      revision++;
      lastFingerprint = "";
      if (accountSummary) accountSummary = { ...accountSummary, complete: false, loading: false, stale: true };
      scanned = false;
      if (mode === "auto") setMode("notice");
      state("读取异常", "err");
      $("detail").textContent = "检查未完成，保留上次已核实金额，稍后重试。";
      scanFailures++;retryAt=Date.now()+Math.min(120000,15000*2**Math.min(scanFailures-1,3));
      log(failure(stage,e)+"，"+Math.ceil((retryAt-Date.now())/1000)+" 秒后重试。");
    }
  } finally {
    busy = false;
    render();
    if (active) schedule(retryAt>Date.now()?retryAt-Date.now():pending ? 250 : 15000);
    pending = false;
  }
}

async function claim(id, kind, token) {
  if (
    !testConsent || !interested(scoped,id) || !canClaimOrder(rows.find(r=>r.id===id),config.grades,eligible) || (config.preferenceMode==="liked"&&preference(scoped,id)!=="liked") ||
    (!testOnly&&!formalValid(id)) ||
    !selfId ||
    !active ||
    mode !== kind ||
    epoch !== token ||
    !storageOK
  )
    return;
  const claimScope=ledgerBase,claimDay=day,personal=testOnly,consent=formalConsent,store=scoped,claimTable=table,claimFields=fields;let attempted=false;
  writeBusy = true;
  render();
  try {
    await navigator.locks.request(
      ledgerBase,
      { ifAvailable: true },
      async (lock) => {
        if (!lock) {
          log("另一标签页正在领取，本次跳过。");
          return;
        }
        rollDay();
        const d = day,
          l = ledger(d);
        if (!interested(scoped,id)||!canAttempt(l, id, kind)||(!personal&&(consent!==formalConsent||!formalValid(id)||formalCap()>=FORMAL_TEST_LIMIT))) {
          if (kind === "auto") setMode("notice");
          return;
        }
        const [selection, who, name, g, s, a, meta, n, demandTexts] = await withTimeout(Promise.all([
          bitable.base.getSelection(),
          bitable.bridge.getBaseUserId(),
          claimTable.getName(),
          claimTable.getCellString(claimFields.g, id),
          claimTable.getCellString(claimFields.s, id),
          claimTable.getCellValue(claimFields.a, id),
          claimTable.getFieldMetaList(),
          claimTable.getCellString(claimFields.n,id),
          Promise.all(["size","shape"].filter(k=>claimFields[k]).map(k=>claimTable.getCellString(claimFields[k],id))),
        ]), 12000);
        if (
          !meta.some((x) => x.id === fields.a && x.type === 11) ||
          JSON.stringify(mapFields(meta)) !== JSON.stringify(fields) ||
          normalize(g) !== rows.find((r) => r.id === id)?.g ||
          (demandTexts.some((v,i)=>!normalize(v)||normalize(v)!==normalize(rows.find(r=>r.id===id)?.[["size","shape"].filter(k=>claimFields[k])[i]]))) ||
          (!Number.isSafeInteger(Number(n))||Number(n)<=0||Number(n)!==rows.find(r=>r.id===id)?.n) ||
          (!personal&&(consent?.records?.get(id)?.g!==normalize(g)||consent?.records?.get(id)?.n!==Number(n))) ||
          selection.tableId !== tableId ||
          scopeKey(who,selection.baseId,selection.tableId)!==ledgerBase ||
          who !== selfId ||
          name !== tableName ||
          !active ||
          epoch !== token ||
          mode !== kind ||
          chinaDay() !== d ||
          !eligible(
            { g: normalize(g), s: normalize(s), a: users(a) },
            config.grades,
          )
        ) {
          setMode("notice");
          log("领取前条件变化，已暂停写入。");
          return;
        }
        if(!interested(scoped,id)){setMode("notice");return;}
        if(!personal&&(!formalValid(id)||consent!==formalConsent||!reserveFormalAttempt(store,id))){
          setMode("notice");log("正式表测试次数不可用，未写入。");return;
        }
        l[id] = { kind, state: "pending" };
        storeLedger(l, d);
        try {
          attempted=true;
          await assignOnce(assign, {
            tableId, recordId: id, artistField: fields.a, statusField: fields.s,
            gradeField: fields.g, grade: normalize(g), identity: selfId,
            quantityField:claimFields.n,quantity:Number(n),requiredTextFields:["size","shape"].filter(k=>claimFields[k]).map(k=>claimFields[k]),expectedDemandTexts:demandTexts.map(normalize),
          }, async () => {
            const [owner, status] = await Promise.all([
              claimTable.getCellValue(claimFields.a, id), claimTable.getCellString(claimFields.s, id),
            ]);
            return { owner, status };
          }, () => {
            $("quota-note").textContent = "飞书状态联动较慢，继续核对中。";
          });
          l[id].state = "confirmed";
          localStorage.setItem(claimScope+":"+d,JSON.stringify(l));
          if(claimScope!==ledgerBase)return;
          notify(
            kind === "auto" ? "自动领取成功" : "测试领取成功",
            normalize(g) + " 级",
            "success",id,
          );
          pending = true;
          if(!personal&&claimScope===ledgerBase&&formalCap()>=FORMAL_TEST_LIMIT){setMode("notice");log("正式表两单测试次数已用完，已回到监测模式。")}
          if (kind === "auto" && quota(l) >= CAP) {
            log("今日自动额度已满，停止自动写入。");
          }
        } catch (e) {
          l[id].state = "failed";
          try {
            localStorage.setItem(claimScope+":"+d,JSON.stringify(l));
          } catch {
            storageOK = false;
          }
          throw e;
        }
      },
    );
  } catch (e) {
    if(claimScope===ledgerBase)setMode("notice");
    if(attempted&&claimScope===ledgerBase)follow.recordIssue({id,g:rows.find(r=>r.id===id)?.g,n:rows.find(r=>r.id===id)?.n,at:Date.now(),day:claimDay,reason:"自动领取结果待核对",auto:true});
    if(attempted&&claimScope===ledgerBase)notify("测试写入已停止", "领取结果待核实，请人工复核。", "conflict",id);
    else if(claimScope===ledgerBase)log("领取前检查失败，未提交写入。");
  } finally {
    writeBusy = false;
    render();
  }
}
async function manual(r,offer=false) {
  const token = epoch;
  const valid = () => active && epoch === token && scanned &&
    interested(scoped,r.id) && rows.some(x => x.id === r.id && canClaimOrder(x,config.grades,eligible));
  if (locating || !valid()) return;
  locating = true;
  render();
  try {
    const ok = await locate({sdk:bitable, table, tableId, fields, row:r, identity:selfId, valid});
    if(offer && ok && token===epoch && active)follow.offer(r);
    if (!ok && token === epoch) warnClaim("订单或账号已变化，请刷新后核对。");
  } catch {
    if (token === epoch) warnClaim("无法核实或打开订单。请在飞书中核对 "+r.g+" 级、"+r.n+" 张，记录 ID "+r.id+"。");
  } finally {
    locating = false;
    render();
    if (active) changed();
  }
}
function switchTable() {
  active = false;
  epoch++;
  revision++;
  clearTimeout(timer);
  changeScope("");accountSummary=null;rows=[];scanned=false;
  setMode("notice");
  state("已换表");
  $("detail").textContent = "已停止原表监测，正在重新加载。";
  setTimeout(() => location.reload(), 350);
}
async function connect() {
  if (connecting) return;
  testConsent=false;formalConsent=null;
  connecting = true;
  active = false;
  selfId = "";
  testOnly = false;
  storageOK = false;
  accountSummary = null;
  changeScope("");
  if(companyReady){$("lock").click();$("sheet").close()}
  if(issuePageOpen)showTab("monitor");$("claimNote").hidden=true;
  for (const off of unsubs.splice(0)) {
    try { off?.(); } catch {}
  }
  powerUI();
  state("连接中");
  $("table").textContent = "正在读取当前表格…";
  if (window.parent === window) {
    active = false;
    state("未连接", "err");
    $("table").textContent = "请在飞书侧边栏打开";
    $("detail").textContent =
      "普通网页不具备飞书表格上下文。请把托管网址添加为自定义插件。";
    connecting=false;powerUI();
    return;
  }
  try {
    const sdkStart = performance.now();
    bitable = await withTimeout(host(), 12000, "飞书 SDK 加载超时");
    performance.measure("sdk", { start: sdkStart });
    const connectionStart = performance.now();
    const [activeTable, identity] = await Promise.all([
      withTimeout(bitable.base.getActiveTable(), 12000), currentUser(bitable.bridge),
    ]);
    table = activeTable;
    const [tableMeta, name, meta] = await withTimeout(Promise.all([
      table.getMeta(), table.getName(), table.getFieldMetaList(),
    ]), 12000);
    tableId = tableMeta.id;
    tableName = name;
    fields = mapFields(meta);
    selfId = identity;
    performance.measure("connection", { start: connectionStart });
    testOnly =
      tableName === "测试-需求提报" &&
      !!selfId &&
      (await allowedTestTable(tableId,tableName)) &&
      meta.some((x) => x.id === fields.a && x.type === 11);
    if (selfId)
      try {
        const ctx = await withTimeout(bitable.base.getSelection(),5000);
        if(ctx.tableId !== tableId) throw Error("表格已切换");
        changeScope(scopeKey(selfId,ctx.baseId,tableId));
        if(!ledgerBase) throw Error("缺少数据隔离标识");
        const k = ledgerBase + ":probe";
        localStorage.setItem(k, "1");
        localStorage.removeItem(k);
        storageOK = !!navigator.locks?.request;
        accountSummary=cachedIncome(scoped,chinaDay().slice(0,7));
      } catch {
        storageOK = false;
      }
    try {
      unsubs.push(
        bitable.base.onSelectionChange((e) => {
          if (e.data?.tableId && e.data.tableId !== tableId) switchTable();
        }),
      );
    } catch {}
    $("table").textContent = tableName;

    for (const m of ["onRecordModify", "onRecordAdd", "onRecordDelete"])
      try {
        let off = table[m](changed);
        if (typeof off === "function") unsubs.push(off);
      } catch {}
    active = false;
    state("已停止");
    $("detail").textContent = selfId ? "已连接，点击电源开始监测。" : "账号 ID 读取失败，点击电源重新连接。";
    log("连接完成，等待手动启动。");
  } catch (e) {
    table = null;
    active = false;
    state("未连接", "err");
    $("table").textContent = "连接失败";
    $("detail").textContent = e?.message || String(e);
    log(failure("连接 getActiveTable / getMeta",e));
  } finally {connecting=false;render()}
}
for(const kind of ["found","success","conflict"]){
  $(kind).checked=config[kind]!==false;
  $(kind).onchange=()=>{config[kind]=$(kind).checked;save()};
}
$("audio").checked = config.audio;
$("desktop").checked = config.desktop;
$("muteFull").checked = config.muteFull;
$("muteFull").onchange=()=>{config.muteFull=$("muteFull").checked;save()};
for (const g of GRADES) {
  let l = document.createElement("label");
  l.className = "grade";
  let i = document.createElement("input");
  i.type = "checkbox";
  i.checked = config.grades.includes(g);
  i.onchange = () => {
    config.grades = i.checked
      ? [...new Set([...config.grades, g])]
      : config.grades.filter((x) => x !== g);
    save();
    render();
    changed();
  };
  l.append(i, document.createTextNode(g));
  $("grades").append(l);
}
$("audio").onchange = () => {
  config.audio = $("audio").checked;
  save();
  if (config.audio) enableAudio();
};
$("desktop").onchange = () => {
  config.desktop = $("desktop").checked;
  save();
};
$("preferenceMode").value=config.preferenceMode||"priority";$("preferenceMode").onchange=()=>{config.preferenceMode=$("preferenceMode").value;save();if(mode==="auto")setMode("notice");render()};
$("modeSelect").onchange = async () => {
    const m=$("modeSelect").value;rollDay();
    if(m==="auto"){
      let l;try{l=ledger()}catch{}
      if(autoReason(l))return setMode(mode);
      const token=epoch,scope=ledgerBase;
      if(testOnly){
        if(!await ask("仅个人测试表：请确保没有其他账号同时领取。飞书写入不是原子操作，测试中可能出现覆盖。确认开启自动测试（每天最多3单）？"))return setMode(mode);
      }else{
        const used=formalUsed(), remaining=Math.min(FORMAL_TEST_LIMIT-(used?.length??FORMAL_TEST_LIMIT),CAP-quota(l));
        const options=orderPriority(rows,scoped,config.preferenceMode==="liked").filter(r=>visibleDemand(r)&&canClaimOrder(r,config.grades,eligible)&&canAttempt(l,r.id,"auto")&&!used?.includes(r.id)).map(r=>({...r,ordinal:ordinals.get(r.id)}));
        const ids=await chooseFormalRows(options,remaining,tableName);
        if(!ids.length)return setMode(mode);
        formalConsent={scope,day,ids:new Set(ids),records:new Map(options.filter(r=>ids.includes(r.id)).map(r=>[r.id,{g:r.g,n:r.n}]))};
      }
      try{l=ledger()}catch{l=null}
      if(token!==epoch||scope!==ledgerBase||autoReason(l)){formalConsent=null;return setMode("notice")}
      testConsent=true;
    }else if(m!=="notice"&&modeReason({active,scanned,identity:selfId},m))return setMode(mode);
    if(m!=="auto")testConsent=false;
    setMode(m);enableAudio();changed();
};
$("test").onclick = async () => {
  await enableAudio();
  const a = beep("found", true);
  $("feedback").textContent = a
    ? "正在试听，发现、成功、异常依次播放。"
    : "请确认声音提醒已开启，并检查浏览器声音权限。";

  try {
    if (config.desktop && window.Notification?.permission === "default")
      await Notification.requestPermission();
  } catch {}
  const n = popup("个人接单助手", "这是测试通知，不涉及订单。");
  log(
    "测试：三种声音" +
      (a ? "已尝试播放" : "未启用，请打开监测设置检查") +
      "；桌面通知" +
      (n ? "已尝试发送" : "不可用") +
      "。请以实际听到/看到为准。",
  );
};
$("clear").onclick=async()=>{const store=scoped;if(await ask("仅清空当前表近 72 小时日志？")&&store===scoped){try{scoped?.removeItem(LOG_KEY)}catch{}logCache=[];drawLogs()}};
$("toggle").onclick = async () => {
  if(connecting)return;
  if (!table || !selfId) { await connect(); if (!table || !selfId) return; }
  if (active) {
    active=false;testConsent=false;epoch++;revision++;clearTimeout(timer);setMode("notice");state("已停止");
    $("detail").textContent="已停止，显示上次扫描结果。";
    log("已停止监测。");
  } else {
    active=true;scanFailures=0;retryAt=0;epoch++;previous=null;lastFingerprint="";accountSummary=cachedIncome(scoped,chinaDay().slice(0,7));scanned=false;rows=[];ordinals=new Map();
    setMode("notice");state("连接中");enableAudio();log("已手动启动监测。");changed();
  }
  render();
};
window.addEventListener("storage", (e) => {
  if(ledgerBase && e.key===ledgerBase+":"+LOG_KEY)reloadLogs();
  if (ledgerBase && e.key?.startsWith(ledgerBase)) {
    render();
    if (mode === "auto")
      try {
        if (blocked(ledger())) setMode("notice");
      } catch {
        setMode("notice");
      }
  }
});
window.addEventListener("pagehide", () => {
  active = false;
  epoch++;
  clearTimeout(timer);
  for (const off of unsubs)
    try {
      off();
    } catch {}
});
document.addEventListener("visibilitychange", () => {
  if(document.hidden&&formalConsent){setMode("notice");log("正式表离开前台，已暂停自动测试。")}
  if (!document.hidden) changed();
});
document.addEventListener(
  "pointerdown",
  () => {
    if (config.audio) enableAudio();
  },
  { once: true },
);
$("review").onclick = async () => {
  if ((!testOnly&&!formalTable()) || !storageOK || busy || writeBusy) return;
  setMode("notice");
  writeBusy = true;
  render();
  try {
    await navigator.locks.request(
      ledgerBase,
      { ifAvailable: true },
      async (lock) => {
        if (!lock) throw Error("另一页面仍在操作，请稍后复核");
        const d = day,
          l = ledger(d);
        for (const [id, item] of Object.entries(l)) {
          if (!["failed", "pending"].includes(item.state)) continue;
          const [owner, s] = await Promise.all([
            table.getCellValue(fields.a, id),
            table.getCellString(fields.s, id),
          ]);
          const people = users(owner),
            status = normalize(s);
          if (
            people.length === 1 &&
            people[0].id === selfId &&
            ["制作中", "待审核", "已完成"].includes(status)
          ) {
            if (
              !await ask(
                "复核到本人订单已进入" +
                  status +
                  "。确认这是上次插件领取的订单？确认后按原模式记账。",
              )
            )
              return;
            item.state = "confirmed";
          } else if (
            (people.length === 1 && people[0].id !== selfId) ||
            (!people.length && status === "待领取")
          ) {
            if (
              !await ask(
                "请核对测试表。确认上次未领到这单？确认后今天跳过此单，不重试。",
              )
            )
              return;
            item.state = "skipped";
          } else throw Error("归属或状态仍不明确，保持暂停。");
          storeLedger(l, d);
          log("复核完成，未改动表格。请手动选择运行模式。");
        }
      },
    );
  } catch (e) {
    log("复核未完成，请核对画师和状态。");
  } finally {
    writeBusy = false;
    render();
    changed();
  }
};
let avatarBusy=false,avatarUrl=null,avatarRevision=0;
function drawAvatar(){
 for(const el of [document.querySelector(".brand .mark"),$("avatarThumb"),$("avatarPreview")]){
   el.textContent="◎";el.classList.toggle("custom-avatar",!!avatarUrl);
   if(avatarUrl){const img=document.createElement("img");img.src=avatarUrl;img.alt="";img.onerror=()=>{el.textContent="◎";el.classList.remove("custom-avatar")};el.replaceChildren(img)}
 }
 $("avatarReset").hidden=!avatarUrl;
 $("avatarChoose").disabled=$("avatarReset").disabled=avatarBusy;
}
async function loadAvatar(){
 const rev=++avatarRevision;const url=await readAvatar();if(rev!==avatarRevision||avatarBusy)return;
 avatarUrl=url;drawAvatar();
}
$("avatarRow").onclick=()=>showTab("avatar");
$("avatarBack").onclick=()=>{showTab("settings");$("avatarRow").focus()};
$("avatarChoose").onclick=()=>$("avatarFile").click();
$("avatarFile").onchange=()=>{
 const input=$("avatarFile"),f=input.files[0];input.value="";if(!f||avatarBusy)return;
 if(f.size>1500000||!/^image\/(png|jpeg|webp)$/.test(f.type)){message("请选择小于 1.5 MB 的 PNG、JPEG 或 WebP",true);return}
 avatarBusy=true;avatarRevision++;drawAvatar();
 const done=()=>{avatarBusy=false;drawAvatar()};
 const fail=()=>{done();message("图片读取失败，请重试",true)};
 const reader=new FileReader();reader.onerror=fail;
 reader.onload=()=>{const image=new Image();image.onerror=fail;image.onload=async()=>{
  if(await saveAvatar(reader.result)){avatarUrl=reader.result;done();message("头像已更换")}else{done();message("本地存储失败，未保存",true)}
 };image.src=reader.result};reader.readAsDataURL(f);
};
$("avatarReset").onclick=async()=>{if(avatarBusy)return;avatarBusy=true;avatarRevision++;drawAvatar();if(await saveAvatar(null)){avatarUrl=null;message("已恢复默认头像")}else message("恢复失败，请重试",true);avatarBusy=false;drawAvatar()};
drawAvatar();loadAvatar();
window.addEventListener("storage",e=>{if(e.key?.endsWith(":not-interested-v1")||e.key?.endsWith(":liked-v1"))render();if(e.key==="pgw464:avatar")loadAvatar()});
render();
requestAnimationFrame(() => {
  performance.mark("first-frame");
  if(wideToken()){document.body.classList.add("settlement-window");setupCompanyOnce();receiveWide(async snapshot=>{setBillVaultSnapshot(snapshot.vault);const {setupBill}=await import("./bill.js");setupBill(()=>snapshot)();$("sheet").addEventListener("close",()=>window.close(),{once:true})});return;}
  connect();
});

