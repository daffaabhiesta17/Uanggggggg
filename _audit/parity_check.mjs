import fs from "node:fs";
import vm from "node:vm";

function loadCtx(path, { legacyMode = true } = {}) {
  let code = fs.readFileSync(path, "utf8");
  code = code.replace(/^(?:if \(el\.monthFilter\)|el\.monthFilter\.value|const bootstrapInit)[\s\S]*$/m, "");

  const elements = new Map();
  const makeEl = (id) => ({
    id,
    value: "",
    textContent: "",
    innerHTML: "",
    checked: false,
    disabled: false,
    style: {},
    dataset: {},
    options: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    appendChild() {},
    prepend() {},
    insertBefore() {},
    setAttribute() {},
    getAttribute: () => null,
    removeAttribute() {},
    querySelectorAll: () => [],
    querySelector: () => null,
    closest: () => null,
    reset() {},
    focus() {},
  });
  const getEl = (sel) => {
    const id = sel.startsWith("#") ? sel : `#${sel}`;
    if (id === "#dashboardView") {
      return legacyMode ? makeEl(id) : null;
    }
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };

  const ctx = {
    console, Math, Date, Number, String, Array, Object, JSON, Map, Set, RegExp, Error,
    parseInt, parseFloat, isNaN, isFinite, Intl, structuredClone,
    window: {},
    document: {
      querySelector: getEl,
      querySelectorAll: () => [],
      getElementById: getEl,
      createElement: () => makeEl("created"),
      documentElement: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
      body: { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    },
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: { onLine: true },
    Chart: function() {},
  };
  vm.createContext(ctx);
  vm.runInContext(
    code + "\nthis.__api = { el, state, isInvestmentsOnlyLayout: typeof isInvestmentsOnlyLayout !== 'undefined' ? isInvestmentsOnlyLayout : false, parseNumberInput, readNumber, readSimulationInputs, simulateInvestment, calculateInvestmentSummary, avgSimCalcScenario, avgSimRiskOpinion, DEFAULT_SIMULATOR_CONFIG };",
    ctx
  );
  return { api: ctx.__api, getEl };
}

const origMod = loadCtx("_asli/app.js", { legacyMode: true });
const currMod = loadCtx("app.js", { legacyMode: false });

const orig = origMod.api;
const curr = currMod.api;

function populateDom(mod, cfg, { formattedDeposit = false } = {}) {
  const { el } = mod.api;
  el.simMonthlyDeposit.value = formattedDeposit
    ? Number(cfg.monthlyDeposit).toLocaleString("id-ID")
    : String(cfg.monthlyDeposit);
  el.simBtcMonthlyContribution.value = formattedDeposit
    ? Number(cfg.btcMonthlyContribution).toLocaleString("id-ID")
    : String(cfg.btcMonthlyContribution);
  el.simBtcReturn.value = String(cfg.btcReturnAnnual);
  el.simDurationYears.value = String(cfg.durationMonths / 12);
  el.simStartMonth.value = String(cfg.startMonth);
  el.simStartYear.value = String(cfg.startYear);
  el.simStockAllocation.value = String(cfg.stockAllocation);
  if (el.simStockAllocationNumber) {
    el.simStockAllocationNumber.value = String(cfg.stockAllocation);
  }
  el.simPurchaseMode.value = cfg.purchaseMode;
  el.simReinvestCustomDividends.checked = Boolean(cfg.reinvestCustomDividends);
  el.simBmriMonthlyLots.value = String(cfg.bmriMonthlyLots);
  el.simBbriMonthlyLots.value = String(cfg.bbriMonthlyLots);
  el.simBmriPrice.value = String(cfg.bmriPrice);
  el.simBbriPrice.value = String(cfg.bbriPrice);
  el.simEnablePriceChange.checked = Boolean(cfg.priceChangeEnabled);
  el.simBmriPriceChange.value = String(cfg.bmriPriceChangeAnnual);
  el.simBbriPriceChange.value = String(cfg.bbriPriceChangeAnnual);
  el.simRdpuReturn.value = String(cfg.rdpuReturnAnnual);
  el.simDividendGrowth.value = String(cfg.dividendGrowthAnnual);
  el.simBmriYield.value = String(cfg.bmriDividendInitial).replace(".", ",");
  el.simBbriYield.value = String(cfg.bbriDividendInitial).replace(".", ",");
}

const directScenarios = [
  {
    name: "S1 (default 15y + empty actual)",
    cfg: { ...orig.DEFAULT_SIMULATOR_CONFIG, durationMonths: 180, rdpuAllocation: 100 - orig.DEFAULT_SIMULATOR_CONFIG.stockAllocation },
    stocks: [], rdpu: [], btc: [],
  },
  {
    name: "S2 (10y custom lots + actual override)",
    cfg: { ...orig.DEFAULT_SIMULATOR_CONFIG, durationMonths: 120, monthlyDeposit: 2000000, stockAllocation: 70, rdpuAllocation: 30, purchaseMode: "custom", bmriMonthlyLots: 2, bbriMonthlyLots: 1, btcMonthlyContribution: 250000 },
    stocks: [{ id: "1", ticker: "BMRI", month: 6, year: 2026, lotPrice: 4200, lots: 2, dividendUsed: 0 }],
    rdpu: [{ id: "r1", month: 6, year: 2026, amount: 500000 }],
    btc: [{ id: "b1", month: 6, year: 2026, amount: 250000 }],
  },
  {
    name: "S3 (2y no price change + 100% stock)",
    cfg: { ...orig.DEFAULT_SIMULATOR_CONFIG, durationMonths: 24, priceChangeEnabled: false, stockAllocation: 100, rdpuAllocation: 0, monthlyDeposit: 1500000, btcMonthlyContribution: 0 },
    stocks: [{ id: "2", ticker: "BBRI", month: 7, year: 2026, lotPrice: 4000, lots: 3, dividendUsed: 0 }],
    rdpu: [{ id: "r2", month: 7, year: 2026, amount: 300000 }],
    btc: [],
  },
];

for (const s of directScenarios) {
  for (const api of [orig, curr]) {
    api.state.investments.horizonYears = s.cfg.durationMonths / 12;
    api.state.investments.stockPurchases = structuredClone(s.stocks);
    api.state.investments.rdpuPurchases = structuredClone(s.rdpu);
    api.state.investments.btcPurchases = structuredClone(s.btc);
  }
  const aSim = orig.simulateInvestment(s.cfg);
  const bSim = curr.simulateInvestment(s.cfg);
  const aSum = orig.calculateInvestmentSummary();
  const bSum = curr.calculateInvestmentSummary();
  const aAvg = orig.avgSimCalcScenario(4350, 25, 3980, 10);
  const bAvg = curr.avgSimCalcScenario(4350, 25, 3980, 10);
  console.log(JSON.stringify({
    name: s.name,
    mode: "direct",
    allFieldsIdentical: JSON.stringify(aSim) === JSON.stringify(bSim) && JSON.stringify(aSum) === JSON.stringify(bSum) && JSON.stringify(aAvg) === JSON.stringify(bAvg),
    totalContribution: [aSim.totalContribution, bSim.totalContribution],
    finalAsset: [Math.round(aSim.finalAsset), Math.round(bSim.finalAsset)],
    netProfit: [Math.round(aSim.netProfit), Math.round(bSim.netProfit)],
    passiveIncomeFinalYear: [Math.round(aSim.passiveIncomeFinalYear), Math.round(bSim.passiveIncomeFinalYear)],
    btcBalance: [Math.round(aSim.btcBalance), Math.round(bSim.btcBalance)],
    portfolioTotal: [aSum.portfolioTotal, bSum.portfolioTotal],
  }));
}

const domScenarios = [
  {
    name: "S4 (DOM mock: Price Change ON 6.5%/5.5%, 15y, formatted '1.100.000', alternating)",
    cfg: {
      ...orig.DEFAULT_SIMULATOR_CONFIG,
      monthlyDeposit: 1100000,
      btcMonthlyContribution: 0,
      btcReturnAnnual: 14,
      durationMonths: 180,
      startMonth: 6,
      startYear: 2026,
      stockAllocation: 80,
      purchaseMode: "alternating",
      reinvestCustomDividends: false,
      bmriMonthlyLots: 1,
      bbriMonthlyLots: 1,
      bmriPrice: 4130,
      bbriPrice: 4000,
      priceChangeEnabled: true,
      bmriPriceChangeAnnual: 6.5,
      bbriPriceChangeAnnual: 5.5,
      rdpuReturnAnnual: 4.14,
      dividendGrowthAnnual: 5,
      bmriDividendInitial: 206.5,
      bbriDividendInitial: 235,
    },
    stocks: [], rdpu: [], btc: [],
  },
  {
    name: "S5 (DOM mock: Custom lot + Reinvest Div ON + BTC + actual override, 10y)",
    cfg: {
      ...orig.DEFAULT_SIMULATOR_CONFIG,
      monthlyDeposit: 2500000,
      btcMonthlyContribution: 300000,
      btcReturnAnnual: 14,
      durationMonths: 120,
      startMonth: 6,
      startYear: 2026,
      stockAllocation: 80,
      purchaseMode: "custom",
      reinvestCustomDividends: true,
      bmriMonthlyLots: 2,
      bbriMonthlyLots: 2,
      bmriPrice: 4130,
      bbriPrice: 4000,
      priceChangeEnabled: true,
      bmriPriceChangeAnnual: 5,
      bbriPriceChangeAnnual: 5,
      rdpuReturnAnnual: 4.5,
      dividendGrowthAnnual: 5,
      bmriDividendInitial: 206.5,
      bbriDividendInitial: 235,
    },
    stocks: [
      { id: "s1", ticker: "BMRI", month: 6, year: 2026, lotPrice: 4150, lots: 2, dividendUsed: 0 },
      { id: "s2", ticker: "BBRI", month: 7, year: 2026, lotPrice: 3980, lots: 2, dividendUsed: 0 },
    ],
    rdpu: [
      { id: "r1", month: 6, year: 2026, amount: 1650000 },
      { id: "r2", month: 7, year: 2026, amount: 1700000 },
    ],
    btc: [
      { id: "b1", month: 6, year: 2026, amount: 300000 },
      { id: "b2", month: 7, year: 2026, amount: 350000 },
    ],
  },
];

// Explicit parseNumberInput vs readNumber demonstration on formatted "1.100.000"
console.log("PARSE CHECK '1.100.000':", JSON.stringify({
  parseNumberInput: curr.parseNumberInput("1.100.000"),
  readNumberRawOnFormattedText: orig.readNumber({ value: "1.100.000" }, 0),
  currIsInvestmentsOnlyLayout: curr.isInvestmentsOnlyLayout,
  origIsInvestmentsOnlyLayout: Boolean(orig.isInvestmentsOnlyLayout),
}));

for (const s of domScenarios) {
  populateDom(origMod, s.cfg, { formattedDeposit: false });
  populateDom(currMod, s.cfg, { formattedDeposit: true });
  for (const api of [orig, curr]) {
    api.state.investments.horizonYears = s.cfg.durationMonths / 12;
    api.state.investments.stockPurchases = structuredClone(s.stocks);
    api.state.investments.rdpuPurchases = structuredClone(s.rdpu);
    api.state.investments.btcPurchases = structuredClone(s.btc);
  }
  const aInputs = orig.readSimulationInputs();
  const bInputs = curr.readSimulationInputs();
  const aSim = orig.simulateInvestment(aInputs);
  const bSim = curr.simulateInvestment(bInputs);
  const aSum = orig.calculateInvestmentSummary();
  const bSum = curr.calculateInvestmentSummary();
  console.log(JSON.stringify({
    name: s.name,
    mode: "readSimulationInputs_DOM_mock",
    inputsIdentical: JSON.stringify(aInputs) === JSON.stringify(bInputs),
    allFieldsIdentical: JSON.stringify(aSim) === JSON.stringify(bSim) && JSON.stringify(aSum) === JSON.stringify(bSum),
    monthlyDepositParsed: [aInputs.monthlyDeposit, bInputs.monthlyDeposit],
    totalContribution: [aSim.totalContribution, bSim.totalContribution],
    finalAsset: [Math.round(aSim.finalAsset), Math.round(bSim.finalAsset)],
    netProfit: [Math.round(aSim.netProfit), Math.round(bSim.netProfit)],
    passiveIncomeFinalYear: [Math.round(aSim.passiveIncomeFinalYear), Math.round(bSim.passiveIncomeFinalYear)],
    btcBalance: [Math.round(aSim.btcBalance), Math.round(bSim.btcBalance)],
    totalDividends: [Math.round(aSim.totalDividends), Math.round(bSim.totalDividends)],
    sellingFee: [Math.round(aSim.sellingFee), Math.round(bSim.sellingFee)],
    portfolioTotal: [aSum.portfolioTotal, bSum.portfolioTotal],
  }));
}
