// Local account/Base/table-disjoint preference, never a Feishu write.
const KEY = "not-interested-v1";
export function readIgnored(storage) {
  if (!storage) return null;
  try {
    const raw=storage.getItem(KEY);
    if(raw===null)return new Set();
    const arr=JSON.parse(raw);
    if(!Array.isArray(arr)||arr.some(x=>typeof x!=="string"||!x))return null;
    return new Set(arr);
  } catch {return null}
}
export function toggleIgnored(storage,id) {
  const values=readIgnored(storage);
  if(!values||typeof id!=="string"||!id)throw Error("本地偏好不可用");
  if(values.has(id))values.delete(id);else values.add(id);
  storage.setItem(KEY,JSON.stringify([...values]));
  return values.has(id);
}
export function interested(storage,id) {
  const values=readIgnored(storage);
  return !!values&&!values.has(id);
}
const LIKED="liked-v1";
export function readLiked(storage){
 if(!storage)return null;
 try{const raw=storage.getItem(LIKED);if(raw===null)return new Set();const a=JSON.parse(raw);return Array.isArray(a)&&a.every(x=>typeof x==="string"&&x)?new Set(a):null}catch{return null}
}
export function preference(storage,id){
 const ignored=readIgnored(storage),liked=readLiked(storage);
 return !ignored||!liked?"unknown":ignored.has(id)?"disliked":liked.has(id)?"liked":"normal";
}
export function swipePreference(storage,id,direction){
 const ignored=readIgnored(storage),liked=readLiked(storage);
 if(!ignored||!liked||!id)throw Error("本地偏好不可用");
 const current=preference(storage,id),next=direction==="right"?(current==="disliked"?"normal":"liked"):(current==="liked"?"normal":"disliked");
 // Write ignored first for fail-closed eligibility; keep existing V4.6.2 key.
 if(next==="disliked")ignored.add(id);else ignored.delete(id);
 if(next==="liked")liked.add(id);else liked.delete(id);
 storage.setItem(KEY,JSON.stringify([...ignored]));storage.setItem(LIKED,JSON.stringify([...liked]));
 return next;
}
export function orderPriority(rows,storage,onlyLiked=false){
 return rows.filter(r=>{const p=preference(storage,r.id);return p!=="disliked"&&p!=="unknown"&&(!onlyLiked||p==="liked")})
 .sort((a,b)=>Number(preference(storage,b.id)==="liked")-Number(preference(storage,a.id)==="liked"));
}
export function canClaimOrder(r,grades,eligible){
 return !!r&&(!r.demandState||r.demandState==="complete")&&!r.gradeUnknown&&Number.isSafeInteger(r.n)&&r.n>0&&eligible(r,grades);
}

// Single click toggles dislike, double click toggles like. Reuses previous persisted IDs.
export function clickPreference(storage,id,kind){
 const ignored=readIgnored(storage),liked=readLiked(storage);if(!ignored||!liked||!id)throw Error("本地偏好不可用");
 const target=kind==="double"?"liked":"disliked",next=preference(storage,id)===target?"normal":target;
 if(next==="disliked")ignored.add(id);else ignored.delete(id);if(next==="liked")liked.add(id);else liked.delete(id);
 storage.setItem(KEY,JSON.stringify([...ignored]));storage.setItem(LIKED,JSON.stringify([...liked]));return next;
}
export function visibleDemand(r){return r?.demandState==="complete"&&!r.gradeUnknown}
