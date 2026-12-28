export function scopeKey(user, base, table) {
  const ids = [user,base,table];
  return ids.every(x=>typeof x==="string" && x.trim()) ? "pgw45:"+JSON.stringify(ids) : "";
}
export function localScope(storage, key) {
  const name = k => {
    if (!key) throw Error("身份或表格未确认");
    return key+":"+k;
  };
  return {
    getItem:k=>storage.getItem(name(k)),
    setItem:(k,v)=>storage.setItem(name(k),v),
    removeItem:k=>storage.removeItem(name(k)),
  };
}
export function failure(stage, error) {
  const msg=String(error?.message||"");
  const why=/timeout|超时/i.test(msg)?"超时":/permission|权限|denied/i.test(msg)?"权限不足":
    /network|fetch|网络/i.test(msg)?"网络异常":/分页|数量|格式/.test(msg)?"返回数据不完整":"SDK 异常";
  return stage+" · "+why;
}
export function cachedIncome(storage, month) {
  try {
    const x=JSON.parse(storage.getItem("income"));
    if(x?.month===month && x.at<=Date.now() && x.at>Date.now()-86400000 &&
      [x.count,x.amount,x.qty].every(n=>Number.isSafeInteger(n)&&n>=0))
      return {...x,complete:false,stale:true,groups:[]};
  }catch{}
  return null;
}
