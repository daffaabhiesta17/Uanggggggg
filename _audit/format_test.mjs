import fs from "node:fs";
import vm from "node:vm";

let code = fs.readFileSync("app.js", "utf8");
code = code.replace(/^(?:if \(el\.monthFilter\)|el\.monthFilter\.value|const bootstrapInit)[\s\S]*$/m, "");
const dummy = () => ({ value: "", textContent: "", innerHTML: "", checked: false, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, appendChild() {}, prepend() {}, insertBefore() {}, setAttribute() {}, getAttribute: () => null, removeAttribute() {}, querySelectorAll: () => [], querySelector: () => null, closest: () => null, reset() {}, focus() {} });
const ctx = {
  console, Math, Date, Number, String, Array, Object, JSON, Map, Set, RegExp, Error,
  parseInt, parseFloat, isNaN, isFinite, Intl, structuredClone,
  window: {},
  document: {
    querySelector: (sel) => sel === "#dashboardView" ? null : dummy(),
    querySelectorAll: () => [],
    getElementById: dummy,
    createElement: dummy,
    documentElement: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    body: { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }
  },
  localStorage: { getItem: () => null, setItem: () => {} },
  navigator: { onLine: true },
  Chart: function() {}
};
vm.createContext(ctx);
vm.runInContext(code + "\nthis.__api = { fmtCompact, formatMoney, setProgramKpiValue };", ctx);

const cases = [
  { input: 0, label: "0" },
  { input: 950000, label: "950.000 (< 1 jt)" },
  { input: 1068000, label: "1.068.000 (1-10 jt)" },
  { input: 35685297, label: "35.685.297 (>= 10 jt)" },
  { input: 1234567890, label: "1.234.567.890 (>= 1 M)" },
  { input: -12300000, label: "-12.300.000 (negatif)" },
  { input: -1234567890, label: "-1.234.567.890 (negatif M)" },
  { input: null, label: "null (belum ada data)" },
];

for (const c of cases) {
  const target = { textContent: "", title: "", removeAttribute(name) { if (name === "title") this.title = ""; } };
  ctx.__api.setProgramKpiValue(target, c.input);
  console.log(JSON.stringify({
    case: c.label,
    fmtCompact: ctx.__api.fmtCompact(c.input),
    textContent: target.textContent,
    title: target.title,
  }));
}
