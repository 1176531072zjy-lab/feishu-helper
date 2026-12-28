import test from "node:test";
import assert from "node:assert/strict";
import {scopeKey,localScope,cachedIncome,failure} from "../src/scope.js";
import {readRows,fillCompleted} from "../src/core.js";
import {summary,detailAmount} from "../src/money.js";
import {reconcile} from "../src/review.js";
import {appendLog,readLogs,LOG_KEY} from "../src/logs.js";
const db=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test("账号、Base、数据表任一变化均隔离，旧日志不迁移",()=>{
  const storage=db();appendLog(storage,"legacy");
  const [a,...rest]=[["u","b","t"],["v","b","t"],["u","c","t"],["u","b","s"]].map(x=>localScope(storage,scopeKey(...x)));
  appendLog(a,"one");
  for(const b of rest){assert.equal(readLogs(b).length,0);appendLog(b,"two")}
  a.removeItem(LOG_KEY);
  assert.equal(readLogs(storage)[0].message,"legacy");
  assert.ok(rest.every(x=>readLogs(x)[0].message==="two"));
  assert.throws(()=>appendLog(localScope(storage,scopeKey("","b","t")),"blocked"));
});
test("缓存仅同月一天有效且不当成实时",()=>{
  const s=db(),x={amount:200,count:1,qty:1,at:Date.now(),month:"m"};
  s.setItem("income",JSON.stringify(x));
  assert.equal(cachedIncome(s,"m").stale,true);
  assert.equal(cachedIncome(s,"n"),null);
  s.setItem("income",JSON.stringify({...x,at:x.at-86400001}));
  assert.equal(cachedIncome(s,"m"),null);
});
for(const size of [369,1000])test("分页、去重与空白待领取行 "+size,async()=>{
  let cells=0;
  const records=Array.from({length:size},(_,i)=>({recordId:"r"+i,fields:i?{s:"待领取"}:{s:"已完成",a:[{id:"me"}],g:"A+",n:2}}));
  records.push(records[0]);
  const table={getRecordsByPage:async({pageToken:i=0,pageSize:n})=>({records:records.slice(i,i+n),pageToken:i+n,total:size,hasMore:i+n<records.length}),getCellString(){cells++;return ""}};
  const rows=await readRows(table,{s:"s",a:"a",g:"g",n:"n"});
  assert.equal(rows.length,size);assert.equal(cells,0);assert.equal(summary(rows,"me").amount,9000);
});
test("本人已完成补读在缺失状态之前",async()=>{
  const calls=[];
  await fillCompleted([{id:"bad",statusUnknown:true},{id:"mine",a:[{id:"me"}],s:"已完成",n:1}],{getCellString:(k,id)=>{calls.push(id);return "D"}},{s:"s",g:"g"},"me",()=>true);
  assert.equal(calls[0],"mine");
});
test("修正只对已完成本人单生效，系统差异提示且金额不重复",()=>{
  const x={id:"r",g:"D",n:0,s:"已完成",a:[{id:"me"}]},s=db();
  assert.equal(reconcile([x],"me",s).issues.length,1);
  s.setItem("fix:r",JSON.stringify({g:"D",n:2}));
  const y=reconcile([x],"me",s);
  assert.equal(summary(y.data,"me").amount,2000);assert.equal(y.issues.length,0);
  assert.equal(reconcile([{...x,n:3}],"me",s).issues.length,1);
  for(const r of [{...x,a:[]},{...x,a:[{id:"other"}]},{...x,s:"制作中"}]) assert.equal(reconcile([r],"me",s).adjusted.length,0);
});
test("独立明细统一按等级和张数计价",()=>{
  assert.equal(detailAmount("甲-店-A+","2"),"90.00");
  assert.equal(detailAmount("甲-店-A+","1"),"45.00");
  assert.equal(detailAmount("甲-店-A","2.5"),"");
});
test("错误日志只保留阶段和安全原因",()=>assert.equal(failure("getSelection",Error("network secret")),"getSelection · 网络异常"));
import {setupFollowUp} from "../src/follow.js";
test("手动提交后确认与冲突只读核对，单次报警，人工反馈清理",async()=>{
  const els={},store=db(),events=[];
  const reasons=[{value:"画师仍为空",checked:false},{value:"其他原因",checked:false}];
  globalThis.document={getElementById:id=>els[id]??={close(){},showModal(){},value:""},querySelectorAll:()=>reasons};
  try{
    let who="a";
    const f=setupFollowUp({context:()=>({user:"a",active:true,storage:store,verify:()=>true,fields:{},table:{
      getCellValue:()=>[{id:who}],getCellString:()=>"制作中"}}),log:()=>{},notify:(_,__,kind)=>events.push(kind)});
    f.reset();f.offer({id:"r",g:"A",n:1});
    await els.confirmNative.onclick();
    who="b";f.offer({id:"s",g:"B",n:1});await els.confirmNative.onclick();
    await els.confirmNative.onclick();assert.deepEqual(events,["success","conflict"]);
    assert.equal(JSON.parse(store.getItem("pending")).id,"s");
    els.noClaim.checked=true;reasons[1].checked=true;els.confirmResult.onclick();assert.ok(store.getItem("pending"));els.reason.value="测试失效";els.confirmResult.onclick();assert.equal(store.getItem("pending"),null);
  }finally{delete globalThis.document}
});
test("批量补读按记录 ID 关联，颠倒返回顺序仍排除同名画师",async()=>{
 const rows=Array.from({length:369},(_,i)=>({id:String(i),s:"已完成",g:"A",n:1,a:[],artistUnknown:true}));
 let calls=0;
 const t={getFieldById:()=>({getFieldValueListByPage:({pageToken=0})=>{
  calls++;return {fieldValues:rows.slice(pageToken,pageToken+200).reverse().map(r=>({recordId:r.id,value:[{id:r.id==="200"?"u":"other"}]})),pageToken:200,hasMore:!pageToken};
 }})};
 await fillCompleted(rows,t,{a:"a"},"u",()=>true);
 assert.equal(calls,2);assert.equal(summary(rows,"u").amount,4000);
});
