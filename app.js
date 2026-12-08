const STORAGE_KEY = "catatan-kas-v1";
const ETF_STORAGE_KEY = "catatan-kas-etf-v1";
const LEGACY_INVESTMENT_STORAGE_KEY = "compoundingSahamRdpuManualPurchases";
// nama fisik DB (legacy) — Fase 1 mempertahankan tabel & key JSONB produksi
const LEGACY_DB_ETF = Object.freeze({
  table: "rdpu_purchases",
  configReturnKey: "rdpuReturnAnnual",
  idPrefix: "rdpu",
});

const defaultState = {
  categories: [
    { id: "cat_salary", type: "income", name: "Gaji", color: "#0f9f6e" },
    { id: "cat_project", type: "income", name: "Proyek", color: "#2563eb" },
    { id: "cat_food", type: "expense", name: "Makan", color: "#dc2626" },
    { id: "cat_bills", type: "expense", name: "Tagihan", color: "#b45309" },
  ],
  transactions: [
    {
      id: "trx_demo_1",
      type: "income",
      categoryId: "cat_salary",
      title: "Contoh pemasukan",
      amount: 3500000,
      date: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
      note: "Data contoh bisa dihapus.",
    },
    {
      id: "trx_demo_2",
      type: "expense",
      categoryId: "cat_food",
      title: "Contoh pengeluaran",
      amount: 125000,
      date: new Date().toISOString().slice(0, 10),
      createdAt: new Date(Date.now() + 1).toISOString(),
      note: "",
    },
  ],
  investments: {
    horizonYears: 11,
    tickers: ["BMRI", "BBRI"],
    stockPurchases: [],
    etfPurchases: [],
    rdpuPurchases: [],
    btcPurchases: [],
  },
};

const INVESTMENT_START_YEAR = new Date().getFullYear();
const INVESTMENT_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const SIMULATION_MONTHS = 180;
const LOT_SIZE = 100;
const CORE_STOCKS = ["BMRI", "BBRI"];
const SELLING_FEE_RATE = 0.0035;
// rdpu* = ETF (nama legacy)
const DEFAULT_SIMULATOR_CONFIG = {
  monthlyDeposit: 1100000,
  startMonth: 6,
  startYear: 2026,
  stockAllocation: 80,
  purchaseMode: "alternating",
  reinvestCustomDividends: false,
  bmriMonthlyLots: 1,
  bbriMonthlyLots: 1,
  bmriPrice: 4130,
  bbriPrice: 4000,
  btcMonthlyContribution: 0,
  btcReturnAnnual: 0,
  rdpuReturnAnnual: 4.14,
  dividendGrowthAnnual: 5,
  bmriDividendInitial: 206.5,
  bbriDividendInitial: 235,
  priceChangeEnabled: false,
  bmriPriceChangeAnnual: 5,
  bbriPriceChangeAnnual: 5,
};

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const decimal = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

let state = loadState();
const hasInitialLocalCache = Boolean(
  localStorage.getItem(ETF_STORAGE_KEY)
    || localStorage.getItem(STORAGE_KEY)
    || localStorage.getItem(LEGACY_INVESTMENT_STORAGE_KEY),
);
const isInvestmentsOnlyLayout = !document.querySelector("#dashboardView");
let isOfflineReadOnly = false;
let isCloudConnecting = isInvestmentsOnlyLayout;
let activeView = isInvestmentsOnlyLayout ? "investments" : "dashboard";
let activeChartType = "income";
let transactionSelectionMode = false;
let selectedTransactionIds = new Set();
let chartBars = [];
let investmentsDirty = true;
let editingStockPurchaseId = null;
let editingEtfPurchaseId = null;
let editingBtcPurchaseId = null;
let simulatorSettingsSaveTimer = null;
let kpiFlashTimer = null;
let investmentGrowthChart = null;
let investmentStockChart = null;
let investmentStockChartPurchases = [];
let activeInvestmentTab = "simulator";
let remoteStore = {
  enabled: false,
  investmentsEnabled: false,
  client: null,
  channel: null,
  refreshing: false,
};

const el = {
  pageTitle: document.querySelector("#pageTitle"),
  monthFilter: document.querySelector("#monthFilter"),
  monthBalance: document.querySelector("#monthBalance"),
  monthMeta: document.querySelector("#monthMeta"),
  totalIncome: document.querySelector("#totalIncome"),
  totalExpense: document.querySelector("#totalExpense"),
  totalBalance: document.querySelector("#totalBalance"),
  runningBalance: document.querySelector("#runningBalance"),
  incomeCount: document.querySelector("#incomeCount"),
  expenseCount: document.querySelector("#expenseCount"),
  balanceStatus: document.querySelector("#balanceStatus"),
  dailyAverage: document.querySelector("#dailyAverage"),
  transactionForm: document.querySelector("#transactionForm"),
  transactionFormTitle: document.querySelector("#transactionFormTitle"),
  editingTransactionId: document.querySelector("#editingTransactionId"),
  transactionType: document.querySelector("#transactionType"),
  transactionCategory: document.querySelector("#transactionCategory"),
  transactionTitle: document.querySelector("#transactionTitle"),
  transactionAmount: document.querySelector("#transactionAmount"),
  transactionDate: document.querySelector("#transactionDate"),
  transactionNote: document.querySelector("#transactionNote"),
  cancelEditButton: document.querySelector("#cancelEditButton"),
  searchInput: document.querySelector("#searchInput"),
  typeFilter: document.querySelector("#typeFilter"),
  categoryFilter: document.querySelector("#categoryFilter"),
  allMonthsFilter: document.querySelector("#allMonthsFilter"),
  toggleSelectionButton: document.querySelector("#toggleSelectionButton"),
  selectionSummary: document.querySelector("#selectionSummary"),
  selectedCount: document.querySelector("#selectedCount"),
  selectedTotal: document.querySelector("#selectedTotal"),
  transactionTableHead: document.querySelector("#transactionTableHead"),
  transactionTable: document.querySelector("#transactionTable"),
  tableEmpty: document.querySelector("#tableEmpty"),
  categoryForm: document.querySelector("#categoryForm"),
  categoryType: document.querySelector("#categoryType"),
  categoryName: document.querySelector("#categoryName"),
  categoryColor: document.querySelector("#categoryColor"),
  categoryBoard: document.querySelector("#categoryBoard"),
  categoryChart: document.querySelector("#categoryChart"),
  chartTooltip: document.querySelector("#chartTooltip"),
  chartDetails: document.querySelector("#chartDetails"),
  chartEmpty: document.querySelector("#chartEmpty"),
  topCategories: document.querySelector("#topCategories"),
  recentTransactions: document.querySelector("#recentTransactions"),
  exportJsonButton: document.querySelector("#exportJsonButton"),
  exportCsvButton: document.querySelector("#exportCsvButton"),
  importFile: document.querySelector("#importFile"),
  resetButton: document.querySelector("#resetButton"),
  syncStatus: document.querySelector("#syncStatus"),
  syncStatusText: document.querySelector("#syncStatusText"),
  storageHint: document.querySelector("#storageHint"),
  investmentSimulatorForm: document.querySelector("#simulatorForm") || document.querySelector("#investmentSimulatorForm"),
  simMonthlyDeposit: document.querySelector("#simMonthlyDeposit"),
  simDurationYears: document.querySelector("#simDurationYears"),
  simBtcMonthlyContribution: document.querySelector("#simBtcMonthly") || document.querySelector("#simBtcMonthlyContribution"),
  simBtcReturn: document.querySelector("#simBtcReturn"),
  simBtcValue: document.querySelector("#kpiBtcValue") || document.querySelector("#simBtcValue"),
  simBtcContributionInfo: document.querySelector("#simBtcHint") || document.querySelector("#simBtcContributionInfo"),
  simBtcReturnGain: document.querySelector("#simBtcPositionReturn"),
  simBtcKpiContribution: document.querySelector("#kpiBtcSub") || document.querySelector("#simBtcKpiContribution"),
  simBtcPositionShare: document.querySelector("#posBtcShare") || document.querySelector("#simBtcPositionShare"),
  simBtcPositionBar: document.querySelector("#posBtcBar") || document.querySelector("#simBtcPositionBar"),
  simBtcPositionValue: document.querySelector("#posBtcVal") || document.querySelector("#simBtcPositionValue"),
  simBtcPositionReturn: document.querySelector("#simBtcPositionReturn"),
  investmentBtcForm: document.querySelector("#btcForm") || document.querySelector("#investmentBtcForm"),
  investmentBtcMonth: document.querySelector("#btcFormMonth") || document.querySelector("#investmentBtcMonth"),
  investmentBtcYear: document.querySelector("#btcFormYear") || document.querySelector("#investmentBtcYear"),
  investmentBtcAmount: document.querySelector("#btcFormAmount") || document.querySelector("#investmentBtcAmount"),
  investmentBtcTable: document.querySelector("#actualBtcBody") || document.querySelector("#investmentBtcTable"),
  investmentBtcSubmit: document.querySelector("#btcFormSubmit") || document.querySelector("#investmentBtcSubmit"),
  investmentBtcCancelEdit: document.querySelector("#btcFormCancel") || document.querySelector("#investmentBtcCancelEdit"),
  investmentBtcTotal: document.querySelector("#actKpiBtc") || document.querySelector("#investmentBtcTotal"),
  investmentPortfolioTotal: document.querySelector("#actKpiPortfolio") || document.querySelector("#investmentPortfolioTotal"),
  investmentTickerForm: document.querySelector("#tickerAddForm") || document.querySelector("#investmentTickerForm"),
  investmentTickerInput: document.querySelector("#newTickerInput") || document.querySelector("#investmentTickerInput"),
  investmentTickerList: document.querySelector("#tickerChips") || document.querySelector("#investmentTickerList"),
  investmentStockForm: document.querySelector("#stockPurchaseForm") || document.querySelector("#investmentStockForm"),
  investmentStockSubmit: document.querySelector("#stockFormSubmit") || document.querySelector("#investmentStockSubmit"),
  investmentStockCancelEdit: document.querySelector("#stockFormCancel") || document.querySelector("#investmentStockCancelEdit"),
  investmentStockTicker: document.querySelector("#stockFormTicker") || document.querySelector("#investmentStockTicker"),
  investmentStockMonth: document.querySelector("#stockFormMonth") || document.querySelector("#investmentStockMonth"),
  investmentStockYear: document.querySelector("#stockFormYear") || document.querySelector("#investmentStockYear"),
  investmentStockLotPrice: document.querySelector("#stockFormLotPrice") || document.querySelector("#investmentStockLotPrice"),
  investmentStockLots: document.querySelector("#stockFormLots") || document.querySelector("#investmentStockLots"),
  investmentStockDividend: document.querySelector("#stockFormDividend") || document.querySelector("#investmentStockDividend"),
  investmentStockTable: document.querySelector("#actualStockBody") || document.querySelector("#investmentStockTable"),
  investmentEtfForm: document.querySelector("#etfForm") || document.querySelector("#investmentRdpuForm"),
  investmentEtfSubmit: document.querySelector("#etfFormSubmit") || document.querySelector("#investmentRdpuSubmit"),
  investmentEtfCancelEdit: document.querySelector("#etfFormCancel") || document.querySelector("#investmentRdpuCancelEdit"),
  investmentEtfMonth: document.querySelector("#etfFormMonth") || document.querySelector("#investmentRdpuMonth"),
  investmentEtfYear: document.querySelector("#etfFormYear") || document.querySelector("#investmentRdpuYear"),
  investmentEtfAmount: document.querySelector("#etfFormAmount") || document.querySelector("#investmentRdpuAmount"),
  investmentEtfTable: document.querySelector("#actualEtfBody") || document.querySelector("#investmentRdpuTable"),
  simStartMonth: document.querySelector("#simStartMonth"),
  simStartYear: document.querySelector("#simStartYear"),
  simStockAllocation: document.querySelector("#simStockAllocation"),
  simStockAllocationNumber: document.querySelector("#simStockAllocationNumber"),
  simAllocLabel: document.querySelector("#simAllocLabel"),
  simEtfAllocationLabel: document.querySelector("#simEtfAllocLabel") || document.querySelector("#simRdpuAllocationLabel"),
  simStockAllocationAmount: document.querySelector("#simStockAllocAmount") || document.querySelector("#simStockAllocationAmount"),
  simEtfAllocationAmount: document.querySelector("#simEtfAllocAmount") || document.querySelector("#simRdpuAllocationAmount"),
  simPurchaseMode: document.querySelector("#simPurchaseMode"),
  simCustomLotPanel: document.querySelector("#simCustomLotPanel"),
  simReinvestCustomDividends: document.querySelector("#simReinvestCustomDividends"),
  simBmriMonthlyLots: document.querySelector("#simBmriLots") || document.querySelector("#simBmriMonthlyLots"),
  simBbriMonthlyLots: document.querySelector("#simBbriLots") || document.querySelector("#simBbriMonthlyLots"),
  simCustomBmriPurchase: document.querySelector("#customBmriOut") || document.querySelector("#simCustomBmriPurchase"),
  simCustomBbriPurchase: document.querySelector("#customBbriOut") || document.querySelector("#simCustomBbriPurchase"),
  simCustomStockPurchase: document.querySelector("#customStockOut") || document.querySelector("#simCustomStockPurchase"),
  simCustomEtfPurchase: document.querySelector("#customEtfOut") || document.querySelector("#simCustomRdpuPurchase"),
  simCustomLotStatus: document.querySelector("#customLotStatus") || document.querySelector("#simCustomLotStatus"),
  simBmriPrice: document.querySelector("#simBmriPrice"),
  simBbriPrice: document.querySelector("#simBbriPrice"),
  simEnablePriceChange: document.querySelector("#simEnablePriceChange"),
  simPriceChangePanel: document.querySelector("#simPriceChangePanel"),
  simPriceChangeToggle: document.querySelector("#simPriceChangeToggle"),
  simPriceChangeFields: document.querySelector("#simPriceChangeFields"),
  simPriceChangeStatus: document.querySelector("#simPriceChangeStatus"),
  simBmriPriceChange: document.querySelector("#simBmriPriceChange"),
  simBbriPriceChange: document.querySelector("#simBbriPriceChange"),
  simEtfReturn: document.querySelector("#simEtfReturn") || (!isInvestmentsOnlyLayout ? document.querySelector("#simRdpuReturn") : null),
  simDividendGrowth: document.querySelector("#simDividendGrowth"),
  simBmriYield: document.querySelector("#simBmriDiv") || document.querySelector("#simBmriYield"),
  simBbriYield: document.querySelector("#simBbriDiv") || document.querySelector("#simBbriYield"),
  simTotalContribution: document.querySelector("#kpiTotalContribution") || document.querySelector("#simTotalContribution"),
  simTotalContributionMeta: document.querySelector("#kpiTotalContributionMeta") || document.querySelector("#simTotalContributionMeta"),
  simFinalAsset: document.querySelector("#kpiFinalAsset") || document.querySelector("#simFinalAsset"),
  simNetProfit: document.querySelector("#kpiNetProfit") || document.querySelector("#simNetProfit"),
  simPassiveIncome: document.querySelector("#kpiPassiveIncome") || document.querySelector("#simPassiveIncome"),
  simAssetMultiple: document.querySelector("#chartMultipleBadge") || document.querySelector("#simAssetMultiple"),
  simAssetMultipleKpi: document.querySelector("#kpiMultiple"),
  simBmriLots: document.querySelector("#posBmriLots") || document.querySelector("#simBmriLots"),
  simBbriLots: document.querySelector("#posBbriLots") || document.querySelector("#simBbriLots"),
  simBmriValue: document.querySelector("#posBmriVal") || document.querySelector("#simBmriValue"),
  simBbriValue: document.querySelector("#posBbriVal") || document.querySelector("#simBbriValue"),
  simEtfValue: document.querySelector("#posEtfVal") || document.querySelector("#simRdpuValue"),
  simEtfShare: document.querySelector("#posEtfShare") || document.querySelector("#simRdpuShare"),
  simBmriBar: document.querySelector("#posBmriBar") || document.querySelector("#simBmriBar"),
  simBbriBar: document.querySelector("#posBbriBar") || document.querySelector("#simBbriBar"),
  simEtfBar: document.querySelector("#posEtfBar") || document.querySelector("#simRdpuBar"),
  simSellingFee: document.querySelector("#statSellingFee") || document.querySelector("#simSellingFee"),
  simTotalDividends: document.querySelector("#statTotalDividends") || document.querySelector("#simTotalDividends"),
  simTotalEtfContributions: document.querySelector("#statTotalEtf") || document.querySelector("#simTotalRdpuContributions"),
  simEtfReturnGain: document.querySelector("#statEtfGain") || document.querySelector("#simRdpuReturnGain"),
  simHistoryTable: document.querySelector("#simHistoryBody") || document.querySelector("#simHistoryTable"),
  simDividendPurchaseTableWrap: document.querySelector("#simDividendPurchaseTableWrap"),
  simDividendPurchaseTable: document.querySelector("#simDividendBody") || document.querySelector("#simDividendPurchaseTable"),
  simDividendPurchaseEmpty: document.querySelector("#simDividendPurchaseEmpty"),
  investmentGrowthChart: document.querySelector("#growthChartCanvas") || document.querySelector("#investmentGrowthChart"),
  programActualSyncBanner: document.querySelector("#syncBanner") || document.querySelector("#programActualSyncBanner"),
  programActualSyncTitle: document.querySelector("#syncBannerTitle") || document.querySelector("#programActualSyncTitle"),
  programActualSyncText: document.querySelector("#syncBannerText") || document.querySelector("#programActualSyncText"),
  programActualSyncMeta: document.querySelector("#syncBannerMeta") || document.querySelector("#programActualSyncMeta"),
  investmentHorizon: document.querySelector("#actualHorizonInput") || document.querySelector("#investmentHorizon"),
  addInvestmentYearButton: document.querySelector("#addHorizonYearBtn") || document.querySelector("#addInvestmentYearButton"),
  investmentStockTotal: document.querySelector("#actKpiStock") || document.querySelector("#investmentStockTotal"),
  investmentLotTotal: document.querySelector("#actKpiLots") || document.querySelector("#investmentLotTotal"),
  investmentEtfTotal: document.querySelector("#actKpiEtf") || document.querySelector("#investmentRdpuTotal"),
  investmentActualMonthTitle: document.querySelector("#actualMonthTitle") || document.querySelector("#investmentActualMonthTitle"),
  investmentActualMonthMeta: document.querySelector("#actualMonthMeta") || document.querySelector("#investmentActualMonthMeta"),
  investmentActualBmri: document.querySelector("#actualMonthBmri") || document.querySelector("#investmentActualBmri"),
  investmentActualBbri: document.querySelector("#actualMonthBbri") || document.querySelector("#investmentActualBbri"),
  investmentActualEtf: document.querySelector("#actualMonthEtf") || document.querySelector("#investmentActualRdpu"),
  investmentActualBtc: document.querySelector("#actualMonthBtc") || document.querySelector("#investmentActualBtc"),
  investmentActualTotal: document.querySelector("#actualMonthTotal") || document.querySelector("#investmentActualTotal"),
  investmentActualUsed: document.querySelector("#investmentActualUsed"),
  investmentBtcEditId: null,
  investmentInfoTickerFilter: document.querySelector("#infoTickerFilter") || document.querySelector("#investmentInfoTickerFilter"),
  investmentInfoYearFilter: document.querySelector("#infoYearFilter") || document.querySelector("#investmentInfoYearFilter"),
  investmentMinPrice: document.querySelector("#infoMinPrice") || document.querySelector("#investmentMinPrice"),
  investmentMinPriceMeta: document.querySelector("#infoMinPriceMeta") || document.querySelector("#investmentMinPriceMeta"),
  investmentMaxPrice: document.querySelector("#infoMaxPrice") || document.querySelector("#investmentMaxPrice"),
  investmentMaxPriceMeta: document.querySelector("#infoMaxPriceMeta") || document.querySelector("#investmentMaxPriceMeta"),
  investmentMinLots: document.querySelector("#infoMinLots") || document.querySelector("#investmentMinLots"),
  investmentMinLotsMeta: document.querySelector("#infoMinLotsMeta") || document.querySelector("#investmentMinLotsMeta"),
  investmentMaxLots: document.querySelector("#infoMaxLots") || document.querySelector("#investmentMaxLots"),
  investmentMaxLotsMeta: document.querySelector("#infoMaxLotsMeta") || document.querySelector("#investmentMaxLotsMeta"),
  investmentMinEtf: document.querySelector("#infoMinEtf") || document.querySelector("#investmentMinRdpu"),
  investmentMinEtfMeta: document.querySelector("#infoMinEtfMeta") || document.querySelector("#investmentMinRdpuMeta"),
  investmentMaxEtf: document.querySelector("#infoMaxEtf") || document.querySelector("#investmentMaxRdpu"),
  investmentMaxEtfMeta: document.querySelector("#infoMaxEtfMeta") || document.querySelector("#investmentMaxRdpuMeta"),
  investmentStockChartTickerFilter: document.querySelector("#stockChartTickerFilter") || document.querySelector("#investmentStockChartTickerFilter"),
  investmentStockChartYearFilter: document.querySelector("#stockChartYearFilter") || document.querySelector("#investmentStockChartYearFilter"),
  investmentStockChart: document.querySelector("#stockPurchaseChartCanvas") || document.querySelector("#investmentStockChart"),
  investmentStockChartEmpty: document.querySelector("#investmentStockChartEmpty"),
  investmentSummaryTable: document.querySelector("#annualSummaryBody") || document.querySelector("#investmentSummaryTable"),
};

function loadState() {
  const rawNew = localStorage.getItem(ETF_STORAGE_KEY);
  if (rawNew) {
    try {
      const parsed = JSON.parse(rawNew);
      return normalizeState({
        categories: Array.isArray(parsed.categories) ? parsed.categories : defaultState.categories,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        investments: parsed.investments || loadLegacyInvestments(),
      });
    } catch {
      return normalizeState(structuredClone(defaultState));
    }
  }

  const rawLegacy = localStorage.getItem(STORAGE_KEY);
  const legacyInvestments = loadLegacyInvestments();
  let migrated;
  if (!rawLegacy) {
    migrated = normalizeState({
      ...structuredClone(defaultState),
      investments: legacyInvestments || defaultState.investments,
    });
  } else {
    try {
      const parsed = JSON.parse(rawLegacy);
      migrated = normalizeState({
        categories: Array.isArray(parsed.categories) ? parsed.categories : defaultState.categories,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        investments: parsed.investments || legacyInvestments,
      });
    } catch {
      migrated = normalizeState(structuredClone(defaultState));
    }
  }

  // Migrasi sekali jalan dari kunci localStorage lama tanpa menghapus kunci lama
  if (rawLegacy || legacyInvestments) {
    try {
      localStorage.setItem(ETF_STORAGE_KEY, JSON.stringify(migrated));
    } catch {
      // Abaikan jika quota storage penuh saat migrasi awal
    }
  }
  return migrated;
}

function loadLegacyInvestments() {
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_INVESTMENT_STORAGE_KEY));
    if (!legacy || typeof legacy !== "object") return null;
    const legacyEtfList = Array.isArray(legacy.etfPurchases)
      ? legacy.etfPurchases
      : Array.isArray(legacy.rdpuPurchases)
      ? legacy.rdpuPurchases
      : [];
    return {
      horizonYears: Number(legacy.horizonYears) || 11,
      tickers: Array.isArray(legacy.tickers) ? legacy.tickers : [],
      stockPurchases: Array.isArray(legacy.stockPurchases) ? legacy.stockPurchases : [],
      etfPurchases: legacyEtfList,
      rdpuPurchases: legacyEtfList,
    };
  } catch {
    return null;
  }
}

function saveState() {
  if (isOfflineReadOnly) return;
  state = normalizeState(state);
  localStorage.setItem(ETF_STORAGE_KEY, JSON.stringify(state));
}

function normalizeState(snapshot) {
  return {
    categories: Array.isArray(snapshot.categories) ? snapshot.categories : [],
    transactions: Array.isArray(snapshot.transactions) ? snapshot.transactions.map(normalizeTransaction) : [],
    investments: normalizeInvestments(snapshot.investments),
  };
}

function normalizeInvestments(investments = {}) {
  const tickers = Array.isArray(investments.tickers) ? investments.tickers.map(sanitizeTicker).filter(Boolean) : [];
  // Nominal "dari dividen" disimpan di simulator_config (per id pembelian) agar tidak perlu kolom baru di Supabase.
  const dividendFunding = investments.simulatorConfig?.dividendFunding || investments.simulator_config?.dividendFunding || {};
  const stockPurchases = Array.isArray(investments.stockPurchases)
    ? investments.stockPurchases
        .map((purchase) => {
          const id = String(purchase.id || uid("stock"));
          const lotPrice = positiveNumber(purchase.lotPrice);
          const lots = Math.max(0, Math.floor(positiveNumber(purchase.lots)));
          const dividendRaw = purchase.dividendAmount ?? purchase.dividend_amount ?? dividendFunding[id];
          return {
            id,
            ticker: sanitizeTicker(purchase.ticker),
            month: clampNumber(Math.round(Number(purchase.month) || 1), 1, 12),
            year: Math.round(Number(purchase.year) || INVESTMENT_START_YEAR),
            lotPrice,
            lots,
            // Bagian nilai pembelian yang dibiayai dividen (bukan setoran modal).
            dividendAmount: Math.min(positiveNumber(dividendRaw), lotPrice * lots),
            createdAt: purchase.createdAt || purchase.created_at || new Date().toISOString(),
          };
        })
        .filter((purchase) => purchase.ticker && purchase.lotPrice > 0 && purchase.lots > 0)
    : [];
  const rawEtfSource = Array.isArray(investments.etfPurchases)
    ? investments.etfPurchases
    : investments.rdpuPurchases;
  const etfPurchases = Array.isArray(rawEtfSource)
    ? rawEtfSource
        .map((purchase) => ({
          id: String(purchase.id || uid(LEGACY_DB_ETF.idPrefix)),
          month: clampNumber(Math.round(Number(purchase.month) || 1), 1, 12),
          year: Math.round(Number(purchase.year) || INVESTMENT_START_YEAR),
          amount: positiveNumber(purchase.amount),
          createdAt: purchase.createdAt || purchase.created_at || new Date().toISOString(),
        }))
        .filter((purchase) => purchase.amount > 0)
    : [];

  const directBtcPurchases = Array.isArray(investments.btcPurchases) ? investments.btcPurchases : null;
  const backupBtcPurchases = investments.simulatorConfig?.btcPurchases || investments.simulator_config?.btcPurchases;
  const btcPurchaseSource = directBtcPurchases?.length ? directBtcPurchases : backupBtcPurchases || directBtcPurchases;
  const btcPurchases = Array.isArray(btcPurchaseSource)
    ? btcPurchaseSource.map((purchase) => ({
        id: String(purchase.id || uid("btc")),
        month: clampNumber(Math.round(Number(purchase.month) || 1), 1, 12),
        year: Math.round(Number(purchase.year) || INVESTMENT_START_YEAR),
        amount: positiveNumber(purchase.amount),
        createdAt: purchase.createdAt || purchase.created_at || new Date().toISOString(),
      })).filter((purchase) => purchase.amount > 0)
    : [];

  return {
    horizonYears: clampNumber(Math.round(Number(investments.horizonYears) || 11), 1, 50),
    simulatorConfig: normalizeSimulatorConfig(investments.simulatorConfig || investments.simulator_config),
    // ICBP sudah tidak dipakai: hanya muncul lagi jika masih ada riwayat pembeliannya.
    tickers: [...new Set([...CORE_STOCKS, ...tickers.filter((ticker) => ticker !== "ICBP"), ...stockPurchases.map((purchase) => purchase.ticker)])],
    stockPurchases,
    etfPurchases,
    // Alias array tersinkron agar 3 fungsi rumus terkunci tetap membaca rdpuPurchases
    rdpuPurchases: etfPurchases,
    btcPurchases,
  };
}

