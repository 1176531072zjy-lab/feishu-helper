import { currentUser, eligible, normalize, users, withTimeout } from "./core.js";

export function modeReason({active, scanned, identity}, mode) {
  if (mode !== "manual") return "自动接单已关闭";
  if (!identity) return "请重新连接以确认账号";
  if (!active) return "启动监测后可使用辅助接单";
  if (!scanned) return "等待首次扫描";
  return "";
}

// Navigation only. Feishu owns the editor and all permission checks.
export async function locate({sdk, table, tableId, fields, row, identity, valid}) {
  if (!identity || !valid()) return false;
  const [selection, who, grade, status, artist] = await withTimeout(Promise.all([
    sdk.base.getSelection(), currentUser(sdk.bridge),
    table.getCellString(fields.g, row.id), table.getCellString(fields.s, row.id),
    table.getCellValue(fields.a, row.id),
  ]), 8000);
  if (!valid() || selection?.tableId !== tableId || identity !== who ||
      normalize(grade) !== row.g ||
      !eligible({g:row.g,s:normalize(status),a:users(artist)})) return false;
  const opened = await sdk.ui.showRecordDetailDialog({tableId, recordId:row.id});
  if (opened === false) throw Error("无法打开详情");
  return true;
}
