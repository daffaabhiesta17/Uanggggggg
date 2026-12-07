import fs from "node:fs";
import crypto from "node:crypto";
import vm from "node:vm";

function loadCtx(path, { legacyMode = true } = {}) {
  let code = fs.readFileSync(path, "utf8");
  code = code.replace(/^(?:if \(el\.monthFilter\)|el\.monthFilter\.value|const bootstrapInit)[\s\S]*$/m, "");

  const storageMap = new Map();
  const elements = new Map();
  const makeEl = (id) => ({
    id, value: "", textContent: "", innerHTML: "", checked: false, disabled: false,
    style: {}, dataset: {}, options: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, prependChild() {}, append() {}, insertBefore() {},
    setAttribute() {}, getAttribute: () => null, removeAttribute() {},
    querySelectorAll: () => [], querySelector: () => null, closest: () => null,
    reset() {}, focus() {},
  });
  const getEl = (sel) => {
    const id = sel.startsWith("#") ? sel : `#${sel}`;
    if (id === "#dashboardView") return legacyMode ? makeEl(id) : null;
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };

  const ctx = {
    console, Math, Date, Number, String, Array, Object, JSON, Map, Set, RegExp, Error,
    parseInt, parseFloat, isNaN, isFinite, Intl, structuredClone,
    window: {},
    document: {
      querySelector: getEl, querySelectorAll: () => [], getElementById: getEl,
      createElement: () => makeEl("created"),
      documentElement: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, dataset: {} },
      body: { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    },
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    },
    navigator: { onLine: true },
    Chart: function () {},
  };
  vm.createContext(ctx);
  vm.runInContext(
    code + "\nthis.__api = { el, state, readSimulationInputs, actualInvestmentForSimulationMonth, simulateInvestment, calculateInvestmentSummary, DEFAULT_SIMULATOR_CONFIG, LOT_SIZE };",
    ctx,
  );
  return { api: ctx.__api };
}

function populateDom(mod, cfg, { formattedDeposit = false } = {}) {
  const { el } = mod.api;
  el.simMonthlyDeposit.value = formattedDeposit ? Number(cfg.monthlyDeposit).toLocaleString("id-ID") : String(cfg.monthlyDeposit);
  el.simBtcMonthlyContribution.value = formattedDeposit ? Number(cfg.btcMonthlyContribution).toLocaleString("id-ID") : String(cfg.btcMonthlyContribution);
  el.simBtcReturn.value = String(cfg.btcReturnAnnual);
  el.simDurationYears.value = String(cfg.durationMonths / 12);
  el.simStartMonth.value = String(cfg.startMonth);
  el.simStartYear.value = String(cfg.startYear);
  el.simStockAllocation.value = String(cfg.stockAllocation);
  if (el.simStockAllocationNumber) el.simStockAllocationNumber.value = String(cfg.stockAllocation);
  el.simPurchaseMode.value = cfg.purchaseMode;
  el.simReinvestCustomDividends.checked = Boolean(cfg.reinvestCustomDividends);
  el.simBmriMonthlyLots.value = String(cfg.bmriMonthlyLots);
  el.simBbriMonthlyLots.value = String(cfg.bbriMonthlyLots);
  el.simBmriPrice.value = String(cfg.bmriPrice);
  el.simBbriPrice.value = String(cfg.bbriPrice);
  el.simEnablePriceChange.checked = Boolean(cfg.priceChangeEnabled);
  el.simBmriPriceChange.value = String(cfg.bmriPriceChangeAnnual);
  el.simBbriPriceChange.value = String(cfg.bbriPriceChangeAnnual);
  const retEl = el.simEtfReturn || el.simRdpuReturn;
  retEl.value = String(cfg.rdpuReturnAnnual);
  el.simDividendGrowth.value = String(cfg.dividendGrowthAnnual);
  el.simBmriYield.value = String(cfg.bmriDividendInitial).replace(".", ",");
  el.simBbriYield.value = String(cfg.bbriDividendInitial).replace(".", ",");
}

