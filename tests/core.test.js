import test from "node:test";
import assert from "node:assert/strict";
import {
  GRADES,
  readRows,
  eligible,
  occupied,
  changes,
  allRecords,
} from "../src/core.js";
const select = (text) => ({ id: "opt-" + text, text });
function row(i, g = "", s = "待领取", a = []) {
  return {
    recordId: "rec" + i,
    fields: { g: g ? select(g) : null, s: select(s), a },
  };
}
test("263 records, paging, baseline changes, eligibility and occupied count", async () => {
  const raw = Array.from({ length: 263 }, (_, i) => row(i));
  raw[1] = row(1, "B", "待领取", [{ id: "me" }]);
  raw[2] = row(2, "C", "制作中", [{ id: "me" }]);
  raw[3] = row(3, "D", "待审核", [{ id: "me" }]);
  raw[4] = row(4, "A", "待领取", [{ id: "other" }]);
  raw[5] = row(5, "待定级，暂不可领取");
  raw[250] = row(250, "A+");
  const table = {
    getRecordsByPage: async ({ pageToken = 0, pageSize }) => ({
      records: raw.slice(pageToken, pageToken + pageSize),
      hasMore: pageToken + pageSize < raw.length,
      pageToken: pageToken + pageSize,
      total: raw.length,
    }),
    getCellString: async (id, r) =>
      raw.find((x) => x.recordId === r).fields[id]?.text || "",
    getCellValue: async (id, r) => raw.find((x) => x.recordId === r).fields[id],
  };
  let rows = await readRows(table, { g: "g", s: "s", a: "a" });
  assert.equal(rows.length, 263);
  assert.equal(occupied(rows, "me"), 2);
  assert.equal(rows.filter((r) => eligible(r, GRADES)).length, 1);
  let prev = new Map(rows.map((r) => [r.id, r.g]));
  raw[251] = row(251, "C+");
  raw[252] = row(252, "B", "待领取", [{ id: "other" }]);
  raw[253] = row(253, "B", "制作中");
  rows = await readRows(table, { g: "g", s: "s", a: "a" });
  assert.deepEqual(
    changes(prev, rows, GRADES).map((r) => r.id),
    ["rec251"],
  );
  assert.equal(
    changes(new Map(rows.map((r) => [r.id, r.g])), rows, GRADES).length,
    0,
  );
});
test("incomplete page fails closed", async () =>
  assert.rejects(
    allRecords({
      getRecordsByPage: async () => ({
        records: [],
        total: 263,
        hasMore: false,
      }),
    }),
  ));
test("repeated token fails closed", async () =>
  assert.rejects(
    allRecords({
      getRecordsByPage: async () => ({
        records: [],
        hasMore: true,
        pageToken: 1,
      }),
    }),
  ));
test("supports person object, fallback and fail closed per row", async () => {
  const raw = [
    row(0, "B"),
    row(1, "A"),
    row(2, "C"),
    row(3, "D"),
    row(4, "A+"),
  ];
  raw[0].fields.a = { id: "me" };
  raw[1].fields.a = { unexpected: true };
  raw[2].fields.a = { unexpected: true };
  raw[3].fields.a = { unexpected: true };
  const table = {
    getRecordsByPage: async () => ({ records: raw, total: 5, hasMore: false }),
    getCellValue: async (id, r) => (r === "rec1" ? [] : { unexpected: true }),
    getFieldById: async () => ({
      getValue: async (r) => (r === "rec2" ? [{ id: "other" }] : undefined),
    }),
  };
  const rows = await readRows(table, { g: "g", s: "s", a: "a" });
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.filter((r) => eligible(r)).map((r) => r.id),
    ["rec1", "rec4"],
  );
  assert.equal(rows[3].artistUnknown, true);
  assert.equal(occupied(rows, "me"), null);
});
test("status-first avoids individual artist calls for historical and ungraded rows", async () => {
  const raw = Array.from({ length: 262 }, (_, i) =>
    row(i, "B", "已完成", { masked: true }),
  );
  raw[259] = row(259, "", "待领取", { masked: true });
  raw[260] = row(260, "A", "待领取", { masked: true });
  raw[261] = row(261, "B", "待领取", { masked: true });
  let gets = 0;
  const t = {
    getRecordsByPage: async ({ pageToken = 0, pageSize }) => ({
      records: raw.slice(pageToken, pageToken + pageSize),
      hasMore: pageToken + pageSize < raw.length,
      pageToken: pageToken + pageSize,
      total: raw.length,
    }),
    getCellValue: async (id, r) => {
      gets++;
      return r === "rec260" ? [] : { masked: true };
    },
    getFieldById: async () => ({ getValue: async () => undefined }),
  };
  const rows = await readRows(t, { g: "g", s: "s", a: "a" });
  assert.equal(gets, 2);
  assert.equal(rows.length, 262);
  assert.equal(
    rows.filter((r) => r.artistUnknown && !r.artistSkipped).length,
    1,
  );
  assert.deepEqual(
    rows.filter((r) => eligible(r)).map((r) => r.id),
    ["rec260"],
  );
});
import {
  CAP,
  chinaDay,
  readLedger,
  quota,
  blocked,
  canAttempt,
  verifyClaim,
  candidateSnapshot,
} from "../src/core.js";
test("daily quota counts only confirmed automatic claims, survives reload and never permits same record again", () => {
  let saved = null;
  const storage = { getItem: () => saved };
  const l = {
    manual: { kind: "manual", state: "confirmed" },
    one: { kind: "auto", state: "confirmed" },
    two: { kind: "auto", state: "confirmed" },
  };
  saved = JSON.stringify(l);
  assert.equal(quota(readLedger(storage, "x")), 2);
  assert.equal(canAttempt(l, "one", "auto"), false);
  l.three = { kind: "auto", state: "confirmed" };
  saved = JSON.stringify(l);
  assert.equal(quota(readLedger(storage, "x")), CAP);
  assert.equal(canAttempt(l, "four", "auto"), false);
  assert.equal(canAttempt(l, "four", "manual"), true);
  assert.notEqual(
    chinaDay(new Date("2026-12-22T15:59:59Z")),
    chinaDay(new Date("2026-12-22T16:00:00Z")),
  );
});
test("pending or conflict blocks all subsequent writes; unknown or foreign ownership is never success", () => {
  for (const state of ["pending", "failed"]) {
    const l = { x: { kind: "auto", state } };
    assert.equal(blocked(l), true);
    assert.equal(canAttempt(l, "y", "manual"), false);
  }
  assert.equal(verifyClaim([{ id: "me" }], "待领取", "me"), "waiting");
  assert.equal(verifyClaim([{ id: "me" }], "制作中", "me"), "confirmed");
  assert.equal(verifyClaim([{ id: "other" }], "制作中", "me"), "conflict");
  assert.throws(() => verifyClaim({ masked: true }, "制作中", "me"));
});
test("candidate snapshot prevents repeated discovery sounds for unchanged eligible orders", () => {
  const r = { id: "a", g: "B", s: "待领取", a: [] };
  const snap = candidateSnapshot([r], GRADES);
  assert.equal(changes(snap, [r], GRADES).length, 0);
  assert.equal(
    changes(snap, [{ ...r, a: [{ id: "other" }] }], GRADES).length,
    0,
  );
  assert.equal(changes(snap, [{ ...r, g: "A" }], GRADES).length, 1);
});
