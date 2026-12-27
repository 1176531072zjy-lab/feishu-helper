import test from "node:test";
import assert from "node:assert/strict";
import {settlementGroups,summary} from "../src/money.js";
import {parseInvoice} from "../src/invoice.js";
import {viewOrdinals} from "../src/core.js";
import {appendLog,readLogs,TTL,LOG_KEY} from "../src/logs.js";
const mine={a:[{id:"me"}],s:"已完成",g:"C+",reporter:"提报员甲",store:"店铺甲",n:1};
test("group only completed current user, merge by reporter-store-grade, flag missing details",()=>{
 const rows=[mine,{...mine,n:2},{...mine,g:"B"},{...mine,store:""},{...mine,a:[{id:"other"}]},{...mine,s:"待审核"}];
 const g=settlementGroups(rows,"me");assert.equal(g.groups.length,3);assert.equal(g.groupMissing,1);assert.equal(g.groups[0].qty,3);assert.equal(g.groups[0].amount,6000);assert.equal(g.groups.reduce((n,r)=>n+r.amount,0),summary(rows,"me").amount);
});
test("invoice extraction only known labeled fields, not personal taxpayer IDs",()=>{
 const v=parseInvoice("电子发票\n发票号码：12345678901234567890 开票日期：2026年12月25日\n名称：测试公司 名称：样例人\n统一社会信用代码/纳税人识别号：AAAAAAAAAAAAAAAAAA 统一社会信用代码/纳税人识别号：BBBBBBBBBBBBBBBBBB\n合 计 ￥870.00 ￥0.00\n价税合计（大写）捌佰柒拾元整（小写）￥870.00\n征收率：免征\n代开税务机关名称：某某税务局\n税务机关代码：123456789\n设计服务费");
 assert.deepEqual(v,{invoice:"12345678901234567890",issued:"2026-12-25",buyer:"测试公司",name:"样例人",taxId:"AAAAAAAAAAAAAAAAAA",sellerTaxId:"BBBBBBBBBBBBBBBBBB",ticket:"870.00",vat:"0.00",rate:"免征",authority:"某某税务局",authorityCode:"123456789",category:"设计服务费"});
 assert.equal(parseInvoice("销售方：样例人\n纳税人识别号：BBBBBBBBBBBBBBBBBB").taxId,undefined);
 assert.equal(v.identity,undefined);assert.equal(v.personalBank,undefined);
});
test("72h log retention, dedupe and persistence",()=>{
 const s={data:{},getItem(k){return this.data[k]},setItem(k,v){this.data[k]=v}};
 const now=Date.now();appendLog(s,"old",now-TTL-1);appendLog(s,"new",now);appendLog(s,"new",now+1000);
 assert.deepEqual(readLogs(s,now+1000).map(x=>x.message),["new"]);
 assert.ok(s.data[LOG_KEY]);
});
test("group ordinal includes ungraded orders, fails closed if view/group unavailable",async()=>{
 const rows=[{id:"p",s:"待领取",a:[]},{id:"q",s:"待领取",a:[]},{id:"r",s:"已完成",a:[{id:"me"}]}];
 const t={getViewById:async()=>({getMeta:async()=>({type:1,property:{groupInfo:[{fieldId:"s"}]}})}),getRecordIdListByPage:async()=>({recordIds:["q","p","r"],total:3,hasMore:false})};
 assert.equal((await viewOrdinals(t,{viewId:"v"},rows,{s:"s"})).get("p"),2);
 assert.equal((await viewOrdinals(t,{},rows,{s:"s"})).size,0);
});