// Compute exact hashes matching verify-formulas.js
const norm = (s) => s.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/\s+$/, "")).join("\n").trim();
const hash = (s) => crypto.createHash("sha256").update(norm(s)).digest("hex").slice(0, 12);
function extractFn(src, name) {
  const re = new RegExp(`^(?:async\\s+)?function\\s+${name}\\s*\\(`, "m");
  const m = re.exec(src);
  if (!m) return null;
  let i = src.indexOf("{", m.index), depth = 0;
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (c === "/" && n === "/") { i = src.indexOf("\n", i); if (i < 0) return null; continue; }
    if (c === "/" && n === "*") { i = src.indexOf("*/", i) + 1; continue; }
    if (c === '"' || c === "'" || c === "`") {
      const q = c;
      for (i++; i < src.length; i++) {
        if (src[i] === "\\") { i++; continue; }
        if (q === "`" && src[i] === "$" && src[i + 1] === "{") { let bd = 1; for (i += 2; i < src.length && bd > 0; i++) { if (src[i] === "{") bd++; else if (src[i] === "}") bd--; } i--; continue; }
        if (src[i] === q) break;
      }
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return src.slice(m.index, i + 1); }
  }
  return null;
}

const currSrc = fs.readFileSync("app.js", "utf8");
console.log("NEW_HASHES:", JSON.stringify({
  actualInvestmentForSimulationMonth: hash(extractFn(currSrc, "actualInvestmentForSimulationMonth")),
  simulateInvestment: hash(extractFn(currSrc, "simulateInvestment")),
}));

const origMod = loadCtx("_asli/app.js", { legacyMode: true });
const currMod = loadCtx("app.js", { legacyMode: false });
const orig = origMod.api;
const curr = currMod.api;

// S1-S3 direct scenarios
const directScenarios = [
  { name: "S1 (default 15y + empty actual)", cfg: { ...orig.DEFAULT_SIMULATOR_CONFIG, durationMonths: 180, rdpuAllocation: 20 }, stocks: [], rdpu: [], btc: [] },
  { name: "S2 (10y custom + actual)", cfg: { ...orig.DEFAULT_SIMULATOR_CONFIG, durationMonths: 120, monthlyDeposit: 2000000, stockAllocation: 70, rdpuAllocation: 30, purchaseMode: "custom", bmriMonthlyLots: 2, bbriMonthlyLots: 1, btcMonthlyContribution: 250000 }, stocks: [{ id: "1", ticker: "BMRI", month: 6, year: 2026, lotPrice: 4200, lots: 2, dividendAmount: 0 }], rdpu: [{ id: "r1", month: 6, year: 2026, amount: 500000 }], btc: [{ id: "b1", month: 6, year: 2026, amount: 250000 }] },
  { name: "S3 (2y no price change + 100% stock)", cfg: { ...orig.DEFAULT_SIMULATOR_CONFIG, durationMonths: 24, priceChangeEnabled: false, stockAllocation: 100, rdpuAllocation: 0, monthlyDeposit: 1500000, btcMonthlyContribution: 0 }, stocks: [{ id: "2", ticker: "BBRI", month: 7, year: 2026, lotPrice: 4000, lots: 3, dividendAmount: 0 }], rdpu: [{ id: "r2", month: 7, year: 2026, amount: 300000 }], btc: [] },
];

for (const s of directScenarios) {
  for (const api of [orig, curr]) {
    api.state.investments.horizonYears = s.cfg.durationMonths / 12;
    api.state.investments.stockPurchases = structuredClone(s.stocks);
    api.state.investments.rdpuPurchases = structuredClone(s.rdpu);
    api.state.investments.etfPurchases = api.state.investments.rdpuPurchases;
    api.state.investments.btcPurchases = structuredClone(s.btc);
  }
  const aSim = orig.simulateInvestment(s.cfg);
  const bSim = curr.simulateInvestment(s.cfg);
  if (JSON.stringify(aSim) !== JSON.stringify(bSim)) throw new Error(`Parity failed on ${s.name}`);
  console.log(`PASS ${s.name}: IDENTIK (${Math.round(bSim.finalAsset)})`);
}