function normalizeSimulatorConfig(config = {}) {
  const numberOrDefault = (value, fallback) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
  };
  const bmriPrice = Math.max(1, numberOrDefault(config.bmriPrice, DEFAULT_SIMULATOR_CONFIG.bmriPrice));
  const bbriPrice = Math.max(1, numberOrDefault(config.bbriPrice, DEFAULT_SIMULATOR_CONFIG.bbriPrice));
  const legacyDividendValue = (dividendValue, yieldValue, price, fallback) => {
    if (dividendValue !== undefined && dividendValue !== null) {
      return Math.max(0, numberOrDefault(dividendValue, fallback));
    }
    if (yieldValue !== undefined && yieldValue !== null) {
      return Math.max(0, (numberOrDefault(yieldValue, 0) / 100) * price);
    }
    return fallback;
  };

  return {
    monthlyDeposit: Math.max(0, numberOrDefault(config.monthlyDeposit, DEFAULT_SIMULATOR_CONFIG.monthlyDeposit)),
    durationMonths: clampNumber(Math.round(numberOrDefault(config.durationMonths, 180)), 1, 600),
    startMonth: clampNumber(Math.round(numberOrDefault(config.startMonth, DEFAULT_SIMULATOR_CONFIG.startMonth)), 1, 12),
    startYear: clampNumber(Math.round(numberOrDefault(config.startYear, DEFAULT_SIMULATOR_CONFIG.startYear)), 2000, 2100),
    stockAllocation: clampNumber(Math.round(numberOrDefault(config.stockAllocation, DEFAULT_SIMULATOR_CONFIG.stockAllocation)), 0, 100),
    purchaseMode: config.purchaseMode === "custom" ? "custom" : "alternating",
    reinvestCustomDividends: Boolean(config.reinvestCustomDividends),
    bmriMonthlyLots: Math.max(0, Math.floor(numberOrDefault(config.bmriMonthlyLots, DEFAULT_SIMULATOR_CONFIG.bmriMonthlyLots))),
    bbriMonthlyLots: Math.max(0, Math.floor(numberOrDefault(config.bbriMonthlyLots, DEFAULT_SIMULATOR_CONFIG.bbriMonthlyLots))),
    bmriPrice,
    bbriPrice,
    ...(() => {
      const legacyKey = LEGACY_DB_ETF.configReturnKey;
      const rawReturn = config.etfReturnAnnual !== undefined && config.etfReturnAnnual !== null
        ? config.etfReturnAnnual
        : config[legacyKey];
      const mappedReturn = Math.max(0, numberOrDefault(rawReturn, DEFAULT_SIMULATOR_CONFIG.rdpuReturnAnnual));
      return {
        etfReturnAnnual: mappedReturn,
        // Key jembatan & DB produksi Fase 1
        [legacyKey]: mappedReturn,
      };
    })(),
    dividendGrowthAnnual: Math.max(0, numberOrDefault(config.dividendGrowthAnnual, DEFAULT_SIMULATOR_CONFIG.dividendGrowthAnnual)),
    bmriDividendInitial: legacyDividendValue(
      config.bmriDividendInitial,
      config.bmriYieldInitial,
      bmriPrice,
      DEFAULT_SIMULATOR_CONFIG.bmriDividendInitial,
    ),
    bbriDividendInitial: legacyDividendValue(
      config.bbriDividendInitial,
      config.bbriYieldInitial,
      bbriPrice,
      DEFAULT_SIMULATOR_CONFIG.bbriDividendInitial,
    ),
    priceChangeEnabled: Boolean(config.priceChangeEnabled),
    bmriPriceChangeAnnual: clampNumber(
      numberOrDefault(config.bmriPriceChangeAnnual, DEFAULT_SIMULATOR_CONFIG.bmriPriceChangeAnnual),
      -99,
      1000,
    ),
    bbriPriceChangeAnnual: clampNumber(
      numberOrDefault(config.bbriPriceChangeAnnual, DEFAULT_SIMULATOR_CONFIG.bbriPriceChangeAnnual),
      -99,
      1000,
    ),
    btcMonthlyContribution: Math.max(0, numberOrDefault(config.btcMonthlyContribution, DEFAULT_SIMULATOR_CONFIG.btcMonthlyContribution)),
    btcReturnAnnual: clampNumber(numberOrDefault(config.btcReturnAnnual, DEFAULT_SIMULATOR_CONFIG.btcReturnAnnual), -99, 1000),
    marketPrices: (() => {
      const prices = config.marketPrices && typeof config.marketPrices === "object" ? config.marketPrices : {};
      return Object.fromEntries(Object.entries(prices)
        .map(([ticker, value]) => [sanitizeTicker(ticker), Number(value)])
        .filter(([ticker, price]) => ticker && Number.isFinite(price) && price > 0));
    })(),
  };
}

function normalizeTransaction(transaction) {
  return {
    ...transaction,
    amount: Number(transaction.amount) || 0,
    createdAt: transactionCreatedAt(transaction),
  };
}

function createdAtFromId(id) {
  const match = String(id || "").match(/^trx_(\d+)_/);
  if (!match) return "";

  const timestamp = Number(match[1]);
  if (!Number.isFinite(timestamp)) return "";

  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function transactionCreatedAt(transaction) {
  return transaction.createdAt || transaction.created_at || createdAtFromId(transaction.id) || `${transaction.date || ""}T00:00:00.000Z`;
}

function setSyncStatus(text, mode = "") {
  if (el.syncStatusText) {
    el.syncStatusText.textContent = text;
  } else if (el.syncStatus) {
    el.syncStatus.textContent = text;
  }
  if (el.syncStatus) {
    el.syncStatus.classList.toggle("cloud", mode === "cloud");
    el.syncStatus.classList.toggle("error", mode === "error");
    if (el.syncStatus.classList.contains("badge")) {
      el.syncStatus.classList.toggle("badge-emerald", mode === "cloud");
      el.syncStatus.classList.toggle("badge-destructive", mode === "error");
      el.syncStatus.classList.toggle("badge-secondary", mode !== "cloud" && mode !== "error");
    }
  }
  if (el.storageHint) {
    el.storageHint.textContent = remoteStore.enabled
      ? "Data otomatis tersimpan ke cloud dan sinkron antar-device."
      : "Data otomatis tersimpan di browser.";
  }
}

function hasSupabaseConfig() {
  const config = window.CATATAN_KAS_SUPABASE;
  return Boolean(config?.url && config?.anonKey && window.supabase);
}

function toDbCategory(category) {
  return {
    id: category.id,
    type: category.type,
    name: category.name,
    color: category.color,
  };
}

function fromDbCategory(category) {
  return {
    id: category.id,
    type: category.type,
    name: category.name,
    color: category.color,
  };
}

function toDbTransaction(transaction) {
  return {
    id: transaction.id,
    type: transaction.type,
    category_id: transaction.categoryId,
    title: transaction.title,
    amount: transaction.amount,
    date: transaction.date,
    created_at: transactionCreatedAt(transaction),
    note: transaction.note || "",
  };
}

function fromDbTransaction(transaction) {
  return {
    id: transaction.id,
    type: transaction.type,
    categoryId: transaction.category_id,
    title: transaction.title,
    amount: Number(transaction.amount),
    date: transaction.date,
    createdAt: transactionCreatedAt(transaction),
    note: transaction.note || "",
  };
}

function toDbInvestmentTicker(ticker) {
  return {
    symbol: ticker,
  };
}

function fromDbInvestmentTicker(row) {
  return sanitizeTicker(row.symbol);
}

function toDbStockPurchase(purchase) {
  return {
    id: purchase.id,
    ticker: purchase.ticker,
    month: purchase.month,
    year: purchase.year,
    lot_price: purchase.lotPrice,
    lots: purchase.lots,
    created_at: purchase.createdAt || new Date().toISOString(),
  };
}

function fromDbStockPurchase(purchase) {
  return {
    id: purchase.id,
    ticker: sanitizeTicker(purchase.ticker),
    month: Number(purchase.month),
    year: Number(purchase.year),
    lotPrice: Number(purchase.lot_price),
    lots: Number(purchase.lots),
    createdAt: purchase.created_at,
  };
}

function toDbEtfPurchase(purchase) {
  return {
    id: purchase.id,
    month: purchase.month,
    year: purchase.year,
    amount: purchase.amount,
    created_at: purchase.createdAt || new Date().toISOString(),
  };
}

function fromDbEtfPurchase(purchase) {
  return {
    id: purchase.id,
    month: Number(purchase.month),
    year: Number(purchase.year),
    amount: Number(purchase.amount),
    createdAt: purchase.created_at,
  };
}

function toDbBtcPurchase(purchase) {
  return {
    id: purchase.id,
    month: purchase.month,
    year: purchase.year,
    amount: purchase.amount,
    created_at: purchase.createdAt || new Date().toISOString(),
  };
}

function fromDbBtcPurchase(purchase) {
  return {
    id: purchase.id,
    month: Number(purchase.month),
    year: Number(purchase.year),
    amount: Number(purchase.amount),
    createdAt: purchase.created_at,
  };
}

function toDbInvestmentSettings(investments) {
  const { etfReturnAnnual, ...dbConfig } = normalizeSimulatorConfig(investments.simulatorConfig);
  dbConfig[LEGACY_DB_ETF.configReturnKey] = etfReturnAnnual;
  return {
    id: "default",
    horizon_years: clampNumber(Math.round(Number(investments.horizonYears) || 11), 1, 50),
    simulator_config: {
      ...dbConfig,
      // Compatibility backup while older Supabase projects have no btc_purchases table.
      btcPurchases: investments.btcPurchases.map(toDbBtcPurchase),
      // Nominal pembelian saham yang dibiayai dividen, per id pembelian (tanpa kolom baru di tabel).
      dividendFunding: Object.fromEntries(
        investments.stockPurchases
          .filter((purchase) => purchase.dividendAmount > 0)
          .map((purchase) => [purchase.id, purchase.dividendAmount]),
      ),
    },
  };
}

function isWriteLocked() {
  return isOfflineReadOnly || isCloudConnecting;
}

function applyWriteFormLockState() {
  if (!isInvestmentsOnlyLayout) return;
  const locked = isWriteLocked();
  const writeContainers = [
    el.investmentTickerForm,
    el.investmentStockForm,
    el.investmentEtfForm,
    el.investmentBtcForm,
  ];
  writeContainers.forEach((form) => {
    if (!form) return;
    form.querySelectorAll("input, select, button, textarea").forEach((control) => {
      control.disabled = locked;
    });
  });
  [el.investmentHorizon, el.addInvestmentYearButton].forEach((control) => {
    if (control) control.disabled = locked;
  });
  document
    .querySelectorAll(
      "[data-delete-investment-ticker], [data-edit-stock-purchase], [data-delete-stock-purchase], [data-edit-etf-purchase], [data-delete-etf-purchase], [data-edit-btc-purchase], [data-delete-btc-purchase]",
    )
    .forEach((btn) => {
      btn.disabled = locked;
    });
}

function setOfflineReadOnlyMode(enabled, { hasCache = hasInitialLocalCache, reason = "" } = {}) {
  if (!isInvestmentsOnlyLayout) return;
  isOfflineReadOnly = Boolean(enabled);
  const banner = document.querySelector("#offlineReadOnlyBanner");
  const title = document.querySelector("#offlineReadOnlyTitle");
  const text = document.querySelector("#offlineReadOnlyText");
  const meta = document.querySelector("#offlineReadOnlyMeta");
  if (banner) {
    banner.classList.toggle("hidden", !isOfflineReadOnly);
    if (isOfflineReadOnly) {
      if (title) title.textContent = hasCache ? "Mode Offline (Read-Only)" : "Koneksi Cloud Gagal";
      if (text) {
        text.textContent = hasCache
          ? "Offline: menampilkan data terakhir tersimpan, perubahan tidak disimpan ke cloud"
          : "Gagal terhubung ke cloud Supabase dan belum ada data cache tersimpan.";
      }
      if (meta) {
        meta.textContent = reason || "Form tambah/edit/hapus dinonaktifkan sementara.";
      }
    }
  }
  applyWriteFormLockState();
}

async function runInvestmentWrite(applyMutation, persistFn, { errorStatus = "Simpan cloud gagal", onSuccess } = {}) {
  if (isWriteLocked()) return false;
  const prevInvestments = isInvestmentsOnlyLayout ? structuredClone(state.investments) : null;
  applyMutation();
  renderInvestments();
  try {
    await persistFn();
    onSuccess?.();
    return true;
  } catch (error) {
    console.error(error);
    if (isInvestmentsOnlyLayout && prevInvestments) {
      state.investments = prevInvestments;
      saveState();
      renderInvestments();
      setSyncStatus(errorStatus, "error");
      setOfflineReadOnlyMode(true, {
        hasCache: true,
        reason: `${errorStatus}. Mode baca saja aktif.`,
      });
      showToast(`${errorStatus}. Perubahan dibatalkan.`, "info");
    } else {
      setSyncStatus(errorStatus, "error");
    }
    return false;
  }
}

async function initRemoteStore() {
  if (!hasSupabaseConfig()) {
    isCloudConnecting = false;
    if (isInvestmentsOnlyLayout) {
      if (!hasInitialLocalCache) {
        state = normalizeState({ categories: [], transactions: [], investments: defaultState.investments });
      }
      setSyncStatus(hasInitialLocalCache ? "Offline (Read-only)" : "Cloud gagal (Kosong)", "error");
      setOfflineReadOnlyMode(true, {
        hasCache: hasInitialLocalCache,
        reason: "Konfigurasi Supabase belum tersedia.",
      });
    } else {
      setSyncStatus("Mode lokal");
    }
    return;
  }

  const localSnapshot = structuredClone(state);
  remoteStore.client = window.supabase.createClient(
    window.CATATAN_KAS_SUPABASE.url,
    window.CATATAN_KAS_SUPABASE.anonKey,
  );

  try {
    await loadRemoteState();
    isCloudConnecting = false;
    if (isInvestmentsOnlyLayout) {
      if (!remoteStore.investmentsEnabled) {
        throw new Error("Tabel investasi Supabase gagal dimuat.");
      }
      setOfflineReadOnlyMode(false);
    } else {
      const remoteIsEmpty = state.categories.length === 0 && state.transactions.length === 0;
      const localHasData = localSnapshot.categories.length > 0 || localSnapshot.transactions.length > 0;

      if (remoteIsEmpty && localHasData) {
        state = localSnapshot;
        await syncFullStateToRemote();
      } else if (!state.categories.length) {
        await remoteStore.client.from("categories").upsert(defaultState.categories.map(toDbCategory));
        await loadRemoteState();
      }
    }

    remoteStore.enabled = true;
    setSyncStatus("Cloud realtime aktif", "cloud");
    let channel = remoteStore.client.channel("catatan-kas-realtime");
    if (!isInvestmentsOnlyLayout) {
      channel = channel
        .on("postgres_changes", { event: "*", schema: "public", table: "categories" }, refreshFromRemote)
        .on("postgres_changes", { event: "*", schema: "public", table: "transactions" }, refreshFromRemote);
    }
    remoteStore.channel = channel
      .on("postgres_changes", { event: "*", schema: "public", table: "investment_settings" }, refreshFromRemote)
      .on("postgres_changes", { event: "*", schema: "public", table: "investment_tickers" }, refreshFromRemote)
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_purchases" }, refreshFromRemote)
      .on("postgres_changes", { event: "*", schema: "public", table: LEGACY_DB_ETF.table }, refreshFromRemote)
      .on("postgres_changes", { event: "*", schema: "public", table: "btc_purchases" }, refreshFromRemote)
      .subscribe();
  } catch (error) {
    isCloudConnecting = false;
    console.error(error);
    remoteStore.enabled = false;
    if (isInvestmentsOnlyLayout) {
      if (!hasInitialLocalCache) {
        state = normalizeState({
          categories: [],
          transactions: [],
          investments: {
            ...defaultState.investments,
            stockPurchases: [],
            etfPurchases: [],
            rdpuPurchases: [],
            btcPurchases: [],
          },
        });
      }
      markInvestmentsDirty();
      setSyncStatus(hasInitialLocalCache ? "Offline (Read-only)" : "Cloud gagal (Kosong)", "error");
      setOfflineReadOnlyMode(true, { hasCache: hasInitialLocalCache });
    } else {
      setSyncStatus("Cloud gagal, mode lokal", "error");
    }
  }
}

async function loadRemoteState() {
  const localInvestments = structuredClone(state.investments);
  if (isInvestmentsOnlyLayout) {
    state = {
      categories: [],
      transactions: [],
      investments: state.investments,
    };
    await loadRemoteInvestments(localInvestments);
    if (remoteStore.investmentsEnabled) {
      saveState();
    }
    markInvestmentsDirty();
    return;
  }

  const [categoriesResult, transactionsResult] = await Promise.all([
    remoteStore.client.from("categories").select("*").order("created_at", { ascending: true }),
    remoteStore.client
      .from("transactions")
      .select("*")
      .order("date", { ascending: false })
      .order("created_at", { ascending: true }),
  ]);

  if (categoriesResult.error) throw categoriesResult.error;
  if (transactionsResult.error) throw transactionsResult.error;

  state = {
    categories: categoriesResult.data.map(fromDbCategory),
    transactions: transactionsResult.data.map(fromDbTransaction),
    investments: state.investments,
  };
  await loadRemoteInvestments(localInvestments);
  saveState();
  markInvestmentsDirty();
}

function isMissingInvestmentTableError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.code === "42P01"
    || message.includes("does not exist")
    || (message.includes("could not find the table") && message.includes("schema cache"));
}

async function loadRemoteInvestments(localInvestments = state.investments) {
  try {
    const [settingsResult, tickersResult, stockResult, etfResult] = await Promise.all([
      remoteStore.client.from("investment_settings").select("*").eq("id", "default").maybeSingle(),
      remoteStore.client.from("investment_tickers").select("*").order("symbol", { ascending: true }),
      remoteStore.client.from("stock_purchases").select("*").order("year", { ascending: true }).order("month", { ascending: true }).order("created_at", { ascending: true }),
      remoteStore.client.from(LEGACY_DB_ETF.table).select("*").order("year", { ascending: true }).order("month", { ascending: true }).order("created_at", { ascending: true }),
    ]);
    const errors = [settingsResult.error, tickersResult.error, stockResult.error, etfResult.error].filter(Boolean);
    if (errors.length) throw errors[0];
    const remoteSimCfg = settingsResult.data?.simulator_config;
    if (remoteSimCfg && remoteSimCfg[LEGACY_DB_ETF.configReturnKey] === undefined && remoteSimCfg.etfReturnAnnual === undefined) {
      console.warn(`simulator_config cloud tidak memiliki key '${LEGACY_DB_ETF.configReturnKey}' maupun 'etfReturnAnnual'.`);
    }
    const remoteHasInvestmentData = Boolean(settingsResult.data) || tickersResult.data.length > 0 || stockResult.data.length > 0 || etfResult.data.length > 0;
    state.investments = remoteHasInvestmentData
      ? normalizeInvestments({
          horizonYears: Number(settingsResult.data?.horizon_years) || state.investments.horizonYears,
          simulatorConfig: remoteSimCfg || state.investments.simulatorConfig,
          tickers: tickersResult.data.map(fromDbInvestmentTicker),
          stockPurchases: stockResult.data.map(fromDbStockPurchase),
          etfPurchases: etfResult.data.map(fromDbEtfPurchase),
          btcPurchases: localInvestments.btcPurchases || [],
        })
      : normalizeInvestments(localInvestments);

    const remoteBtcBackup = settingsResult.data?.simulator_config?.btcPurchases || [];
    const btcResult = await remoteStore.client.from("btc_purchases").select("*").order("year", { ascending: true }).order("month", { ascending: true }).order("created_at", { ascending: true });
    if (btcResult.error && !isMissingInvestmentTableError(btcResult.error)) throw btcResult.error;
    const remoteBtcPurchases = btcResult.error ? remoteBtcBackup : btcResult.data.map(fromDbBtcPurchase);
    state.investments.btcPurchases = remoteBtcPurchases.length
      ? normalizeInvestments({ btcPurchases: remoteBtcPurchases }).btcPurchases
      : (localInvestments.btcPurchases || []);
    remoteStore.investmentsEnabled = true;

    const remoteTickers = new Set(tickersResult.data.map(fromDbInvestmentTicker));
    const hasMissingDefaultTicker = state.investments.tickers.some((ticker) => !remoteTickers.has(ticker));
    if (remoteHasInvestmentData && hasMissingDefaultTicker) {
      const tickerUpsert = await remoteStore.client.from("investment_tickers").upsert(state.investments.tickers.map(toDbInvestmentTicker));
      if (tickerUpsert.error) throw tickerUpsert.error;
    }
    if (!remoteHasInvestmentData && state.investments.tickers.length) await syncInvestmentsToRemote();
  } catch (error) {
    remoteStore.investmentsEnabled = false;
    if (!isMissingInvestmentTableError(error)) console.warn("Investment cloud sync disabled:", error);
  }
}

async function syncFullStateToRemote() {
  if (!isInvestmentsOnlyLayout) {
    if (state.categories.length) {
      const categoriesResult = await remoteStore.client.from("categories").upsert(state.categories.map(toDbCategory));
      if (categoriesResult.error) throw categoriesResult.error;
    }
    if (state.transactions.length) {
      const transactionsResult = await remoteStore.client.from("transactions").upsert(state.transactions.map(toDbTransaction));
      if (transactionsResult.error) throw transactionsResult.error;
    }
  }
  await syncInvestmentsToRemote();
  saveState();
}

async function syncInvestmentsToRemote() {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;

  const settingsResult = await remoteStore.client
    .from("investment_settings")
    .upsert(toDbInvestmentSettings(state.investments));
  if (settingsResult.error) throw settingsResult.error;

  const tickerResult = await remoteStore.client
    .from("investment_tickers")
    .upsert(state.investments.tickers.map(toDbInvestmentTicker));
  if (tickerResult.error) throw tickerResult.error;

  if (state.investments.stockPurchases.length) {
    const stockResult = await remoteStore.client
      .from("stock_purchases")
      .upsert(state.investments.stockPurchases.map(toDbStockPurchase));
    if (stockResult.error) throw stockResult.error;
  }

  if (state.investments.rdpuPurchases.length) {
    const etfResult = await remoteStore.client
      .from(LEGACY_DB_ETF.table)
      .upsert(state.investments.rdpuPurchases.map(toDbEtfPurchase));
    if (etfResult.error) throw etfResult.error;
  }
}

async function persistBtcPurchase(purchase) {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;

  const { error } = await remoteStore.client.from("btc_purchases").upsert(toDbBtcPurchase(purchase));
  if (!error) return;
  if (!isMissingInvestmentTableError(error)) throw error;

  // Older deployed schemas may not have btc_purchases yet. Keep the BTC
  // ledger in the already-synced simulator_config instead of failing the save.
  await persistInvestmentSettings();
  setSyncStatus("BTC tersimpan ke cloud (kompatibilitas schema lama)", "cloud");
}

async function deleteBtcPurchaseRemote(id) {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;

  const { error } = await remoteStore.client.from("btc_purchases").delete().eq("id", id);
  if (!error) return;
  if (!isMissingInvestmentTableError(error)) throw error;

  await persistInvestmentSettings();
  setSyncStatus("Perubahan BTC tersimpan ke cloud (kompatibilitas schema lama)", "cloud");
}

async function persistInvestmentSettings() {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;
  const { error } = await remoteStore.client.from("investment_settings").upsert(toDbInvestmentSettings(state.investments));
  if (error) throw error;
}

async function persistInvestmentTicker(ticker) {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;
  const { error } = await remoteStore.client.from("investment_tickers").upsert(toDbInvestmentTicker(ticker));
  if (error) throw error;
}

async function deleteInvestmentTickerRemote(ticker) {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;
  const { error } = await remoteStore.client.from("investment_tickers").delete().eq("symbol", ticker);
  if (error) throw error;
}

async function persistStockPurchase(purchase) {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;
  const { error } = await remoteStore.client.from("stock_purchases").upsert(toDbStockPurchase(purchase));
  if (error) throw error;
  // Nominal "dari dividen" ikut tersimpan lewat simulator_config.
  await persistInvestmentSettings();
}

async function deleteStockPurchaseRemote(id) {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;
  const { error } = await remoteStore.client.from("stock_purchases").delete().eq("id", id);
  if (error) throw error;
  await persistInvestmentSettings();
}

async function persistEtfPurchase(purchase) {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;
  const { error } = await remoteStore.client.from(LEGACY_DB_ETF.table).upsert(toDbEtfPurchase(purchase));
  if (error) throw error;
}

async function deleteEtfPurchaseRemote(id) {
  saveState();
  if (!remoteStore.enabled || !remoteStore.investmentsEnabled) return;
  const { error } = await remoteStore.client.from(LEGACY_DB_ETF.table).delete().eq("id", id);
  if (error) throw error;
}

async function refreshFromRemote() {
  if (remoteStore.refreshing) return;
  remoteStore.refreshing = true;
  try {
    await loadRemoteState();
    if (isInvestmentsOnlyLayout) {
      if (!remoteStore.investmentsEnabled) throw new Error("Tabel investasi Supabase gagal dimuat.");
      setOfflineReadOnlyMode(false);
      setSyncStatus("Cloud realtime aktif", "cloud");
    }
    markInvestmentsDirty();
    renderAll();
  } catch (error) {
    console.error(error);
    if (isInvestmentsOnlyLayout) {
      setSyncStatus("Sync bermasalah (Read-only)", "error");
      setOfflineReadOnlyMode(true, {
        hasCache: hasInitialLocalCache || state.investments.stockPurchases.length > 0 || state.investments.rdpuPurchases.length > 0 || state.investments.btcPurchases.length > 0,
        reason: "Sinkronisasi cloud gagal sementara.",
      });
    } else {
      setSyncStatus("Sync bermasalah", "error");
    }
  } finally {
    remoteStore.refreshing = false;
  }
}

async function persistCategory(category) {
  saveState();
  if (!remoteStore.enabled) return;
  const { error } = await remoteStore.client.from("categories").upsert(toDbCategory(category));
  if (error) throw error;
}

async function deleteCategoryRemote(categoryId) {
  saveState();
  if (!remoteStore.enabled) return;
  const { error } = await remoteStore.client.from("categories").delete().eq("id", categoryId);
  if (error) throw error;
}

async function persistTransaction(transaction) {
  saveState();
  if (!remoteStore.enabled) return;
  const { error } = await remoteStore.client.from("transactions").upsert(toDbTransaction(transaction));
  if (error) throw error;
}

async function deleteTransactionRemote(transactionId) {
  saveState();
  if (!remoteStore.enabled) return;
  const { error } = await remoteStore.client.from("transactions").delete().eq("id", transactionId);
  if (error) throw error;
}

