export const prices = {
  D: 10,
  C: 15,
  "C+": 20,
  B: 30,
  "B+": 35,
  A: 40,
  "A+": 45,
};
export const format = (cents) => (cents / 100).toFixed(2);
export function cents(s) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(String(s)))
    throw Error("请填写正确金额，最多两位小数");
  return Math.round(Number(s) * 100);
}
// 本期按一次开票估算。超出通知给出的预扣区间，留待人工核对。
export function estimate(gross, vatMode = "auto") {
  if (!Number.isSafeInteger(gross) || gross < 0) return null;
  if (vatMode === "auto" && gross >= 100000 && gross < 101000) return null;
  const vat =
    vatMode === "free" || (vatMode === "auto" && gross < 101000)
      ? 0
      : Math.round(gross / 101);
  const base = gross - vat;
  if (base > 2500000) return null;
  const withheld = Math.round(
    base <= 400000 ? Math.max(0, base - 80000) * 0.2 : base * 0.16,
  );
  return { vat, withheld, net: base - withheld };
}
export function summary(rows, me) {
  let amount = 0,
    count = 0,
    qty = 0,
    missing = 0;
  for (const r of rows) {
    if (r.statusUnknown) {
      missing++;
      continue;
    }
    if (r.s !== "已完成") continue;
    if (r.artistUnknown || !me || !r.a.length) {
      missing++;
      continue;
    }
    if (!r.a.some((x) => x.id === me)) continue;
    if (
      r.a.length !== 1 ||
      !Object.hasOwn(prices, r.g) ||
      !Number.isSafeInteger(r.n) ||
      r.n <= 0
    ) {
      missing++;
      continue;
    }
    count++;
    qty += r.n;
    amount += r.n * prices[r.g] * 100;
  }
  return {
    amount,
    count,
    qty,
    missing,
    complete: !!me && !missing && Number.isSafeInteger(amount),
  };
}
export function upper(c) {
  const digits = "零壹贰叁肆伍陆柒捌玖",
    yuan = Math.floor(c / 100);
  let out = "",
    zero = false;
  for (const [i, d] of Array.from(String(yuan)).entries()) {
    const pos = String(yuan).length - i - 1;
    if (+d) {
      if (zero) out += "零";
      zero = false;
      out += digits[d] + ["", "拾", "佰", "仟"][pos % 4];
    } else if (out) zero = true;
    if (pos === 4) out += "万";
  }
  return (
    (out || "零") +
    "元" +
    (c % 100 === 0
      ? "整"
      : (Math.floor(c / 10) % 10
          ? digits[Math.floor(c / 10) % 10] + "角"
          : yuan
            ? "零"
            : "") + (c % 10 ? digits[c % 10] + "分" : ""))
  );
}

export function settlementGroups(rows, me) {
  const groups = new Map();
  let missing = 0;
  for (const r of rows) {
    if (r.s !== "已完成" || r.statusUnknown || r.artistUnknown || r.a.length !== 1 || r.a[0].id !== me ||
        !Object.hasOwn(prices,r.g) || !Number.isSafeInteger(r.n) || r.n <= 0) continue;
    const reporter = r.reporter?.trim() || "", store = r.store?.trim() || "";
    if (!reporter || !store) missing++;
    const key = JSON.stringify([reporter,store,r.g]);
    const g = groups.get(key) || {label:[reporter||"提报人员待补",store||"店铺待补",r.g].join("-"), qty:0, amount:0, missing:!reporter||!store};
    g.qty += r.n;
    g.amount += r.n * prices[r.g] * 100;
    groups.set(key,g);
  }
  return {groups:[...groups.values()], groupMissing:missing};
}
export function detailAmount(label,qty){
  const g=label.split("-").at(-1).trim();
  return Object.hasOwn(prices,g) && /^[1-9]\d{0,6}$/.test(qty.trim()) ? format(prices[g]*Number(qty)*100) : "";
}
