export const TTL = 72 * 60 * 60 * 1000;
export const LOG_KEY = "pgw-43-log";
export function pruneLogs(entries, now=Date.now()) {
  return (Array.isArray(entries)?entries:[]).filter(x=>x && Number.isFinite(x.at) && x.at>now-TTL && x.at<=now && typeof x.message==="string").sort((a,b)=>b.at-a.at).slice(0,2000);
}
export function readLogs(storage, now=Date.now()) {
  return pruneLogs(JSON.parse(storage.getItem(LOG_KEY)||"[]"),now);
}
export function appendLog(storage, message, now=Date.now(), recordId, detail="") {
  const list=readLogs(storage,now);
  if(list[0]?.message===message && list[0]?.recordId===recordId && (list[0]?.detail||"")===detail && now-list[0].at<60000) return list;
  const next=pruneLogs([{at:now,message,...(recordId?{recordId}:{}),...(detail?{detail}:{})},...list],now);
  storage.setItem(LOG_KEY,JSON.stringify(next));return next;
}

// Capture only fields already read from the current table. No extra SDK reads.
export function describeOrder(row) {
  if(!row)return "";
  const parts=[row.g&&row.g+"级",Number.isSafeInteger(row.n)&&row.n>0?row.n+"张":"",row.date,row.cat,row.size,row.reporter&&"提报："+row.reporter,row.store&&"店铺："+row.store].filter(Boolean);
  return parts.join(" · ").slice(0,800);
}