async function resetRemoteData() {
  saveState();
  if (!remoteStore.enabled) return;

  const transactionsResult = await remoteStore.client.from("transactions").delete().neq("id", "__never__");
  if (transactionsResult.error) throw transactionsResult.error;

  const categoriesResult = await remoteStore.client.from("categories").delete().neq("id", "__never__");
  if (categoriesResult.error) throw categoriesResult.error;

  const seedResult = await remoteStore.client.from("categories").upsert(defaultState.categories.map(toDbCategory));
  if (seedResult.error) throw seedResult.error;

  if (remoteStore.investmentsEnabled) {
    const stockResult = await remoteStore.client.from("stock_purchases").delete().neq("id", "__never__");
    if (stockResult.error) throw stockResult.error;

    const etfResult = await remoteStore.client.from(LEGACY_DB_ETF.table).delete().neq("id", "__never__");
    if (etfResult.error) throw etfResult.error;

    const tickerResult = await remoteStore.client.from("investment_tickers").delete().neq("symbol", "__never__");
    if (tickerResult.error) throw tickerResult.error;

    const settingsResult = await remoteStore.client.from("investment_settings").upsert(toDbInvestmentSettings(defaultState.investments));
    if (settingsResult.error) throw settingsResult.error;

    const defaultTickerResult = await remoteStore.client
      .from("investment_tickers")
      .upsert(defaultState.investments.tickers.map(toDbInvestmentTicker));
    if (defaultTickerResult.error) throw defaultTickerResult.error;
  }
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function formatMoney(value) {
  return rupiah.format(value || 0);
}

const compactNumber1 = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const compactNumber2 = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function fmtCompact(value) {
  if (value === null || value === undefined) return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}Rp ${compactNumber2.format(abs / 1e9)} M`;
  if (abs >= 1e7) return `${sign}Rp ${compactNumber1.format(abs / 1e6)} jt`;
  if (abs >= 1e6) return `${sign}Rp ${compactNumber2.format(abs / 1e6)} jt`;
  return formatMoney(num);
}

function setProgramKpiValue(targetEl, value) {
  if (!targetEl) return;
  if (!isInvestmentsOnlyLayout) {
    targetEl.textContent = formatMoney(value);
    return;
  }
  const formatted = fmtCompact(value);
  targetEl.textContent = formatted;
  if (formatted === "—") {
    targetEl.removeAttribute("title");
  } else {
    targetEl.title = formatMoney(value);
  }
}

function showToast(message, variant = "success") {
  const stack = document.querySelector("#toastStack");
  if (!stack) return;
  const item = document.createElement("div");
  item.className = `toast-item ${variant}`;
  const icon = variant === "info"
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
  item.innerHTML = `${icon}<span>${escapeHtml(message)}</span>`;
  stack.append(item);
  while (stack.children.length > 3) stack.firstElementChild.remove();
  window.setTimeout(() => {
    item.classList.add("closing");
    window.setTimeout(() => item.remove(), 200);
  }, 2800);
}

function triggerKpiFlash() {
  const grid = document.querySelector("#simKpiGrid");
  if (!grid) return;
  window.clearTimeout(kpiFlashTimer);
  const cards = grid.querySelectorAll(".kpi-card");
  cards.forEach((card) => card.classList.remove("flash"));
  void grid.offsetWidth;
  cards.forEach((card) => card.classList.add("flash"));
  kpiFlashTimer = window.setTimeout(() => cards.forEach((card) => card.classList.remove("flash")), 480);
}

function updateSliderTrack(slider, pct) {
  if (!slider) return;
  const p = clampNumber(pct, 0, 100);
  slider.style.background = `linear-gradient(90deg, var(--blue) 0%, var(--blue) ${p}%, var(--border) ${p}%, var(--border) 100%)`;
}

function formatNumberInput(value) {
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return "";
  return new Intl.NumberFormat("id-ID").format(Number(digits));
}

function parseNumberInput(value) {
  return Number(String(value).replace(/\D/g, "")) || 0;
}

function parseDecimalInput(value) {
  const text = String(value || "").trim().replace(/\s/g, "");
  if (!text) return 0;

  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  if (decimalIndex >= 0) {
    const integerPart = text.slice(0, decimalIndex).replace(/\D/g, "");
    const decimalPart = text.slice(decimalIndex + 1).replace(/\D/g, "");
    return Number(`${integerPart || "0"}.${decimalPart}`) || 0;
  }

  return Number(text.replace(/\D/g, "")) || 0;
}

function clampNumber(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function sanitizeTicker(ticker) {
  return String(ticker || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

function investmentValue(purchase) {
  return purchase.lotPrice * purchase.lots;
}

function investmentTimestamp(purchase) {
  return purchase.year * 100 + purchase.month;
}

function investmentMonthLabel(month) {
  return INVESTMENT_MONTHS[month - 1] || "";
}

function formatInvestmentDate(purchase) {
  return `${investmentMonthLabel(purchase.month)} ${purchase.year}`;
}

function readNumber(input, fallback = 0) {
  const value = Number(input.value);
  return Number.isFinite(value) ? value : fallback;
}

function dividendPerShare(initialDividend, growthPercent, year) {
  const growthMultiplier = Math.pow(1 + growthPercent / 100, year - 1);
  return initialDividend * growthMultiplier;
}

function applyAnnualPriceChange(currentPrice, annualChangePercent, enabled) {
  if (!enabled) return currentPrice;
  return Math.max(0.01, currentPrice * (1 + annualChangePercent / 100));
}

function readWholeLots(input, fallback = 0) {
  return Math.max(0, Math.floor(readNumber(input, fallback)));
}

function buildMonthlyLotPlan(bmriTarget, bbriTarget) {
  const plan = [];
  const maxTarget = Math.max(bmriTarget, bbriTarget);
  for (let index = 0; index < maxTarget; index += 1) {
    if (index < bmriTarget) plan.push("BMRI");
    if (index < bbriTarget) plan.push("BBRI");
  }
  return plan;
}

function lotPriceForTicker(ticker, bmriLotPrice, bbriLotPrice) {
  return ticker === "BMRI" ? bmriLotPrice : bbriLotPrice;
}

function buyAffordableCustomLots(availableCash, bmriLotPrice, bbriLotPrice, bmriTarget, bbriTarget) {
  let cash = availableCash;
  let bmriBought = 0;
  let bbriBought = 0;

  buildMonthlyLotPlan(bmriTarget, bbriTarget).forEach((ticker) => {
    const lotPrice = lotPriceForTicker(ticker, bmriLotPrice, bbriLotPrice);
    if (cash < lotPrice) return;

    cash -= lotPrice;
    if (ticker === "BMRI") {
      bmriBought += 1;
    } else {
      bbriBought += 1;
    }
  });

  return {
    bmriBought,
    bbriBought,
    leftoverCash: cash,
  };
}

function buyRepeatingCustomLots(availableCash, bmriLotPrice, bbriLotPrice, bmriTarget, bbriTarget) {
  const plan = buildMonthlyLotPlan(bmriTarget, bbriTarget);
  let cash = availableCash;
  let bmriBought = 0;
  let bbriBought = 0;

  if (!plan.length) {
    return {
      bmriBought,
      bbriBought,
      leftoverCash: cash,
    };
  }

  const cheapestPlannedLot = Math.min(...plan.map((ticker) => lotPriceForTicker(ticker, bmriLotPrice, bbriLotPrice)));
  while (cash >= cheapestPlannedLot) {
    let boughtThisRound = false;

    plan.forEach((ticker) => {
      const lotPrice = lotPriceForTicker(ticker, bmriLotPrice, bbriLotPrice);
      if (cash < lotPrice) return;

      cash -= lotPrice;
      boughtThisRound = true;
      if (ticker === "BMRI") {
        bmriBought += 1;
      } else {
        bbriBought += 1;
      }
    });

    if (!boughtThisRound) break;
  }

  return {
    bmriBought,
    bbriBought,
    leftoverCash: cash,
  };
}

function buyCustomLotsWithDividendPolicy(
  monthlyDeposit,
  dividendCash,
  bmriLotPrice,
  bbriLotPrice,
  bmriTarget,
  bbriTarget,
  reinvestAfterTarget,
) {
  if (!reinvestAfterTarget) {
    const basePurchase = buyAffordableCustomLots(monthlyDeposit, bmriLotPrice, bbriLotPrice, bmriTarget, bbriTarget);
    const combinedPurchase = buyAffordableCustomLots(
      monthlyDeposit + dividendCash,
      bmriLotPrice,
      bbriLotPrice,
      bmriTarget,
      bbriTarget,
    );
    const stockCost = combinedPurchase.bmriBought * bmriLotPrice + combinedPurchase.bbriBought * bbriLotPrice;

    return {
      ...combinedPurchase,
      dividendBmriBought: Math.max(0, combinedPurchase.bmriBought - basePurchase.bmriBought),
      dividendBbriBought: Math.max(0, combinedPurchase.bbriBought - basePurchase.bbriBought),
      dividendStockCashUsed: Math.min(dividendCash, Math.max(0, stockCost - monthlyDeposit)),
    };
  }

  const basePurchase = buyAffordableCustomLots(monthlyDeposit, bmriLotPrice, bbriLotPrice, bmriTarget, bbriTarget);
  const missingBmriLots = Math.max(0, bmriTarget - basePurchase.bmriBought);
  const missingBbriLots = Math.max(0, bbriTarget - basePurchase.bbriBought);
  const targetDividendPurchase = buyAffordableCustomLots(
    dividendCash,
    bmriLotPrice,
    bbriLotPrice,
    missingBmriLots,
    missingBbriLots,
  );
  const extraDividendPurchase = buyRepeatingCustomLots(
    targetDividendPurchase.leftoverCash,
    bmriLotPrice,
    bbriLotPrice,
    bmriTarget,
    bbriTarget,
  );

  return {
    bmriBought: basePurchase.bmriBought + targetDividendPurchase.bmriBought + extraDividendPurchase.bmriBought,
    bbriBought: basePurchase.bbriBought + targetDividendPurchase.bbriBought + extraDividendPurchase.bbriBought,
    dividendBmriBought: targetDividendPurchase.bmriBought + extraDividendPurchase.bmriBought,
    dividendBbriBought: targetDividendPurchase.bbriBought + extraDividendPurchase.bbriBought,
    dividendStockCashUsed:
      targetDividendPurchase.bmriBought * bmriLotPrice +
      targetDividendPurchase.bbriBought * bbriLotPrice +
      extraDividendPurchase.bmriBought * bmriLotPrice +
      extraDividendPurchase.bbriBought * bbriLotPrice,
    leftoverCash: basePurchase.leftoverCash + extraDividendPurchase.leftoverCash,
  };
}

function formatDividendStockPurchase(row) {
  const totalLots = row.dividendBmriLots + row.dividendBbriLots;
  if (totalLots <= 0) return "-";

  return (
    `BMRI ${row.dividendBmriLots.toLocaleString("id-ID")} lot + ` +
    `BBRI ${row.dividendBbriLots.toLocaleString("id-ID")} lot`
  );
}

function formatLotPurchase(lots, amount) {
  return `${lots.toLocaleString("id-ID")} lot - ${formatMoney(amount)}`;
}

function formatSimulatorPriceInput(value) {
  const rounded = Math.round(value * 10000) / 10000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function simulationCalendarMonth(inputs, monthIndex) {
  return ((inputs.startMonth - 1 + monthIndex - 1) % 12) + 1;
}

function simulationCalendarYear(inputs, monthIndex) {
  return inputs.startYear + Math.floor((inputs.startMonth - 1 + monthIndex - 1) / 12);
}

function simulationMonthYearLabel(inputs, monthIndex) {
  const month = simulationCalendarMonth(inputs, monthIndex);
  const year = simulationCalendarYear(inputs, monthIndex);
  return `${investmentMonthLabel(month)} ${year}`;
}

function simulationPeriodLabel(inputs, startMonthIndex, endMonthIndex) {
  return `${simulationMonthYearLabel(inputs, startMonthIndex)} - ${simulationMonthYearLabel(inputs, endMonthIndex)}`;
}

// rdpu* = ETF (nama legacy)
function actualInvestmentForSimulationMonth(calendarMonth, calendarYear) {
  const btcPurchases = state.investments.btcPurchases.filter(
    (purchase) => purchase.month === calendarMonth && purchase.year === calendarYear,
  );
  const btcActualAmount = btcPurchases.reduce((total, purchase) => total + purchase.amount, 0);
  const stockPurchases = state.investments.stockPurchases.filter(
    (purchase) => purchase.month === calendarMonth && purchase.year === calendarYear,
  );
  const rdpuPurchases = state.investments.rdpuPurchases.filter(
    (purchase) => purchase.month === calendarMonth && purchase.year === calendarYear,
  );
  const bmriPurchases = stockPurchases.filter((p) => p.ticker === "BMRI");
  const bbriPurchases = stockPurchases.filter((p) => p.ticker === "BBRI");
  const bmriLots = bmriPurchases.reduce((total, purchase) => total + purchase.lots, 0);
  const bbriLots = bbriPurchases.reduce((total, purchase) => total + purchase.lots, 0);
  const bmriAmount = bmriPurchases.reduce((total, purchase) => total + investmentValue(purchase), 0);
  const bbriAmount = bbriPurchases.reduce((total, purchase) => total + investmentValue(purchase), 0);
  const rdpuAmount = rdpuPurchases.reduce((total, purchase) => total + purchase.amount, 0);
  const stockAmount = bmriAmount + bbriAmount;
  // Bagian pembelian saham yang dibiayai dividen: dihitung sebagai dividen, bukan setoran modal.
  const dividendFundedAmount = Math.min(
    stockAmount,
    [...bmriPurchases, ...bbriPurchases].reduce((total, purchase) => total + (purchase.dividendAmount || 0), 0),
  );

  const hasStockActual = bmriLots > 0 || bbriLots > 0;
  const hasRdpuActual = rdpuAmount > 0;

  return {
    hasStockActual,
    hasRdpuActual,
    hasLegacyActual: hasStockActual || hasRdpuActual,
    hasActual: hasStockActual || hasRdpuActual || btcActualAmount > 0,
    bmriLots,
    bbriLots,
    bmriAmount,
    bbriAmount,
    stockAmount,
    dividendFundedAmount,
    rdpuAmount,
    btcAmount: btcActualAmount,
    hasBtcActual: btcPurchases.length > 0,
    contribution: stockAmount + rdpuAmount,
  };
}

function simulationMonthIndexForDate(inputs, calendarMonth, calendarYear) {
  return (calendarYear - inputs.startYear) * 12 + (calendarMonth - inputs.startMonth) + 1;
}

function isMonthInSimulationRange(calendarMonth, calendarYear, inputs = readSimulationInputs()) {
  const monthIndex = simulationMonthIndexForDate(inputs, calendarMonth, calendarYear);
  return monthIndex >= 1 && monthIndex <= (inputs.durationMonths || SIMULATION_MONTHS);
}

function actualInvestmentLine(actualInvestment, { withStockAmounts = false } = {}) {
  const stockSuffix = (amount) => (withStockAmounts ? ` - ${formatMoney(amount)}` : "");
  const parts = [
    `BMRI ${actualInvestment.bmriLots.toLocaleString("id-ID")} lot${stockSuffix(actualInvestment.bmriAmount)}`,
    `BBRI ${actualInvestment.bbriLots.toLocaleString("id-ID")} lot${stockSuffix(actualInvestment.bbriAmount)}`,
    `ETF ${formatMoney(actualInvestment.rdpuAmount)}`,
  ];
  if (actualInvestment.dividendFundedAmount > 0) {
    parts.push(`${formatMoney(actualInvestment.dividendFundedAmount)} dari dividen`);
  }
  if (actualInvestment.hasBtcActual) {
    parts.push(`BTC ${formatMoney(actualInvestment.btcAmount)} (hanya mengganti setoran BTC bulan ini)`);
  }
  return parts.join(", ");
}

function simulationActualSyncSummary(inputs) {
  const durationMonths = inputs.durationMonths || SIMULATION_MONTHS;
  for (let month = 1; month <= durationMonths; month += 1) {
    const calendarMonth = simulationCalendarMonth(inputs, month);
    const calendarYear = simulationCalendarYear(inputs, month);
    const actualInvestment = actualInvestmentForSimulationMonth(calendarMonth, calendarYear);
    if (actualInvestment.hasActual) {
      return {
        hasActual: true,
        label: simulationMonthYearLabel(inputs, month),
        actualInvestment,
      };
    }
  }

  return {
    hasActual: false,
    label: simulationPeriodLabel(inputs, 1, inputs.durationMonths || SIMULATION_MONTHS),
    actualInvestment: null,
  };
}

function renderProgramActualSyncBanner(inputs) {
  if (!el.programActualSyncBanner) return;
  const summary = simulationActualSyncSummary(inputs);
  el.programActualSyncBanner.classList.toggle("has-actual", summary.hasActual);
  el.programActualSyncTitle.textContent = "Sinkron Program 2 aktif";
  if (summary.hasActual) {
    el.programActualSyncText.textContent =
      `${summary.label} memakai data aktual: ${actualInvestmentLine(summary.actualInvestment)}.`;
    el.programActualSyncMeta.textContent = "Bulan kosong berikutnya memakai konfigurasi simulator.";
  } else {
    el.programActualSyncText.textContent = `Belum ada data aktual BMRI, BBRI, atau ETF dalam rentang ${summary.label}.`;
    el.programActualSyncMeta.textContent = "Semua bulan saat ini memakai konfigurasi simulator.";
  }
}

function simulationSourceStatus(actualMonths) {
  if (actualMonths >= 12) return { key: "actual", label: "Aktual" };
  if (actualMonths > 0) return { key: "mixed", label: "Campuran" };
  return { key: "simulated", label: "Simulasi" };
}

function formatSimulationSourceBadge(actualMonths) {
  const status = simulationSourceStatus(actualMonths);
  if (isInvestmentsOnlyLayout) {
    const badgeClass = status.key === "actual" ? "badge-emerald" : status.key === "mixed" ? "badge-amber" : "badge-secondary";
    return `<span class="badge ${badgeClass}">${status.label}</span>`;
  }
  return `<span class="source-badge source-${status.key}">${status.label}</span>`;
}

function formatAnnualActualPurchase(row) {
  if (!row.actualMonths) {
    return isInvestmentsOnlyLayout ? `<span style="color:var(--muted-foreground)">-</span>` : "-";
  }
  const parts = [
    `BMRI ${row.actualBmriLots.toLocaleString("id-ID")} lot`,
    `BBRI ${row.actualBbriLots.toLocaleString("id-ID")} lot`,
    `ETF ${formatMoney(row.actualRdpuContributions)}`,
  ];
  return `
    <div class="${isInvestmentsOnlyLayout ? "period-cell" : "actual-sync-cell"}">
      <strong>${row.actualMonths.toLocaleString("id-ID")} bulan aktual</strong>
      <span>${parts.join(" · ")}</span>
      <small>Total ${formatMoney(row.actualContribution)}</small>
    </div>
  `;
}

function updateCustomLotSummary(inputs) {
  const bmriLotPrice = inputs.bmriPrice * LOT_SIZE;
  const bbriLotPrice = inputs.bbriPrice * LOT_SIZE;
  const purchase = buyAffordableCustomLots(
    inputs.monthlyDeposit,
    bmriLotPrice,
    bbriLotPrice,
    inputs.bmriMonthlyLots,
    inputs.bbriMonthlyLots,
  );
  const bmriAmount = purchase.bmriBought * bmriLotPrice;
  const bbriAmount = purchase.bbriBought * bbriLotPrice;
  const stockAmount = bmriAmount + bbriAmount;
  const targetAmount = inputs.bmriMonthlyLots * bmriLotPrice + inputs.bbriMonthlyLots * bbriLotPrice;
  const targetReached =
    purchase.bmriBought === inputs.bmriMonthlyLots &&
    purchase.bbriBought === inputs.bbriMonthlyLots;

  el.simCustomBmriPurchase.innerHTML = formatLotPurchase(purchase.bmriBought, bmriAmount);
  el.simCustomBbriPurchase.innerHTML = formatLotPurchase(purchase.bbriBought, bbriAmount);
  const monthlyDepositForPct = inputs.monthlyDeposit > 0 ? inputs.monthlyDeposit : 0;
  const stockPct = monthlyDepositForPct > 0 ? (stockAmount / monthlyDepositForPct) * 100 : 0;
  const etfPct = monthlyDepositForPct > 0 ? (purchase.leftoverCash / monthlyDepositForPct) * 100 : 0;
  el.simCustomStockPurchase.textContent = `${formatMoney(stockAmount)} (${stockPct.toFixed(2).replace(".", ",")}%)`;
  el.simCustomEtfPurchase.textContent = `${formatMoney(purchase.leftoverCash)} (${etfPct.toFixed(2).replace(".", ",")}%)`;

  if (targetAmount <= 0) {
    el.simCustomLotStatus.textContent = "Tidak ada target saham, seluruh setoran bulan normal masuk ETF.";
  } else if (targetReached) {
    const dividendPolicy = inputs.reinvestCustomDividends
      ? "Saat dividen cair, sisa dividen setelah target akan lanjut membeli lot tambahan."
      : "Saat dividen cair, sisa setelah target masuk ETF.";
    el.simCustomLotStatus.textContent =
      `Target penuh. Kebutuhan saham ${formatMoney(targetAmount)}, sisa bulan normal masuk ETF ${formatMoney(purchase.leftoverCash)}. ${dividendPolicy}`;
  } else {
    el.simCustomLotStatus.textContent = `Kas belum cukup untuk target ${formatMoney(targetAmount)}. Simulator membeli lot yang terjangkau, lalu sisa masuk ETF.`;
  }
}

function readSimulationInputs() {
  const allocInput = el.simStockAllocationNumber || el.simStockAllocation;
  const stockAllocation = clampNumber(Math.round(readNumber(allocInput, 80)), 0, 100);
  const monthlyDeposit = isInvestmentsOnlyLayout
    ? Math.max(0, parseNumberInput(el.simMonthlyDeposit.value))
    : Math.max(0, readNumber(el.simMonthlyDeposit, 1100000));
  return {
    monthlyDeposit,
    btcMonthlyContribution: parseNumberInput(el.simBtcMonthlyContribution.value),
    btcReturnAnnual: readNumber(el.simBtcReturn, 0),
    durationMonths: clampNumber(Math.round(readNumber(el.simDurationYears, 15)), 1, 50) * 12,
    startMonth: clampNumber(Math.round(readNumber(el.simStartMonth, 6)), 1, 12),
    startYear: clampNumber(Math.round(readNumber(el.simStartYear, 2026)), 2000, 2100),
    stockAllocation,
    rdpuAllocation: 100 - stockAllocation,
    purchaseMode: el.simPurchaseMode.value === "custom" ? "custom" : "alternating",
    reinvestCustomDividends: el.simReinvestCustomDividends.checked,
    bmriMonthlyLots: readWholeLots(el.simBmriMonthlyLots, 1),
    bbriMonthlyLots: readWholeLots(el.simBbriMonthlyLots, 1),
    bmriPrice: Math.max(1, readNumber(el.simBmriPrice, 4130)),
    bbriPrice: Math.max(1, readNumber(el.simBbriPrice, 4000)),
    rdpuReturnAnnual: Math.max(0, readNumber(el.simEtfReturn, 4.14)),
    dividendGrowthAnnual: Math.max(0, readNumber(el.simDividendGrowth, 5)),
    bmriDividendInitial: Math.max(0, parseDecimalInput(el.simBmriYield.value)),
    bbriDividendInitial: Math.max(0, parseDecimalInput(el.simBbriYield.value)),
    priceChangeEnabled: el.simEnablePriceChange.checked,
    bmriPriceChangeAnnual: clampNumber(readNumber(el.simBmriPriceChange, 5), -99, 1000),
    bbriPriceChangeAnnual: clampNumber(readNumber(el.simBbriPriceChange, 5), -99, 1000),
  };
}

function applyStockFieldStates() {
  const isCustom = el.simPurchaseMode ? el.simPurchaseMode.value === "custom" : false;
  const priceChangeOn = el.simEnablePriceChange ? el.simEnablePriceChange.checked : false;

  ["Bmri", "Bbri"].forEach((t) => {
    const fields = {
      [`sim${t}MonthlyLots`]: !isCustom,
      [`sim${t}PriceChange`]: !priceChangeOn,
    };
    Object.entries(fields).forEach(([id, shouldDisable]) => {
      const fieldEl = el[id];
      if (fieldEl) fieldEl.disabled = shouldDisable;
    });
  });
}

function applySimulatorConfigToForm(config) {
  const normalized = normalizeSimulatorConfig(config);
  if (el.simStartMonth && !el.simStartMonth.options.length) {
    el.simStartMonth.innerHTML = INVESTMENT_MONTHS.map((m, i) => `<option value="${i + 1}">${escapeHtml(m)}</option>`).join("");
  }
  el.simMonthlyDeposit.value = isInvestmentsOnlyLayout
    ? (normalized.monthlyDeposit ? normalized.monthlyDeposit.toLocaleString("id-ID") : "0")
    : String(normalized.monthlyDeposit);
  el.simBtcMonthlyContribution.value = isInvestmentsOnlyLayout
    ? (normalized.btcMonthlyContribution ? normalized.btcMonthlyContribution.toLocaleString("id-ID") : "0")
    : String(normalized.btcMonthlyContribution);
  el.simBtcReturn.value = String(normalized.btcReturnAnnual);
  el.simDurationYears.value = String(normalized.durationMonths / 12);
  el.simStartMonth.value = String(normalized.startMonth);
  el.simStartYear.value = String(normalized.startYear);
  el.simStockAllocation.value = String(normalized.stockAllocation);
  if (el.simStockAllocationNumber) {
    el.simStockAllocationNumber.value = String(normalized.stockAllocation);
  }
  el.simPurchaseMode.value = normalized.purchaseMode;
  el.simReinvestCustomDividends.checked = normalized.reinvestCustomDividends;
  el.simBmriMonthlyLots.value = String(normalized.bmriMonthlyLots);
  el.simBbriMonthlyLots.value = String(normalized.bbriMonthlyLots);
  el.simBmriPrice.value = formatSimulatorPriceInput(normalized.bmriPrice);
  el.simBbriPrice.value = formatSimulatorPriceInput(normalized.bbriPrice);
  el.simEtfReturn.value = String(normalized.etfReturnAnnual);
  el.simDividendGrowth.value = String(normalized.dividendGrowthAnnual);
  el.simBmriYield.value = formatSimulatorPriceInput(normalized.bmriDividendInitial);
  el.simBbriYield.value = formatSimulatorPriceInput(normalized.bbriDividendInitial);
  el.simEnablePriceChange.checked = normalized.priceChangeEnabled;
  el.simBmriPriceChange.value = String(normalized.bmriPriceChangeAnnual);
  el.simBbriPriceChange.value = String(normalized.bbriPriceChangeAnnual);
  applyStockFieldStates();
}

function saveSimulatorConfigFromInputs() {
  if (isWriteLocked()) return;
  const inputs = readSimulationInputs();
  state.investments.simulatorConfig = normalizeSimulatorConfig({
    ...inputs,
    etfReturnAnnual: inputs.rdpuReturnAnnual,
    marketPrices: state.investments.simulatorConfig.marketPrices,
  });
  saveState();
  schedulePersistInvestmentSettings();
}

function schedulePersistInvestmentSettings() {
  window.clearTimeout(simulatorSettingsSaveTimer);
  simulatorSettingsSaveTimer = window.setTimeout(async () => {
    try {
      await persistInvestmentSettings();
    } catch (error) {
      console.error(error);
      setSyncStatus("Simpan konfigurasi simulator cloud gagal", "error");
    }
  }, 500);
}

// rdpu* = ETF (nama legacy)
function simulateInvestment(inputs) {
  let bmriLots = 0;
  let bbriLots = 0;
  let rdpuBalance = 0;
  let btcBalance = 0;
  let totalBtcContributions = 0;
  let actualBtcMonths = 0;
  let totalRdpuContributions = 0;
  let totalDividends = 0;
  let totalContribution = 0;
  let annualDividends = 0;
  let annualDividendBmriLots = 0;
  let annualDividendBbriLots = 0;
  let annualDividendStockCashUsed = 0;
  let annualActualRdpuContributions = 0;
  let annualActualBmriLots = 0;
  let annualActualBbriLots = 0;
  let annualActualStockAmount = 0;
  let annualActualContribution = 0;
  let annualActualMonths = 0;
  let currentBmriPrice = inputs.bmriPrice;
  let currentBbriPrice = inputs.bbriPrice;
  const yearlyRows = [];
  const chartYears = [];
  const chartContributions = [];
  const chartAssets = [];
  const monthlyRdpuRate = inputs.rdpuReturnAnnual / 12 / 100;
  const monthlyStockBudget = (inputs.monthlyDeposit * inputs.stockAllocation) / 100;
  const monthlyRdpuBudget = (inputs.monthlyDeposit * inputs.rdpuAllocation) / 100;

  const durationMonths = clampNumber(Math.round(inputs.durationMonths || SIMULATION_MONTHS), 1, 600);
  for (let month = 1; month <= durationMonths; month += 1) {
    const year = Math.ceil(month / 12);
    const stockTurnTicker = CORE_STOCKS[(month - 1) % CORE_STOCKS.length];
    const calendarMonth = simulationCalendarMonth(inputs, month);
    const calendarYear = simulationCalendarYear(inputs, month);
    const actualInvestment = actualInvestmentForSimulationMonth(calendarMonth, calendarYear);
    const isBmriDividendMonth = calendarMonth === 5;
    const isBbriDividendMonth = calendarMonth === 5;
    let monthlyContribution = inputs.monthlyDeposit;

    if (month > 1 && (month - 1) % 12 === 0) {
      currentBmriPrice = applyAnnualPriceChange(currentBmriPrice, inputs.bmriPriceChangeAnnual, inputs.priceChangeEnabled);
      currentBbriPrice = applyAnnualPriceChange(currentBbriPrice, inputs.bbriPriceChangeAnnual, inputs.priceChangeEnabled);
    }

    const bmriLotPrice = currentBmriPrice * LOT_SIZE;
    const bbriLotPrice = currentBbriPrice * LOT_SIZE;
    const bmriDividend = !actualInvestment.hasStockActual && isBmriDividendMonth
      ? bmriLots * LOT_SIZE * dividendPerShare(inputs.bmriDividendInitial, inputs.dividendGrowthAnnual, year)
      : 0;
    const bbriDividend = !actualInvestment.hasStockActual && isBbriDividendMonth
      ? bbriLots * LOT_SIZE * dividendPerShare(inputs.bbriDividendInitial, inputs.dividendGrowthAnnual, year)
      : 0;
    const dividendThisMonth = bmriDividend + bbriDividend;
    let rdpuContribution = monthlyRdpuBudget;
    let dividendBmriBought = 0;
    let dividendBbriBought = 0;
    let dividendStockCashUsed = 0;
    // Dividen yang dicatat user di bulan aktual (pembelian saham yang dibiayai dividen).
    let actualDividendFunded = 0;

    let btcContribution = actualInvestment.hasBtcActual ? actualInvestment.btcAmount : inputs.btcMonthlyContribution;
    if (actualInvestment.hasBtcActual) actualBtcMonths += 1;
    if (actualInvestment.hasLegacyActual) {
      annualActualBmriLots += actualInvestment.bmriLots;
      annualActualBbriLots += actualInvestment.bbriLots;
      annualActualStockAmount += actualInvestment.stockAmount;
      annualActualRdpuContributions += actualInvestment.rdpuAmount;
      annualActualContribution += actualInvestment.contribution;
      annualActualMonths += 1;
    }

    if (actualInvestment.hasStockActual) {
      bmriLots += actualInvestment.bmriLots;
      bbriLots += actualInvestment.bbriLots;
      actualDividendFunded = actualInvestment.dividendFundedAmount;
      if (actualInvestment.hasRdpuActual) {
        rdpuContribution = actualInvestment.rdpuAmount;
      } else if (inputs.purchaseMode === "custom") {
        rdpuContribution = buyAffordableCustomLots(
          inputs.monthlyDeposit,
          bmriLotPrice,
          bbriLotPrice,
          inputs.bmriMonthlyLots,
          inputs.bbriMonthlyLots,
        ).leftoverCash;
      } else {
        rdpuContribution = monthlyRdpuBudget;
      }
      // Hanya uang dari kantong sendiri yang dihitung sebagai setoran modal.
      monthlyContribution = (actualInvestment.stockAmount - actualDividendFunded) + rdpuContribution;
    } else {
      let stockCost = 0;
      if (inputs.purchaseMode === "custom") {
        const purchase = buyCustomLotsWithDividendPolicy(
          inputs.monthlyDeposit,
          dividendThisMonth,
          bmriLotPrice,
          bbriLotPrice,
          inputs.bmriMonthlyLots,
          inputs.bbriMonthlyLots,
          inputs.reinvestCustomDividends,
        );

        bmriLots += purchase.bmriBought;
        bbriLots += purchase.bbriBought;
        stockCost = purchase.bmriBought * bmriLotPrice + purchase.bbriBought * bbriLotPrice;
        dividendBmriBought = purchase.dividendBmriBought || 0;
        dividendBbriBought = purchase.dividendBbriBought || 0;
        dividendStockCashUsed = purchase.dividendStockCashUsed || 0;
        rdpuContribution = purchase.leftoverCash;
      } else {
        const isBmriTurn = stockTurnTicker === "BMRI";
        const activeLotPrice = isBmriTurn ? bmriLotPrice : bbriLotPrice;
        const stockCash = monthlyStockBudget + dividendThisMonth;
        const boughtLots = Math.floor(stockCash / activeLotPrice);
        const depositOnlyLots = Math.floor(monthlyStockBudget / activeLotPrice);
        stockCost = boughtLots * activeLotPrice;
        const dividendLots = Math.max(0, boughtLots - depositOnlyLots);
        dividendStockCashUsed = Math.min(dividendThisMonth, Math.max(0, stockCost - monthlyStockBudget));
        if (isBmriTurn) {
          dividendBmriBought = dividendLots;
          bmriLots += boughtLots;
        } else {
          dividendBbriBought = dividendLots;
          bbriLots += boughtLots;
        }
        rdpuContribution += stockCash - stockCost;
      }

      if (actualInvestment.hasRdpuActual) {
        const stockOutOfPocket = Math.max(0, stockCost - dividendStockCashUsed);
        const dividendLeftover = Math.max(0, dividendThisMonth - dividendStockCashUsed);
        rdpuContribution = actualInvestment.rdpuAmount + dividendLeftover;
        monthlyContribution = stockOutOfPocket + actualInvestment.rdpuAmount;
      }
    }

    const dividendReceived = dividendThisMonth + actualDividendFunded;
    totalDividends += dividendReceived;
    totalBtcContributions += btcContribution;
    btcBalance = (btcBalance + btcContribution) * (1 + inputs.btcReturnAnnual / 100 / 12);
    monthlyContribution += btcContribution;
    totalContribution += monthlyContribution;
    annualDividends += dividendReceived;
    annualDividendBmriLots += dividendBmriBought;
    annualDividendBbriLots += dividendBbriBought;
    annualDividendStockCashUsed += dividendStockCashUsed + actualDividendFunded;
    totalRdpuContributions += rdpuContribution;
    rdpuBalance = (rdpuBalance + rdpuContribution) * (1 + monthlyRdpuRate);

    if (month % 12 === 0 || month === durationMonths) {
      const bmriValue = bmriLots * LOT_SIZE * currentBmriPrice;
      const bbriValue = bbriLots * LOT_SIZE * currentBbriPrice;
      const portfolioValue = bmriValue + bbriValue + rdpuBalance + btcBalance;

      yearlyRows.push({
        year,
        periodLabel: simulationPeriodLabel(inputs, month - 11, month),
        actualMonths: annualActualMonths,
        actualBmriLots: annualActualBmriLots,
        actualBbriLots: annualActualBbriLots,
        actualStockAmount: annualActualStockAmount,
        actualContribution: annualActualContribution,
        totalContribution,
        bmriPrice: currentBmriPrice,
        bmriLots,
        bbriPrice: currentBbriPrice,
        bbriLots,
        annualDividends,
        dividendBmriLots: annualDividendBmriLots,
        dividendBbriLots: annualDividendBbriLots,
        dividendStockCashUsed: annualDividendStockCashUsed,
        dividendLeftoverToRdpu: Math.max(0, annualDividends - annualDividendStockCashUsed),
        actualRdpuContributions: annualActualRdpuContributions,
        rdpuContributions: totalRdpuContributions,
        rdpuReturnGain: rdpuBalance - totalRdpuContributions,
        rdpuBalance,
        btcContributions: totalBtcContributions,
        btcBalance,
        portfolioValue,
      });

      chartYears.push(`T${year}: ${simulationPeriodLabel(inputs, month - 11, month)}`);
      chartContributions.push(Math.round(totalContribution));
      chartAssets.push(Math.round(portfolioValue));
      annualDividends = 0;
      annualDividendBmriLots = 0;
      annualDividendBbriLots = 0;
      annualDividendStockCashUsed = 0;
      annualActualRdpuContributions = 0;
      annualActualBmriLots = 0;
      annualActualBbriLots = 0;
      annualActualStockAmount = 0;
      annualActualContribution = 0;
      annualActualMonths = 0;
    }
  }

  const bmriValue = bmriLots * LOT_SIZE * currentBmriPrice;
  const bbriValue = bbriLots * LOT_SIZE * currentBbriPrice;
  const stockValue = bmriValue + bbriValue;
  const finalAsset = stockValue + rdpuBalance + btcBalance;
  const rdpuReturnGain = rdpuBalance - totalRdpuContributions;
  const sellingFee = stockValue * SELLING_FEE_RATE;
  const netProfit = finalAsset - sellingFee - totalContribution;
  const finalYear = Math.ceil(durationMonths / 12);
  const passiveIncomeFinalYear =
    bmriLots * LOT_SIZE * dividendPerShare(inputs.bmriDividendInitial, inputs.dividendGrowthAnnual, finalYear) +
    bbriLots * LOT_SIZE * dividendPerShare(inputs.bbriDividendInitial, inputs.dividendGrowthAnnual, finalYear);

  return {
    totalContribution,
    finalAsset,
    netProfit,
    passiveIncomeFinalYear,
    sellingFee,
    totalDividends,
    totalRdpuContributions,
    rdpuReturnGain,
    btcBalance,
    totalBtcContributions,
    actualBtcMonths,
    btcReturnGain: btcBalance - totalBtcContributions,
    bmriLots,
    bbriLots,
    bmriValue,
    bbriValue,
    rdpuBalance,
    yearlyRows,
    chartYears,
    chartContributions,
    chartAssets,
  };
}

function chartThemeColors() {
  if (!isInvestmentsOnlyLayout) {
    return {
      grid: "rgba(15, 23, 42, 0.08)",
      tick: "#64748b",
      legend: "#172033",
    };
  }
  const styles = getComputedStyle(document.documentElement);
  return {
    grid: styles.getPropertyValue("--border").trim() || "#e2e8f0",
    tick: styles.getPropertyValue("--muted-foreground").trim() || "#64748b",
    legend: styles.getPropertyValue("--muted-foreground").trim() || "#64748b",
  };
}

function updateInvestmentThemeCharts() {
  const colors = chartThemeColors();
  if (investmentGrowthChart) {
    investmentGrowthChart.options.scales.y.grid.color = colors.grid;
    investmentGrowthChart.options.scales.x.ticks.color = colors.tick;
    investmentGrowthChart.options.scales.y.ticks.color = colors.tick;
    investmentGrowthChart.options.plugins.legend.labels.color = colors.legend;
    investmentGrowthChart.update();
  }
  if (investmentStockChart) {
    investmentStockChart.options.scales.y.grid.color = colors.grid;
    investmentStockChart.options.scales.x.ticks.color = colors.tick;
    investmentStockChart.options.scales.y.ticks.color = colors.tick;
    investmentStockChart.options.scales.y1.ticks.color = colors.tick;
    investmentStockChart.options.plugins.legend.labels.color = colors.legend;
    investmentStockChart.update();
  }
}

function initInvestmentCharts() {
  if (!window.Chart) return;
  const colors = chartThemeColors();

  if (el.investmentGrowthChart) {
    investmentGrowthChart = new Chart(el.investmentGrowthChart, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "Total Modal",
            data: [],
            borderColor: "#dc2626",
            backgroundColor: "rgba(220, 38, 38, 0.10)",
            borderWidth: 2.5,
            pointRadius: 2.5,
            tension: 0.25,
          },
          {
            label: "Pertumbuhan Total Aset",
            data: [],
            borderColor: isInvestmentsOnlyLayout ? "#059669" : "#0f9f6e",
            backgroundColor: isInvestmentsOnlyLayout ? "rgba(5, 150, 105, 0.12)" : "rgba(15, 159, 110, 0.12)",
            borderWidth: 2.5,
            pointRadius: 2.5,
            tension: 0.25,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: "index" },
        plugins: {
          legend: { labels: { boxWidth: 12, boxHeight: 12, color: colors.legend, usePointStyle: isInvestmentsOnlyLayout } },
          tooltip: {
            callbacks: {
              label(context) {
                return `${context.dataset.label}: ${formatMoney(context.raw)}`;
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: colors.tick } },
          y: {
            ticks: { color: colors.tick, callback: compactMoney },
            grid: { color: colors.grid },
          },
        },
      },
    });
  }

  if (el.investmentStockChart) {
    investmentStockChart = new Chart(el.investmentStockChart, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "Harga / Lot",
            data: [],
            borderColor: "#dc2626",
            backgroundColor: "rgba(220, 38, 38, 0.10)",
            borderWidth: 2.5,
            pointRadius: 3,
            pointHoverRadius: 6,
            tension: 0.28,
            yAxisID: "y",
          },
          {
            label: "Jumlah Lot",
            data: [],
            borderColor: isInvestmentsOnlyLayout ? "#059669" : "#0f9f6e",
            backgroundColor: isInvestmentsOnlyLayout ? "rgba(5, 150, 105, 0.12)" : "rgba(15, 159, 110, 0.12)",
            borderWidth: 2.5,
            pointRadius: 3,
            pointHoverRadius: 6,
            tension: 0.28,
            fill: true,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: "index" },
        plugins: {
          legend: { labels: { boxWidth: 12, boxHeight: 12, color: colors.legend, usePointStyle: isInvestmentsOnlyLayout } },
          tooltip: {
            callbacks: {
              title(items) {
                const purchase = investmentStockChartPurchases[items[0]?.dataIndex];
                return purchase ? `${purchase.ticker} - ${formatInvestmentDate(purchase)}` : "";
              },
              label(context) {
                const purchase = investmentStockChartPurchases[context.dataIndex];
                if (!purchase) return "";
                if (context.dataset.label === "Harga / Lot") return `Harga / lot: ${formatMoney(purchase.lotPrice)}`;
                return `Jumlah lot: ${purchase.lots.toLocaleString("id-ID")} lot`;
              },
              afterBody(items) {
                const purchase = investmentStockChartPurchases[items[0]?.dataIndex];
                return purchase ? `Nominal: ${formatMoney(investmentValue(purchase))}` : "";
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: colors.tick, maxRotation: 0, autoSkip: true } },
          y: {
            beginAtZero: true,
            ticks: { color: colors.tick, callback: compactMoney },
            grid: { color: colors.grid },
          },
          y1: {
            beginAtZero: true,
            position: "right",
            ticks: {
              color: colors.tick,
              precision: 0,
              callback(value) {
                return `${value} lot`;
              },
            },
            grid: { drawOnChartArea: false },
          },
        },
      },
    });
  }
}

function renderStrategySummary(inputs, result) {
  const stratHorizon = document.querySelector("#strategyHorizonBadge");
  if (!stratHorizon) return;

  const years = inputs.durationMonths / 12;
  stratHorizon.textContent = `Horizon ${years} Tahun`;

  const liqNet = result.finalAsset - result.sellingFee;
  const roiPct = result.totalContribution > 0 ? (result.netProfit / result.totalContribution) * 100 : 0;
  const roiBadge = document.querySelector("#stratRoiBadge");
  const stratLiqNet = document.querySelector("#stratLiqNet");
  const stratLiqProfit = document.querySelector("#stratLiqProfit");
  const stratKeepMonthly = document.querySelector("#stratKeepMonthly");
  const stratKeepReserve = document.querySelector("#stratKeepReserve");
  const milestoneStrip = document.querySelector("#milestoneStrip");

  if (stratLiqNet) stratLiqNet.textContent = formatMoney(liqNet);
  if (stratLiqProfit) stratLiqProfit.textContent = formatMoney(result.netProfit);
  if (roiBadge) roiBadge.textContent = `${roiPct >= 0 ? "+" : ""}${roiPct.toFixed(1).replace(".", ",")}% ROI`;
  if (stratKeepMonthly) stratKeepMonthly.textContent = `${formatMoney(result.passiveIncomeFinalYear / 12)} / bln`;
  if (stratKeepReserve) stratKeepReserve.textContent = formatMoney(result.rdpuBalance + result.btcBalance);

  if (milestoneStrip) {
    const rows = Array.isArray(result.yearlyRows) ? result.yearlyRows : [];
    const picks = [];
    if (rows.length >= 3) {
      const idx1 = clampNumber(Math.floor(rows.length / 3) - 1, 0, rows.length - 1);
      const idx2 = clampNumber(Math.max(idx1 + 1, Math.floor((rows.length * 2) / 3) - 1), 0, rows.length - 1);
      const uniqueIndices = [...new Set([idx1, idx2, rows.length - 1])];
      uniqueIndices.forEach((idx) => picks.push(rows[idx]));
    } else if (rows.length > 0) {
      rows.forEach((r) => picks.push(r));
    }
    milestoneStrip.style.gridTemplateColumns = picks.length === 0
      ? "1fr"
      : picks.length < 3
      ? `repeat(${picks.length}, minmax(0, 1fr))`
      : "";
    milestoneStrip.innerHTML = picks.length
      ? picks.map((r) => {
          const multR = r.portfolioValue / Math.max(r.totalContribution, 1);
          return `
            <div class="milestone-pill">
              <span>Milestone Tahun ${r.year} (${escapeHtml(r.periodLabel)})</span>
              <strong class="num">${formatMoney(r.portfolioValue)}</strong>
              <small class="num">${decimal.format(multR)}x modal · Dividen ${fmtCompact(r.annualDividends)}</small>
            </div>
          `;
        }).join("")
      : `<div class="empty-box">Belum ada data milestone.</div>`;
  }
}

function updateInvestmentSimulator({ persistConfig = true, withFlash = false } = {}) {
  const inputs = readSimulationInputs();
  if (persistConfig) {
    saveSimulatorConfigFromInputs();
  }
  const durationMonths = inputs.durationMonths || SIMULATION_MONTHS;
  const yearsCount = durationMonths / 12;
  const durationLabel = `${decimal.format(yearsCount)} tahun (${durationMonths} bulan)`;
  const durationTabLabel = document.querySelector("#tabLabelSimulator") || document.querySelector("[data-investment-tab-button='simulator'] strong");
  if (durationTabLabel) durationTabLabel.textContent = `Proyeksi ${durationMonths} Bulan`;
  const tabBadgeYears = document.querySelector("#tabBadgeYears");
  if (tabBadgeYears) tabBadgeYears.textContent = `${yearsCount} Thn`;
  const sidePillYears = document.querySelector("#sidePillYears");
  if (sidePillYears) sidePillYears.textContent = `${yearsCount} Thn`;
  const quickStatusBadge = document.querySelector("#quickStatusBadge");
  if (quickStatusBadge) quickStatusBadge.textContent = `BMRI ${formatMoney(inputs.bmriPrice)} · BBRI ${formatMoney(inputs.bbriPrice)}`;

  const totalContributionMeta = el.simTotalContribution?.closest("article")?.querySelector("small");
  if (totalContributionMeta) totalContributionMeta.textContent = `setoran ${durationLabel}`;
  const historyDescription = el.simHistoryTable?.closest(".surface, .card")?.querySelector(".section-head p, .card-description");
  if (historyDescription) historyDescription.textContent = `Snapshot tahunan hasil simulasi ${durationLabel}.`;
  const dividendDescription = el.simDividendPurchaseTable?.closest(".surface, .card")?.querySelector(".section-head p, .card-description");
  if (dividendDescription) dividendDescription.textContent = `Lot dan ETF aktual ikut masuk; bulan kosong mengikuti pola pembelian simulator ${durationLabel}.`;

  const isCustomPurchase = inputs.purchaseMode === "custom";
  el.simStockAllocation.value = String(inputs.stockAllocation);
  if (el.simStockAllocationNumber) {
    el.simStockAllocationNumber.value = String(inputs.stockAllocation);
    el.simStockAllocationNumber.disabled = isCustomPurchase;
  }
  el.simStockAllocation.disabled = isCustomPurchase;
  updateSliderTrack(el.simStockAllocation, isCustomPurchase ? 0 : inputs.stockAllocation);
  el.simCustomLotPanel.classList.toggle("hidden", !isCustomPurchase);
  el.simReinvestCustomDividends.disabled = !isCustomPurchase;
  if (el.simPriceChangePanel) el.simPriceChangePanel.classList.toggle("active", inputs.priceChangeEnabled);
  if (el.simPriceChangeToggle) el.simPriceChangeToggle.classList.toggle("active", inputs.priceChangeEnabled);
  if (el.simPriceChangeFields) el.simPriceChangeFields.classList.toggle("disabled", !inputs.priceChangeEnabled);
  el.simPriceChangeStatus.textContent = inputs.priceChangeEnabled
    ? "Aktif - persentase perubahan harga per tahun dipakai dalam simulasi."
    : "Mati - harga saham tetap memakai harga awal.";
  applyStockFieldStates();

  if (el.simAllocLabel) el.simAllocLabel.textContent = isCustomPurchase ? "Custom" : `${inputs.stockAllocation}%`;
  el.simEtfAllocationLabel.textContent = isCustomPurchase ? "Sisa kas" : `${inputs.rdpuAllocation}%`;
  el.simStockAllocationAmount.textContent = isCustomPurchase
    ? `${inputs.bmriMonthlyLots.toLocaleString("id-ID")} lot BMRI + ${inputs.bbriMonthlyLots.toLocaleString("id-ID")} lot BBRI`
    : formatMoney((inputs.monthlyDeposit * inputs.stockAllocation) / 100);
  el.simEtfAllocationAmount.textContent = isCustomPurchase
    ? "Sisa setelah beli saham"
    : formatMoney((inputs.monthlyDeposit * inputs.rdpuAllocation) / 100);

  const acc01 = document.querySelector("#acc01Summary");
  if (acc01) acc01.textContent = `${fmtCompact(inputs.monthlyDeposit)}/bln · BTC ${fmtCompact(inputs.btcMonthlyContribution)} · ${yearsCount} thn`;
  const acc02 = document.querySelector("#acc02Summary");
  if (acc02) acc02.textContent = isCustomPurchase
    ? `Custom ${inputs.bmriMonthlyLots} BMRI + ${inputs.bbriMonthlyLots} BBRI lot`
    : `Selang-seling · Saham ${inputs.stockAllocation}% / ETF ${inputs.rdpuAllocation}%`;
  const acc03 = document.querySelector("#acc03Summary");
  if (acc03) acc03.textContent = inputs.priceChangeEnabled
    ? `Aktif · BMRI ${inputs.bmriPriceChangeAnnual >= 0 ? "+" : ""}${inputs.bmriPriceChangeAnnual}% / BBRI ${inputs.bbriPriceChangeAnnual >= 0 ? "+" : ""}${inputs.bbriPriceChangeAnnual}%`
    : "Nonaktif · harga tetap awal";
  const acc04 = document.querySelector("#acc04Summary");
  if (acc04) acc04.textContent = `ETF ${inputs.rdpuReturnAnnual}% · BTC ${inputs.btcReturnAnnual}% · Div +${inputs.dividendGrowthAnnual}%/thn`;

  if (isCustomPurchase) {
    updateCustomLotSummary(inputs);
  }
  renderProgramActualSyncBanner(inputs);
  renderCurrentActualSummary(inputs);

  const result = simulateInvestment(inputs);
  setProgramKpiValue(el.simTotalContribution, result.totalContribution);
  el.simTotalContributionMeta.textContent = `total setoran saham/ETF + BTC selama ${inputs.durationMonths / 12} tahun`;
  setProgramKpiValue(el.simFinalAsset, result.finalAsset);
  setProgramKpiValue(el.simNetProfit, result.netProfit);
  el.simNetProfit.classList.toggle("negative", result.netProfit < 0);
  el.simNetProfit.classList.toggle("positive", result.netProfit >= 0);
  setProgramKpiValue(el.simPassiveIncome, result.passiveIncomeFinalYear);
  el.simSellingFee.textContent = formatMoney(result.sellingFee);
  el.simTotalDividends.textContent = formatMoney(result.totalDividends);
  el.simTotalEtfContributions.textContent = formatMoney(result.totalRdpuContributions);
  el.simEtfReturnGain.textContent = formatMoney(result.rdpuReturnGain);
  setProgramKpiValue(el.simBtcValue, result.btcBalance);
  if (el.simBtcContributionInfo) el.simBtcContributionInfo.textContent = `Setoran proyeksi ${formatMoney(inputs.btcMonthlyContribution)} / bulan · aktual ${result.actualBtcMonths} bulan`;
  el.simBtcKpiContribution.textContent = `Total setoran ${formatMoney(result.totalBtcContributions)} · return ${formatMoney(result.btcReturnGain)}`;
  if (el.simBtcReturnGain) el.simBtcReturnGain.textContent = `Total setoran ${formatMoney(result.totalBtcContributions)} · return ${formatMoney(result.btcReturnGain)}`;
  el.simBtcPositionShare.textContent = `${decimal.format((result.btcBalance / Math.max(result.finalAsset, 1)) * 100)}%`;
  el.simBtcPositionValue.textContent = isInvestmentsOnlyLayout
    ? `${formatMoney(result.btcBalance)} (Modal ${formatMoney(result.totalBtcContributions)} · Return ${formatMoney(result.btcReturnGain)})`
    : formatMoney(result.btcBalance);
  if (el.simBtcPositionReturn) el.simBtcPositionReturn.textContent = `Total setoran ${formatMoney(result.totalBtcContributions)} · return ${formatMoney(result.btcReturnGain)}`;
  el.simBtcPositionBar.style.width = `${Math.min((result.btcBalance / Math.max(result.finalAsset, 1)) * 100, 100)}%`;
  el.investmentBtcTotal.textContent = formatMoney(state.investments.btcPurchases.reduce((sum, item) => sum + item.amount, 0));
  el.investmentBtcTable.innerHTML = state.investments.btcPurchases
    .slice().sort((a, b) => investmentTimestamp(a) - investmentTimestamp(b))
    .map((purchase) => isInvestmentsOnlyLayout
      ? `<tr><td>${formatInvestmentDate(purchase)}</td><td class="right num"><strong>${formatMoney(purchase.amount)}</strong></td><td class="right"><div class="row-actions"><button class="btn btn-ghost btn-sm" data-edit-btc-purchase="${purchase.id}" type="button">Edit</button><button class="btn btn-destructive-ghost btn-sm" data-delete-btc-purchase="${purchase.id}" type="button">Hapus</button></div></td></tr>`
      : `<tr><td>${formatInvestmentDate(purchase)}</td><td>${formatMoney(purchase.amount)}</td><td><div class="table-actions"><button class="icon-button" data-edit-btc-purchase="${purchase.id}" type="button">Edit</button><button class="icon-button delete" data-delete-btc-purchase="${purchase.id}" type="button">Hapus</button></div></td></tr>`)
    .join("") || `<tr><td colspan="3"><div class="${isInvestmentsOnlyLayout ? "empty-box" : "empty-state"}">Belum ada catatan BTC.</div></td></tr>`;
  applyWriteFormLockState();

  const multipleText = `${decimal.format(result.finalAsset / Math.max(result.totalContribution, 1))}x`;
  if (el.simAssetMultiple) el.simAssetMultiple.textContent = `${multipleText} modal`;
  if (el.simAssetMultipleKpi) el.simAssetMultipleKpi.textContent = multipleText;

  const total = Math.max(result.finalAsset, 1);
  const bmriPct = (result.bmriValue / total) * 100;
  const bbriPct = (result.bbriValue / total) * 100;
  const etfPct = (result.rdpuBalance / total) * 100;

  el.simBmriLots.textContent = `${result.bmriLots.toLocaleString("id-ID")} lot`;
  el.simBbriLots.textContent = `${result.bbriLots.toLocaleString("id-ID")} lot`;
  el.simBmriValue.textContent = isInvestmentsOnlyLayout
    ? `${formatMoney(result.bmriValue)} (${decimal.format(bmriPct)}%)`
    : formatMoney(result.bmriValue);
  el.simBbriValue.textContent = isInvestmentsOnlyLayout
    ? `${formatMoney(result.bbriValue)} (${decimal.format(bbriPct)}%)`
    : formatMoney(result.bbriValue);
  el.simEtfValue.textContent = formatMoney(result.rdpuBalance);
  el.simEtfShare.textContent = `${decimal.format(etfPct)}%`;
  el.simBmriBar.style.width = `${Math.min(bmriPct, 100)}%`;
  el.simBbriBar.style.width = `${Math.min(bbriPct, 100)}%`;
  el.simEtfBar.style.width = `${Math.min(etfPct, 100)}%`;

  renderStrategySummary(inputs, result);

  const btcActualPurchases = state.investments.btcPurchases;
  const numCell = isInvestmentsOnlyLayout ? ' class="right num"' : "";
  el.simHistoryTable.innerHTML = result.yearlyRows
    .map(
      (row, rowIndex) => {
        const status = simulationSourceStatus(row.actualMonths);
        const rowStartMonth = rowIndex * 12 + 1;
        const rowEndMonth = Math.min((rowIndex + 1) * 12, inputs.durationMonths);
        const rowActualBtc = btcActualPurchases
          .filter((purchase) => {
            const monthIndex = simulationMonthIndexForDate(inputs, purchase.month, purchase.year);
            return monthIndex >= rowStartMonth && monthIndex <= rowEndMonth;
          })
          .reduce((sum, purchase) => sum + purchase.amount, 0);
        return `
        <tr${isInvestmentsOnlyLayout ? "" : ` class="source-row-${status.key}"`}>
          <td>
            <div class="${isInvestmentsOnlyLayout ? "period-cell" : ""}">
              <div class="${isInvestmentsOnlyLayout ? "period-top" : "history-period-head"}">
                <strong>Tahun ${row.year}</strong>
                ${formatSimulationSourceBadge(row.actualMonths)}
              </div>
              <small>${row.periodLabel}${row.actualMonths ? ` - ${row.actualMonths} bulan aktual Program 2` : ""}</small>
            </div>
          </td>
          <td>${formatAnnualActualPurchase(row)}</td>
          <td${numCell}>${formatMoney(row.totalContribution)}</td>
          <td${numCell}>${formatMoney(row.btcContributions)}${rowActualBtc ? `<small> · aktual ${formatMoney(rowActualBtc)}</small>` : ""}</td>
          <td${numCell}>${formatMoney(row.btcBalance)}</td>
          <td${numCell}>${formatMoney(row.bmriPrice)}</td>
          <td${numCell}>${row.bmriLots.toLocaleString("id-ID")} lot</td>
          <td${numCell}>${formatMoney(row.bbriPrice)}</td>
          <td${numCell}>${row.bbriLots.toLocaleString("id-ID")} lot</td>
          <td${numCell}>${formatMoney(row.annualDividends)}</td>
          <td${numCell}>${formatMoney(row.rdpuContributions)}</td>
          <td${numCell}>${formatMoney(row.rdpuReturnGain)}</td>
          <td${numCell}>${formatMoney(row.rdpuBalance)}</td>
          <td${numCell}><strong>${formatMoney(row.portfolioValue)}</strong></td>
        </tr>
      `;
      },
    )
    .join("");

  const dividendPurchaseRows = result.yearlyRows.filter(
    (row) => row.dividendBmriLots + row.dividendBbriLots > 0 || row.actualMonths > 0,
  );
  if (el.simDividendPurchaseTableWrap) el.simDividendPurchaseTableWrap.classList.toggle("hidden", dividendPurchaseRows.length === 0);
  if (el.simDividendPurchaseEmpty) el.simDividendPurchaseEmpty.classList.toggle("hidden", dividendPurchaseRows.length > 0);
  el.simDividendPurchaseTable.innerHTML = dividendPurchaseRows.length
    ? dividendPurchaseRows
        .map(
          (row) => {
            const status = simulationSourceStatus(row.actualMonths);
            return `
            <tr${isInvestmentsOnlyLayout ? "" : ` class="source-row-${status.key}"`}>
              <td>
                <div class="${isInvestmentsOnlyLayout ? "period-cell" : ""}">
                  <div class="${isInvestmentsOnlyLayout ? "period-top" : "history-period-head"}">
                    <strong>Tahun ${row.year}</strong>
                    ${formatSimulationSourceBadge(row.actualMonths)}
                  </div>
                  <small>${row.periodLabel}${row.actualMonths ? ` - ${row.actualMonths} bulan aktual Program 2` : ""}</small>
                </div>
              </td>
              <td${numCell}>${formatMoney(row.annualDividends)}</td>
              <td>${formatDividendStockPurchase(row)}</td>
              <td${numCell}>${formatMoney(row.dividendStockCashUsed)}</td>
              <td${numCell}>${formatMoney(row.dividendLeftoverToRdpu)}</td>
              <td>${formatAnnualActualPurchase(row)}</td>
            </tr>
          `;
          },
        )
        .join("")
    : `<tr><td colspan="6"><div class="${isInvestmentsOnlyLayout ? "empty-box" : "empty-state"}">Belum ada pembelian dari dividen pada konfigurasi ini.</div></td></tr>`;

  if (investmentGrowthChart) {
    investmentGrowthChart.data.labels = result.chartYears;
    investmentGrowthChart.data.datasets[0].data = result.chartContributions;
    investmentGrowthChart.data.datasets[1].data = result.chartAssets;
    investmentGrowthChart.update();
  }
  window.onProjectionRealismUpdate?.({ inputs, result, chart: investmentGrowthChart });
  if (withFlash) triggerKpiFlash();
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function monthTransactions() {
  return state.transactions.filter((transaction) => transaction.date.startsWith(el.monthFilter.value));
}

function categoryById(id) {
  return state.categories.find((category) => category.id === id);
}

function categoryName(id) {
  return categoryById(id)?.name || "Tanpa tab";
}

function categoryColor(id) {
  return categoryById(id)?.color || "#64748b";
}

function typeLabel(type) {
  return type === "income" ? "Pemasukan" : "Pengeluaran";
}

function renderAll() {
  if (!isInvestmentsOnlyLayout) {
    renderCategoryOptions();
    renderDashboard();
    renderTransactions();
    renderCategories();
  }
  renderInvestmentsIfActive();
}

function renderCategoryOptions() {
  const selectedType = el.transactionType.value;
  const selectedCategory = el.transactionCategory.value;
  const categories = state.categories.filter((category) => category.type === selectedType);

  el.transactionCategory.innerHTML = categories
    .map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`)
    .join("");

  if (categories.some((category) => category.id === selectedCategory)) {
    el.transactionCategory.value = selectedCategory;
  }

  if (!categories.length) {
    el.transactionCategory.innerHTML = `<option value="">Buat tab ${typeLabel(selectedType).toLowerCase()} dulu</option>`;
  }

  const filterValue = el.categoryFilter.value;
  el.categoryFilter.innerHTML = `<option value="all">Semua tab</option>${state.categories
    .map((category) => `<option value="${category.id}">${escapeHtml(category.name)} (${typeLabel(category.type)})</option>`)
    .join("")}`;
  el.categoryFilter.value = state.categories.some((category) => category.id === filterValue) ? filterValue : "all";
}

