import { CAP, blocked, quota, users, verifyClaim, withTimeout } from "./core.js";

// The published Base SDK exposes unconditional writes only. A real adapter
// must make the vacancy check and assignment one server-side operation.
export function claimBlock({ table, active, scanned, identity, testOnly, ledger, busy, unknown, mode, assign }) {
  if (!table) return "请先连接飞书数据表。";
  if (!identity) return "无法获取当前账号 ID，停止监测后重新连接。";
  if (!testOnly) return "仅指定个人测试表可领取，请检查表名、表格和画师字段。";
  if (!active) return "请先启动监测。";
  if (!scanned) return "等待首次完整扫描。";
  if (busy) return "正在等待飞书确认归属和状态。";
  if (!ledger) return "本地额度记录或跨标签页锁不可用。";
  if (blocked(ledger)) return "上次领取结果待复核，已暂停写入。";
  if (unknown) return "记录不完整或候选归属不明，等待重新扫描。";
  if (mode === "auto" && quota(ledger) >= CAP) return "今日自动额度已满，仍可手动领取。";
  if (!assign) return "飞书暂不支持条件写入，已暂停插件领取。请在表格中手动领取。";
  return "";
}

export async function confirmClaim(read, identity, onSlow, options = {}) {
  const { threshold = 4000, timeout = 15000, interval = 250,
    clock = () => performance.now(), wait = ms => new Promise(resolve => setTimeout(resolve, ms)) } = options;
  const start = clock();
  let slow = false;
  let confirmed = false;
  while (clock() - start < timeout) {
    const elapsed = clock() - start;
    if (!slow && elapsed >= threshold) {
      slow = true;
      onSlow();
    }
    const { owner, status } = await withTimeout(read(), timeout - elapsed, "归属复核超时");
    const outcome = verifyClaim(owner, status, identity);
    if (outcome === "conflict" && users(owner).length) throw Error("画师归属冲突");
    if (outcome === "confirmed") {
      if (confirmed) return;
      confirmed = true;
      continue;
    }
    confirmed = false;
    await wait(interval);
  }
  throw Error("领取结果仍待核实");
}

export async function assignOnce(assign, request, read, onSlow, options) {
  if (typeof assign !== "function") throw Error("缺少原子写入能力");
  const success = await withTimeout(assign(request), 12000, "写入结果待核实");
  if (success !== true) throw Error("订单条件已变化或写入结果不明");
  await confirmClaim(read, request.identity, onSlow, options);
}
