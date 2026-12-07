import fs from "node:fs";
import crypto from "node:crypto";
import vm from "node:vm";

function loadFullEnv(appPath, realismPath, { legacyMode = false } = {}) {
  let appCode = fs.readFileSync(appPath, "utf8");
  appCode = appCode.replace(/^(?:if \(el\.monthFilter\)|el\.monthFilter\.value|const bootstrapInit)[\s\S]*$/m, "");
  const realismCode = realismPath ? fs.readFileSync(realismPath, "utf8") : "";

  const storageMap = new Map();
  const elements = new Map();
  const makeEl = (id) => ({
    id, value: "", textContent: "", innerHTML: "", checked: false, disabled: false,
    style: {}, dataset: {}, options: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, append() {}, insertBefore() {},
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
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(
    appCode + "\nthis.__api = { el, state, readSimulationInputs, actualInvestmentForSimulationMonth, simulateInvestment, calculateInvestmentSummary, DEFAULT_SIMULATOR_CONFIG, LOT_SIZE };",
    ctx,
  );
  if (realismCode) vm.runInContext(realismCode, ctx);
  return { api: ctx.__api, realism: ctx.ProjectionRealism, storageMap, ctx };
}

// 1. Exact hash check against documented baseline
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
const hActual = hash(extractFn(currSrc, "actualInvestmentForSimulationMonth"));
const hSim = hash(extractFn(currSrc, "simulateInvestment"));
if (hActual !== "143caecf27c6" || hSim !== "782975983dd6") {
  throw new Error(`Hash baseline shifted unexpectedly in Step 2! actual=${hActual}, sim=${hSim}`);
}
console.log("PASS HASH BASELINE UNCHANGED AFTER STEP 2:", hActual, hSim);

// 2. Unit tests for ProjectionRealism (Tahap 1)
const origEnv = loadFullEnv("_asli/app.js", null, { legacyMode: true });
const currEnv = loadFullEnv("app.js", "projection-realism.js", { legacyMode: false });
const PR = currEnv.realism;
const origApi = origEnv.api;
const currApi = currEnv.api;

// Re-verify S1 directly against _asli/app.js
if (JSON.stringify(origApi.simulateInvestment({ ...origApi.DEFAULT_SIMULATOR_CONFIG, durationMonths: 180, rdpuAllocation: 20 }))
  !== JSON.stringify(currApi.simulateInvestment({ ...currApi.DEFAULT_SIMULATOR_CONFIG, durationMonths: 180, rdpuAllocation: 20 }))) {
  throw new Error("S1 parity failed in Step 2!");
}
console.log("PASS S1 parity intact after Step 2.");

// Test A1 black-box wrapper: calls simulateLocked, empty actuals == exact simulateLocked
let blackBoxCalls = 0;
const spySimulate = (inp) => {
  blackBoxCalls += 1;
  return currApi.simulateInvestment(inp);
};

{
  const baseCfg = { ...currApi.DEFAULT_SIMULATOR_CONFIG, durationMonths: 60, startMonth: 6, startYear: 2026, rdpuAllocation: 20 };
  const emptyInv = { stockPurchases: [], etfPurchases: [], rdpuPurchases: [], btcPurchases: [], simulatorConfig: { marketPrices: {} } };
  const plainA1 = PR.simulateAnchoredProjection(emptyInv, baseCfg, { anchorToActual: true, anchorMonth: 12, anchorYear: 2026 }, spySimulate);
  const direct = currApi.simulateInvestment(baseCfg);
  if (blackBoxCalls !== 1 || plainA1.isAnchored !== false || Math.round(plainA1.finalAsset) !== Math.round(direct.finalAsset)) {
    throw new Error("A1 empty fallback check failed!");
  }

  // Test A1 with holdings recorded up to Dec 2026 (including an earlier 2025 holding and non-core BBCA ticker)
  const richInv = {
    stockPurchases: [
      { id: "s0", ticker: "BMRI", month: 11, year: 2025, lotPrice: 400000, lots: 5, dividendAmount: 0 },
      { id: "s1", ticker: "BBCA", month: 1, year: 2026, lotPrice: 900000, lots: 1, dividendAmount: 0 },
    ],
    etfPurchases: [{ id: "e0", month: 6, year: 2026, amount: 3000000 }],
    rdpuPurchases: [{ id: "e0", month: 6, year: 2026, amount: 3000000 }],
    btcPurchases: [{ id: "b0", month: 9, year: 2026, amount: 1500000 }],
    simulatorConfig: { marketPrices: {} },
  };
  const anchored = PR.simulateAnchoredProjection(richInv, baseCfg, { anchorToActual: true, anchorMonth: 12, anchorYear: 2026 }, spySimulate);
  if (!anchored.isAnchored || anchored.anchorInfo.bmriLots !== 5 || anchored.anchorInfo.etfCost !== 3000000 || anchored.anchorInfo.btcCost !== 1500000) {
    throw new Error("A1 anchor holdings aggregation failed!");
  }
  if (!anchored.anchorInfo.nonCoreTickers.includes("BBCA")) {
    throw new Error("A1 failed to flag non-core ticker BBCA!");
  }
  if (anchored.bmriLots < 5 || anchored.finalAsset <= anchored.anchorInfo.coreValue) {
    throw new Error("A1 forward projection failed to evolve anchored holdings!");
  }
  console.log(`PASS A1 black-box wrapper (calls=${blackBoxCalls}, anchoredStart=${anchored.anchorInfo.coreValue}, final=${Math.round(anchored.finalAsset)}).`);
}

// Test B1 scenario monotonicity (pessimistic <= base <= optimistic)
{
  const baseCfg = { ...currApi.DEFAULT_SIMULATOR_CONFIG, durationMonths: 120, startMonth: 1, startYear: 2027, rdpuAllocation: 20, rdpuReturnAnnual: 8, btcMonthlyContribution: 200000, btcReturnAnnual: 12 };
  const emptyInv = { stockPurchases: [], etfPurchases: [], rdpuPurchases: [], btcPurchases: [], simulatorConfig: { marketPrices: {} } };
  const range = PR.simulateScenarioRange(emptyInv, baseCfg, PR.DEFAULT_REALISM_PREFS, { anchorToActual: false }, spySimulate);
  if (!(range.pessimistic.finalAsset <= range.base.finalAsset && range.base.finalAsset <= range.optimistic.finalAsset)) {
    throw new Error(`B1 monotonicity failed: ${range.pessimistic.finalAsset} / ${range.base.finalAsset} / ${range.optimistic.finalAsset}`);
  }
  console.log(`PASS B1 3-scenario monotonicity: ${Math.round(range.pessimistic.finalAsset)} <= ${Math.round(range.base.finalAsset)} <= ${Math.round(range.optimistic.finalAsset)}.`);
}

// Test E1/E2 conservatism & editable Tokocrypto/BEI/US ETF math
{
  const simStub = {
    totalContribution: 10000000,
    totalRdpuContributions: 2000000,
    rdpuBalance: 3000000,
    rdpuReturnGain: 1000000,
    totalBtcContributions: 1000000,
    btcBalance: 2000000,
    bmriValue: 6000000,
    bbriValue: 0,
    finalAsset: 11000000,
    totalDividends: 500000,
    passiveIncomeFinalYear: 600000,
    sellingFee: 6000000 * 0.0035,
    netProfit: 11000000 - 21000 - 10000000,
    yearlyRows: new Array(10).fill(0),
  };
  const ov = PR.applyRealismOverlay(simStub, { durationMonths: 120 }, PR.DEFAULT_REALISM_PREFS);
  // Check exact Tokocrypto BTC buy (0.2222% of 1M = 2222) and sell+PPh22 (0.4322% of 2M = 8644)
  if (Math.abs(ov.breakdown.btcBuyFee - 2222) > 1e-6 || Math.abs(ov.breakdown.btcSellFeeAndTax - 8644) > 1e-6) {
    throw new Error(`E2 Tokocrypto tariff mismatch: buy=${ov.breakdown.btcBuyFee}, sell=${ov.breakdown.btcSellFeeAndTax}`);
  }
  // Check conservative 10% dividend tax (no PMK 18/2021 exemption by default)
  if (Math.abs(ov.breakdown.stockDividendTax - 50000) > 1e-6) {
    throw new Error(`E2 dividend tax mismatch: ${ov.breakdown.stockDividendTax}`);
  }
  // Check US FX fees (1% in of 2M = 20000, 0.5% out of 3M = 15000 -> 35000)
  if (Math.abs(ov.breakdown.usFxFee - 35000) > 1e-6) {
    throw new Error(`E2 US FX fee mismatch: ${ov.breakdown.usFxFee}`);
  }
  // Check inflation real value ~ adjustedFinalNominal / 1.03^10
  const expectedReal = ov.adjustedFinalNominal / Math.pow(1.03, 10);
  if (Math.abs(ov.adjustedFinalReal - expectedReal) > 1e-4) {
    throw new Error(`E1 inflation calculation mismatch: ${ov.adjustedFinalReal} vs ${expectedReal}`);
  }
  console.log("PASS E1/E2 Tokocrypto (0,2222% / 0,4322%), BEI Div 10%, US FX+W8BEN+CG, & Inflation 3% exact.");
}

// Test A2/A3 small sample XIRR guard & 4.14 detector
{
  const inv3m = {
    stockPurchases: [
      { id: "1", ticker: "BMRI", month: 10, year: 2026, lotPrice: 413000, lots: 2, dividendAmount: 0 },
      { id: "2", ticker: "BBRI", month: 11, year: 2026, lotPrice: 400000, lots: 2, dividendAmount: 0 },
    ],
    etfPurchases: [{ id: "e1", month: 12, year: 2026, amount: 500000 }],
    btcPurchases: [],
    simulatorConfig: { marketPrices: {} },
  };
  const ana = PR.analyzeActualVsPlan(inv3m, { ...currApi.DEFAULT_SIMULATOR_CONFIG, rdpuReturnAnnual: 4.14 }, { nowDate: new Date(2026, 11, 7) });
  if (!ana.isSmallSample || ana.xirrReliable !== false || !ana.isLegacyRdpuDefault414) {
    throw new Error(`A2/A3 small sample or 4.14 detector failed! ${JSON.stringify(ana)}`);
  }
  console.log(`PASS A2/A3 XIRR guard (span=${ana.spanMonths}m -> SAMPEL KECIL, 4.14 warning=true).`);
}

// Test D1-lite forecast journal snapshot, maturity accuracy, SAMPEL KECIL < 12, and JSON roundtrip
{
  const invPast = {
    stockPurchases: [{ id: "s_p", ticker: "BMRI", month: 10, year: 2026, lotPrice: 413000, lots: 5, dividendAmount: 0 }],
    etfPurchases: [{ id: "e_p", month: 10, year: 2026, amount: 1000000 }],
    btcPurchases: [{ id: "b_p", month: 10, year: 2026, amount: 500000 }],
    simulatorConfig: { marketPrices: {} },
  };
  const snapOct = PR.createForecastSnapshot(invPast, currApi.DEFAULT_SIMULATOR_CONFIG, PR.DEFAULT_REALISM_PREFS, spySimulate, new Date(2026, 9, 15));
  if (snapOct.targets.m1.targetYm !== 202611 || snapOct.targets.m3.targetYm !== 202701 || !Number.isFinite(snapOct.targets.m1.base)) {
    throw new Error(`D1 targetYm or value mismatch: ${JSON.stringify(snapOct.targets)}`);
  }
  const ev = PR.evaluateForecastJournal([snapOct], invPast, currApi.DEFAULT_SIMULATOR_CONFIG, new Date(2026, 11, 7));
  if (ev.maturedCount !== 1 || !ev.isSmallSample || !ev.sampleLabel.includes("SAMPEL KECIL") || !Number.isFinite(ev.mdapePct) || !Number.isFinite(ev.mpePct) || !Number.isFinite(ev.picpPct)) {
    throw new Error(`D1 evaluation SAMPEL KECIL check failed: ${JSON.stringify(ev)}`);
  }
  const exported = JSON.parse(JSON.stringify({ snapshots: [snapOct] }));
  const merged = PR.mergeImportedJournal([], exported);
  if (merged.added !== 1 || merged.entries.length !== 1) {
    throw new Error("D1 JSON import/export roundtrip failed!");
  }
  console.log(`PASS D1-lite journal (${ev.sampleLabel}, MdAPE=${ev.mdapePct.toFixed(2)}%, JSON roundtrip OK).`);
}

// Test inflation-adjusted deposit schedule helper (Setoran vs inflasi)
{
  // 1. User example: 3.400.000 + 200.000 = 3.600.000 at 3% annual inflation over 2 years (baseYear 2026)
  const ex = PR.buildInflationDepositSchedule(
    { monthlyDeposit: 3400000, btcMonthlyContribution: 200000, durationMonths: 24, startYear: 2026 },
    { ...PR.DEFAULT_REALISM_PREFS, inflationAnnualPct: 3 },
    { baseYear: 2026 },
  );
  if (
    ex.rows.length !== 3 ||
    ex.rows[0].monthlyTotal !== 3600000 ||
    ex.rows[0].deltaMonthly !== 0 ||
    ex.rows[1].year !== 2027 ||
    ex.rows[1].monthlyStockEtf !== 3502000 ||
    ex.rows[1].monthlyBtc !== 206000 ||
    ex.rows[1].monthlyTotal !== 3708000 ||
    ex.rows[1].deltaMonthly !== 108000 ||
    ex.rows[2].year !== 2028 ||
    ex.rows[2].monthlyTotal !== 3819240
  ) {
    throw new Error(`Inflation schedule example mismatch: ${JSON.stringify(ex)}`);
  }

  // 2. Zero inflation keeps monthly deposits flat
  const flat = PR.buildInflationDepositSchedule(
    { monthlyDeposit: 1100000, btcMonthlyContribution: 100000, durationMonths: 36 },
    { ...PR.DEFAULT_REALISM_PREFS, inflationAnnualPct: 0 },
    { baseYear: 2026 },
  );
  if (flat.rows.some((r) => r.deltaMonthly !== 0 || r.cumulativeInflationPct !== 0 || r.monthlyTotal !== 1200000)) {
    throw new Error(`Zero inflation check failed: ${JSON.stringify(flat)}`);
  }

  // 3. Zero BTC keeps monthlyBtc === 0
  const noBtc = PR.buildInflationDepositSchedule(
    { monthlyDeposit: 2000000, btcMonthlyContribution: 0, durationMonths: 12 },
    { ...PR.DEFAULT_REALISM_PREFS, inflationAnnualPct: 3 },
    { baseYear: 2026 },
  );
  if (noBtc.rows.length !== 2 || noBtc.rows.some((r) => r.monthlyBtc !== 0 || r.monthlyTotal !== r.monthlyStockEtf)) {
    throw new Error(`Zero BTC check failed: ${JSON.stringify(noBtc)}`);
  }

  // 4. Zero total deposit yields clean empty schedule
  const empty = PR.buildInflationDepositSchedule(
    { monthlyDeposit: 0, btcMonthlyContribution: 0, durationMonths: 180 },
    { ...PR.DEFAULT_REALISM_PREFS, inflationAnnualPct: 3 },
    { baseYear: 2026 },
  );
  if (empty.baseTotal !== 0 || empty.rows.length !== 0 || empty.nextYearRow !== null || empty.finalYearRow !== null) {
    throw new Error(`Zero deposit empty check failed: ${JSON.stringify(empty)}`);
  }

  // 5. Rounding parity + horizon bounds (1 year = 2 rows, 50 years = 51 rows)
  const odd = PR.buildInflationDepositSchedule(
    { monthlyDeposit: 1111111, btcMonthlyContribution: 333333, durationMonths: 240 },
    { ...PR.DEFAULT_REALISM_PREFS, inflationAnnualPct: 3.7 },
    { baseYear: 2026 },
  );
  if (odd.rows.some((r) => r.monthlyStockEtf + r.monthlyBtc !== r.monthlyTotal)) {
    throw new Error("Rounding parity failed: monthlyStockEtf + monthlyBtc !== monthlyTotal");
  }
  const maxHorizon = PR.buildInflationDepositSchedule(
    { monthlyDeposit: 1000000, btcMonthlyContribution: 0, durationMonths: 600 },
    { ...PR.DEFAULT_REALISM_PREFS, inflationAnnualPct: 3 },
    { baseYear: 2026 },
  );
  if (maxHorizon.rows.length !== 51 || maxHorizon.finalYearRow.year !== 2076) {
    throw new Error(`Max horizon length check failed: ${maxHorizon.rows.length}`);
  }
  console.log("PASS Inflation deposit schedule (3.6jt -> 3.708jt/2027, zero/empty/rounding/bounds OK).");
}

console.log("ALL_TAHAP1_UNIT_PARITY_REGRESSION_PASSED");
