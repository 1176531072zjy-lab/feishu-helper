import { reconcile } from "./review.js";
import { fillCompleted, withTimeout } from "./core.js";
import { estimate, format, settlementGroups, summary } from "./money.js";

export function incomeDisplay(result, identity) {
  if (!identity) return { value: "—", hint: "身份未确认", detail: "请停止监测后重新连接飞书账号。" };
  if (!result) return { value: "—", hint: "核算中", detail: "正在核算当前表格的本人已完成订单。" };
  if (result.complete && result.local) return {value:"¥"+format(result.amount),hint:"含本地修正",detail:"含税合计含本地修正，请与表格核对。"};
  if (result.complete) {
    const tax = estimate(result.amount);
    return tax
      ? { value: "¥" + format(tax.net), hint: "当前表格", detail: "按当前表本人已完成订单合并一次估算，以财务确认为准。" }
      : { value: "—", hint: "需核对", detail: "金额处在税费估算边界或超出范围，请向财务核对。" };
  }
  if (result.stale) {
    return {
      value: result.count ? "¥" + format(result.amount) : "—",
      hint: "上次小计",
      detail: "本轮读取失败，显示上次已核实的含税金额，等待重试。",
    };
  }
  const reason = result.timedOut ? "补读超时" : result.loading ? "正在补读" : "待核对";
  const detail = reason + "，已核实 " + result.count + " 单。" +
    (result.missing ? "另有 " + result.missing + " 条待核对。" : "") +
    "含税小计仅含已核实订单。";
  return {
    value: result.count ? "¥" + format(result.amount) : "—",
    hint: result.count ? "含税小计" : reason,
    detail,
  };
}

// A scan owns its snapshot. Late replies can never commit into a newer scan.
export async function calculateIncome(rows, table, fields, identity, alive, publish, deadline = 30000, storage, onFailure) {
  const copy = rows.filter(r => r.s === "已完成" || r.statusUnknown).map(r => ({ ...r }));
  let running = true;
  const valid = () => running && alive();
  const result = () => {
    const {data,issues,adjusted}=reconcile(copy,identity,storage);
    const totals=summary(data,identity);
    return {...totals,...settlementGroups(data,identity),issues,adjusted,complete:totals.complete&&!issues.length};
  };
  const first = result();
  if (!identity || !valid()) return;
  const hasDetails = fields.reporter || fields.store;
  if (first.complete && (!first.groupMissing || !hasDetails)) {
    publish(first);
    return;
  }
  publish({ ...first, loading: true });
  try {
    await withTimeout(fillCompleted(copy, table, fields, identity, valid, onFailure), deadline);
    if (valid()) publish(result());
  } catch {
    if (valid()) publish({ ...result(), complete: false, timedOut: true });
  } finally {
    running = false;
  }
}

