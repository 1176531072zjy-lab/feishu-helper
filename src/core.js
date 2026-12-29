export const GRADES = ["D", "C", "C+", "B", "B+", "A", "A+"];
export const normalize = (v) =>
  String(v ?? "")
    .trim()
    .replace(/＋/g, "+");
export const textVal = (v) =>
  normalize(typeof v === "object" && v !== null ? (v.text ?? v.name ?? "") : v);
export const released = (s) => ["待审核", "已完成"].includes(s);
export function users(v) {
  if (v === null || v === "") return [];
  if (
    v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    typeof v.id === "string" &&
    v.id.trim()
  )
    v = [v];
  if (
    !Array.isArray(v) ||
    v.some((u) => !u || typeof u.id !== "string" || !u.id.trim())
  )
    throw Error("画师字段返回未知格式");
  return v;
}
export function eligible(r, grades = GRADES) {
  return (
    !r.artistUnknown &&
    grades.includes(r.g) &&
    r.s === "待领取" &&
    r.a.length === 0
  );
}
export function occupied(rows, me) {
  if (!me || rows.some((r) => r.artistUnknown)) return null;
  return rows.filter((r) => r.a.some((u) => u.id === me) && !released(r.s))
    .length;
}
export function changes(prev, rows, grades) {
  return rows.filter((r) => eligible(r, grades) && prev.get(r.id) !== r.g);
}
export function candidateSnapshot(rows, grades) {
  return new Map(
    rows.filter((r) => eligible(r, grades)).map((r) => [r.id, r.g]),
  );
}
const pageInFlight=new WeakMap(),pageSizes=new WeakMap();
export async function allRecords(table) {
  let token,
    seen = new Set(),
    out = new Map();
  do {
    let params = { pageSize: pageSizes.get(table)||200 };
    if (token !== undefined) params.pageToken = token;
    if(pageInFlight.has(table))throw Error("上次分页请求仍未返回，等待重试");
    const request=Promise.resolve().then(()=>table.getRecordsByPage(params));
    pageInFlight.set(table,request);
    request.finally(()=>{if(pageInFlight.get(table)===request)pageInFlight.delete(table)}).catch(()=>{});
    let p;
    try{p=await withTimeout(request,12000,"getRecordsByPage 超时")}
    catch(e){pageSizes.set(table,Math.max(50,Math.floor(params.pageSize/2)));throw e}
    if (!p || !Array.isArray(p.records) || typeof p.hasMore !== "boolean")
      throw Error("分页返回异常，已暂停本轮");
    for (const r of p.records) {
      if (!r.recordId || !r.fields) throw Error("记录格式异常");
      out.set(r.recordId, r);
    }
    if (!p.hasMore) {
      if (typeof p.total === "number" && out.size !== p.total)
        throw Error("记录数量不完整");
      const result = [...out.values()];
      if (typeof p.total !== "number") result.noTotal = true;
      return result;
    }
    token = p.pageToken;
    if (token == null || seen.has(token)) throw Error("分页标记错误");
    seen.add(token);
  } while (true);
}
export function withTimeout(promise, ms, message = "读取超时") {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(message)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

export async function currentUser(bridge) {
  try {
    const id = await withTimeout(bridge.getBaseUserId(), 5000);
    return typeof id === "string" && id.trim() === id ? id : "";
  } catch {
    return "";
  }
}

export async function readRows(table, fields, grades = GRADES, alive = () => true, stage=()=>{}) {
  const raw = await allRecords(table),
    out = [];
  stage("getCellString / getCellValue");
  let fieldPromise;
  const columns=new Map();
  if(raw.length>=200){
    for(const key of ["s","g","n","size","shape"]){
      if(!fields[key])continue;
      const need=raw.filter(r=>key==="s" ? r.fields[fields.s]===undefined :
        textVal(r.fields[fields.s])==="待领取" && r.fields[fields[key]]===undefined);
      if(need.length>6 && alive()){
        try{columns.set(fields[key],await columnValues(table,fields[key],true,alive,3000))}
        catch{columns.set(fields[key],new Map())}
      }
    }
  }
  for (let i = 0; i < raw.length; i += 12) {
    if(!alive()) throw Error("扫描超时或已取消");
    const part = await Promise.all(
      raw.slice(i, i + 12).map(async (r) => {
        const value = async (id) => {
          let v = r.fields[id];
          if(columns.has(id)&&columns.get(id).has(r.recordId)){const x=columns.get(id).get(r.recordId);if(x===undefined)throw Error("字段未读");return normalize(x)}
          if(columns.has(id)&&v===undefined)throw Error("字段缺失");
          if (Array.isArray(v) && v.length && v.every(x=>typeof x?.text==="string")) return normalize(v.map(x=>x.text).join(""));
          if (v === null || (v===undefined && !Object.keys(r.fields).length)) return "";
          if (
            v === undefined ||
            (typeof v === "object" && !("text" in v) && !("name" in v))
          )
            {const x=await withTimeout(table.getCellString(id, r.recordId),2500);if(x===undefined)throw Error("字段未读");return normalize(x)}
          return textVal(v);
        };
        let s;
        try {
          s = await value(fields.s);
        } catch {
          s = "未能读取";
        }
        let g = textVal(r.fields[fields.g]),gradeUnknown=false;
        if(s==="待领取"&&!GRADES.includes(g)){
          try{g=await value(fields.g)}catch{g="";gradeUnknown=true}
        }
        let demandState, demand={};
        if(s==="待领取"&&fields.n){
          let failed=false;
          const keys=["n","size","shape"].filter(k=>fields[k]);
          for(const k of keys){try{demand[k]=await value(fields[k])}catch{failed=true}}
          const n=Number(demand.n);
          demandState=failed?"unknown":Number.isSafeInteger(n)&&n>0&&keys.filter(k=>k!=="n").every(k=>!!demand[k]?.trim())?"complete":keys.every(k=>!demand[k]?.trim())?"blank":"partial";
        }
        const str = (k) => {
          const v = r.fields[fields[k]];
          return Array.isArray(v) ? v.map(textVal).join("") : textVal(v);
        };
        const base = {
          id: r.recordId,
          g,
          s,
          n: Number(demand.n??str("n")),demandState,gradeUnknown,shape:demand.shape??str("shape"),
          size: demand.size??str("size"),date:str("date"),
          reporter: str("reporter"),
          store: str("store"),
          cat: str("cat"),
          statusUnknown: s === "未能读取" || (!s && Object.values(r.fields).some(
            (v) => v != null && v !== "" && (!Array.isArray(v) || v.length > 0),
          )),
        };

        try {
          const a = r.fields[fields.a];
          if (a != null && a !== "") return { ...base, a: users(a) };
        } catch {}
        if (s !== "待领取")
          return { ...base, a: [], artistUnknown: true, artistSkipped: true };
        // Only candidate records need slow individual artist reads. Never infer vacancy from unknown.
        try {
          const a = await withTimeout(table.getCellValue(fields.a, r.recordId),2500);
          return { ...base, a: users(a) };
        } catch {}
        try {
          fieldPromise ??= table.getFieldById(fields.a);
          const f = await withTimeout(fieldPromise,2500);
          const a = await withTimeout(f.getValue(r.recordId),2500);
          return { ...base, a: users(a) };
        } catch {}
        return { ...base, a: [], artistUnknown: true };
      }),
    );
    out.push(...part);
  }
  if (raw.noTotal) out.noTotal = true;
  return out;
}
export const CAP = 3;
export const chinaDay = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export function readLedger(storage, key) {
  const raw = storage.getItem(key);
  if (raw === null) return {};
  const v = JSON.parse(raw);
  if (
    !v ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    Object.values(v).some(
      (x) =>
        !x ||
        !["auto", "manual"].includes(x.kind) ||
        !["pending", "confirmed", "failed", "skipped"].includes(x.state),
    )
  )
    throw Error("额度记录异常");
  return v;
}
export function quota(ledger) {
  return Object.values(ledger).filter(
    (x) => x.kind === "auto" && x.state === "confirmed",
  ).length;
}
export function blocked(ledger) {
  return Object.values(ledger).some(
    (x) => x.state === "pending" || x.state === "failed",
  );
}
export function canAttempt(ledger, id, kind) {
  return (
    !blocked(ledger) &&
    !Object.hasOwn(ledger, id) &&
    (kind !== "auto" || quota(ledger) < CAP)
  );
}
export function verifyClaim(artist, status, self) {
  const a = users(artist);
  if (a.length !== 1 || a[0].id !== self) return "conflict";
  return ["制作中", "待审核", "已完成"].includes(normalize(status)) ? "confirmed" : "waiting";
}
// 补读已完成记录，单独运行，不占用监测队列。
export async function fillCompleted(rows, table, f, me, alive, onFailure=()=>{}) {
  const done = rows.filter((x) => x.s === "已完成" || x.statusUnknown);
  if(done.length>=30 && table.getFieldById) return batchCompleted(done,table,f,me,alive,onFailure);
  const priority=r=>r.s==="已完成" && r.a?.some(a=>a.id===me) ? 0 : r.statusUnknown ? 2 : 1;
  done.sort((a,b)=>priority(a)-priority(b));
  let i = 0;
  async function worker() {
    while (i < done.length && alive()) {
      const r = done[i++];
      if (r.statusUnknown) {
        try {
          const status = normalize(await withTimeout(table.getCellString(f.s, r.id),3500));
          if (!status || status === "未能读取" || !alive()) continue;
          r.s = status;
          r.statusUnknown = false;
        } catch {
          continue;
        }
      }
      if (r.s !== "已完成") continue;
      if (r.artistUnknown || !r.a?.length) {
        try {
          const artists = users(await withTimeout(table.getCellValue(f.a, r.id),3500));
          if (!alive()) return;
          r.a = artists;
          r.artistUnknown = false;
        } catch {
          continue;
        }
      }
      if (r.a.length === 1 && r.a[0].id === me) {
        if (!GRADES.includes(r.g)) {
          try {
            const grade = normalize(await withTimeout(table.getCellString(f.g, r.id),3500));
            if (alive()) r.g = grade;
          } catch {}
        }
        if ((!Number.isSafeInteger(r.n) || r.n <= 0) && f.n && alive()) {
          try {
            const qty = Number(await withTimeout(table.getCellString(f.n, r.id),3500));
            if (alive()) r.n = qty;
          } catch {}
        }
        for (const k of ["reporter","store"]) {
          if (!f[k] || r[k] || !alive()) continue;
          try { r[k] = normalize(await withTimeout(table.getCellString(f[k], r.id),3500)); } catch {}
        }
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
}
export function mapFields(meta) {
  function pick(title, required = false) {
    const found = meta.filter(
      (e) => normalize(e.name).split(/[（(]/)[0].trim() === title,
    );
    if (found.length === 1) return found[0].id;
    if (required) throw Error("请检查字段是否唯一且可读 " + title);
  }
  return {
    s: pick("状态", true),
    a: pick("外包画师", true),
    g: pick("难易度", true),
    cat: pick("产品品类"),
    n: pick("需求张数"),
    size: pick("产品尺寸"),shape: pick("版型要求"),date:pick("提报日期"),
    reporter: pick("提报人员"),
    store: pick("店铺"),
  };
}
// The SDK returns view-record ordering, not UI row labels. Only derive a view-group
// ordinal when the grouping and all relevant records can be verified.
export async function viewOrdinals(table, selection, rows, fields, me) {
  try {
    if (!selection?.viewId || rows.noTotal) return new Map();
    const view = await table.getViewById(selection.viewId);
    const meta = await view.getMeta(), groups = meta.property?.groupInfo;
    if (!Array.isArray(groups) || groups.length < 1 || groups.length > 2 ||
      groups[0].fieldId !== fields.s || (groups.length === 2 && groups[1].fieldId !== fields.a) ||
      meta.type !== 1 || meta.property?.hierarchyConfig?.fieldId) return new Map();
    const byId = new Map(rows.map(r=>[r.id,r]));
    let pageToken, seen = new Set(), tokens = new Set(), ids = [];
    do {
      const p=await table.getRecordIdListByPage({viewId:selection.viewId,pageSize:200,...(pageToken==null?{}:{pageToken})});
      if(!Array.isArray(p.recordIds)||typeof p.hasMore!=="boolean")return new Map();
      for(const id of p.recordIds){if(seen.has(id)||!byId.has(id))return new Map();seen.add(id);ids.push(id)}
      if(!p.hasMore){if(typeof p.total!=="number"||p.total!==ids.length)return new Map();break}
      if(!p.pageToken||tokens.has(p.pageToken))return new Map();tokens.add(p.pageToken);pageToken=p.pageToken;
    }while(true);
    const result=new Map();
    if(me && groups.length===2){
      const completed=ids.map(id=>byId.get(id)).filter(r=>r.s==="已完成");
      if(!ids.some(id=>byId.get(id).statusUnknown)&&completed.every(r=>!r.artistUnknown && r.a.length<=1)){
        completed.filter(r=>r.a[0]?.id===me).forEach((r,i)=>result.set(r.id,i+1));
      }
    }
    if(ids.some(id=>byId.get(id).statusUnknown))return new Map();
    const waiting=ids.map(id=>byId.get(id)).filter(r=>r.s==="待领取");
    if(groups.length===2 && waiting.some(r=>r.artistUnknown))return result;
    waiting.filter(r=>groups.length===1||!r.a.length).forEach((r,i)=>result.set(r.id,i+1));
    return result;
  } catch {return new Map()}
}
// Read only missing columns, in SDK-sized pages. Never join on row position.
export async function columnValues(table, fieldId, asText, alive, limit=5000) {
  const values=new Map(), seen=new Set();
  const field=await withTimeout(table.getFieldById(fieldId),limit);
  let pageToken;
  while(alive()){
    const page=await withTimeout(field.getFieldValueListByPage({
      pageSize:200,stringValue:asText,...(pageToken==null?{}:{pageToken})
    }),limit);
    if(!Array.isArray(page?.fieldValues)||typeof page.hasMore!=="boolean")throw Error("字段分页格式异常");
    for(const {recordId,value} of page.fieldValues){
      if(!recordId || values.has(recordId))throw Error("字段分页重复");
      values.set(recordId,value);
    }
    if(!page.hasMore)return values;
    pageToken=page.pageToken;
    if(pageToken==null||seen.has(pageToken))throw Error("字段分页标记错误");
    seen.add(pageToken);
  }
  throw Error("字段补读取消");
}

async function batchCompleted(done,table,f,me,alive,onFailure){
  const mine=r=>r.s==="已完成" && !r.artistUnknown && r.a?.length===1 && r.a[0].id===me;
  const read=async(k,targets,set)=>{
    if(!alive()||!f[k]||!targets.length)return;
    try{
      const data=await columnValues(table,f[k],k!=="a",alive,3000);
      if(!alive())return;
      for(const row of targets)if(data.has(row.id))set(row,data.get(row.id));
    }catch(e){if(alive())onFailure("getFieldValueListByPage/"+k,e)}
  };
  const basics=async list=>{
    await read("g",list.filter(r=>!GRADES.includes(r.g)),(r,v)=>{r.g=normalize(v)});
    await read("n",list.filter(r=>!Number.isSafeInteger(r.n)||r.n<=0),(r,v)=>{r.n=Number(v)});
  };
  const known=done.filter(mine);
  await basics(known);
  await read("s",done.filter(r=>r.statusUnknown),(r,v)=>{
    if(normalize(v)){r.s=normalize(v);r.statusUnknown=false}
  });
  await read("a",done.filter(r=>r.s==="已完成"&&(r.artistUnknown||!r.a?.length)),(r,v)=>{
    try{r.a=users(v);r.artistUnknown=false}catch{}
  });
  const first=new Set(known);
  await basics(done.filter(r=>mine(r)&&!first.has(r)));
  for(const k of ["reporter","store"])
    await read(k,done.filter(r=>mine(r)&&!r[k]),(r,v)=>{r[k]=normalize(v)});
}