// S4-S5 DOM scenarios
const domScenarios = [
  { name: "S4 (DOM mock: Price Change ON 6.5%/5.5%, 15y, alternating)", cfg: { ...orig.DEFAULT_SIMULATOR_CONFIG, monthlyDeposit: 1100000, btcMonthlyContribution: 0, btcReturnAnnual: 14, durationMonths: 180, startMonth: 6, startYear: 2026, stockAllocation: 80, purchaseMode: "alternating", reinvestCustomDividends: false, bmriMonthlyLots: 1, bbriMonthlyLots: 1, bmriPrice: 4130, bbriPrice: 4000, priceChangeEnabled: true, bmriPriceChangeAnnual: 6.5, bbriPriceChangeAnnual: 5.5, rdpuReturnAnnual: 4.14, dividendGrowthAnnual: 5, bmriDividendInitial: 206.5, bbriDividendInitial: 235 }, stocks: [], rdpu: [], btc: [] },
  { name: "S5 (DOM mock: Custom + Reinvest Div ON + BTC + actual, 10y)", cfg: { ...orig.DEFAULT_SIMULATOR_CONFIG, monthlyDeposit: 2500000, btcMonthlyContribution: 300000, btcReturnAnnual: 14, durationMonths: 120, startMonth: 6, startYear: 2026, stockAllocation: 80, purchaseMode: "custom", reinvestCustomDividends: true, bmriMonthlyLots: 2, bbriMonthlyLots: 2, bmriPrice: 4130, bbriPrice: 4000, priceChangeEnabled: true, bmriPriceChangeAnnual: 5, bbriPriceChangeAnnual: 5, rdpuReturnAnnual: 4.5, dividendGrowthAnnual: 5, bmriDividendInitial: 206.5, bbriDividendInitial: 235 }, stocks: [{ id: "s1", ticker: "BMRI", month: 6, year: 2026, lotPrice: 4150, lots: 2, dividendAmount: 0 }, { id: "s2", ticker: "BBRI", month: 7, year: 2026, lotPrice: 3980, lots: 2, dividendAmount: 0 }], rdpu: [{ id: "r1", month: 6, year: 2026, amount: 1650000 }, { id: "r2", month: 7, year: 2026, amount: 1700000 }], btc: [{ id: "b1", month: 6, year: 2026, amount: 300000 }, { id: "b2", month: 7, year: 2026, amount: 350000 }] },
];

for (const s of domScenarios) {
  populateDom(origMod, s.cfg, { formattedDeposit: false });
  populateDom(currMod, s.cfg, { formattedDeposit: true });
  for (const api of [orig, curr]) {
    api.state.investments.horizonYears = s.cfg.durationMonths / 12;
    api.state.investments.stockPurchases = structuredClone(s.stocks);
    api.state.investments.rdpuPurchases = structuredClone(s.rdpu);
    api.state.investments.etfPurchases = api.state.investments.rdpuPurchases;
    api.state.investments.btcPurchases = structuredClone(s.btc);
  }
  const aSim = orig.simulateInvestment(orig.readSimulationInputs());
  const bSim = curr.simulateInvestment(curr.readSimulationInputs());
  if (JSON.stringify(aSim) !== JSON.stringify(bSim)) throw new Error(`DOM Parity failed on ${s.name}`);
  console.log(`PASS ${s.name}: IDENTIK (${Math.round(bSim.finalAsset)})`);
}