function renderDashboard() {
  const transactions = monthTransactions();
  const income = transactions.filter((item) => item.type === "income");
  const expense = transactions.filter((item) => item.type === "expense");
  const incomeTotal = sum(income);
  const expenseTotal = sum(expense);
  const balance = incomeTotal - expenseTotal;
  const runningBalance = totalRunningBalance();
  const day = Number(new Date().toISOString().slice(8, 10));

  el.totalIncome.textContent = formatMoney(incomeTotal);
  el.totalExpense.textContent = formatMoney(expenseTotal);
  el.totalBalance.textContent = formatMoney(balance);
  el.totalBalance.classList.toggle("positive", balance > 0);
  el.totalBalance.classList.toggle("negative", balance < 0);
  el.runningBalance.textContent = formatMoney(runningBalance);
  el.runningBalance.classList.toggle("positive", runningBalance > 0);
  el.runningBalance.classList.toggle("negative", runningBalance < 0);
  el.incomeCount.textContent = `${income.length} transaksi`;
  el.expenseCount.textContent = `${expense.length} transaksi`;
  el.balanceStatus.textContent = balance > 0 ? "Surplus" : balance < 0 ? "Defisit" : "Netral";
  el.dailyAverage.textContent = formatMoney((incomeTotal + expenseTotal) / Math.max(day, 1));
  el.monthBalance.textContent = formatMoney(balance);
  el.monthMeta.textContent = `${transactions.length} transaksi`;

  renderChart(transactions);
  renderTopCategories(transactions);
  renderRecentTransactions();
}

