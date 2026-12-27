export async function host() {
  return (await import("@lark-base-open/js-sdk")).bitable;
}