// Regression Tests R1-R5 for hasLegacyActual per-asset fix
function setCurrActual({ stocks = [], rdpu = [], btc = [] }) {
  curr.state.investments.stockPurchases = stocks;
  curr.state.investments.rdpuPurchases = rdpu;
  curr.state.investments.etfPurchases = rdpu;
  curr.state.investments.btcPurchases = btc;
}

// R1: ETF-only in non-May month (June 2026): BMRI should still be bought (monthlyStockBudget 880k -> 2 lots BMRI = 826k), ETF = actual 500k, totalContribution = 826k + 500k = 1,326,000!
{
  const cfg = { ...curr.DEFAULT_SIMULATOR_CONFIG, durationMonths: 12, startMonth: 6, startYear: 2026, rdpuReturnAnnual: 0, rdpuAllocation: 20, btcMonthlyContribution: 0, btcReturnAnnual: 0 };
  setCurrActual({ rdpu: [{ id: "e1", month: 6, year: 2026, amount: 500000 }] });
  const r1 = curr.simulateInvestment(cfg);
  // Compare against clean no-actual 12m (where June buys 2 BMRI lots, remaining 11 months buy normally)
  setCurrActual({});
  const clean = curr.simulateInvestment(cfg);
  if (r1.bmriLots !== clean.bmriLots || r1.bbriLots !== clean.bbriLots) {
    throw new Error(`R1 failed: ETF-only altered stock lots! r1=(${r1.bmriLots},${r1.bbriLots}) vs clean=(${clean.bmriLots},${clean.bbriLots})`);
  }
  if (Math.round(r1.totalRdpuContributions) !== Math.round(clean.totalRdpuContributions - (220000 + (880000 - 826000)) + 500000)) {
    throw new Error(`R1 failed: ETF total mismatch! got=${r1.totalRdpuContributions}`);
  }
  console.log(`PASS R1 (ETF-only non-Mei): stock lots untouched (${r1.bmriLots}/${r1.bbriLots}), ETF overridden cleanly.`);
}

// R2: ETF-only in May 2027 (with lots bought in 2026): May dividends MUST still fire & buy extra lots / add leftover to ETF!
{
  const cfg = { ...curr.DEFAULT_SIMULATOR_CONFIG, durationMonths: 12, startMonth: 6, startYear: 2026, rdpuReturnAnnual: 0, rdpuAllocation: 20, btcMonthlyContribution: 0, btcReturnAnnual: 0 };
  setCurrActual({ rdpu: [{ id: "e_may", month: 5, year: 2027, amount: 400000 }] });
  const r2 = curr.simulateInvestment(cfg);
  if (r2.totalDividends <= 0) {
    throw new Error(`R2 failed: May dividend suppressed on ETF-only month! totalDividends=${r2.totalDividends}`);
  }
  setCurrActual({});
  const clean2 = curr.simulateInvestment(cfg);
  if (Math.abs(r2.totalDividends - clean2.totalDividends) > 1e-6) {
    throw new Error(`R2 failed: May dividend mismatch! got=${r2.totalDividends}, expected=${clean2.totalDividends}`);
  }
  // Conservation check: finalAsset === totalContribution + totalDividends (since rdpuReturn=0, priceChange=false, btc=0)
  const expectedAsset = r2.totalContribution + r2.totalDividends;
  if (Math.abs(r2.finalAsset - expectedAsset) > 1e-4) {
    throw new Error(`R2 money conservation failed! finalAsset=${r2.finalAsset} vs contrib+div=${expectedAsset}`);
  }
  console.log(`PASS R2 (ETF-only Mei): dividen cair (${Math.round(r2.totalDividends)}) & konservasi kas 100% akurat.`);
}