function renderChart(transactions) {
  const ctx = el.categoryChart.getContext("2d");
  const scopedTransactions = transactions.filter((item) => item.type === activeChartType);
  const total = sum(scopedTransactions);
  const data = chartDataByCategory(scopedTransactions, total);
  const rows = data
    .sort((a, b) => b.amount - a.amount);

  chartBars = [];
  ctx.clearRect(0, 0, el.categoryChart.width, el.categoryChart.height);
  el.chartEmpty.classList.toggle("hidden", rows.length > 0);
  el.categoryChart.classList.toggle("hidden", rows.length === 0);
  el.chartTooltip.classList.add("hidden");
  renderChartDetails(rows);
  if (!rows.length) return;

  const dpr = window.devicePixelRatio || 1;
  const rect = el.categoryChart.getBoundingClientRect();
  el.categoryChart.width = rect.width * dpr;
  el.categoryChart.height = 260 * dpr;
  ctx.scale(dpr, dpr);

  const width = rect.width;
  const height = 260;
  const padding = 34;
  const barGap = 16;
  const barWidth = Math.max(26, (width - padding * 2 - barGap * (rows.length - 1)) / rows.length);
  const max = Math.max(...rows.map((row) => row.amount));

  ctx.font = "12px Inter, system-ui, sans-serif";
  ctx.textBaseline = "middle";

  rows.forEach((row, index) => {
    const x = padding + index * (barWidth + barGap);
    const barHeight = Math.max(8, (row.amount / max) * 150);
    const y = height - 64 - barHeight;
    const color = categoryColor(row.categoryId);

    ctx.fillStyle = color;
    roundRect(ctx, x, y, barWidth, barHeight, 6);
    ctx.fill();

    chartBars.push({ ...row, x, y, width: barWidth, height: barHeight, color });

    ctx.fillStyle = "#172033";
    ctx.textAlign = "center";
    ctx.fillText(shortLabel(categoryName(row.categoryId), 12), x + barWidth / 2, height - 38);
    ctx.fillStyle = "#64748b";
    ctx.fillText(compactMoney(row.amount), x + barWidth / 2, y - 12);
  });
}

function chartDataByCategory(transactions, total) {
  const grouped = transactions.reduce((acc, item) => {
    if (!acc[item.categoryId]) {
      acc[item.categoryId] = {
        categoryId: item.categoryId,
        amount: 0,
        count: 0,
        percentage: 0,
      };
    }

    acc[item.categoryId].amount += Number(item.amount);
    acc[item.categoryId].count += 1;
    return acc;
  }, {});

  return Object.values(grouped).map((row) => ({
    ...row,
    average: row.amount / row.count,
    percentage: total > 0 ? (row.amount / total) * 100 : 0,
  }));
}

function renderChartDetails(rows) {
  el.chartDetails.innerHTML = rows
    .map(
      (row) => `
        <div class="chart-detail-item">
          <div class="row-between">
            <span class="row-between">
              <i class="color-dot" style="background:${categoryColor(row.categoryId)}"></i>
              <strong>${escapeHtml(categoryName(row.categoryId))}</strong>
            </span>
            <strong>${row.percentage.toFixed(1)}%</strong>
          </div>
          <div class="chart-detail-bar">
            <span style="width:${Math.min(row.percentage, 100)}%; background:${categoryColor(row.categoryId)}"></span>
          </div>
          <span class="muted">${formatMoney(row.amount)} - ${row.count} transaksi - rata-rata ${formatMoney(row.average)}</span>
        </div>
      `,
    )
    .join("");
}

function renderTopCategories(transactions) {
  const rows = Object.entries(totalsByCategory(transactions))
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  el.topCategories.innerHTML = rows.length
    ? rows
        .map(
          (row) => `
            <div class="rank-item">
              <div class="row-between">
                <span class="row-between"><i class="color-dot" style="background:${categoryColor(row.categoryId)}"></i>${escapeHtml(
                  categoryName(row.categoryId),
                )}</span>
                <strong>${formatMoney(row.amount)}</strong>
              </div>
            </div>
          `,
        )
        .join("")
    : `<div class="empty-state">Belum ada tab terpakai bulan ini.</div>`;
}

function renderRecentTransactions() {
  const recent = [...state.transactions].sort(compareTransactionsNewestFirst).slice(0, 5);
  el.recentTransactions.innerHTML = recent.length
    ? recent
        .map(
          (item) => `
            <div class="activity-item">
              <div class="row-between">
                <strong>${escapeHtml(item.title)}</strong>
                <span class="${item.type === "income" ? "amount-income" : "amount-expense"}">${formatMoney(item.amount)}</span>
              </div>
              <span class="muted">${formatDate(item.date)} - ${escapeHtml(categoryName(item.categoryId))}</span>
            </div>
          `,
        )
        .join("")
    : `<div class="empty-state">Belum ada transaksi.</div>`;
}

function renderTransactions() {
  const query = el.searchInput.value.trim().toLowerCase();
  const type = el.typeFilter.value;
  const category = el.categoryFilter.value;
  const runningBalances = runningBalanceByTransaction();

  const rows = state.transactions
    .filter((item) => el.allMonthsFilter.checked || item.date.startsWith(el.monthFilter.value))
    .filter((item) => type === "all" || item.type === type)
    .filter((item) => category === "all" || item.categoryId === category)
    .filter((item) => {
      const haystack = `${item.title} ${item.note} ${categoryName(item.categoryId)}`.toLowerCase();
      return haystack.includes(query);
    })
    .sort(compareTransactionsChronological);

  const visibleIds = new Set(rows.map((item) => item.id));
  selectedTransactionIds = new Set([...selectedTransactionIds].filter((id) => visibleIds.has(id)));
  renderTransactionSelectionSummary(rows);

  el.transactionTableHead.innerHTML = `
    ${transactionSelectionMode ? `<th class="select-column">Pilih</th>` : ""}
    <th>Tanggal</th>
    <th>Judul</th>
    <th>Tab</th>
    <th>Tipe</th>
    <th>Nominal</th>
    <th>Saldo Setelah</th>
    <th>Aksi</th>
  `;

  el.transactionTable.innerHTML = rows
    .map(
      (item) => `
        <tr>
          ${
            transactionSelectionMode
              ? `<td class="select-column"><input class="transaction-select" data-select-transaction="${item.id}" type="checkbox" ${
                  selectedTransactionIds.has(item.id) ? "checked" : ""
                } aria-label="Pilih ${escapeHtml(item.title)}" /></td>`
              : ""
          }
          <td>${formatDate(item.date)}</td>
          <td>
            <strong>${escapeHtml(item.title)}</strong>
            ${item.note ? `<div class="muted">${escapeHtml(item.note)}</div>` : ""}
          </td>
          <td><span class="pill"><i class="color-dot" style="background:${categoryColor(item.categoryId)}"></i>${escapeHtml(
            categoryName(item.categoryId),
          )}</span></td>
          <td>${typeLabel(item.type)}</td>
          <td class="${item.type === "income" ? "amount-income" : "amount-expense"}">${formatMoney(item.amount)}</td>
          <td class="${(runningBalances.get(item.id) || 0) >= 0 ? "amount-income" : "amount-expense"}">${formatMoney(
            runningBalances.get(item.id) || 0,
          )}</td>
          <td>
            <div class="table-actions">
              <button class="icon-button" data-edit="${item.id}" type="button">Edit</button>
              <button class="icon-button delete" data-delete="${item.id}" type="button">Hapus</button>
            </div>
          </td>
        </tr>
      `,
    )
    .join("");

  el.tableEmpty.classList.toggle("hidden", rows.length > 0);
}

function renderTransactionSelectionSummary(visibleRows = []) {
  el.toggleSelectionButton.textContent = transactionSelectionMode ? "Selesai Pilih" : "Pilih Nominal";
  el.selectionSummary.classList.toggle("hidden", !transactionSelectionMode);

  const selectedRows = visibleRows.filter((item) => selectedTransactionIds.has(item.id));
  el.selectedCount.textContent = `${selectedRows.length} dipilih`;
  el.selectedTotal.textContent = formatMoney(sum(selectedRows));
}

function renderCategories() {
  const groups = ["income", "expense"];
  el.categoryBoard.innerHTML = groups
    .map((type) => {
      const items = state.categories.filter((category) => category.type === type);
      return `
        <div class="category-group">
          <h4>${typeLabel(type)}</h4>
          ${
            items.length
              ? items
                  .map(
                    (category) => `
                      <div class="category-item">
                        <div class="row-between">
                          <span class="row-between">
                            <i class="color-dot" style="background:${category.color}"></i>
                            <strong>${escapeHtml(category.name)}</strong>
                          </span>
                          <span class="muted">${countTransactions(category.id)} transaksi</span>
                        </div>
                        <div class="category-actions">
                          <button class="icon-button" data-rename-category="${category.id}" type="button">Rename</button>
                          <button class="icon-button delete" data-delete-category="${category.id}" type="button">Hapus</button>
                        </div>
                      </div>
                    `,
                  )
                  .join("")
              : `<div class="empty-state">Belum ada tab.</div>`
          }
        </div>
      `;
    })
    .join("");
}

function totalsByCategory(transactions) {
  return transactions.reduce((acc, item) => {
    acc[item.categoryId] = (acc[item.categoryId] || 0) + Number(item.amount);
    return acc;
  }, {});
}

function sum(transactions) {
  return transactions.reduce((total, item) => total + Number(item.amount), 0);
}

function signedAmount(transaction) {
  return transaction.type === "income" ? Number(transaction.amount) : -Number(transaction.amount);
}

function totalRunningBalance() {
  return state.transactions.reduce((total, transaction) => total + signedAmount(transaction), 0);
}

function compareTransactionsChronological(a, b) {
  const dateCompare = a.date.localeCompare(b.date);
  if (dateCompare !== 0) return dateCompare;
  const createdCompare = transactionCreatedAt(a).localeCompare(transactionCreatedAt(b));
  if (createdCompare !== 0) return createdCompare;
  return a.id.localeCompare(b.id);
}

function compareTransactionsNewestFirst(a, b) {
  const dateCompare = b.date.localeCompare(a.date);
  if (dateCompare !== 0) return dateCompare;
  const createdCompare = transactionCreatedAt(b).localeCompare(transactionCreatedAt(a));
  if (createdCompare !== 0) return createdCompare;
  return b.id.localeCompare(a.id);
}

function sortedTransactionsAscending() {
  return [...state.transactions].sort(compareTransactionsChronological);
}

function runningBalanceByTransaction() {
  const balances = new Map();
  let balance = 0;

  sortedTransactionsAscending().forEach((transaction) => {
    balance += signedAmount(transaction);
    balances.set(transaction.id, balance);
  });

  return balances;
}

function countTransactions(categoryId) {
  return state.transactions.filter((item) => item.categoryId === categoryId).length;
}

function shortLabel(value, limit) {
  return value.length > limit ? `${value.slice(0, limit - 1)}.` : value;
}

