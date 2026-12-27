import test from "node:test";
import assert from "node:assert/strict";
import { currentUser, readRows, quota, canAttempt, blocked } from "../src/core.js";
import { calculateIncome, incomeDisplay } from "../src/income.js";
import { claimBlock, assignOnce } from "../src/claim.js";
import { prices, summary, settlementGroups } from "../src/money.js";

const fields = { s:"s", a:"a", g:"g", n:"n" };
const mine = { id:"me", name:"画师甲" };
const completed = { a:[mine], g:"B", n:2, s:"已完成" };
const records = (rows, extra = {}) => ({
  getRecordsByPage: async () => ({ records:rows, hasMore:false, total:new Set(rows.map(r => r.recordId)).size }),
  getCellString: async () => "",
  getCellValue: async () => [],
  ...extra,
});
const row = (recordId, fields) => ({ recordId, fields });
async function income(table, id = "me", deadline = 100) {
  const values = [];
  const rows = await readRows(table, fields);
  await calculateIncome(rows, table, fields, id, () => true, value => values.push(value), deadline);
  return values;
}

test("V4.4 计价基线 8 单 11 张 290 元，A 和 A+ 保持 40、45", () => {
  const rows = [["A",1],["A",1],["C+",2],["B+",1],["C",1],["D",1],["C+",1],["B",3]]
    .map(([g,n]) => ({ ...completed, g, n }));
  const totals = summary(rows, "me");
  assert.deepEqual(totals, { count:8, qty:11, amount:29000, missing:0, complete:true });
  assert.equal(incomeDisplay(totals, "me").value, "¥290.00");
  assert.equal(settlementGroups(rows,"me").groups.reduce((n, r) => n + r.amount, 0), 29000);
  assert.deepEqual(prices, {D:10,C:15,"C+":20,B:30,"B+":35,A:40,"A+":45});
  assert.equal(summary([{...completed,g:"A+",n:1}], "me").amount, 4500);
});

test("重复记录、同名异人、待审核与其他状态排除", async () => {
  const a = row("r1", completed);
  const values = await income(records([a,a,row("r2", {...completed,a:[{...mine,id:"other"}]}),row("r3",{...completed,s:"待审核"})]));
  assert.equal(values.at(-1).amount,6000);
  assert.equal(values.at(-1).count,1);
});

