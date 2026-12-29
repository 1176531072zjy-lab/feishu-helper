import { eligible, normalize, users, currentUser, withTimeout } from "./core.js";

// Experimental writer: personal test table by default; a separate explicit
// allowTable predicate and consent guard are required for scoped formal tests.
// SDK cannot guarantee atomic ownership across accounts.
const TEST_TABLE_HASH="f178261f325329b29a10b1c99a81c13ccf1fe175c32b96e15ac214ea0a4d6cb5";
export async function allowedTestTable(id,name){
  if(name!=="测试-需求提报"||!crypto.subtle||typeof id!=="string"||!id)return false;
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(id));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("")===TEST_TABLE_HASH;
}
export function createExperimentalTestAssign(allowTable){return async function(request,{sdk,table,scope,scopeKey,valid}){
  const [ctx,meta,name,identity,grade,status,artist,fieldMeta,quantity,demandTexts]=await withTimeout(Promise.all([
    sdk.base.getSelection(),table.getMeta(),table.getName(),currentUser(sdk.bridge),
    table.getCellString(request.gradeField,request.recordId),
    table.getCellString(request.statusField,request.recordId),
    table.getCellValue(request.artistField,request.recordId),
    table.getFieldMetaList(),
    request.quantityField?table.getCellString(request.quantityField,request.recordId):null,
    Promise.all((request.requiredTextFields||[]).map(id=>table.getCellString(id,request.recordId)))
  ]),6000);
  if(!await allowTable(meta.id,name)||meta.id!==request.tableId||
    ctx.tableId!==meta.id||scopeKey(identity,ctx.baseId,ctx.tableId)!==scope||
    identity!==request.identity||normalize(grade)!==request.grade||
    (request.quantityField&&Number(quantity)!==request.quantity)||
    demandTexts.some((v,i)=>!normalize(v)||(request.expectedDemandTexts&&normalize(v)!==request.expectedDemandTexts[i]))||
    !fieldMeta.some(f=>f.id===request.artistField&&f.type===11)||
    !eligible({g:normalize(grade),s:normalize(status),a:users(artist)})||!valid())return false;
  // Last vacancy check minimizes the race but cannot eliminate it. The user must
  // explicitly choose an isolated test session. No retry, rollback, or status write.
  const owner=users(await withTimeout(table.getCellValue(request.artistField,request.recordId),3000));
  if(owner.length||!valid())return false;
  return table.setCellValue(request.artistField,request.recordId,[{id:identity}]);
}}
export const experimentalTestAssign=createExperimentalTestAssign(allowedTestTable);