function compactMoney(value) {
  if (value >= 1000000000) return `${(value / 1000000000).toFixed(1)}M`;
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}jt`;
  if (value >= 1000) return `${(value / 1000).toFixed(0)}rb`;
  return String(value);
}

function showChartTooltip(event) {
  const rect = el.categoryChart.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const hit = chartBars.find((bar) => x >= bar.x && x <= bar.x + bar.width && y >= bar.y && y <= bar.y + bar.height);

  if (!hit) {
    el.chartTooltip.classList.add("hidden");
    return;
  }

  el.chartTooltip.innerHTML = `
    <strong>${escapeHtml(categoryName(hit.categoryId))}</strong>
    <span>Total: ${formatMoney(hit.amount)}</span>
    <span>Kontribusi: ${hit.percentage.toFixed(1)}%</span>
    <span>Transaksi: ${hit.count}</span>
    <span>Rata-rata: ${formatMoney(hit.average)}</span>
  `;
  el.chartTooltip.style.left = `${Math.min(x + 14, rect.width - 250)}px`;
  el.chartTooltip.style.top = `${Math.max(y - 88, 8)}px`;
  el.chartTooltip.classList.remove("hidden");
}

function formatDate(value) {
  return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x, y + height);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function investmentYears() {
  return Array.from({ length: state.investments.horizonYears }, (_, index) => INVESTMENT_START_YEAR + index);
}

function renderOptionList(select, options, selectedValue) {
  select.innerHTML = options.map((option) => `<option value="${option.value}">${escapeHtml(option.label)}</option>`).join("");
  select.value = options.some((option) => option.value === selectedValue) ? selectedValue : options[0]?.value || "";
}

function renderInvestmentOptions() {
  el.investmentHorizon.value = String(state.investments.horizonYears);
  const years = investmentYears();
  const yearOptions = years.map((year) => ({ value: String(year), label: String(year) }));
  const monthOptions = INVESTMENT_MONTHS.map((month, index) => ({ value: String(index + 1), label: month }));

  renderOptionList(el.investmentStockMonth, monthOptions, el.investmentStockMonth.value || "1");
  renderOptionList(el.investmentEtfMonth, monthOptions, el.investmentEtfMonth.value || "1");
  renderOptionList(el.investmentBtcMonth, monthOptions, el.investmentBtcMonth.value || "1");
  renderOptionList(el.investmentStockYear, yearOptions, el.investmentStockYear.value || String(years[0]));
  renderOptionList(el.investmentEtfYear, yearOptions, el.investmentEtfYear.value || String(years[0]));
  renderOptionList(el.investmentBtcYear, yearOptions, el.investmentBtcYear.value || String(years[0]));
  renderOptionList(
    el.investmentStockTicker,
    state.investments.tickers.map((ticker) => ({ value: ticker, label: ticker })),
    el.investmentStockTicker.value || state.investments.tickers[0],
  );
  renderOptionList(
    el.investmentInfoTickerFilter,
    [{ value: "all", label: "Semua Saham" }, ...state.investments.tickers.map((ticker) => ({ value: ticker, label: ticker }))],
    el.investmentInfoTickerFilter.value || "all",
  );
  renderOptionList(
    el.investmentInfoYearFilter,
    [{ value: "all", label: "Semua Tahun" }, ...yearOptions],
    el.investmentInfoYearFilter.value || "all",
  );
  renderOptionList(
    el.investmentStockChartTickerFilter,
    [{ value: "all", label: "Semua Saham" }, ...state.investments.tickers.map((ticker) => ({ value: ticker, label: ticker }))],
    el.investmentStockChartTickerFilter.value || "all",
  );
  renderOptionList(
    el.investmentStockChartYearFilter,
    [{ value: "all", label: "Semua Tahun" }, ...yearOptions],
    el.investmentStockChartYearFilter.value || "all",
  );
}

function renderInvestmentTickers() {
  el.investmentTickerList.innerHTML = state.investments.tickers
    .map((ticker) => {
      const locked = CORE_STOCKS.includes(ticker);
      return `
        <span class="ticker-chip">
          ${escapeHtml(ticker)}
          ${locked ? "" : `<button data-delete-investment-ticker="${ticker}" type="button" aria-label="Hapus ${ticker}">&times;</button>`}
        </span>
      `;
    })
    .join("");
  applyWriteFormLockState();
}

// rdpu* = ETF (nama legacy)
function calculatePortfolioAnalysis(investments) {
  const stockByTicker = new Map();
  investments.stockPurchases.forEach((purchase) => {
    const row = stockByTicker.get(purchase.ticker) || { lots: 0, costBasis: 0 };
    row.lots += purchase.lots;
    row.costBasis += investmentValue(purchase);
    stockByTicker.set(purchase.ticker, row);
  });

  const rdpuCostBasis = investments.rdpuPurchases.reduce((total, purchase) => total + purchase.amount, 0);
  const holdings = [...stockByTicker.entries()].map(([ticker, row]) => {
    const marketPrice = Number(investments.simulatorConfig.marketPrices?.[ticker]);
    const hasMarketPrice = Number.isFinite(marketPrice) && marketPrice > 0;
    const units = row.lots * LOT_SIZE;
    const marketValue = hasMarketPrice ? units * marketPrice : null;
    return {
      ticker,
      units,
      lots: row.lots,
      costBasis: row.costBasis,
      averagePrice: units ? row.costBasis / units : 0,
      marketPrice: hasMarketPrice ? marketPrice : null,
      marketValue,
      profitLoss: hasMarketPrice ? marketValue - row.costBasis : null,
    };
  });

  const valuedStockValue = holdings.reduce((sum, holding) => sum + (holding.marketValue ?? holding.costBasis), 0);
  const totalValue = valuedStockValue + rdpuCostBasis;
  holdings.push({
    ticker: "RDPU",
    units: null,
    lots: null,
    costBasis: rdpuCostBasis,
    averagePrice: null,
    marketPrice: null,
    marketValue: rdpuCostBasis,
    profitLoss: 0,
  });

  holdings.forEach((holding) => {
    holding.weight = totalValue > 0 ? (holding.marketValue ?? holding.costBasis) / totalValue * 100 : 0;
  });
  return {
    holdings,
    stockCostBasis: holdings.filter((holding) => holding.ticker !== "RDPU").reduce((sum, holding) => sum + holding.costBasis, 0),
    rdpuCostBasis,
    totalCostBasis: holdings.reduce((sum, holding) => sum + holding.costBasis, 0),
    totalValue,
    unrealizedProfitLoss: holdings.filter((holding) => holding.ticker !== "RDPU").reduce((sum, holding) => sum + (holding.profitLoss ?? 0), 0),
    unpricedAssets: holdings.filter((holding) => holding.ticker !== "RDPU" && holding.marketValue === null).map((holding) => holding.ticker),
  };
}

function renderPortfolioAnalysis() {
  if (!el.portfolioAnalysisTable || !el.portfolioAnalysisSummary) return;
  const analysis = calculatePortfolioAnalysis(state.investments);
  el.portfolioAnalysisTable.innerHTML = analysis.holdings.map((holding) => {
    const isEtf = holding.ticker === "RDPU";
    const marketValue = holding.marketValue === null ? "Isi harga" : formatMoney(holding.marketValue);
    const profitLoss = holding.profitLoss === null ? "-" : formatMoney(holding.profitLoss);
    return `<tr>
      <td><strong>${escapeHtml(holding.ticker)}</strong></td>
      <td>${isEtf ? "-" : `${holding.lots.toLocaleString("id-ID")} lot (${holding.units.toLocaleString("id-ID")} lembar)`}</td>
      <td>${formatMoney(holding.costBasis)}</td>
      <td>${isEtf ? "-" : `<input class="portfolio-market-price" data-market-price="${escapeHtml(holding.ticker)}" type="text" inputmode="decimal" placeholder="Belum diisi" value="${holding.marketPrice ?? ""}" aria-label="Harga pasar ${escapeHtml(holding.ticker)} per lembar">`}</td>
      <td>${marketValue}</td><td class="${holding.profitLoss === null ? "" : holding.profitLoss >= 0 ? "positive" : "negative"}">${profitLoss}</td>
      <td>${holding.weight.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%</td>
    </tr>`;
  }).join("");
  el.portfolioAnalysisSummary.innerHTML = [
    ["Total modal tercatat", formatMoney(analysis.totalCostBasis)],
    ["Estimasi nilai pasar", formatMoney(analysis.totalValue)],
    ["Untung/rugi belum terealisasi", formatMoney(analysis.unrealizedProfitLoss)],
  ].map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");
  const meta = document.querySelector("#portfolioAnalysisMeta");
  if (meta) meta.textContent = analysis.unpricedAssets.length
    ? `Isi harga pasar per lembar untuk menghitung valuasi saham: ${analysis.unpricedAssets.join(", ")}. Nilai ETF sementara memakai setoran tercatat; belum termasuk biaya transaksi/pajak.`
    : "Harga pasar saham dimasukkan manual dan disimpan ke konfigurasi investasi. Nilai ETF sementara memakai setoran tercatat; belum termasuk biaya transaksi/pajak.";
}

async function savePortfolioMarketPrice(ticker, rawValue) {
  const price = parseNumberInput(rawValue);
  state.investments.simulatorConfig.marketPrices[ticker] = price > 0 ? price : null;
  saveState();
  renderPortfolioAnalysis();
  try {
    await persistInvestmentSettings();
  } catch (error) {
    console.error(error);
    setSyncStatus("Simpan harga pasar investasi gagal", "error");
  }
}

// rdpu* = ETF (nama legacy)
function calculateInvestmentSummary() {
  const stockTotal = state.investments.stockPurchases.reduce((total, purchase) => total + investmentValue(purchase), 0);
  const lotTotal = state.investments.stockPurchases.reduce((total, purchase) => total + purchase.lots, 0);
  const rdpuTotal = state.investments.rdpuPurchases.reduce((total, purchase) => total + purchase.amount, 0);
  const btcTotal = state.investments.btcPurchases.reduce((total, purchase) => total + purchase.amount, 0);
  const rows = investmentYears().map((year) => {
    const yearStocks = state.investments.stockPurchases.filter((purchase) => purchase.year === year);
    const yearRdpu = state.investments.rdpuPurchases.filter((purchase) => purchase.year === year);
    const yearBtc = state.investments.btcPurchases.filter((purchase) => purchase.year === year);
    const yearStockTotal = yearStocks.reduce((total, purchase) => total + investmentValue(purchase), 0);
    const yearLotTotal = yearStocks.reduce((total, purchase) => total + purchase.lots, 0);
    const yearRdpuTotal = yearRdpu.reduce((total, purchase) => total + purchase.amount, 0);
    const yearBtcTotal = yearBtc.reduce((total, purchase) => total + purchase.amount, 0);

    return {
      year,
      stockTotal: yearStockTotal,
      lotTotal: yearLotTotal,
      rdpuTotal: yearRdpuTotal,
      btcTotal: yearBtcTotal,
      portfolioTotal: yearStockTotal + yearRdpuTotal + yearBtcTotal,
    };
  });

  return {
    stockTotal,
    lotTotal,
    rdpuTotal,
    btcTotal,
    portfolioTotal: stockTotal + rdpuTotal + btcTotal,
    rows,
  };
}

function renderInvestmentTables() {
  const stockRows = [...state.investments.stockPurchases].sort((a, b) => investmentTimestamp(a) - investmentTimestamp(b));
  const etfRows = [...state.investments.rdpuPurchases].sort((a, b) => investmentTimestamp(a) - investmentTimestamp(b));
  const btcRows = [...state.investments.btcPurchases].sort((a, b) => investmentTimestamp(a) - investmentTimestamp(b));

  const totalEntries = stockRows.length + etfRows.length + btcRows.length;
  const tabBadgeRecords = document.querySelector("#tabBadgeRecords");
  if (tabBadgeRecords) tabBadgeRecords.textContent = `${totalEntries} entri`;
  const sidePillRecords = document.querySelector("#sidePillRecords");
  if (sidePillRecords) sidePillRecords.textContent = `${totalEntries}`;

  if (isInvestmentsOnlyLayout) {
    el.investmentStockTable.innerHTML = stockRows.length
      ? stockRows
          .slice()
          .reverse()
          .map(
            (purchase) => `
              <tr>
                <td>${formatInvestmentDate(purchase)}</td>
                <td><span class="badge badge-secondary">${escapeHtml(purchase.ticker)}</span></td>
                <td class="right num">${formatMoney(purchase.lotPrice)}</td>
                <td class="right num">${purchase.lots.toLocaleString("id-ID")}</td>
                <td class="right num"><strong>${formatMoney(investmentValue(purchase))}</strong></td>
                <td class="right num">${purchase.dividendAmount > 0 ? `<span class="badge badge-emerald">${formatMoney(purchase.dividendAmount)}</span>` : "-"}</td>
                <td class="right">
                  <div class="row-actions">
                    <button class="btn btn-ghost btn-sm" data-edit-stock-purchase="${purchase.id}" type="button">Edit</button>
                    <button class="btn btn-destructive-ghost btn-sm" data-delete-stock-purchase="${purchase.id}" type="button">Hapus</button>
                  </div>
                </td>
              </tr>
            `,
          )
          .join("")
      : `<tr><td colspan="7"><div class="empty-box">Belum ada pembelian saham.</div></td></tr>`;

    el.investmentEtfTable.innerHTML = etfRows.length
      ? etfRows
          .slice()
          .reverse()
          .map(
            (purchase) => `
              <tr>
                <td>${formatInvestmentDate(purchase)}</td>
                <td class="right num"><strong>${formatMoney(purchase.amount)}</strong></td>
                <td class="right">
                  <div class="row-actions">
                    <button class="btn btn-ghost btn-sm" data-edit-etf-purchase="${purchase.id}" type="button">Edit</button>
                    <button class="btn btn-destructive-ghost btn-sm" data-delete-etf-purchase="${purchase.id}" type="button">Hapus</button>
                  </div>
                </td>
              </tr>
            `,
          )
          .join("")
      : `<tr><td colspan="3"><div class="empty-box">Belum ada pembelian ETF.</div></td></tr>`;

    el.investmentBtcTable.innerHTML = btcRows.length
      ? btcRows
          .slice()
          .reverse()
          .map((purchase) => `
            <tr>
              <td>${formatInvestmentDate(purchase)}</td>
              <td class="right num"><strong>${formatMoney(purchase.amount)}</strong></td>
              <td class="right"><div class="row-actions">
                <button class="btn btn-ghost btn-sm" data-edit-btc-purchase="${purchase.id}" type="button">Edit</button>
                <button class="btn btn-destructive-ghost btn-sm" data-delete-btc-purchase="${purchase.id}" type="button">Hapus</button>
              </div></td>
            </tr>`)
          .join("")
      : `<tr><td colspan="3"><div class="empty-box">Belum ada catatan BTC.</div></td></tr>`;
    applyWriteFormLockState();
    return;
  }

  el.investmentStockTable.innerHTML = stockRows.length
    ? stockRows
        .map(
          (purchase) => {
            const inactive = !CORE_STOCKS.includes(purchase.ticker);
            return `
            <tr class="${inactive ? "row-inactive" : ""}">
              <td>${formatInvestmentDate(purchase)}</td>
              <td>
                <strong>${escapeHtml(purchase.ticker)}</strong>
                ${inactive ? `<span class="badge-inactive">Nonaktif</span>` : ""}
              </td>
              <td>${formatMoney(purchase.lotPrice)}</td>
              <td>${purchase.lots.toLocaleString("id-ID")} lot</td>
              <td><strong>${formatMoney(investmentValue(purchase))}</strong></td>
              <td>${purchase.dividendAmount > 0 ? formatMoney(purchase.dividendAmount) : "-"}</td>
              <td>
                <div class="table-actions">
                  <button class="icon-button" data-edit-stock-purchase="${purchase.id}" type="button">Edit</button>
                  <button class="icon-button delete" data-delete-stock-purchase="${purchase.id}" type="button">Hapus</button>
                </div>
              </td>
            </tr>
          `;
          },
        )
        .join("")
    : `<tr><td colspan="7"><div class="empty-state">Belum ada pembelian saham.</div></td></tr>`;

  el.investmentEtfTable.innerHTML = etfRows.length
    ? etfRows
        .map(
          (purchase) => `
            <tr>
              <td>${formatInvestmentDate(purchase)}</td>
              <td><strong>${formatMoney(purchase.amount)}</strong></td>
              <td>
                <div class="table-actions">
                  <button class="icon-button" data-edit-etf-purchase="${purchase.id}" type="button">Edit</button>
                  <button class="icon-button delete" data-delete-etf-purchase="${purchase.id}" type="button">Hapus</button>
                </div>
              </td>
            </tr>
          `,
        )
        .join("")
    : `<tr><td colspan="3"><div class="empty-state">Belum ada pembelian RDPU.</div></td></tr>`;

  el.investmentBtcTable.innerHTML = btcRows.length
    ? btcRows.map((purchase) => `
        <tr>
          <td>${formatInvestmentDate(purchase)}</td>
          <td><strong>${formatMoney(purchase.amount)}</strong></td>
          <td><div class="table-actions">
            <button class="icon-button" data-edit-btc-purchase="${purchase.id}" type="button">Edit</button>
            <button class="icon-button delete" data-delete-btc-purchase="${purchase.id}" type="button">Hapus</button>
          </div></td>
        </tr>`).join("")
    : `<tr><td colspan="3"><div class="empty-state">Belum ada catatan BTC.</div></td></tr>`;
}

function renderInvestmentSummary() {
  const summary = calculateInvestmentSummary();
  el.investmentStockTotal.textContent = formatMoney(summary.stockTotal);
  el.investmentLotTotal.textContent = `${summary.lotTotal.toLocaleString("id-ID")} lot`;
  el.investmentEtfTotal.textContent = formatMoney(summary.rdpuTotal);
  el.investmentBtcTotal.textContent = formatMoney(summary.btcTotal);
  el.investmentPortfolioTotal.textContent = formatMoney(summary.portfolioTotal);

  const sidebarModal = document.querySelector("#sidebarModalValue");
  if (sidebarModal) sidebarModal.textContent = formatMoney(summary.portfolioTotal);
  const sideLotTotal = document.querySelector("#sideLotTotal");
  if (sideLotTotal) sideLotTotal.textContent = `${summary.lotTotal.toLocaleString("id-ID")} lot`;
  const sideStockVal = document.querySelector("#sideStockVal");
  if (sideStockVal) sideStockVal.textContent = formatMoney(summary.stockTotal);
  const sideEtfVal = document.querySelector("#sideEtfVal");
  if (sideEtfVal) sideEtfVal.textContent = formatMoney(summary.rdpuTotal);
  const sideBtcVal = document.querySelector("#sideBtcVal");
  if (sideBtcVal) sideBtcVal.textContent = formatMoney(summary.btcTotal);

  const numCell = isInvestmentsOnlyLayout ? ' class="right num"' : "";
  el.investmentSummaryTable.innerHTML = summary.rows
    .map(
      (row) => `
        <tr>
          <td><strong>${row.year}</strong></td>
          <td${numCell}>${formatMoney(row.stockTotal)}</td>
          <td${numCell}>${row.lotTotal.toLocaleString("id-ID")} lot</td>
          <td${numCell}>${formatMoney(row.rdpuTotal)}</td>
          <td${numCell}>${formatMoney(row.btcTotal)}</td>
          <td${numCell}><strong>${formatMoney(row.portfolioTotal)}</strong></td>
        </tr>
      `,
    )
    .join("");
}

function currentActualMonthDate() {
  const now = new Date();
  return {
    month: now.getMonth() + 1,
    year: now.getFullYear(),
  };
}

function renderCurrentActualSummary(inputs = readSimulationInputs()) {
  if (!el.investmentActualMonthTitle) return;
  const { month, year } = currentActualMonthDate();
  const actualInvestment = actualInvestmentForSimulationMonth(month, year);
  const inSimulation = isMonthInSimulationRange(month, year, inputs);
  const totalActual = actualInvestment.contribution + actualInvestment.btcAmount;
  let programStatus = "Belum ada data aktual";

  if (actualInvestment.hasActual && inSimulation) {
    programStatus = "Ya";
  } else if (actualInvestment.hasActual) {
    programStatus = "Tidak, di luar rentang";
  }

  el.investmentActualMonthTitle.textContent = `Aktual ${investmentMonthLabel(month)} ${year}`;
  el.investmentActualMonthMeta.textContent = actualInvestment.hasActual
    ? "BMRI, BBRI, ETF, dan BTC aktual bulan ini dibaca langsung oleh proyeksi jika periodenya cocok."
    : "Belum ada catatan BMRI, BBRI, ETF, atau BTC untuk bulan ini.";
  el.investmentActualBmri.textContent = `${actualInvestment.bmriLots.toLocaleString("id-ID")} lot - ${formatMoney(actualInvestment.bmriAmount)}`;
  el.investmentActualBbri.textContent = `${actualInvestment.bbriLots.toLocaleString("id-ID")} lot - ${formatMoney(actualInvestment.bbriAmount)}`;
  el.investmentActualEtf.textContent = formatMoney(actualInvestment.rdpuAmount);
  if (el.investmentActualBtc) {
    el.investmentActualBtc.textContent = formatMoney(actualInvestment.btcAmount);
  }
  el.investmentActualTotal.textContent = formatMoney(totalActual);
  if (el.investmentActualUsed) {
    el.investmentActualUsed.textContent = programStatus;
    el.investmentActualUsed.classList.toggle("positive", actualInvestment.hasActual && inSimulation);
    el.investmentActualUsed.classList.toggle("negative", actualInvestment.hasActual && !inSimulation);
  }
}

function investmentSaveFeedbackMessage(purchase, type) {
  const inputs = readSimulationInputs();
  const dateLabel = formatInvestmentDate(purchase);
  const inSimulation = isMonthInSimulationRange(purchase.month, purchase.year, inputs);
  const isProgramStock = type === "stock" && CORE_STOCKS.includes(purchase.ticker);
  const isProgramEtf = type === "etf";

  if ((isProgramStock || isProgramEtf) && inSimulation) {
    return `Tersimpan. Simulator 180 Bulan diperbarui memakai data ${dateLabel}.`;
  }

  if (type === "stock" && !isProgramStock) {
    return `Tersimpan. ${purchase.ticker} masuk Catatan Aktual, tetapi Program 1 hanya memakai BMRI, BBRI, dan ETF.`;
  }

  return `Tersimpan. Data ${dateLabel} belum masuk Program 1 karena di luar rentang simulasi saat ini.`;
}

function showInvestmentSaveFeedback(purchase, type) {
  const message = investmentSaveFeedbackMessage(purchase, type);
  if (isInvestmentsOnlyLayout) {
    showToast(message, "success");
    return;
  }
  if (!el.investmentSaveFeedback) return;
  el.investmentSaveFeedback.textContent = message;
  el.investmentSaveFeedback.classList.remove("hidden");
}


// ============================================================
// REBALANCING PORTFOLIO CALCULATOR
// ============================================================

function parseRibuanInput(str) {
  if (!str) return 0;
  const cleaned = String(str).replace(/\./g, "").replace(",", ".");
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : val;
}

function formatRibuan(num) {
  if (!num && num !== 0) return "";
  return Math.floor(num).toLocaleString("id-ID");
}

function renderKalkulatorPorsi() {
  const sahamInput = document.querySelector("#kalcSaham");
  const etfInput   = document.querySelector("#kalcEtf");
  const output     = document.querySelector("#kalcOutput");
  if (!sahamInput || !etfInput || !output) return;

  const saham = parseRibuanInput(sahamInput.value);
  const etf   = parseRibuanInput(etfInput.value);
  const total = saham + etf;

  if (total <= 0) {
    output.innerHTML = isInvestmentsOnlyLayout
      ? `<div class="empty-box">Masukkan nominal Saham atau ETF untuk menghitung porsi.</div>`
      : '<p class="kalc-empty">Masukkan nilai untuk melihat hasil.</p>';
    return;
  }

  const sahamPct = (saham / total) * 100;
  const etfPct   = (etf   / total) * 100;

  function fmt(val) {
    return val.toLocaleString("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
  }

  if (isInvestmentsOnlyLayout) {
    output.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <span style="font-size:0.8rem;color:var(--muted-foreground);">Total Portofolio</span>
        <strong class="num" style="font-size:1.1rem;">${fmt(total)}</strong>
      </div>
      <div class="kalc-bar-row">
        <strong>Saham</strong>
        <div class="comp-track"><span class="comp-fill bmri" style="width:${Math.min(sahamPct, 100).toFixed(1)}%"></span></div>
        <span class="num" style="text-align:right;">${sahamPct.toFixed(1).replace(".", ",")}%</span>
      </div>
      <div class="kalc-bar-row">
        <strong>ETF</strong>
        <div class="comp-track"><span class="comp-fill etf" style="width:${Math.min(etfPct, 100).toFixed(1)}%"></span></div>
        <span class="num" style="text-align:right;">${etfPct.toFixed(1).replace(".", ",")}%</span>
      </div>
      <small style="color:var(--muted-foreground);font-size:0.74rem;">Rumus: (% = Nilai Aset / Total Portofolio × 100%)</small>
    `;
    return;
  }

  function fmtShort(val) {
    if (val >= 1_000_000_000) return `Rp ${(val / 1_000_000_000).toFixed(1).replace(".", ",")} M`;
    if (val >= 1_000_000)     return `Rp ${(val / 1_000_000).toFixed(0)} Juta`;
    if (val >= 1_000)         return `Rp ${(val / 1_000).toFixed(0)} Ribu`;
    return fmt(val);
  }

  const sahamShort = fmtShort(saham);
  const etfShort   = fmtShort(etf);
  const totalShort = fmtShort(total);

  output.innerHTML = `
    <div class="kalc-result-block">
      <p class="kalc-line">Nilai Saham&nbsp;&nbsp;&nbsp;: <strong>${fmt(saham)}</strong></p>
      <p class="kalc-line">Nilai ETF&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: <strong>${fmt(etf)}</strong></p>
      <p class="kalc-line kalc-total">Total Portofolio = <strong>${fmt(total)}</strong></p>
    </div>
    <div class="kalc-formula-block">
      <p class="kalc-formula-title">Rumus persentase:</p>
      <p class="kalc-formula">
        % Saham = (${sahamShort} / ${totalShort}) × 100%
        = <strong>${sahamPct.toFixed(2).replace(".", ",")}%</strong>
      </p>
      <p class="kalc-formula">
        % ETF = (${etfShort} / ${totalShort}) × 100%
        = <strong>${etfPct.toFixed(2).replace(".", ",")}%</strong>
      </p>
    </div>
    <div class="kalc-bar-section">
      <div class="kalc-bar-row">
        <span>Saham</span>
        <div class="kalc-track">
          <div class="kalc-fill kalc-fill-saham" style="width:${Math.min(sahamPct,100).toFixed(1)}%"></div>
        </div>
        <span class="kalc-pct">${sahamPct.toFixed(1).replace(".", ",")}%</span>
      </div>
      <div class="kalc-bar-row">
        <span>ETF</span>
        <div class="kalc-track">
          <div class="kalc-fill kalc-fill-etf" style="width:${Math.min(etfPct,100).toFixed(1)}%"></div>
        </div>
        <span class="kalc-pct">${etfPct.toFixed(1).replace(".", ",")}%</span>
      </div>
    </div>
  `;
}

function initKalkulatorPorsi() {
  const inputs = document.querySelectorAll("#kalcSaham, #kalcEtf, .kalc-input");
  inputs.forEach((input) => {
    if (input.dataset.kalcBound === "true") return;
    input.dataset.kalcBound = "true";
    input.addEventListener("input", () => {
      const raw = parseRibuanInput(input.value);
      const pos  = input.selectionStart;
      const oldLen = input.value.length;
      if (raw > 0) {
        input.value = formatRibuan(raw);
        const newLen = input.value.length;
        input.setSelectionRange(pos + (newLen - oldLen), pos + (newLen - oldLen));
      } else {
        input.value = "";
      }
      renderKalkulatorPorsi();
    });
  });
  renderKalkulatorPorsi();
}


// ============================================================
// SIMULATOR PERSENTASE ASET - LOGIKA & RENDER
// ============================================================

const AP_COLORS = ["#2563eb", "#0ea5e9", "#16a34a", "#f59e0b", "#dc2626", "#7c3aed", "#db2777", "#0f766e", "#ca8a04", "#4338ca"];
let apRowCounter = 0;

function apCreateRow(name = "", value = "") {
  apRowCounter += 1;
  const rowId = `ap-row-${apRowCounter}`;
  const row = document.createElement("div");
  row.className = isInvestmentsOnlyLayout ? "ap-row asetpersen-row" : "asetpersen-row";
  row.dataset.rowId = rowId;
  row.innerHTML = isInvestmentsOnlyLayout
    ? `
      <input class="input ap-row-name" type="text" placeholder="Nama aset" value="${escapeHtml(name)}" />
      <input class="input num ap-row-value" type="text" inputmode="numeric" placeholder="Nominal (Rp)" value="${escapeHtml(value)}" />
      <button class="btn btn-destructive-ghost btn-icon ap-row-remove" type="button" aria-label="Hapus baris">&times;</button>
    `
    : `
      <input class="kalc-input ap-row-name" type="text" placeholder="Nama bagian (opsional)" value="${escapeHtml(name)}" />
      <input class="kalc-input ap-row-value" type="text" inputmode="numeric" placeholder="Nominal (Rp)" value="${escapeHtml(value)}" />
      <button class="ap-row-remove" type="button" aria-label="Hapus baris">&times;</button>
    `;
  return row;
}

function apAttachRowEvents(row) {
  const valueInput = row.querySelector(".ap-row-value");
  const removeBtn = row.querySelector(".ap-row-remove");
  valueInput.addEventListener("input", () => {
    const raw = parseRibuanInput(valueInput.value);
    const pos = valueInput.selectionStart;
    const oldLen = valueInput.value.length;
    if (raw > 0) {
      valueInput.value = formatRibuan(raw);
      const newLen = valueInput.value.length;
      valueInput.setSelectionRange(pos + (newLen - oldLen), pos + (newLen - oldLen));
    } else {
      valueInput.value = "";
    }
  });
  removeBtn.addEventListener("click", () => {
    const rowsWrap = document.querySelector("#apRows");
    if (rowsWrap && rowsWrap.children.length > 1) {
      row.remove();
    } else {
      row.querySelector(".ap-row-name").value = "";
      row.querySelector(".ap-row-value").value = "";
    }
    if (isInvestmentsOnlyLayout) renderAsetPersenSimulator();
  });
}

function apAddRow(name = "", value = "") {
  const rowsWrap = document.querySelector("#apRows");
  if (!rowsWrap) return;
  const row = apCreateRow(name, value);
  rowsWrap.append(row);
  apAttachRowEvents(row);
}

function initAsetPersenSimulator() {
  const totalInput = document.querySelector("#apTotalAset");
  const addBtn = document.querySelector("#apAddRowBtn") || document.querySelector("#apAddRow");
  const hitungBtn = document.querySelector("#apCalcBtn") || document.querySelector("#apHitung");
  if (!totalInput || !addBtn || !hitungBtn) return;

  totalInput.addEventListener("input", () => {
    const raw = parseRibuanInput(totalInput.value);
    const pos = totalInput.selectionStart;
    const oldLen = totalInput.value.length;
    if (raw > 0) {
      totalInput.value = formatRibuan(raw);
      const newLen = totalInput.value.length;
      totalInput.setSelectionRange(pos + (newLen - oldLen), pos + (newLen - oldLen));
    } else {
      totalInput.value = "";
    }
  });

  addBtn.addEventListener("click", () => apAddRow());
  hitungBtn.addEventListener("click", () => {
    const pct = renderAsetPersenSimulator();
    if (isInvestmentsOnlyLayout && pct !== null) {
      showToast(`Komposisi persentase diperbarui (total ${pct.toFixed(1).replace(".", ",")}%).`, "info");
    }
  });

  // Mulai dengan 2 baris kosong tanpa data contoh dummy
  apAddRow();
  apAddRow();
  if (isInvestmentsOnlyLayout) renderAsetPersenSimulator();
}

