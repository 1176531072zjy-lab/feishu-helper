import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { locate, modeReason } from "../src/assist.js";

test("辅助不依赖白名单、锁或额度，自动始终关闭",()=>{
  const ready={active:true, scanned:true, identity:"a"};
  assert.equal(modeReason(ready,"manual"),"");
  assert.ok(modeReason(ready,"auto"));
  for (const key of Object.keys(ready)) assert.ok(modeReason({...ready,[key]:false},"manual"));
});
for(const [scenario, patch] of Object.entries({
  正常:{}, 切表:{id:"other"}, 换号:{who:"b"}, 无身份:{who:""},
  已领:{artist:[{id:"b"}]}, 状态变化:{status:"制作中"}, 等级变化:{grade:"C"},
  停止监测:{stop:true}
})) test("原生定位 "+scenario,async()=>{
  const x={id:"t",who:"a",artist:null,status:"待领取",grade:"B",...patch};
  const calls=[];
  let checks=0;
  const sdk={base:{getSelection:()=>({tableId:x.id})},bridge:{getBaseUserId:()=>x.who},
    ui:{showRecordDetailDialog:p=>{calls.push(p);return true}}};
  const table={getCellString:k=>x[k],getCellValue:()=>x.artist};
  const result=await locate({sdk,table,tableId:"t",identity:"a",fields:{g:"grade",s:"status",a:"artist"},
    row:{id:"r",g:"B"},valid:()=>!x.stop || ++checks===1});
  assert.equal(result,scenario==="正常");
  assert.deepEqual(calls,result?[{tableId:"t",recordId:"r"}]:[]);
});
test("写入调用仅存在于隔离测试适配器",()=>{
  for(const name of readdirSync("src").filter(n=>n.endsWith(".js"))){
    const source=readFileSync("src/"+name,"utf8");
    if(name==="test-writer.js")assert.match(source,/allowedTestTable/);
    else assert.doesNotMatch(source,/\.(?:setCellValue|setRecords?|addRecords?|deleteRecords?|setValue)\s*\(/);
  }
});