for (const key of ["s","a","g","n"]) {
  for (const reason of ["空值","读取失败"]) {
    test(key + " " + reason + " 时保留已核实金额", async () => {
      const bad = { ...completed, [key]:reason === "空值" ? null : undefined };
      const extra = reason === "空值" ? {} : {
        getCellString: async () => { throw Error("SDK"); },
        getCellValue: async () => { throw Error("SDK"); },
      };
      const values = await income(records([row("ok", completed),row("bad",bad)],extra));
      assert.equal(values.at(-1).missing,1);
      assert.equal(values.at(-1).complete,false);
      assert.equal(incomeDisplay(values.at(-1),"me").value,"¥60.00");
      assert.equal(incomeDisplay(values.at(-1),"me").hint,"含税小计");
    });
  }
}
test("补读超时保留正常收入，迟到的结果不会覆盖新扫描", async () => {
  let finish;
  const table = records([row("ok",completed),row("bad",{...completed,a:null})],{
    getCellValue: () => new Promise(resolve => {finish=resolve;}),
  });
  const result = await income(table,"me",10);
  assert.equal(result[0].amount,6000);
  assert.equal(result.at(-1).timedOut,true);
  finish([mine]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(result.length,2);
  assert.equal(result.at(-1).amount,6000);
});
test("状态、画师和数量补读恢复后只更新一次总额", async () => {
  const result = await income(records([row("a",completed),row("b",{...completed,s:null,a:null,n:null})],{
    getCellString: async k => k === "s" ? "已完成" : "1",
    getCellValue: async () => [mine],
  }));
  assert.equal(result[0].amount,6000);
  assert.equal(result.at(-1).amount,9000);
  assert.equal(result.at(-1).complete,true);
});
test("账号 ID 失败、无效、重连和切换账号", async () => {
  const bridge = { getBaseUserId:async () => {throw Error("SDK");} };
  assert.equal(await currentUser(bridge),"");
  bridge.getBaseUserId = async () => ({name:"画师甲"});
  assert.equal(await currentUser(bridge),"");
  bridge.getBaseUserId = async () => "me";
  const table = records([row("ok",completed)]);
  assert.equal((await income(table,await currentUser(bridge))).at(-1).amount,6000);
  bridge.getBaseUserId = async () => "other";
  assert.equal((await income(table,await currentUser(bridge))).at(-1).amount,0);
  assert.equal(incomeDisplay(null,"").value,"—");
});
test("缺少原子写入时两个模式均拒绝，正式表始终只读", async () => {
  const opts = {table:{},identity:"me",testOnly:true,active:true,scanned:true,ledger:{}};
  for (const mode of ["manual","auto"]) {
    assert.match(claimBlock({...opts,mode}),/条件写入/);
    assert.match(claimBlock({...opts,mode,testOnly:false,assign:()=>true}),/仅指定个人测试表/);
    assert.match(claimBlock({...opts,mode,identity:""}),/账号 ID/);
    assert.match(claimBlock({...opts,mode,active:false}),/启动监测/);
    assert.match(claimBlock({...opts,mode,ledger:null}),/额度/);
  }
  await assert.rejects(assignOnce(null,{},()=>{},()=>{}),/原子写入/);
});
test("模拟原子写入条件在最后一次读取后被另一账号抢占", async () => {
  let owner = "";
  let writes = 0;
  const assign = async ({identity}) => {
    owner = "other";
    if (owner !== "") return false;
    writes++;
    owner = identity;
    return true;
  };
  await assert.rejects(assignOnce(assign,{identity:"me"},()=>{},()=>{}),/条件已变化/);
  assert.equal(writes,0);
  assert.equal(owner,"other");
});
test("明确归属冲突立即停，超时不重写，未知记录阻止下一单", async () => {
  for (const conflict of [true,false]) {
    let calls=0, now=0;
    const read = async () => ({owner:[conflict?{id:"other"}:mine],status:"待领取"});
    await assert.rejects(assignOnce(async()=>{calls++;return true;},{identity:"me"},read,()=>{},{
      clock:()=>now, wait:ms=>{now+=ms;}, timeout:5000,
    }), conflict ? /冲突/ : /仍待核实/);
    assert.equal(calls,1);
    assert.equal(now,conflict?0:5000);
    assert.equal(blocked({r:{kind:"auto",state:"pending"}}),true);
  }
});
test("额度按已确认自动记录计数，与当前订单完成状态无关", () => {
  const ledger = Object.fromEntries(["one","two","three"].map(id=>[id,{kind:"auto",state:"confirmed"}]));
  assert.equal(quota(ledger),3);
  assert.equal(canAttempt(ledger,"four","auto"),false);
  assert.equal(canAttempt(ledger,"four","manual"),true);
  assert.equal(canAttempt(ledger,"one","manual"),false);
});
for (const threshold of [3000,4000]) {
  test("模拟 " + threshold + " ms 阈值下的正常及延迟联动", async () => {
    let marked=0, delays=[1000,1250,1500,1750,2000,2750,3250,3750,4250,5000];
    for (const delay of delays) {
      let now=0,writes=0;
      await assignOnce(async()=>{writes++;return true;},{identity:"me"},async()=>({
        owner:[mine],status:now>=delay?"制作中":"待领取",
      }),()=>{marked++;},{threshold,clock:()=>now,wait:ms=>{now+=ms;}});
      assert.equal(writes,1);
      assert.equal(now,delay);
    }
    assert.equal(marked,threshold===3000?4:2);
  });
}
test("无总数或扫描失败时保留上次小计，不展示为完整收入", () => {
  const snapshot = { ...summary([completed], "me"), complete:false, stale:true };
  assert.equal(incomeDisplay(snapshot, "me").value, "¥60.00");
  assert.equal(incomeDisplay(snapshot, "me").hint, "上次小计");
});
test("未确认归属的补读结束后若已切换身份，旧结果不可回写", async () => {
  let active = true;
  const results = [];
  const table = records([row("ok", completed), row("b", {...completed,a:null})],{
    getCellValue: async () => {active = false; return [mine];},
  });
  const rows = await readRows(table, fields);
  await calculateIncome(rows, table, fields, "me", () => active, result => results.push(result));
  assert.equal(results.length, 1);
  assert.equal(results[0].amount, 6000);
});
test("空白模板行与缺失状态的订单分开处理", async () => {
  const table = records([row("empty", {s:null,a:null,g:null,n:null}),row("a",completed)]);
  const result = await income(table);
  assert.equal(result.at(-1).complete,true);
  assert.equal(result.at(-1).amount,6000);
});
test("已确认订单快速流转到待审核或已完成仍保留领取结果", async () => {
  for (const status of ["待审核","已完成"]) {
    let calls=0;
    await assignOnce(async()=>{calls++;return true;}, {identity:"me"},async()=>({owner:[mine],status}),()=>{});
    assert.equal(calls,1);
  }
});