function apFmtCurrency(val) {
  return val.toLocaleString("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
}

function renderAsetPersenSimulator() {
  const output = document.querySelector("#apOutput");
  const totalInput = document.querySelector("#apTotalAset");
  if (!output || !totalInput) return null;

  const totalAset = parseRibuanInput(totalInput.value);
  const rows = [...document.querySelectorAll("#apRows .asetpersen-row")]
    .map((row) => ({
      name: row.querySelector(".ap-row-name").value.trim(),
      value: parseRibuanInput(row.querySelector(".ap-row-value").value),
    }))
    .filter((item) => item.value > 0);

  if (totalAset <= 0 || rows.length === 0) {
    output.innerHTML = isInvestmentsOnlyLayout
      ? `<div class="empty-box">Isi Total Aset dan minimal satu bagian aset.</div>`
      : '<p class="kalc-empty">Masukkan Total Aset dan minimal satu nilai bagian, lalu klik "Hitung Persentase".</p>';
    return null;
  }

  const withPct = rows.map((item, index) => ({
    ...item,
    displayName: item.name || `Bagian ${index + 1}`,
    color: AP_COLORS[index % AP_COLORS.length],
    pct: (item.value / totalAset) * 100,
  }));

  const sumValue = withPct.reduce((sum, item) => sum + item.value, 0);
  const sumPct = withPct.reduce((sum, item) => sum + item.pct, 0);
  const epsilon = 0.005; // toleransi pembulatan
  const selisihPct = sumPct - 100;
  const isPas = Math.abs(selisihPct) <= epsilon;

  let cursor = 0;
  const gradientStops = withPct.map((item) => {
    const start = cursor;
    const end = cursor + Math.max(0, Math.min(item.pct, 100 - start));
    cursor = end;
    return `${item.color} ${start}% ${end}%`;
  });
  if (cursor < 100) {
    gradientStops.push(`${isInvestmentsOnlyLayout ? "var(--border)" : "#e2e8f0"} ${cursor}% 100%`);
  }
  const pieStyle = `background: conic-gradient(${gradientStops.join(", ")});`;

  const legendHtml = withPct
    .map(
      (item) => `
      <div class="ap-legend-item">
        <span class="ap-swatch" style="background:${item.color}"></span>
        <span class="ap-legend-name">${escapeHtml(item.displayName)}</span>
      </div>`
    )
    .join("");

  if (isInvestmentsOnlyLayout) {
    const statusBadge = isPas
      ? `<span class="badge badge-emerald">Pas 100% dari Total Aset</span>`
      : selisihPct < 0
      ? `<span class="badge badge-amber">Kurang ${Math.abs(selisihPct).toFixed(2).replace(".", ",")}% (${apFmtCurrency(Math.max(0, totalAset - sumValue))})</span>`
      : `<span class="badge badge-destructive">Lebih ${selisihPct.toFixed(2).replace(".", ",")}% (${apFmtCurrency(sumValue - totalAset)})</span>`;

    const tableRowsHtml = withPct
      .map(
        (item) => `
        <tr>
          <td><span class="ap-swatch" style="background:${item.color}"></span>${escapeHtml(item.displayName)}</td>
          <td class="right num">${apFmtCurrency(item.value)}</td>
          <td class="right num">${item.pct.toFixed(2).replace(".", ",")}%</td>
        </tr>`
      )
      .join("");

    output.innerHTML = `
      <div class="ap-result-grid">
        <div class="ap-pie-wrap">
          <div class="ap-pie" style="${pieStyle}"></div>
          <div class="ap-legend">${legendHtml}</div>
        </div>
        <div class="field-group">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <strong style="font-size:0.86rem;">Rincian Proporsi</strong>
            ${statusBadge}
          </div>
          <div class="table-wrap" style="background:var(--card);">
            <table>
              <thead><tr><th>Bagian</th><th class="right">Nominal</th><th class="right">Porsi</th></tr></thead>
              <tbody>
                ${tableRowsHtml}
                <tr>
                  <td><strong>Total Bagian</strong></td>
                  <td class="right num"><strong>${apFmtCurrency(sumValue)}</strong></td>
                  <td class="right num"><strong>${sumPct.toFixed(2).replace(".", ",")}%</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    return sumPct;
  }

  let statusHtml;
  if (isPas) {
    statusHtml = `<div class="ap-status ap-status-ok">✓ Total sudah pas 100% dari Total Aset</div>`;
  } else if (selisihPct < 0) {
    statusHtml = `<div class="ap-status ap-status-warn">Belum pas — kurang <strong>${Math.abs(selisihPct).toFixed(2).replace(".", ",")}%</strong> (sisa belum dialokasikan: ${apFmtCurrency(Math.max(0, totalAset - sumValue))})</div>`;
  } else {
    statusHtml = `<div class="ap-status ap-status-warn">Belum pas — kelebihan <strong>${selisihPct.toFixed(2).replace(".", ",")}%</strong> (melebihi Total Aset sebesar ${apFmtCurrency(sumValue - totalAset)})</div>`;
  }

  const tableRowsHtml = withPct
    .map(
      (item) => `
      <tr>
        <td><span class="ap-swatch" style="background:${item.color}"></span>${escapeHtml(item.displayName)}</td>
        <td class="ap-num">${apFmtCurrency(item.value)}</td>
        <td class="ap-num">${item.pct.toFixed(2).replace(".", ",")}%</td>
      </tr>`
    )
    .join("");

  output.innerHTML = `
    <div class="ap-result-grid">
      <div class="ap-pie-wrap">
        <div class="ap-pie" style="${pieStyle}"></div>
        <div class="ap-legend">${legendHtml}</div>
      </div>
      <div class="ap-table-wrap">
        <table class="ap-table">
          <thead>
            <tr>
              <th>Bagian</th>
              <th class="ap-num">Nominal</th>
              <th class="ap-num">Persentase</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
            <tr class="ap-table-total">
              <td>Total Bagian</td>
              <td class="ap-num">${apFmtCurrency(sumValue)}</td>
              <td class="ap-num">${sumPct.toFixed(2).replace(".", ",")}%</td>
            </tr>
          </tbody>
        </table>
        <p class="ap-total-aset-line">Total Aset: <strong>${apFmtCurrency(totalAset)}</strong></p>
        ${statusHtml}
      </div>
    </div>
  `;
  return sumPct;
}

// ============================================================
// SIMULATOR AVERAGE DOWN/UP SAHAM - LOGIKA & RENDER
// ============================================================

function avgSimCalcScenario(lotLama, avgLama, lotBaru, hargaBaru) {
  const totalLot = lotLama + lotBaru;
  const modalTambahan = lotBaru * 100 * hargaBaru;
  const avgBaru = (lotLama * avgLama + lotBaru * hargaBaru) / totalLot;
  const pctChange = avgLama > 0 ? ((avgBaru - avgLama) / avgLama) * 100 : 0;
  return { totalLot, modalTambahan, avgBaru, pctChange };
}

function avgSimRiskOpinion(pctChange, hargaBaru, avgLama) {
  const pctAbs = Math.abs(pctChange);
  if (pctChange <= 0) {
    return {
      level: "aman",
      label: "AVERAGE DOWN",
      text: `Average berhasil turun ${pctAbs.toFixed(2).replace(".", ",")}% dari avg lama — posisi makin sehat, harga beli baru (${formatMoney(hargaBaru)}) berada di bawah average lama (${formatMoney(avgLama)}).`,
    };
  }
  if (pctAbs <= 5) {
    return {
      level: "aman",
      label: "AVERAGE UP",
      text: `Average naik tipis (${pctAbs.toFixed(2).replace(".", ",")}%), masih dalam batas wajar dan relatif dekat dengan average lama.`,
    };
  }
  if (pctAbs <= 15) {
    return {
      level: "warn",
      label: "AVERAGE UP",
      text: `Average naik cukup signifikan (${pctAbs.toFixed(2).replace(".", ",")}%). Pertimbangkan apakah harga beli baru (${formatMoney(hargaBaru)}) masih berada di area support/resistance yang wajar sebelum menambah posisi.`,
    };
  }
  return {
    level: "danger",
    label: "AVERAGE UP",
    text: `Average naik cukup tinggi (${pctAbs.toFixed(2).replace(".", ",")}%), berisiko merusak keunggulan average bawah yang sudah Anda bangun. Pertimbangkan matang-matang sebelum eksekusi.`,
  };
}

function avgSimRenderResult(avgLama, lotLama, hargaBaru, lotBaru) {
  const modalAwal = lotLama * 100 * avgLama;
  const hasil = avgSimCalcScenario(lotLama, avgLama, lotBaru, hargaBaru);
  const risk = avgSimRiskOpinion(hasil.pctChange, hargaBaru, avgLama);

  if (isInvestmentsOnlyLayout) {
    const isDown = hasil.pctChange <= 0;
    const badgeCls = risk.level === "aman" && isDown
      ? "badge-emerald"
      : risk.level === "aman"
      ? "badge-blue"
      : risk.level === "warn"
      ? "badge-amber"
      : "badge-destructive";
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong style="font-size:0.86rem;">Hasil Weighted Average</strong>
        <span class="badge ${badgeCls}">${risk.label}</span>
      </div>
      <div class="mini-stat-grid">
        <div class="mini-stat" style="background:var(--card);"><span>Average Baru</span><strong class="num">${formatMoney(hasil.avgBaru)}</strong></div>
        <div class="mini-stat" style="background:var(--card);"><span>Perubahan Avg</span><strong class="num" style="color:${isDown ? "var(--emerald)" : "var(--amber)"}">${hasil.pctChange >= 0 ? "+" : ""}${hasil.pctChange.toFixed(2).replace(".", ",")}%</strong></div>
        <div class="mini-stat" style="background:var(--card);"><span>Total Lot Baru</span><strong class="num">${hasil.totalLot.toLocaleString("id-ID")} lot</strong></div>
        <div class="mini-stat" style="background:var(--card);"><span>Modal Tambahan</span><strong class="num">${formatMoney(hasil.modalTambahan)}</strong></div>
      </div>
      <small style="font-size:0.76rem;color:var(--muted-foreground);">${risk.text}</small>
    `;
  }

  return `
    <div class="avgsim-card">
      <div class="avgsim-card-head">
        <strong>Hasil Simulasi</strong>
        <span class="avgsim-badge avgsim-badge-${risk.level}">${risk.label}</span>
      </div>
      <div class="avgsim-scenario avgsim-scenario-base">
        <h5>1. Rekap Posisi Awal</h5>
        <div class="avgsim-metric-grid">
          <div><span>Avg Sekarang</span><strong>${formatMoney(avgLama)}</strong></div>
          <div><span>Total Lot Sekarang</span><strong>${lotLama.toLocaleString("id-ID")} Lot</strong></div>
          <div><span>Total Modal Saat Ini</span><strong>${formatMoney(modalAwal)}</strong></div>
        </div>
      </div>
      <div class="avgsim-scenario ${hasil.pctChange <= 0 ? "avgsim-scenario-down" : "avgsim-scenario-up"}">
        <h5>2. Hasil Perhitungan Average Baru</h5>
        <div class="avgsim-metric-grid">
          <div><span>Total Lot Baru</span><strong>${hasil.totalLot.toLocaleString("id-ID")} Lot</strong></div>
          <div><span>Modal Tambahan</span><strong>${formatMoney(hasil.modalTambahan)}</strong></div>
          <div><span>Avg Baru</span><strong>${formatMoney(hasil.avgBaru)}</strong></div>
          <div><span>Perubahan dari Avg Lama</span><strong class="${hasil.pctChange <= 0 ? "avgsim-pct-down" : "avgsim-pct-up"}">${hasil.pctChange >= 0 ? "+" : ""}${hasil.pctChange.toFixed(2).replace(".", ",")}%</strong></div>
        </div>
      </div>
      <div class="avgsim-scenario avgsim-scenario-risk">
        <h5>3. Analisis Keamanan Risiko</h5>
        <div class="avgsim-risk avgsim-risk-${risk.level}">${risk.text}</div>
        <p class="avgsim-disclaimer">Catatan: kalkulasi murni matematis berdasarkan rumus Weighted Average, bukan rekomendasi atau nasihat investasi.</p>
      </div>
    </div>
  `;
}

function avgSimBindRibuanInput(input) {
  input.addEventListener("input", () => {
    const raw = parseRibuanInput(input.value);
    const pos = input.selectionStart;
    const oldLen = input.value.length;
    if (raw > 0) {
      input.value = formatRibuan(raw);
      const newLen = input.value.length;
      input.setSelectionRange(pos + (newLen - oldLen), pos + (newLen - oldLen));
    } else {
      input.value = "";
    }
  });
}

function initAvgDownUpSimulator() {
  const btn = document.querySelector("#avgCalcBtn") || document.querySelector("#avgSimHitung");
  const avgNowInput = document.querySelector("#avgNow") || document.querySelector("#avgSimAvgNow");
  const lotNowInput = document.querySelector("#lotNow") || document.querySelector("#avgSimLotNow");
  const hargaBaruInput = document.querySelector("#hargaBaru") || document.querySelector("#avgSimHargaBaru");
  const lotBaruInput = document.querySelector("#lotBaru") || document.querySelector("#avgSimLotBaru");
  if (!btn || !avgNowInput || !lotNowInput || !hargaBaruInput || !lotBaruInput) return;

  [avgNowInput, lotNowInput, hargaBaruInput, lotBaruInput].forEach(avgSimBindRibuanInput);

  function computeAndRenderAvg({ notify = false } = {}) {
    const output = document.querySelector("#avgOutput") || document.querySelector("#avgSimOutput");
    const errorEl = document.querySelector("#avgError") || document.querySelector("#avgSimError");
    if (!output || !errorEl) return;

    errorEl.classList.add("hidden");
    errorEl.textContent = "";

    const avgLama = parseRibuanInput(avgNowInput.value);
    const lotLama = parseRibuanInput(lotNowInput.value);
    const hargaBaru = parseRibuanInput(hargaBaruInput.value);
    const lotBaru = parseRibuanInput(lotBaruInput.value);

    if (avgLama <= 0 || lotLama <= 0 || hargaBaru <= 0 || lotBaru <= 0) {
      errorEl.textContent = "Isi semua kolom dengan angka lebih dari 0 terlebih dahulu.";
      errorEl.classList.remove("hidden");
      output.innerHTML = "";
      return;
    }

    output.innerHTML = avgSimRenderResult(avgLama, lotLama, hargaBaru, lotBaru);
    if (notify && isInvestmentsOnlyLayout) {
      const hasil = avgSimCalcScenario(lotLama, avgLama, lotBaru, hargaBaru);
      showToast(`Average baru dihitung: ${formatMoney(hasil.avgBaru)} (${hasil.pctChange <= 0 ? "Average Down" : "Average Up"})`, "info");
    }
  }

  btn.addEventListener("click", () => computeAndRenderAvg({ notify: true }));
  if (isInvestmentsOnlyLayout) {
    const hasPrefilledValues = [avgNowInput, lotNowInput, hargaBaruInput, lotBaruInput].every(
      (input) => parseRibuanInput(input.value) > 0,
    );
    if (hasPrefilledValues) {
      computeAndRenderAvg({ notify: false });
    } else {
      const output = document.querySelector("#avgOutput") || document.querySelector("#avgSimOutput");
      if (output) {
        output.innerHTML = `<div class="empty-box">Masukkan posisi awal dan rencana beli baru, lalu klik "Hitung Average Baru".</div>`;
      }
    }
  }
}


function setupInvestmentTabs() {
  if (isInvestmentsOnlyLayout) {
    document.querySelectorAll(".tab-trigger[data-tab]").forEach((button) => {
      button.addEventListener("click", () => switchInvestmentTab(button.dataset.tab));
    });
    document.querySelectorAll("[data-tab-nav]").forEach((button) => {
      button.addEventListener("click", () => switchInvestmentTab(button.dataset.tabNav));
    });
    initKalkulatorPorsi();
    initAsetPersenSimulator();
    initAvgDownUpSimulator();
    return;
  }
  const stack = document.querySelector(".investment-stack");
  if (!stack || stack.dataset.investmentTabsReady === "true") return;
  stack.dataset.investmentTabsReady = "true";

  const simulatorPanel = document.createElement("div");
  const actualPanel = document.createElement("div");
  const analysisPanel = document.createElement("div");
  simulatorPanel.id = "investmentTabSimulator";
  actualPanel.id = "investmentTabActual";
  analysisPanel.id = "investmentTabAnalysis";
  simulatorPanel.className = "investment-tab-panel active";
  actualPanel.className = "investment-tab-panel";
  analysisPanel.className = "investment-tab-panel";
  simulatorPanel.dataset.investmentTabPanel = "simulator";
  actualPanel.dataset.investmentTabPanel = "actual";
  analysisPanel.dataset.investmentTabPanel = "analysis";

  const tabs = document.createElement("nav");
  tabs.className = "investment-subtabs";
  tabs.setAttribute("aria-label", "Sub-tab investasi");
  tabs.innerHTML = `
    <button class="active" data-investment-tab-button="simulator" type="button" aria-controls="investmentTabSimulator" aria-selected="true">
      <span class="subtab-kicker">Program 1</span>
      <strong>Proyeksi 180 Bulan</strong>
    </button>
    <button data-investment-tab-button="actual" type="button" aria-controls="investmentTabActual" aria-selected="false">
      <span class="subtab-kicker">Program 2</span>
      <strong>Catatan Aktual</strong>
    </button>
    <button data-investment-tab-button="analysis" type="button" aria-controls="investmentTabAnalysis" aria-selected="false">
      <span class="subtab-kicker">Tools</span>
      <strong>Analisis Portofolio</strong>
    </button>
  `;

  const actualSyncBanner = document.createElement("section");
  actualSyncBanner.className = "program-sync-banner";
  actualSyncBanner.id = "programActualSyncBanner";
  actualSyncBanner.setAttribute("aria-live", "polite");
  actualSyncBanner.innerHTML = `
    <div>
      <strong id="programActualSyncTitle">Sinkron Program 2 aktif</strong>
      <span id="programActualSyncText">Data aktual Program 2 akan dipakai saat periodenya cocok.</span>
    </div>
    <small id="programActualSyncMeta">Bulan kosong berikutnya memakai konfigurasi simulator.</small>
  `;

  const actualMonthSummary = document.createElement("section");
  actualMonthSummary.className = "actual-month-summary";
  actualMonthSummary.id = "investmentActualMonthSummary";
  actualMonthSummary.setAttribute("aria-live", "polite");
  actualMonthSummary.innerHTML = `
    <div class="actual-month-head">
      <div>
        <span>Aktual bulan ini</span>
        <strong id="investmentActualMonthTitle">Aktual bulan ini</strong>
        <small id="investmentActualMonthMeta">Belum ada catatan aktual untuk bulan ini.</small>
      </div>
      <article>
        <span>Dipakai oleh Program 1</span>
        <strong id="investmentActualUsed">Belum ada data aktual</strong>
      </article>
    </div>
    <div class="actual-month-grid">
      <article>
        <span>BMRI</span>
        <strong id="investmentActualBmri">0 lot - Rp0</strong>
      </article>
      <article>
        <span>BBRI</span>
        <strong id="investmentActualBbri">0 lot - Rp0</strong>
      </article>
      <article>
        <span>RDPU</span>
        <strong id="investmentActualRdpu">Rp0</strong>
      </article>
      <article>
        <span>Total Aktual</span>
        <strong id="investmentActualTotal">Rp0</strong>
      </article>
    </div>
  `;

  const saveFeedback = document.createElement("p");
  saveFeedback.className = "investment-save-feedback hidden";
  saveFeedback.id = "investmentSaveFeedback";
  saveFeedback.setAttribute("aria-live", "polite");

  const simulatorGrid = stack.querySelector(".investment-simulator-grid");
  const historySurface = el.simHistoryTable?.closest(".surface");
  const dividendSurface = el.simDividendPurchaseTableWrap?.closest(".surface");
  const divider = stack.querySelector(".investment-section-divider");
  const strategySurface = document.querySelector(".monthly-strategy-calculator")?.closest(".surface");
  const recordsSurface = document.querySelector(".investment-records-surface");
  stack.prepend(tabs);
  stack.append(simulatorPanel, actualPanel, analysisPanel);
  simulatorPanel.append(actualSyncBanner);
  [simulatorGrid, historySurface, dividendSurface].filter(Boolean).forEach((node) => simulatorPanel.append(node));
  divider?.remove();
  if (recordsSurface) {
    const recordsHead = recordsSurface.firstElementChild;
    recordsHead?.after(actualMonthSummary, saveFeedback);
    actualPanel.append(recordsSurface);
  }
  if (strategySurface) {
    analysisPanel.append(strategySurface);
  }

  // Analisis portofolio aktual dari ledger dan harga pasar manual
  const holdingsSurface = document.createElement("section");
  holdingsSurface.className = "surface";
  holdingsSurface.innerHTML = `
    <div class="section-head compact">
      <h3>Posisi Portofolio Aktual</h3>
      <p>Modal dihitung dari ledger. Isi harga pasar terakhir per lembar saham; harga dan hasil analisis tersimpan bersama konfigurasi investasi.</p>
    </div>
    <div class="table-scroll">
      <table>
        <thead><tr><th>Aset</th><th>Unit / Lot</th><th>Modal</th><th>Harga pasar / unit</th><th>Nilai pasar</th><th>Untung / rugi</th><th>Bobot</th></tr></thead>
        <tbody id="portfolioAnalysisTable"></tbody>
      </table>
    </div>
    <div class="investment-mini-grid" id="portfolioAnalysisSummary"></div>
    <p class="simulator-note" id="portfolioAnalysisMeta">Nilai pasar saham menggunakan harga manual, tidak termasuk biaya transaksi/pajak. ETF dinilai sebesar setoran tercatat sampai ada nilai aktual.</p>
  `;
  analysisPanel.append(holdingsSurface);
  el.portfolioAnalysisTable = holdingsSurface.querySelector("#portfolioAnalysisTable");
  el.portfolioAnalysisSummary = holdingsSurface.querySelector("#portfolioAnalysisSummary");
  renderPortfolioAnalysis();
  holdingsSurface.addEventListener("input", (event) => {
    const input = event.target.closest("[data-market-price]");
    if (!input) return;
    window.clearTimeout(input._analysisTimer);
    input._analysisTimer = window.setTimeout(() => savePortfolioMarketPrice(input.dataset.marketPrice, input.value), 600);
  });
  holdingsSurface.addEventListener("blur", (event) => {
    const input = event.target.closest("[data-market-price]");
    if (input) savePortfolioMarketPrice(input.dataset.marketPrice, input.value);
  }, true);

  // Rebalancing Calculator
  const rebalancingSurface = document.createElement("section");
  rebalancingSurface.className = "surface";
  rebalancingSurface.innerHTML = `
    <div class="section-head compact">
      <h3>Kalkulator komposisi</h3>
      <p>Masukkan nilai saham dan ETF untuk melihat total portofolio dan porsi masing-masing.</p>
    </div>
    <div class="kalc-layout">
      <div class="kalc-inputs">
        <label>
          Nilai Saham (Rp)
          <input class="kalc-input" id="kalcSaham" type="text" inputmode="numeric" placeholder="Contoh: 40.000.000" />
        </label>
        <label>
          Nilai ETF (Rp)
          <input class="kalc-input" id="kalcEtf" type="text" inputmode="numeric" placeholder="Contoh: 60.000.000" />
        </label>
      </div>
      <div class="kalc-output" id="kalcOutput">
        <p class="kalc-empty">Masukkan nilai untuk melihat hasil.</p>
      </div>
    </div>
  `;
  analysisPanel.append(rebalancingSurface);
  initKalkulatorPorsi();

  // Simulator Persentase Aset
  const asetPersenSurface = document.createElement("section");
  asetPersenSurface.className = "surface";
  asetPersenSurface.innerHTML = `
    <div class="section-head compact">
      <h3>Simulator persentase aset</h3>
      <p>Bandingkan rincian nilai terhadap total aset, lengkap dengan status kecocokan 100%.</p>
    </div>
    <div class="asetpersen-layout">
      <div class="asetpersen-inputs">
        <label>
          Total Aset (Rp)
          <input class="kalc-input" id="apTotalAset" type="text" inputmode="numeric" placeholder="Contoh: 100.000.000" />
        </label>
        <div class="asetpersen-rows" id="apRows"></div>
        <div class="asetpersen-row-actions">
          <button class="ghost-button" id="apAddRow" type="button">+ Tambah Nilai</button>
        </div>
        <button class="primary-button asetpersen-calc-btn" id="apHitung" type="button">Hitung Persentase</button>
      </div>
      <div class="asetpersen-output" id="apOutput">
        <p class="kalc-empty">Masukkan Total Aset dan minimal satu nilai bagian, lalu klik "Hitung Persentase".</p>
      </div>
    </div>
  `;
  analysisPanel.append(asetPersenSurface);
  initAsetPersenSimulator();

  // Simulator Average Down/Up Saham (Weighted Average)
  const avgSimSurface = document.createElement("section");
  avgSimSurface.className = "surface";
  avgSimSurface.innerHTML = `
    <div class="section-head compact">
      <h3>Average down / up</h3>
      <p>Hitung avg baru (weighted average) dari posisi sekarang dan rencana pembelian.</p>
    </div>
    <div class="avgsim-layout">
      <div class="avgsim-inputs">
        <div class="avgsim-field-group">
          <span class="avgsim-field-label">1. Posisi Sekarang</span>
          <label>
            Avg Sekarang (Rp)
            <input class="kalc-input" id="avgSimAvgNow" type="text" inputmode="numeric" placeholder="Contoh: 2.697" />
          </label>
          <label>
            1.1. Total Lot Sekarang
            <input class="kalc-input" id="avgSimLotNow" type="text" inputmode="numeric" placeholder="Contoh: 10" />
          </label>
        </div>
        <div class="avgsim-field-group">
          <span class="avgsim-field-label">2. Rencana Pembelian Baru</span>
          <label>
            Harga Lot yang Ingin Dibeli Sekarang (Rp)
            <input class="kalc-input" id="avgSimHargaBaru" type="text" inputmode="numeric" placeholder="Contoh: 2.500" />
          </label>
          <label>
            2.1. Total Lot yang Ingin Dibeli Sekarang
            <input class="kalc-input" id="avgSimLotBaru" type="text" inputmode="numeric" placeholder="Contoh: 5" />
          </label>
        </div>
        <button class="primary-button asetpersen-calc-btn" id="avgSimHitung" type="button">Hitung Average Baru</button>
        <p class="avgsim-error hidden" id="avgSimError"></p>
      </div>
      <div class="avgsim-output" id="avgSimOutput">
        <p class="kalc-empty">Isi keempat kolom di atas, lalu klik "Hitung Average Baru".</p>
      </div>
    </div>
  `;
  analysisPanel.append(avgSimSurface);
  initAvgDownUpSimulator();

  el.programActualSyncBanner = document.querySelector("#programActualSyncBanner");
  el.programActualSyncTitle = document.querySelector("#programActualSyncTitle");
  el.programActualSyncText = document.querySelector("#programActualSyncText");
  el.programActualSyncMeta = document.querySelector("#programActualSyncMeta");
  el.investmentActualMonthTitle = document.querySelector("#investmentActualMonthTitle");
  el.investmentActualMonthMeta = document.querySelector("#investmentActualMonthMeta");
  el.investmentActualBmri = document.querySelector("#investmentActualBmri");
  el.investmentActualBbri = document.querySelector("#investmentActualBbri");
  el.investmentActualEtf = document.querySelector("#investmentActualRdpu");
  el.investmentActualTotal = document.querySelector("#investmentActualTotal");
  el.investmentActualUsed = document.querySelector("#investmentActualUsed");
  el.investmentSaveFeedback = document.querySelector("#investmentSaveFeedback");

  tabs.addEventListener("click", (event) => {
    const button = event.target.closest("[data-investment-tab-button]");
    if (!button) return;
    switchInvestmentTab(button.dataset.investmentTabButton);
  });

}

function switchInvestmentTab(tab) {
  activeInvestmentTab = ["simulator", "actual", "analysis"].includes(tab) ? tab : "simulator";
  if (isInvestmentsOnlyLayout) {
    const subtitles = {
      simulator: "Proyeksi compounding saham, ETF, & BTC",
      actual: "Catatan pembelian aktual saham, ETF, & BTC",
      analysis: "Kalkulator komposisi, average down/up, & persentase aset",
    };
    const subtitleEl = document.querySelector("#topbarSubtitle");
    if (subtitleEl) subtitleEl.textContent = subtitles[activeInvestmentTab] || subtitles.simulator;
    document.querySelectorAll(".tab-trigger[data-tab]").forEach((button) => {
      const active = button.dataset.tab === activeInvestmentTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll("[data-tab-nav]").forEach((button) => {
      button.classList.toggle("active", button.dataset.tabNav === activeInvestmentTab);
    });
    const panelMap = {
      simulator: document.querySelector("#panelSimulator"),
      actual: document.querySelector("#panelActual"),
      analysis: document.querySelector("#panelAnalysis"),
    };
    Object.entries(panelMap).forEach(([key, panel]) => {
      if (panel) panel.classList.toggle("active", key === activeInvestmentTab);
    });
  } else {
    document.querySelectorAll("[data-investment-tab-button]").forEach((button) => {
      const active = button.dataset.investmentTabButton === activeInvestmentTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll("[data-investment-tab-panel]").forEach((panel) => {
      panel.classList.toggle("active", panel.dataset.investmentTabPanel === activeInvestmentTab);
    });
  }

  if (activeInvestmentTab === "simulator" && investmentGrowthChart) {
    investmentGrowthChart.resize();
    investmentGrowthChart.update();
  }
  if (activeInvestmentTab === "actual") {
    if (investmentStockChart) {
      investmentStockChart.resize();
      investmentStockChart.update();
    }
    updateInvestmentInfo();
    updateInvestmentStockChart();
  }
}

function filteredInvestmentInfoStocks() {
  const ticker = el.investmentInfoTickerFilter.value || "all";
  const year = el.investmentInfoYearFilter.value || "all";
  return state.investments.stockPurchases
    .filter((purchase) => ticker === "all" || purchase.ticker === ticker)
    .filter((purchase) => year === "all" || purchase.year === Number(year));
}

function filteredInvestmentInfoEtf() {
  const year = el.investmentInfoYearFilter.value || "all";
  return state.investments.rdpuPurchases.filter((purchase) => year === "all" || purchase.year === Number(year));
}

function findInvestmentByMetric(purchases, metric, direction) {
  if (!purchases.length) return null;
  return purchases.reduce((selected, purchase) => {
    if (direction === "min") return purchase[metric] < selected[metric] ? purchase : selected;
    return purchase[metric] > selected[metric] ? purchase : selected;
  }, purchases[0]);
}

function findInvestmentByValue(purchases, direction) {
  if (!purchases.length) return null;
  return purchases.reduce((selected, purchase) => {
    const selectedValue = investmentValue(selected);
    const purchaseValue = investmentValue(purchase);
    if (direction === "min") return purchaseValue < selectedValue ? purchase : selected;
    return purchaseValue > selectedValue ? purchase : selected;
  }, purchases[0]);
}

function formatInvestmentPurchaseMeta(purchase) {
  return purchase
    ? `${purchase.ticker} - ${formatInvestmentDate(purchase)} - ${formatMoney(purchase.lotPrice)} / lot x ${purchase.lots.toLocaleString("id-ID")} lot`
    : "-";
}

function updateInvestmentInfo() {
  const stockRows = filteredInvestmentInfoStocks();
  const etfRows = filteredInvestmentInfoEtf();
  const minPrice = findInvestmentByValue(stockRows, "min");
  const maxPrice = findInvestmentByValue(stockRows, "max");
  const minLots = findInvestmentByMetric(stockRows, "lots", "min");
  const maxLots = findInvestmentByMetric(stockRows, "lots", "max");
  const minEtf = findInvestmentByMetric(etfRows, "amount", "min");
  const maxEtf = findInvestmentByMetric(etfRows, "amount", "max");

  el.investmentMinPrice.textContent = minPrice ? formatMoney(investmentValue(minPrice)) : "-";
  el.investmentMinPriceMeta.textContent = formatInvestmentPurchaseMeta(minPrice);
  el.investmentMaxPrice.textContent = maxPrice ? formatMoney(investmentValue(maxPrice)) : "-";
  el.investmentMaxPriceMeta.textContent = formatInvestmentPurchaseMeta(maxPrice);
  el.investmentMinLots.textContent = minLots ? `${minLots.lots.toLocaleString("id-ID")} lot` : "-";
  el.investmentMinLotsMeta.textContent = minLots
    ? `${minLots.ticker} - ${formatInvestmentDate(minLots)} - ${formatMoney(investmentValue(minLots))} total`
    : "-";
  el.investmentMaxLots.textContent = maxLots ? `${maxLots.lots.toLocaleString("id-ID")} lot` : "-";
  el.investmentMaxLotsMeta.textContent = maxLots
    ? `${maxLots.ticker} - ${formatInvestmentDate(maxLots)} - ${formatMoney(investmentValue(maxLots))} total`
    : "-";
  el.investmentMinEtf.textContent = minEtf ? formatMoney(minEtf.amount) : "-";
  el.investmentMinEtfMeta.textContent = minEtf ? formatInvestmentDate(minEtf) : "-";
  el.investmentMaxEtf.textContent = maxEtf ? formatMoney(maxEtf.amount) : "-";
  el.investmentMaxEtfMeta.textContent = maxEtf ? formatInvestmentDate(maxEtf) : "-";
}

function filteredInvestmentChartStocks() {
  const ticker = el.investmentStockChartTickerFilter.value || "all";
  const year = el.investmentStockChartYearFilter.value || "all";
  return state.investments.stockPurchases
    .filter((purchase) => ticker === "all" || purchase.ticker === ticker)
    .filter((purchase) => year === "all" || purchase.year === Number(year))
    .sort((a, b) => investmentTimestamp(a) - investmentTimestamp(b));
}

function updateInvestmentStockChart() {
  const purchases = filteredInvestmentChartStocks();
  investmentStockChartPurchases = purchases;
  if (el.investmentStockChartEmpty) {
    el.investmentStockChartEmpty.classList.toggle("hidden", purchases.length > 0);
  }

  if (!investmentStockChart) return;
  investmentStockChart.data.labels = purchases.map((purchase) => `${purchase.ticker} - ${formatInvestmentDate(purchase)}`);
  investmentStockChart.data.datasets[0].data = purchases.map((purchase) => purchase.lotPrice);
  investmentStockChart.data.datasets[1].data = purchases.map((purchase) => purchase.lots);
  investmentStockChart.update();
}


function renderInvestments() {
  state.investments = normalizeInvestments(state.investments);
  applySimulatorConfigToForm(state.investments.simulatorConfig);
  updateInvestmentSimulator({ persistConfig: false });
  renderInvestmentOptions();
  renderInvestmentTickers();
  renderPortfolioAnalysis();
  renderInvestmentTables();
  renderInvestmentSummary();
  updateInvestmentInfo();
  updateInvestmentStockChart();
  investmentsDirty = false;
}

function markInvestmentsDirty() {
  investmentsDirty = true;
}

function renderInvestmentsIfActive(force = false) {
  if (activeView !== "investments") {
    markInvestmentsDirty();
    return;
  }
  if (!force && !investmentsDirty) return;
  renderInvestments();
}

function switchView(view) {
  activeView = view;
  document.querySelectorAll(".view").forEach((node) => node.classList.remove("active"));
  document.querySelector(`#${view}View`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach((node) => node.classList.toggle("active", node.dataset.view === view));
  el.pageTitle.textContent = {
    dashboard: "Dashboard",
    transactions: "Transaksi",
    categories: "Tab & Jenis",
    investments: "Investasi",
    decision: "Decision Desk",
    tools: "Tools",
  }[view];
  const pageEyebrow = document.querySelector("#pageEyebrow");
  if (pageEyebrow) {
    pageEyebrow.textContent = {
      dashboard: "Ringkasan arus kas",
      transactions: "Ledger transaksi",
      categories: "Klasifikasi akun",
      investments: "Portofolio & proyeksi",
      decision: "Saham lokal vs BTC",
      tools: "Backup & pengaturan",
    }[view];
  }
  if (view === "investments") {
    renderInvestmentsIfActive(true);
  }
  if (view === "decision") {
    window.renderDecisionDesk?.();
    window.refreshDeskMarket?.();
  }
}


function initSidebarToggle() {
  const btn = document.querySelector("#sidebarToggle");
  const shell = document.querySelector(".app-shell");
  if (!btn || !shell) return;

  // Pulihkan state tersimpan
  if (localStorage.getItem("sidebar-collapsed") === "1") {
    shell.classList.add("sidebar-collapsed");
  }

  btn.addEventListener("click", () => {
    const isCollapsed = shell.classList.toggle("sidebar-collapsed");
    localStorage.setItem("sidebar-collapsed", isCollapsed ? "1" : "0");
  });
}

function resetTransactionForm() {
  el.editingTransactionId.value = "";
  el.transactionFormTitle.textContent = "Tambah Transaksi";
  el.transactionForm.reset();
  el.transactionDate.value = new Date().toISOString().slice(0, 10);
  el.transactionType.value = "income";
  renderCategoryOptions();
}

function showSavedTransaction(transaction) {
  el.monthFilter.value = transaction.date.slice(0, 7);
  el.searchInput.value = "";
  el.typeFilter.value = "all";
  el.categoryFilter.value = "all";
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function initEvents() {
  if (!isInvestmentsOnlyLayout) {
    document.querySelectorAll(".nav-item").forEach((button) => {
      button.addEventListener("click", () => switchView(button.dataset.view));
    });

    document.querySelector("#quickAddButton")?.addEventListener("click", () => {
      switchView("transactions");
      el.transactionTitle?.focus();
    });

    document.querySelectorAll(".segment").forEach((button) => {
      button.addEventListener("click", () => {
        activeChartType = button.dataset.chartType;
        document.querySelectorAll(".segment").forEach((node) => node.classList.remove("active"));
        button.classList.add("active");
        renderDashboard();
      });
    });

    el.monthFilter?.addEventListener("change", renderAll);
    el.transactionType?.addEventListener("change", renderCategoryOptions);
    el.searchInput?.addEventListener("input", renderTransactions);
    el.typeFilter?.addEventListener("change", renderTransactions);
    el.categoryFilter?.addEventListener("change", renderTransactions);
    el.allMonthsFilter?.addEventListener("change", renderTransactions);
    el.toggleSelectionButton?.addEventListener("click", () => {
      transactionSelectionMode = !transactionSelectionMode;
      selectedTransactionIds.clear();
      renderTransactions();
    });
    window.addEventListener("resize", () => renderChart(monthTransactions()));
    el.categoryChart?.addEventListener("mousemove", showChartTooltip);
    el.categoryChart?.addEventListener("mouseleave", () => el.chartTooltip?.classList.add("hidden"));

    el.transactionAmount?.addEventListener("input", () => {
      el.transactionAmount.value = formatNumberInput(el.transactionAmount.value);
    });
  } else {
    const toggleAllAccBtn = document.querySelector("#toggleAllAccBtn");
    toggleAllAccBtn?.addEventListener("click", (event) => {
      const accs = [...document.querySelectorAll(".param-acc")];
      const allOpen = accs.every((d) => d.open);
      accs.forEach((d, idx) => { d.open = allOpen ? idx === 0 : true; });
      event.target.textContent = allOpen ? "Buka Semua" : "Ringkas";
    });

    const themeToggleBtn = document.querySelector("#themeToggle");
    themeToggleBtn?.addEventListener("click", () => {
      const html = document.documentElement;
      const next = html.dataset.theme === "dark" ? "light" : "dark";
      html.dataset.theme = next;
      localStorage.setItem("catatan-kas-theme", next);
      const label = document.querySelector("#themeToggleLabel");
      if (label) label.textContent = next === "dark" ? "Light Mode" : "Dark Mode";
      document.querySelector("#themeIconSun")?.classList.toggle("hidden", next !== "dark");
      document.querySelector("#themeIconMoon")?.classList.toggle("hidden", next === "dark");
      updateInvestmentThemeCharts();
      showToast(`Beralih ke ${next === "dark" ? "Dark Mode" : "Light Mode"}.`, "info");
    });

    el.simMonthlyDeposit?.addEventListener("input", () => {
      el.simMonthlyDeposit.value = formatNumberInput(el.simMonthlyDeposit.value);
    });
  }

  el.investmentSimulatorForm.addEventListener("submit", (event) => event.preventDefault());
  el.simStockAllocation.addEventListener("input", () => {
    if (el.simStockAllocationNumber) {
      el.simStockAllocationNumber.value = el.simStockAllocation.value;
    }
    updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout });
  });
  el.simStockAllocationNumber?.addEventListener("input", () => {
    updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout });
  });
  el.simStartMonth.addEventListener("change", () => updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout }));
  el.simPurchaseMode.addEventListener("change", () => {
    updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout });
  });
  el.investmentSimulatorForm.addEventListener("input", (event) => {
    if (event.target !== el.simStockAllocation && event.target !== el.simStockAllocationNumber) {
      updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout });
    }
  });
  el.simEnablePriceChange.addEventListener("change", () => updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout }));
  [el.simBmriPriceChange, el.simBbriPriceChange].forEach((input) => {
    input.addEventListener("blur", () => {
      input.value = String(clampNumber(readNumber(input, 5), -99, 1000));
      updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout });
    });
  });
  [el.simBmriMonthlyLots, el.simBbriMonthlyLots].forEach((input) => {
    input.addEventListener("blur", () => {
      input.value = String(readWholeLots(input, 0));
      updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout });
    });
  });
  document.querySelectorAll("[data-sim-lot-preset], [data-lot-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      const raw = button.dataset.simLotPreset || button.dataset.lotPreset || "";
      const [bmriLots, bbriLots = 0] = raw.split("-").map((value) => Number(value));
      el.simBmriMonthlyLots.value = String(bmriLots);
      el.simBbriMonthlyLots.value = String(bbriLots);
      updateInvestmentSimulator({ withFlash: isInvestmentsOnlyLayout });
      if (isInvestmentsOnlyLayout) showToast(`Preset lot ${bmriLots} BMRI + ${bbriLots} BBRI diterapkan.`, "info");
    });
  });

  el.investmentStockLotPrice.addEventListener("input", () => {
    el.investmentStockLotPrice.value = formatNumberInput(el.investmentStockLotPrice.value);
  });

  el.investmentStockDividend.addEventListener("input", () => {
    el.investmentStockDividend.value = formatNumberInput(el.investmentStockDividend.value);
  });

  el.investmentEtfAmount.addEventListener("input", () => {
    el.investmentEtfAmount.value = formatNumberInput(el.investmentEtfAmount.value);
  });
  el.investmentBtcAmount.addEventListener("input", () => {
    el.investmentBtcAmount.value = formatNumberInput(el.investmentBtcAmount.value);
  });
  el.simBtcMonthlyContribution.addEventListener("input", () => {
    el.simBtcMonthlyContribution.value = formatNumberInput(el.simBtcMonthlyContribution.value);
  });

  function enterBtcEditMode(purchase) {
    editingBtcPurchaseId = purchase.id;
    el.investmentBtcMonth.value = String(purchase.month);
    el.investmentBtcYear.value = String(purchase.year);
    el.investmentBtcAmount.value = isInvestmentsOnlyLayout ? formatNumberInput(purchase.amount) : String(purchase.amount);
    el.investmentBtcSubmit.textContent = "Update BTC";
    el.investmentBtcCancelEdit.hidden = false;
    el.investmentBtcCancelEdit.classList.remove("hidden");
    el.investmentBtcForm.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function exitBtcEditMode() {
    editingBtcPurchaseId = null;
    el.investmentBtcForm.reset();
    el.investmentBtcSubmit.textContent = "Simpan BTC";
    el.investmentBtcCancelEdit.hidden = true;
    el.investmentBtcCancelEdit.classList.add("hidden");
  }

  el.investmentBtcForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isWriteLocked()) return;
    const amount = parseNumberInput(el.investmentBtcAmount.value);
    if (amount <= 0) {
      alert("Nominal BTC harus lebih dari 0.");
      return;
    }
    const existing = editingBtcPurchaseId
      ? state.investments.btcPurchases.find((item) => item.id === editingBtcPurchaseId)
      : null;
    const purchase = {
      id: editingBtcPurchaseId || uid("btc"),
      month: Number(el.investmentBtcMonth.value),
      year: Number(el.investmentBtcYear.value),
      amount,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    await runInvestmentWrite(
      () => {
        if (existing) {
          state.investments.btcPurchases = state.investments.btcPurchases.map((item) => item.id === purchase.id ? purchase : item);
        } else {
          state.investments.btcPurchases.push(purchase);
        }
        exitBtcEditMode();
      },
      () => persistBtcPurchase(purchase),
      {
        errorStatus: "Simpan BTC cloud gagal",
        onSuccess: () => showInvestmentSaveFeedback(purchase, "btc"),
      },
    );
  });

  el.investmentBtcCancelEdit.addEventListener("click", exitBtcEditMode);
  el.investmentBtcTable.addEventListener("click", async (event) => {
    if (isWriteLocked()) return;
    const button = event.target.closest("[data-edit-btc-purchase], [data-delete-btc-purchase]");
    if (!button) return;
    const editId = button.dataset.editBtcPurchase;
    if (editId) {
      const purchase = state.investments.btcPurchases.find((item) => item.id === editId);
      if (purchase) enterBtcEditMode(purchase);
      return;
    }
    const id = button.dataset.deleteBtcPurchase;
    if (!id) return;
    const purchase = state.investments.btcPurchases.find((item) => item.id === id);
    if (!purchase || !confirm(`Hapus catatan setoran BTC ${formatInvestmentDate(purchase)} sebesar ${formatMoney(purchase.amount)}?`)) return;
    await runInvestmentWrite(
      () => {
        if (editingBtcPurchaseId === id) exitBtcEditMode();
        state.investments.btcPurchases = state.investments.btcPurchases.filter((item) => item.id !== id);
      },
      () => deleteBtcPurchaseRemote(id),
      {
        errorStatus: "Hapus BTC cloud gagal",
        onSuccess: () => { if (isInvestmentsOnlyLayout) showToast("Catatan BTC dihapus.", "info"); },
      },
    );
  });

  el.investmentHorizon.addEventListener("change", async () => {
    if (isWriteLocked()) return;
    const nextHorizon = clampNumber(Math.round(Number(el.investmentHorizon.value) || 11), 1, 50);
    await runInvestmentWrite(
      () => { state.investments.horizonYears = nextHorizon; },
      () => persistInvestmentSettings(),
      { errorStatus: "Simpan investasi cloud gagal" },
    );
  });

  el.addInvestmentYearButton.addEventListener("click", async () => {
    if (isWriteLocked()) return;
    const nextHorizon = clampNumber(state.investments.horizonYears + 1, 1, 50);
    await runInvestmentWrite(
      () => { state.investments.horizonYears = nextHorizon; },
      () => persistInvestmentSettings(),
      {
        errorStatus: "Simpan investasi cloud gagal",
        onSuccess: () => { if (isInvestmentsOnlyLayout) showToast(`Horizon ditambah menjadi ${state.investments.horizonYears} tahun.`); },
      },
    );
  });

  el.investmentInfoTickerFilter.addEventListener("change", updateInvestmentInfo);
  el.investmentInfoYearFilter.addEventListener("change", updateInvestmentInfo);
  el.investmentStockChartTickerFilter.addEventListener("change", updateInvestmentStockChart);
  el.investmentStockChartYearFilter.addEventListener("change", updateInvestmentStockChart);

  el.investmentTickerInput.addEventListener("input", () => {
    el.investmentTickerInput.value = sanitizeTicker(el.investmentTickerInput.value);
  });

  el.investmentTickerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isWriteLocked()) return;
    const ticker = sanitizeTicker(el.investmentTickerInput.value);
    if (!ticker || state.investments.tickers.includes(ticker)) return;

    await runInvestmentWrite(
      () => {
        state.investments.tickers.push(ticker);
        el.investmentTickerInput.value = "";
      },
      () => persistInvestmentTicker(ticker),
      {
        errorStatus: "Simpan saham cloud gagal",
        onSuccess: () => {
          el.investmentStockTicker.value = ticker;
          if (isInvestmentsOnlyLayout) showToast(`Emiten ${ticker} ditambahkan ke daftar saham.`);
        },
      },
    );
  });

  el.investmentTickerList.addEventListener("click", async (event) => {
    if (isWriteLocked()) return;
    const ticker = event.target.dataset.deleteInvestmentTicker;
    if (!ticker) return;

    await runInvestmentWrite(
      () => {
        state.investments.tickers = state.investments.tickers.filter((item) => item !== ticker);
        state.investments.stockPurchases = state.investments.stockPurchases.filter((purchase) => purchase.ticker !== ticker);
      },
      async () => {
        await deleteInvestmentTickerRemote(ticker);
        await syncInvestmentsToRemote();
      },
      {
        errorStatus: "Hapus saham cloud gagal",
        onSuccess: () => { if (isInvestmentsOnlyLayout) showToast(`Emiten ${ticker} dihapus.`, "info"); },
      },
    );
  });

  function enterStockEditMode(purchase) {
    editingStockPurchaseId = purchase.id;
    el.investmentStockTicker.value = purchase.ticker;
    el.investmentStockMonth.value = String(purchase.month);
    el.investmentStockYear.value = String(purchase.year);
    el.investmentStockLotPrice.value = isInvestmentsOnlyLayout ? formatNumberInput(purchase.lotPrice) : String(purchase.lotPrice);
    el.investmentStockLots.value = String(purchase.lots);
    el.investmentStockDividend.value = purchase.dividendAmount > 0
      ? (isInvestmentsOnlyLayout ? formatNumberInput(purchase.dividendAmount) : String(purchase.dividendAmount))
      : "";
    el.investmentStockSubmit.textContent = "Update Saham";
    el.investmentStockCancelEdit.hidden = false;
    el.investmentStockCancelEdit.classList.remove("hidden");
    el.investmentStockForm.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function exitStockEditMode() {
    editingStockPurchaseId = null;
    el.investmentStockForm.reset();
    el.investmentStockSubmit.textContent = "Simpan Saham";
    el.investmentStockCancelEdit.hidden = true;
    el.investmentStockCancelEdit.classList.add("hidden");
  }

  function enterEtfEditMode(purchase) {
    editingEtfPurchaseId = purchase.id;
    el.investmentEtfMonth.value = String(purchase.month);
    el.investmentEtfYear.value = String(purchase.year);
    el.investmentEtfAmount.value = isInvestmentsOnlyLayout ? formatNumberInput(purchase.amount) : String(purchase.amount);
    el.investmentEtfSubmit.textContent = "Update ETF";
    el.investmentEtfCancelEdit.hidden = false;
    el.investmentEtfCancelEdit.classList.remove("hidden");
    el.investmentEtfForm.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function exitEtfEditMode() {
    editingEtfPurchaseId = null;
    el.investmentEtfForm.reset();
    el.investmentEtfSubmit.textContent = "Simpan ETF";
    el.investmentEtfCancelEdit.hidden = true;
    el.investmentEtfCancelEdit.classList.add("hidden");
  }

  el.investmentStockForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isWriteLocked()) return;
    const lotPrice = parseNumberInput(el.investmentStockLotPrice.value);
    const lots = Math.floor(Number(el.investmentStockLots.value) || 0);
    if (!el.investmentStockTicker.value || lotPrice <= 0 || lots <= 0) {
      alert("Harga per lot dan jumlah lot harus lebih dari 0.");
      return;
    }
    const dividendAmount = parseNumberInput(el.investmentStockDividend.value);
    if (dividendAmount > lotPrice * lots) {
      alert(`Nominal "dari dividen" tidak boleh melebihi total pembelian (${formatMoney(lotPrice * lots)}).`);
      return;
    }

    const isEditing = Boolean(editingStockPurchaseId);
    const existing = isEditing
      ? state.investments.stockPurchases.find((item) => item.id === editingStockPurchaseId)
      : null;

    const purchase = {
      id: isEditing ? editingStockPurchaseId : uid("stock"),
      ticker: el.investmentStockTicker.value,
      month: Number(el.investmentStockMonth.value),
      year: Number(el.investmentStockYear.value),
      lotPrice,
      lots,
      dividendAmount,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    await runInvestmentWrite(
      () => {
        if (isEditing) {
          state.investments.stockPurchases = state.investments.stockPurchases.map((item) =>
            item.id === purchase.id ? purchase : item,
          );
        } else {
          state.investments.stockPurchases.push(purchase);
        }
        exitStockEditMode();
      },
      () => persistStockPurchase(purchase),
      {
        errorStatus: isEditing ? "Update pembelian saham cloud gagal" : "Simpan pembelian saham cloud gagal",
        onSuccess: () => showInvestmentSaveFeedback(purchase, "stock"),
      },
    );
  });

  el.investmentStockCancelEdit.addEventListener("click", () => {
    exitStockEditMode();
  });

  el.investmentEtfForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isWriteLocked()) return;
    const amount = parseNumberInput(el.investmentEtfAmount.value);
    if (amount <= 0) {
      alert("Nominal ETF harus lebih dari 0.");
      return;
    }

    const isEditing = Boolean(editingEtfPurchaseId);
    const existing = isEditing
      ? state.investments.rdpuPurchases.find((item) => item.id === editingEtfPurchaseId)
      : null;

    const purchase = {
      id: isEditing ? editingEtfPurchaseId : uid(LEGACY_DB_ETF.idPrefix),
      month: Number(el.investmentEtfMonth.value),
      year: Number(el.investmentEtfYear.value),
      amount,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    await runInvestmentWrite(
      () => {
        if (isEditing) {
          state.investments.rdpuPurchases = state.investments.rdpuPurchases.map((item) =>
            item.id === purchase.id ? purchase : item,
          );
          state.investments.etfPurchases = state.investments.rdpuPurchases;
        } else {
          state.investments.rdpuPurchases.push(purchase);
        }
        exitEtfEditMode();
      },
      () => persistEtfPurchase(purchase),
      {
        errorStatus: isEditing ? "Update ETF cloud gagal" : "Simpan ETF cloud gagal",
        onSuccess: () => showInvestmentSaveFeedback(purchase, "etf"),
      },
    );
  });

  el.investmentEtfCancelEdit.addEventListener("click", () => {
    exitEtfEditMode();
  });

  el.investmentStockTable.addEventListener("click", async (event) => {
    if (isWriteLocked()) return;
    const editId = event.target.dataset.editStockPurchase;
    if (editId) {
      const purchase = state.investments.stockPurchases.find((item) => item.id === editId);
      if (purchase) enterStockEditMode(purchase);
      return;
    }

    const id = event.target.dataset.deleteStockPurchase;
    if (!id) return;

    await runInvestmentWrite(
      () => {
        if (editingStockPurchaseId === id) exitStockEditMode();
        state.investments.stockPurchases = state.investments.stockPurchases.filter((purchase) => purchase.id !== id);
      },
      () => deleteStockPurchaseRemote(id),
      {
        errorStatus: "Hapus saham cloud gagal",
        onSuccess: () => { if (isInvestmentsOnlyLayout) showToast("Catatan saham dihapus.", "info"); },
      },
    );
  });

  el.investmentEtfTable.addEventListener("click", async (event) => {
    if (isWriteLocked()) return;
    const editId = event.target.dataset.editEtfPurchase;
    if (editId) {
      const purchase = state.investments.rdpuPurchases.find((item) => item.id === editId);
      if (purchase) enterEtfEditMode(purchase);
      return;
    }

    const id = event.target.dataset.deleteEtfPurchase;
    if (!id) return;

    await runInvestmentWrite(
      () => {
        if (editingEtfPurchaseId === id) exitEtfEditMode();
        state.investments.rdpuPurchases = state.investments.rdpuPurchases.filter((purchase) => purchase.id !== id);
        state.investments.etfPurchases = state.investments.rdpuPurchases;
      },
      () => deleteEtfPurchaseRemote(id),
      {
        errorStatus: "Hapus ETF cloud gagal",
        onSuccess: () => { if (isInvestmentsOnlyLayout) showToast("Catatan ETF dihapus.", "info"); },
      },
    );
  });

  if (!isInvestmentsOnlyLayout) {
    el.transactionForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!el.transactionCategory.value) {
        alert("Buat tab untuk tipe transaksi ini terlebih dahulu.");
        return;
      }

      const selectedCategory = categoryById(el.transactionCategory.value);
      if (!selectedCategory || selectedCategory.type !== el.transactionType.value) {
        alert("Tab/Jenis tidak valid. Pilih ulang tab transaksi.");
        renderCategoryOptions();
        return;
      }

      const payload = {
        type: el.transactionType.value,
        categoryId: el.transactionCategory.value,
        title: el.transactionTitle.value.trim(),
        amount: parseNumberInput(el.transactionAmount.value),
        date: el.transactionDate.value,
        note: el.transactionNote.value.trim(),
      };

      if (payload.amount <= 0) {
        alert("Nominal harus lebih dari 0.");
        return;
      }

      const editingId = el.editingTransactionId.value;
      let savedTransaction;
      if (editingId) {
        const existingTransaction = state.transactions.find((item) => item.id === editingId);
        savedTransaction = {
          id: editingId,
          createdAt: transactionCreatedAt(existingTransaction || { id: editingId, ...payload }),
          ...payload,
        };
        state.transactions = state.transactions.map((item) => (item.id === editingId ? savedTransaction : item));
      } else {
        savedTransaction = { id: uid("trx"), createdAt: new Date().toISOString(), ...payload };
        state.transactions.push(savedTransaction);
      }

      showSavedTransaction(savedTransaction);
      resetTransactionForm();
      renderAll();

      try {
        await persistTransaction(savedTransaction);
      } catch (error) {
        console.error(error);
        setSyncStatus("Simpan cloud gagal", "error");
        renderAll();
        alert(`Transaksi tersimpan lokal, tapi gagal sync ke cloud: ${error.message}`);
      }
    });

    el.cancelEditButton?.addEventListener("click", resetTransactionForm);

    el.transactionTable?.addEventListener("change", (event) => {
      const selectedId = event.target.dataset.selectTransaction;
      if (!selectedId) return;

      if (event.target.checked) {
        selectedTransactionIds.add(selectedId);
      } else {
        selectedTransactionIds.delete(selectedId);
      }
      renderTransactions();
    });

    el.transactionTable?.addEventListener("click", async (event) => {
      const editId = event.target.dataset.edit;
      const deleteId = event.target.dataset.delete;

      if (editId) {
        const item = state.transactions.find((transaction) => transaction.id === editId);
        if (!item) return;
        el.transactionFormTitle.textContent = "Edit Transaksi";
        el.editingTransactionId.value = item.id;
        el.transactionType.value = item.type;
        renderCategoryOptions();
        el.transactionCategory.value = item.categoryId;
        el.transactionTitle.value = item.title;
        el.transactionAmount.value = formatNumberInput(item.amount);
        el.transactionDate.value = item.date;
        el.transactionNote.value = item.note;
        el.transactionTitle.focus();
      }

      if (deleteId && confirm("Hapus transaksi ini?")) {
        state.transactions = state.transactions.filter((transaction) => transaction.id !== deleteId);
        selectedTransactionIds.delete(deleteId);
        try {
          await deleteTransactionRemote(deleteId);
          renderAll();
        } catch (error) {
          console.error(error);
          setSyncStatus("Hapus cloud gagal", "error");
          alert(`Gagal menghapus di cloud: ${error.message}`);
        }
      }
    });

    el.categoryForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = el.categoryName.value.trim();
      if (!name) return;

      const category = {
        id: uid("cat"),
        type: el.categoryType.value,
        name,
        color: el.categoryColor.value,
      };

      state.categories.push(category);
      try {
        await persistCategory(category);
        el.categoryForm.reset();
        el.categoryColor.value = "#2563eb";
        renderAll();
      } catch (error) {
        console.error(error);
        setSyncStatus("Simpan cloud gagal", "error");
        alert(`Gagal menyimpan tab ke cloud: ${error.message}`);
      }
    });

    el.categoryBoard?.addEventListener("click", async (event) => {
      const renameId = event.target.dataset.renameCategory;
      const deleteId = event.target.dataset.deleteCategory;

      if (renameId) {
        const category = categoryById(renameId);
        const nextName = prompt("Nama tab baru:", category.name);
        if (nextName?.trim()) {
          const previousName = category.name;
          category.name = nextName.trim();
          saveState();
          renderAll();
          try {
            await persistCategory(category);
          } catch (error) {
            console.error(error);
            category.name = previousName;
            saveState();
            renderAll();
            setSyncStatus("Update cloud gagal", "error");
            alert(`Gagal mengubah tab di cloud: ${error.message}`);
          }
        }
      }

      if (deleteId) {
        const used = countTransactions(deleteId);
        if (used > 0) {
          alert("Tab ini masih dipakai transaksi. Pindahkan atau hapus transaksinya dulu.");
          return;
        }
        if (confirm("Hapus tab ini?")) {
          state.categories = state.categories.filter((category) => category.id !== deleteId);
          try {
            await deleteCategoryRemote(deleteId);
            renderAll();
          } catch (error) {
            console.error(error);
            setSyncStatus("Hapus cloud gagal", "error");
            alert(`Gagal menghapus tab di cloud: ${error.message}`);
          }
        }
      }
    });

    el.exportJsonButton?.addEventListener("click", () => {
      download(`catatan-kas-${el.monthFilter.value}.json`, JSON.stringify(state, null, 2), "application/json");
    });

    el.exportCsvButton?.addEventListener("click", () => {
      const header = ["tanggal", "tipe", "tab", "judul", "nominal", "catatan"];
      const rows = state.transactions.map((item) =>
        [item.date, typeLabel(item.type), categoryName(item.categoryId), item.title, item.amount, item.note]
          .map((value) => `"${String(value).replaceAll('"', '""')}"`)
          .join(","),
      );
      download(`transaksi-${el.monthFilter.value}.csv`, [header.join(","), ...rows].join("\n"), "text/csv");
    });

    el.importFile?.addEventListener("change", async () => {
      const file = el.importFile.files[0];
      if (!file) return;
      const text = await file.text();
      try {
        const imported = JSON.parse(text);
        if (!Array.isArray(imported.categories) || !Array.isArray(imported.transactions)) {
          throw new Error("Format tidak sesuai.");
        }
        state = normalizeState(imported);
        saveState();
        if (remoteStore.enabled) {
          await remoteStore.client.from("categories").upsert(state.categories.map(toDbCategory));
          await remoteStore.client.from("transactions").upsert(state.transactions.map(toDbTransaction));
          await syncInvestmentsToRemote();
        }
        renderAll();
        alert("Import berhasil.");
      } catch (error) {
        alert(`Import gagal: ${error.message}`);
      } finally {
        el.importFile.value = "";
      }
    });
  }

  if (!isInvestmentsOnlyLayout) {
    el.resetButton?.addEventListener("click", async () => {
      if (confirm("Reset semua data? Aksi ini tidak bisa dibatalkan.")) {
        state = normalizeState(structuredClone(defaultState));
        try {
          await resetRemoteData();
          renderAll();
        } catch (error) {
          console.error(error);
          setSyncStatus("Reset cloud gagal", "error");
          alert(`Gagal reset data cloud: ${error.message}`);
        }
      }
    });
  }
}

