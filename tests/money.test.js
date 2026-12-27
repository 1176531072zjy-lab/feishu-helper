import test from "node:test";
import assert from "node:assert/strict";
import { estimate, cents, prices, summary, upper } from "../src/money.js";
import {
  mapFields,
  fillCompleted,
  eligible,
  canAttempt,
  blocked,
  quota,
  readLedger,
} from "../src/core.js";
const mine = { a: [{ id: "me" }], n: 1, g: "B", s: "已完成" };
test("仅统计本人已完成，不依赖完成日期和等级勾选", () => {
  const rows = Object.keys(prices).map((g) => ({ ...mine, g, n: 2 }));
  rows.push(
    { ...mine, s: "制作中" },
    { ...mine, s: "待审核" },
    { ...mine, a: [{ id: "b" }] },
  );
  assert.deepEqual(summary(rows, "me"), {
    count: 7,
    qty: 14,
    missing: 0,
    complete: true,
    amount: 39000,
  });
});
test("缺少关键数据、多人或未知归属时提示核对", () => {
  for (const r of [
    { n: 0 },
    { n: NaN },
    { artistUnknown: true },
    { g: "?" },
    { a: [{ id: "me" }, { id: "b" }] },
  ])
    assert.equal(summary([{ ...mine, ...r }], "me").complete, false);
  assert.equal(eligible({ ...mine, s: "制作中", a: [] }), false);
});
test("补读只针对完成记录，缺失画师读取不到时不算作本人", async () => {
  const rows = [{ s: "待审核" }, { id: "r", s: "已完成", artistUnknown: true }];
  await fillCompleted(
    rows,
    {
      getCellValue: async () => [{ id: "me" }],
      getCellString: async (k) => (k === "n" ? "29" : "B"),
    },
    { a: "a", n: "n", g: "g" },
    "me",
    () => true,
  );
  assert.equal(summary(rows, "me").amount, 87000);
});
test("七档价格、税费边界及超出估算区间", () => {
  assert.deepEqual(Object.values(prices), [10, 15, 20, 30, 35, 40, 45]);
  assert.equal(estimate(80000).net, 80000);
  assert.equal(estimate(87000).net, 85600);
  assert.equal(estimate(101000).vat, 1000);
  assert.equal(estimate(400000, "free").net, 336000);
  assert.equal(estimate(500000, "free").net, 420000);
  assert.equal(estimate(3000000), null);
  assert.throws(() => cents("0.009"));
});
test("人民币大写", () => {
  for (const [x, s] of [
    ["870", "捌佰柒拾元整"],
    ["10008.03", "壹万零捌元零叁分"],
    ["100000", "壹拾万元整"],
    ["120.52", "壹佰贰拾元伍角贰分"],
  ])
    assert.equal(upper(cents(x)), s);
});
test("跨月字段重新匹配及重复字段保护", () => {
  const meta = [
    "难易度（小怪）",
    "状态（7天内交付）",
    "外包画师",
    "产品尺寸",
    "需求张数",
    "产品品类",
  ].map((name, i) => ({ name, id: "f" + i }));
  assert.equal(mapFields(meta).size, "f3");
  assert.throws(() => mapFields([...meta, meta[0]]));
});
test("复核跳过后保留当天成功额度，禁止重复申请", () => {
  const l = readLedger(
    {
      getItem: () =>
        JSON.stringify({
          x: { kind: "auto", state: "confirmed" },
          y: { kind: "auto", state: "skipped" },
        }),
    },
    "a",
  );
  assert.equal(quota(l), 1);
  assert.equal(blocked(l), false);
  assert.equal(canAttempt(l, "y", "manual"), false);
});
test("已完成记录缺画师需核对，税费边界也不显示确定数字", () => {
  assert.equal(summary([{ ...mine, a: [] }], "me").complete, false);
  assert.equal(estimate(100000), null);
  assert.equal(estimate(99500).vat, 0);
});
