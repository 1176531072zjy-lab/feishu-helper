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
