import test from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "../src/review.js";
import { createExperimentalTestAssign,allowedTestTable } from "../src/test-writer.js";
import { scopeKey } from "../src/scope.js";
const mine={id:"r",g:"A",n:0,s:"已完成",a:[{id:"me"}]};
test("未知状态、未知画师、空画师、他人、多人均不是个人待核对",()=>{
  const foreign=[{...mine,statusUnknown:true},{...mine,artistUnknown:true},{...mine,a:[]},{...mine,a:[{id:"other"}]},{...mine,a:[{id:"me"},{id:"other"}]},{...mine,s:"待领取"}];
  assert.equal(reconcile(foreign,"me").issues.length,0);
  assert.equal(reconcile([mine,{...mine,id:"r2",g:""}],"me").issues.length,2);
});
test("确认本地修正后不反复出现相同差异，源值再变仍提示",()=>{
  const fix={g:"D",n:2,sourceG:"A",sourceN:0};
  const store={getItem:()=>JSON.stringify(fix)};
  assert.equal(reconcile([mine],"me",store).issues.length,0);
  assert.equal(reconcile([{...mine,n:3}],"me",store).issues.length,1);
});
test("测试名与 ID 双重验证，正式表禁止",async()=>{
  assert.equal(await allowedTestTable("synthetic-personal-table","测试-需求提报"),false);
  assert.equal(await allowedTestTable("company","测试-需求提报"),false);
  assert.equal(await allowedTestTable("synthetic-personal-table","正式表"),false);
});
for(const variant of ["valid","wrongTable","wrongBase","wrongIdentity","otherOwner","stop","changedGrade","wrongField","lastOwner"]){
 test("实验写入边界 "+variant,async()=>{
  let writes=[],reads=0;
  const tid="synthetic-personal-table",name="测试-需求提报";
  const request={tableId:tid,recordId:"r",artistField:"a",gradeField:"g",statusField:"s",grade:"B",identity:"me"};
  const sdk={base:{getSelection:()=>({tableId:variant==="wrongTable"?"company":tid,baseId:variant==="wrongBase"?"other":"base"})},bridge:{getBaseUserId:()=>variant==="wrongIdentity"?"other":"me"}};
  const table={getMeta:()=>({id:tid}),getName:()=>name,getCellString:k=>k==="g"?(variant==="changedGrade"?"C":"B"):"待领取",
    getCellValue:()=>{reads++;return variant==="otherOwner"||variant==="lastOwner"&&reads===2?[{id:"other"}]:[]},
    getFieldMetaList:()=>[{id:"a",type:variant==="wrongField"?1:11}],setCellValue:(...args)=>{writes.push(args);return true}};
  const result=await createExperimentalTestAssign((id,name)=>id===tid&&name==="测试-需求提报")(request,{sdk,table,scope:scopeKey("me","base",tid),scopeKey,valid:()=>variant!=="stop"});
  assert.equal(result,variant==="valid");assert.deepEqual(writes,variant==="valid"?[["a","r",[{id:"me"}]]]:[]);
 });
}
import { readFormalAttempts, reserveFormalAttempt, formalSelectionAllowed, FORMAL_TEST_LIMIT, FORMAL_TEST_NAME } from "../src/formal-test.js";
test("正式表测试次数在刷新后仍累计，最多两次尝试，同单不重试",()=>{
  const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  assert.deepEqual(readFormalAttempts(storage),[]);
  assert.equal(reserveFormalAttempt(storage,"r1"),true);
  assert.equal(reserveFormalAttempt(storage,"r1"),false);
  assert.equal(reserveFormalAttempt(storage,"r2"),true);
  assert.equal(readFormalAttempts(storage).length,FORMAL_TEST_LIMIT);
  assert.equal(reserveFormalAttempt(storage,"r3"),false);
  assert.throws(()=>readFormalAttempts({getItem:()=>"{broken"}));
});
test("正式表受控测试必须在指定表、前台、同一作用域、同一天和已选记录",()=>{
  const x={name:FORMAL_TEST_NAME,scope:"me-base-table",day:"d1",consent:{scope:"me-base-table",day:"d1",ids:new Set(["r1","r2"])},recordId:"r1",active:true,visible:true};
  assert.equal(formalSelectionAllowed(x),true);
  for(const p of [{name:"其他表"},{scope:"other"},{day:"d2"},{consent:null},{recordId:"r3"},{active:false},{visible:false}])assert.equal(formalSelectionAllowed({...x,...p}),false);
});