// R3: Stock-only actual in alternating mode (month 1 = June 2026): ETF still gets default 20% = 220,000
{
  const cfg = { ...curr.DEFAULT_SIMULATOR_CONFIG, durationMonths: 1, startMonth: 6, startYear: 2026, rdpuReturnAnnual: 0, rdpuAllocation: 20, btcMonthlyContribution: 0, btcReturnAnnual: 0 };
  setCurrActual({ stocks: [{ id: "s1", ticker: "BMRI", month: 6, year: 2026, lotPrice: 410000, lots: 3, dividendAmount: 100000 }] });
  const r3 = curr.simulateInvestment(cfg);
  if (r3.bmriLots !== 3 || Math.round(r3.totalRdpuContributions) !== 220000 || Math.round(r3.totalContribution) !== (1230000 - 100000 + 220000)) {
    throw new Error(`R3 failed: ${JSON.stringify({ bmriLots: r3.bmriLots, etf: r3.totalRdpuContributions, contrib: r3.totalContribution })}`);
  }
  console.log(`PASS R3 (Stock-only alternating): 3 lot aktual, ETF tetap Rp 220.000, modal tanpa double-count dividen.`);
}

// R4: Stock-only actual in custom mode (month 1 = June 2026): ETF still gets custom leftoverCash
{
  const cfg = { ...curr.DEFAULT_SIMULATOR_CONFIG, durationMonths: 1, startMonth: 6, startYear: 2026, purchaseMode: "custom", bmriMonthlyLots: 1, bbriMonthlyLots: 1, rdpuReturnAnnual: 0, rdpuAllocation: 20, btcMonthlyContribution: 0, btcReturnAnnual: 0 };
  // Custom target 1 BMRI (413k) + 1 BBRI (400k) = 813k; leftoverCash = 1.100.000 - 813.000 = 287.000
  setCurrActual({ stocks: [{ id: "s2", ticker: "BBRI", month: 6, year: 2026, lotPrice: 395000, lots: 2, dividendAmount: 0 }] });
  const r4 = curr.simulateInvestment(cfg);
  if (r4.bbriLots !== 2 || Math.round(r4.totalRdpuContributions) !== 287000 || Math.round(r4.totalContribution) !== (790000 + 287000)) {
    throw new Error(`R4 failed: ${JSON.stringify({ bbriLots: r4.bbriLots, etf: r4.totalRdpuContributions, contrib: r4.totalContribution })}`);
  }
  console.log(`PASS R4 (Stock-only custom): 2 lot BBRI aktual, ETF tetap menerima sisa target Rp 287.000.`);
}

// R5: ETF-only + BTC actual in May (12m horizon, custom reinvest): BTC uses actual, ETF uses actual + leftover div, May stock & div still run!
{
  const cfg = { ...curr.DEFAULT_SIMULATOR_CONFIG, durationMonths: 12, startMonth: 6, startYear: 2026, purchaseMode: "custom", reinvestCustomDividends: true, bmriMonthlyLots: 1, bbriMonthlyLots: 1, monthlyDeposit: 2000000, btcMonthlyContribution: 100000, btcReturnAnnual: 0, rdpuReturnAnnual: 0, rdpuAllocation: 20 };
  setCurrActual({ rdpu: [{ id: "e5", month: 5, year: 2027, amount: 750000 }], btc: [{ id: "b5", month: 5, year: 2027, amount: 333000 }] });
  const r5 = curr.simulateInvestment(cfg);
  if (r5.totalDividends <= 0 || r5.actualBtcMonths !== 1 || Math.round(r5.btcBalance) !== 11 * 100000 + 333000) {
    throw new Error(`R5 failed: ${JSON.stringify({ div: r5.totalDividends, btcMonths: r5.actualBtcMonths, btcBal: r5.btcBalance })}`);
  }
  const expected = r5.totalContribution + r5.totalDividends;
  if (Math.abs(r5.finalAsset - expected) > 1e-4) {
    throw new Error(`R5 money conservation failed! ${r5.finalAsset} vs ${expected}`);
  }
  console.log(`PASS R5 (ETF-only + BTC aktual di bulan Mei): konservasi kas & isolasi per aset 100% lulus.`);
}

console.log("ALL_STEP1_CHECKS_PASSED");
