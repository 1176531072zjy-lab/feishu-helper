export const TTL = 72 * 60 * 60 * 1000;
export const LOG_KEY = "pgw-43-log";
export function pruneLogs(entries, now=Date.now()) {
  return (Array.isArray(entries)?entries:[]).filter(x=>x && Number.isFinite(x.at) && x.at>now-TTL && x.at<=now && typeof x.message==="string").sort((a,b)=>b.at-a.at).slice(0,2000);
}
export function readLogs(storage, now=Date.now()) {
  return pruneLogs(JSON.parse(storage.getItem(LOG_KEY)||"[]"),now);
}
export function appendLog(storage, message, now=Date.now(), recordId) {
  const list=readLogs(storage,now);
  if(list[0]?.message===message && list[0]?.recordId===recordId && now-list[0].at<60000) return list;
  const next=pruneLogs([{at:now,message,...(recordId?{recordId}:{})},...list],now);
  storage.setItem(LOG_KEY,JSON.stringify(next));return next;
}