import {readIgnored,toggleIgnored,interested} from "../src/interest.js";
import {localScope as interestScope} from "../src/scope.js";
test("不感兴趣按账号、Base、表隔离，刷新保留并可恢复",()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const a=interestScope(storage,"accountA:table1"),b=interestScope(storage,"accountB:table1"),c=interestScope(storage,"accountA:table2");
 assert.equal(toggleIgnored(a,"r1"),true);
 assert.equal(interested(interestScope(storage,"accountA:table1"),"r1"),false);
 assert.equal(interested(b,"r1"),true);assert.equal(interested(c,"r1"),true);
 assert.equal(toggleIgnored(a,"r1"),false);assert.equal(interested(a,"r1"),true);
 assert.equal(readIgnored(null),null);assert.equal(interested(null,"r1"),false);
});

import {describeOrder,appendLog as appendDetailLog,readLogs as readDetailLogs} from "../src/logs.js";
test("日志保留实际读到的订单描述，不编造行号或缺失信息",()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const detail=describeOrder({g:"C+",n:4,cat:"长方形",size:"80x160",store:"合成店"});
 assert.equal(detail,"C+级 · 4张 · 长方形 · 80x160 · 店铺：合成店");
 const now=Date.now();appendDetailLog(storage,"领取异常",now,"r1",detail);
 assert.equal(readDetailLogs(storage,now)[0].detail,detail);
 assert.equal(describeOrder(null),"");
});

test("V4.6.4 偏好三态、排序、反向滑动和未完整订单阻断",async()=>{
 const {swipePreference,preference,orderPriority,canClaimOrder}=await import("../src/interest.js");
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
 const rows=[{id:"a"},{id:"b"},{id:"c"}];
 assert.equal(swipePreference(storage,"b","right"),"liked");
 assert.equal(swipePreference(storage,"c","left"),"disliked");
 assert.deepEqual(orderPriority(rows,storage).map(r=>r.id),["b","a"]);
 assert.deepEqual(orderPriority(rows,storage,true).map(r=>r.id),["b"]);
 assert.equal(swipePreference(storage,"b","left"),"normal");
 assert.equal(swipePreference(storage,"c","right"),"normal");
 assert.equal(preference(storage,"c"),"normal");
 assert.equal(canClaimOrder({n:0},[],()=>true),false);
 assert.equal(canClaimOrder({n:2},[],()=>true),true);
});

test("V4.6.5 单击与双击独立切换；空白及读取异常不进入候选",async()=>{
 const {clickPreference,preference,visibleDemand,canClaimOrder}=await import("../src/interest.js");
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
 assert.equal(clickPreference(storage,"r","single"),"disliked");
 assert.equal(clickPreference(storage,"r","single"),"normal");
 assert.equal(clickPreference(storage,"r","double"),"liked");
 assert.equal(clickPreference(storage,"r","double"),"normal");
 assert.equal(preference(storage,"r"),"normal");
 for(const demandState of ["blank","partial","unknown"]){assert.equal(visibleDemand({demandState}),false);assert.equal(canClaimOrder({demandState,n:2},[],()=>true),false)}
 assert.equal(visibleDemand({demandState:"complete",gradeUnknown:true}),false);
 assert.equal(visibleDemand({demandState:"complete"}),true);
});
test("V4.6.5 需求字段按记录ID读取，区分空白与失败",async()=>{
 const {readRows}=await import("../src/core.js");
 const rows=[
  {recordId:"full",fields:{s:"待领取",g:null,a:[],n:2,size:"60×90",shape:"长方形"}},
  {recordId:"blank",fields:{s:"待领取",g:null,a:[],n:null,size:null,shape:null}},
  {recordId:"partial",fields:{s:"待领取",g:null,a:[],n:2,size:null,shape:"长方形"}},
  {recordId:"fallback",fields:{s:"待领取",g:"A",a:[],n:1,shape:"长方形"}},
  {recordId:"fail",fields:{s:"待领取",g:"A",a:[],n:1,shape:"长方形"}}
 ];
 const table={getRecordsByPage:async()=>({records:rows,total:rows.length,hasMore:false}),getCellString:async(k,id)=>{if(id==="fallback"&&k==="size")return "80×160";throw Error("timeout")}};
 const actual=await readRows(table,{s:"s",g:"g",a:"a",n:"n",size:"size",shape:"shape"});
 assert.deepEqual(actual.map(r=>r.demandState),["complete","blank","partial","complete","unknown"]);
 assert.equal(actual[3].size,"80×160");
});