if (el.monthFilter) el.monthFilter.value = currentMonth();
if (el.transactionDate) el.transactionDate.value = new Date().toISOString().slice(0, 10);
if (el.allMonthsFilter) el.allMonthsFilter.checked = true;
if (isInvestmentsOnlyLayout) {
  const savedTheme = localStorage.getItem("catatan-kas-theme");
  if (savedTheme === "dark" || savedTheme === "light") {
    document.documentElement.dataset.theme = savedTheme;
    const label = document.querySelector("#themeToggleLabel");
    if (label) label.textContent = savedTheme === "dark" ? "Light Mode" : "Dark Mode";
    document.querySelector("#themeIconSun")?.classList.toggle("hidden", savedTheme !== "dark");
    document.querySelector("#themeIconMoon")?.classList.toggle("hidden", savedTheme === "dark");
  }
}
window.__catatanKasBridge = {
  getState: () => state,
  getInputs: () => readSimulationInputs(),
  simulateLocked: (inputs) => simulateInvestment(inputs),
  getSummaryLocked: () => calculateInvestmentSummary(),
  getPortfolioAnalysisLocked: () => calculatePortfolioAnalysis(state.investments),
  getGrowthChart: () => investmentGrowthChart,
  getIsInvestmentsOnlyLayout: () => isInvestmentsOnlyLayout,
  isWriteLocked,
  formatMoney,
  fmtCompact,
  decimalFormat: (val) => decimal.format(val),
  escapeHtml,
  showToast,
  refreshSimulatorView: () => updateInvestmentSimulator({ persistConfig: false, withFlash: false }),
  applyConfirmedDepositCalibration: ({ monthlyDeposit, btcMonthlyContribution, stockAllocation } = {}) => {
    if (isWriteLocked()) {
      showToast("Mode offline read-only aktif — tidak bisa mengubah parameter.", "info");
      return false;
    }
    if (Number.isFinite(monthlyDeposit) && monthlyDeposit >= 0 && el.simMonthlyDeposit) {
      const rounded = Math.round(monthlyDeposit);
      el.simMonthlyDeposit.value = isInvestmentsOnlyLayout ? rounded.toLocaleString("id-ID") : String(rounded);
    }
    if (Number.isFinite(btcMonthlyContribution) && btcMonthlyContribution >= 0 && el.simBtcMonthlyContribution) {
      const roundedBtc = Math.round(btcMonthlyContribution);
      el.simBtcMonthlyContribution.value = isInvestmentsOnlyLayout ? roundedBtc.toLocaleString("id-ID") : String(roundedBtc);
    }
    if (Number.isFinite(stockAllocation) && el.simPurchaseMode?.value !== "custom") {
      const pct = clampNumber(Math.round(stockAllocation), 0, 100);
      if (el.simStockAllocation) el.simStockAllocation.value = String(pct);
      if (el.simStockAllocationNumber) el.simStockAllocationNumber.value = String(pct);
    }
    updateInvestmentSimulator({ persistConfig: true, withFlash: true });
    return true;
  },
};

setupInvestmentTabs();
initEvents();
initInvestmentCharts();
initSidebarToggle();
window.initDecisionDesk?.();
window.initProjectionRealism?.();
renderAll();
initRemoteStore().then(renderAll);
