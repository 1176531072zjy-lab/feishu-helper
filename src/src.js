import { setupFollowUp } from "./follow.js";
import { setupIdentity } from "./identity.js";
import { reviewRows, contextMatches } from "./review.js";
import { scopeKey, localScope, failure, cachedIncome } from "./scope.js";
import { prices } from "./money.js";
import { host } from "./host.js";
import { calculateIncome, incomeDisplay } from "./income.js";
import { locate, modeReason } from "./assist.js";
import { assignOnce } from "./claim.js";
import { setupCompany, audioControls } from "./local.js";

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
import {LOG_KEY,readLogs,appendLog,pruneLogs} from "./logs.js";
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
// Only a verified server-side conditional writer can enable claims.
const assign = null;
let billReady;
function initBill() {
  billReady ??= import("./bill.js").then(({ setupBill }) => {
    setupBill(() => ({ s: accountSummary, label: tableName, active }));
  }).catch(() => {
    billReady = undefined;
    $("summary").textContent = "结算模块加载失败，请检查网络后重试。";
  });
  return billReady;
}
$("export").onclick = async () => {
  await initBill();
  if (billReady) $("export").click();
};
const ledgerKey = (d = day) => ledgerBase + ":" + d;
function ledger(d = day) {
  if (!storageOK) throw Error("本地额度或跨标签页锁不可用");
  return readLedger(localStorage, ledgerKey(d));
}
function storeLedger(value, d = day) {
  localStorage.setItem(ledgerKey(d), JSON.stringify(value));
}
let logCache=[], scoped;
function changeScope(key) {
  ledgerBase=key;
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
    d.append(t,document.createTextNode(entry.message));if(entry.recordId){
      const btn=document.createElement("button");btn.textContent="◎";btn.title="定位订单";btn.setAttribute("aria-label","定位订单");
      btn.onclick=()=>openRecord(entry.recordId);d.append(btn)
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
function log(message, recordId) {
  try {logCache=appendLog(scoped,message,Date.now(),recordId)}
  catch {logCache=pruneLogs([{at:Date.now(),message},...logCache]);$("logNote").textContent="本地存储不可用，日志仅本次有效"}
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
  for(const id of ["monitor","logs","settlement","settings"]) $(""+id+"Page").hidden=id!==tab;
  for(const btn of document.querySelectorAll("[data-tab]")) {if(btn.dataset.tab===tab)btn.setAttribute("aria-current","page");else btn.removeAttribute("aria-current")}
  if(tab==="logs")reloadLogs();
  if(tab==="settlement") { initBill(); setupCompanyOnce(); }
}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>showTab(b.dataset.tab));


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
  $("modeSelect").value=m;
  render();
}
function rollDay() {
  const d = chinaDay();
  if (day !== d) {
    day = d;
    setMode("notice");
    log("新的一天，自动接单仍关闭。");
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
function notify(title, body, kind = "found", recordId) {
  log(title + "：" + body,recordId);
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
  }catch{alert("请在当前表核对记录 ID "+recordId)}
}
const follow=setupFollowUp({context:()=>({storage:scoped,user:selfId,table,fields,active,verify:()=>contextMatches(bitable,selfId,scopeKey,ledgerBase)}),open:openRecord,notify,log});
let locating = false;
function warnClaim(message){
  $("claimNote").hidden=false;
  $("claimNote").textContent=message;
  log("定位未完成，请核对订单。");
}
function render() {
  let candidates = rows.filter((r) => eligible(r, config.grades));
  candidates.sort((a,b)=>(ordinals.get(a.id)??Infinity)-(ordinals.get(b.id)??Infinity));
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
  $("income").closest("article").querySelector("label").textContent =
    accountSummary && (!accountSummary.complete||accountSummary.local) && accountSummary.count ? "已核实收入" : "预计税后收入";
  powerUI();
  const issues=accountSummary?.issues||[];
  $("incomeReview").hidden=!issues.length||!!accountSummary?.stale||!!accountSummary?.loading;
  $("incomeReview").textContent=issues.length+" 条待核对";
  if(accountSummary?.adjusted?.length) $("captext").textContent="含本地修正";
  const block = modeReason({active, scanned, identity:selfId}, "manual");
  const autoBlock = "自动接单已关闭";
  $("review").hidden = writeBusy || !testOnly || !l || !blocked(l);
  $("review").disabled = writeBusy || busy;
  $("daily").textContent = (l ? quota(l) : "—")+" / "+CAP+" · 已关闭";
  $("quotaProgress").value=l?quota(l):0;
  $("quota-note").textContent = block || (mode === "manual" ? "定位后核对画师为空、状态待领取，再在飞书中选择本人。" : "选择辅助可定位订单并手动领取。");
  if (accountSummary && !accountSummary.stale && !accountSummary.complete && accountSummary.count) {
    $("captext").textContent = display.hint + (accountSummary.loading ? " · 补读中" : " · 待核对");
  }
  $("write-note").textContent = !table ? "请在飞书侧边栏连接数据表。"
    : !selfId ? "无法识别本人，收入和领取已暂停。"
    : !testOnly ? "插件只读，领取由本人在飞书完成。"
    : "测试表 · 仅在飞书详情中手动测试。";
  $("queue-count").textContent = candidates.length + " 条";
  for (const option of $("modeSelect").options) {
    option.disabled = option.value === "auto" ? !!autoBlock : option.value === "manual" && !!block;
  }
  const q = $("queue");
  q.replaceChildren();
  if (!candidates.length) {
    let p = document.createElement("p");
    p.className = "empty";
    p.textContent = scanned ? "暂无已确认符合条件的订单" : "等待表格数据";
    q.append(p);
  }
  for (const r of candidates) {
    let item = document.createElement("div");
    item.className = "item";
    let b = document.createElement("b");
    b.textContent = r.g;
    let label = document.createElement("span");
    label.textContent =
      Number.isSafeInteger(r.n) && r.n>0 ? r.n+" 张 · ¥"+(prices[r.g]*r.n) : "张数待核对";
    let size = document.createElement("small");
    size.textContent = ordinals.has(r.id) ? "待领取 · 视图组内第 " + ordinals.get(r.id) + " 条" : "待领取 · 行号未核实";
    if(ordinals.has(r.id)) label.append(size);
    item.append(b, label);
    if (mode === "manual") {
      let btn = document.createElement("button");
      btn.title="定位订单";btn.setAttribute("aria-label","定位订单 "+r.g+" 级");
      btn.innerHTML=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/></svg>`;
      btn.className = "primary";
      btn.disabled =
        !!block || locating;
      btn.onclick = () => manual(r);
      item.append(btn);
    }
    q.append(item);
  }
}
let lastLoggedAmount=null;
$("incomeReview").onclick=()=>{
  const scope=ledgerBase, user=selfId, store=scoped, snapshot=accountSummary;
  const verify=async()=>scope===ledgerBase && store && await contextMatches(bitable,user,scopeKey,scope) && scope===ledgerBase;
  reviewRows($("issueRows"),snapshot.issues.map(r=>({...r,ordinal:ordinals.get(r.id)})),async r=>{
    try{
      if(!await verify())throw Error();
      await bitable.ui.showRecordDetailDialog({tableId,recordId:r.id});
    }catch{$("issueNote").textContent="请在当前表核对记录 ID "+r.id}
  },async(r,fix)=>{
    try{
      if(!active || !await verify())throw Error();
      const [a,status]=await withTimeout(Promise.all([table.getCellValue(fields.a,r.id),table.getCellString(fields.s,r.id)]),5000);
      if(!active || scope!==ledgerBase || users(a).length!==1 || users(a)[0].id!==user || normalize(status)!=="已完成")throw Error();
      if(fix)store.setItem("fix:"+r.id,JSON.stringify(fix));else store.removeItem("fix:"+r.id);
      store.removeItem("income");
      $("issues").close();lastFingerprint="";refreshSummary(rows);log("已更新本地收入核对。");
    }catch{$("issueNote").textContent="无法核实账号、订单或本地存储，请启动监测后重试。"}
  });
  $("issueNote").textContent="仅修正本地统计，不修改表格。";
  $("issues").showModal();
};
$("issuesClose").onclick=()=>$("issues").close();
let lastFingerprint = "",
  lastSummaryTime = 0;
function refreshSummary(fresh) {

  const done = fresh.filter((r) => r.s === "已完成" || r.statusUnknown);
  const fingerprint = JSON.stringify([
    selfId, !!fresh.noTotal, done.map((r) => [
      r.id,
      r.s,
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
  calculateIncome(done, table, fields, selfId, valid, (result) => {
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
  },18000,scoped,(name,e)=>log(failure("补读 "+name,e)));
}
function schedule(delay = 15000) {
  clearTimeout(timer);
  if (active && table) timer = setTimeout(scan, delay);
}
let firstEvent = 0;
function changed() {
  if (!active) return;
  if (busy || writeBusy) pending = true;
  else {
    firstEvent ||= Date.now();
    schedule(Math.max(0, Math.min(180, firstEvent + 500 - Date.now())));
  }
}
async function scan() {
  firstEvent = 0;
  if (!active || !table || busy || writeBusy) return;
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
    const fresh = await withTimeout(readRows(table, fields, config.grades, () => active && token===epoch && performance.now()-started<29000, name=>{stage="扫描 "+name}), 30000);
    if (!active || token !== epoch) return;
    performance.measure("scan", { start: started });
    rows = fresh;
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
      let matched = changes(previous, rows, config.grades);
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
        );
      }
    }
    const snap = candidateSnapshot(rows, config.grades);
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
      (testOnly ? "测试数据表" : "只读监测") +
      (unknown ? " · 已排除 " + unknown + " 条未知候选" : "");
    if (fresh.noTotal && mode === "auto") setMode("notice");
    if (mode === "auto" && testOnly && assign) {
      const l = ledger();
      if (blocked(l) || quota(l) >= CAP) setMode("notice");
      else if (!unknown) {
        const next = rows.find(
          (r) => eligible(r, config.grades) && canAttempt(l, r.id, "auto"),
        );
        if (next) await claim(next.id, "auto", token);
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
      rows = [];
      if (mode === "auto") setMode("notice");
      state("读取异常", "err");
      $("detail").textContent = "检查未完成，保留上次已核实金额，稍后重试。";
      log(failure(stage,e)+"，将自动重试。");
    }
  } finally {
    busy = false;
    render();
    if (active) schedule(pending ? 250 : 15000);
    pending = false;
  }
}

async function claim(id, kind, token) {
  if (
    !assign ||
    !testOnly ||
    !selfId ||
    !active ||
    mode !== kind ||
    epoch !== token ||
    !storageOK
  )
    return;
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
        if (!canAttempt(l, id, kind)) {
          if (kind === "auto") setMode("notice");
          return;
        }
        const [selection, who, name, g, s, a, meta] = await withTimeout(Promise.all([
          bitable.base.getSelection(),
          bitable.bridge.getBaseUserId(),
          table.getName(),
          table.getCellString(fields.g, id),
          table.getCellString(fields.s, id),
          table.getCellValue(fields.a, id),
          table.getFieldMetaList(),
        ]), 12000);
        if (
          !meta.some((x) => x.id === fields.a && x.type === 11) ||
          JSON.stringify(mapFields(meta)) !== JSON.stringify(fields) ||
          normalize(g) !== rows.find((r) => r.id === id)?.g ||
          selection.tableId !== tableId ||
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
        l[id] = { kind, state: "pending" };
        storeLedger(l, d);
        try {
          await assignOnce(assign, {
            tableId, recordId: id, artistField: fields.a, statusField: fields.s,
            gradeField: fields.g, grade: normalize(g), identity: selfId,
          }, async () => {
            const [owner, status] = await Promise.all([
              table.getCellValue(fields.a, id), table.getCellString(fields.s, id),
            ]);
            return { owner, status };
          }, () => {
            $("quota-note").textContent = "飞书状态联动较慢，继续核对中。";
          });
          l[id].state = "confirmed";
          storeLedger(l, d);
          notify(
            kind === "auto" ? "自动领取成功" : "测试领取成功",
            normalize(g) + " 级",
            "success",
          );
          pending = true;
          if (kind === "auto" && quota(l) >= CAP) {
            setMode("notice");
            log("今日自动额度已满，切换为仅监测提醒。");
          }
        } catch (e) {
          l[id].state = "failed";
          try {
            storeLedger(l, d);
          } catch {
            storageOK = false;
          }
          throw e;
        }
      },
    );
  } catch (e) {
    setMode("notice");
    notify("测试写入已停止", "领取结果待核实，请人工复核。", "conflict");
  } finally {
    writeBusy = false;
    render();
  }
}
async function manual(r) {
  const token = epoch;
  const valid = () => active && epoch === token && mode === "manual" &&
    rows.some(x => x.id === r.id && eligible(x, config.grades));
  if (locating || !valid()) return;
  locating = true;
  render();
  try {
    const ok = await locate({sdk:bitable, table, tableId, fields, row:r, identity:selfId, valid});
    if(ok && token===epoch && active)follow.offer(r);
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
  connecting = true;
  active = false;
  selfId = "";
  testOnly = false;
  storageOK = false;
  accountSummary = null;
  changeScope("");
  if(companyReady){$("lock").click();$("sheet").close()}
  $("issues").close();$("claimNote").hidden=true;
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
      (await isPrivateTable(tableId)) &&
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
$("modeSelect").onchange = () => {
    const m=$("modeSelect").value; rollDay();
    if (m !== "notice" && modeReason({active, scanned, identity:selfId}, m)) return setMode("notice");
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
$("clear").onclick=()=>{if(confirm("仅清空当前表近 72 小时日志？")){try{scoped?.removeItem(LOG_KEY)}catch{}logCache=[];drawLogs()}};
$("toggle").onclick = async () => {
  if(connecting)return;
  if (!table || !selfId) { await connect(); if (!table || !selfId) return; }
  if (active) {
    active=false;epoch++;revision++;clearTimeout(timer);setMode("notice");state("已停止");
    $("detail").textContent="已停止，显示上次扫描结果。";
    log("已停止监测。");
  } else {
    active=true;epoch++;previous=null;lastFingerprint="";accountSummary=cachedIncome(scoped,chinaDay().slice(0,7));scanned=false;rows=[];ordinals=new Map();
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
        if (blocked(ledger()) || quota(ledger()) >= CAP) setMode("notice");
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
  if (!document.hidden) changed();
});
document.addEventListener(
  "pointerdown",
  () => {
    if (config.audio) enableAudio();
  },
  { once: true },
);
async function isPrivateTable(id) {
  if (!crypto.subtle || !id) return false;
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(id),
  );
  return (
    Array.from(new Uint8Array(bytes), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("") ===
    "f178261f325329b29a10b1c99a81c13ccf1fe175c32b96e15ac214ea0a4d6cb5"
  );
}
$("review").onclick = async () => {
  if (!testOnly || !storageOK || busy || writeBusy) return;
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
              !confirm(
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
              !confirm(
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
render();
requestAnimationFrame(() => {
  performance.mark("first-frame");
  connect();
});

