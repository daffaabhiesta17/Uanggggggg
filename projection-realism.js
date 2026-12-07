(function initProjectionRealismModule(globalScope) {
  "use strict";

  const REALISM_PREFS_KEY = "catatan-kas-realism-prefs-v1";
  const FORECAST_JOURNAL_KEY = "catatan-kas-forecast-journal-v1";
  const REALISM_DISCLAIMER_TEXT = "Asumsi simulasi, bukan nasihat pajak & bukan jaminan hasil.";
  const SMALL_SAMPLE_MIN_COUNT = 12;

  /** Default preferensi lapisan realisme: konservatif & sepenuhnya dapat diedit pengguna. */
  const DEFAULT_REALISM_PREFS = Object.freeze({
    anchorToActual: true,
    showScenarioRange: true,
    applyRealismOverlay: true,
    showRealValues: true,
    // Inflasi (BPS 2025: 2,92%, Nov 2026: 3,01%; sasaran BI 2,5% ± 1%)
    inflationAnnualPct: 3.0,
    // Saham BEI (default konservatif tanpa pembebasan dividen PMK 18/2021)
    stockBuyFeePct: 0.15,
    stockSellFeePct: 0.35,
    stockDividendTaxPct: 10.0,
    // ETF & Saham AS (VOO, VXUS, SMH, NVDA) dalam USD didanai IDR -> USD
    usFxInFeePct: 1.0,
    usFxOutFeePct: 0.5,
    usDividendWithholdingPct: 15.0,
    usDividendShareOfReturnPct: 18.0,
    usCapitalGainTaxPct: 15.0,
    // BTC di Tokocrypto (PFAK terdaftar OJK, PMK 50/2025: PPN 0%, PPh 22 Final 0,21%)
    btcBuyFeePct: 0.2222,
    btcSellFeeAndTaxPct: 0.4322,
    // Spread skenario 3 jalur (Pesimis / Dasar / Optimis)
    spreadStockPricePct: 3.0,
    spreadEtfReturnPct: 3.0,
    spreadBtcReturnPct: 10.0,
    spreadDividendGrowthPct: 2.0,
  });

  const MONTH_NAMES_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];

  function toYm(year, month) {
    return Number(year) * 100 + Number(month);
  }

  function addMonths(year, month, delta) {
    const total = Number(year) * 12 + (Number(month) - 1) + Number(delta);
    return {
      year: Math.floor(total / 12),
      month: (total % 12) + 1,
    };
  }

  function formatYmLabel(year, month) {
    return `${MONTH_NAMES_ID[Number(month) - 1] || month} ${year}`;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(Number(value) || 0, min), max);
  }

  function numOrDefault(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function normalizePrefs(raw = {}) {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      anchorToActual: src.anchorToActual !== undefined ? Boolean(src.anchorToActual) : DEFAULT_REALISM_PREFS.anchorToActual,
      showScenarioRange: src.showScenarioRange !== undefined ? Boolean(src.showScenarioRange) : DEFAULT_REALISM_PREFS.showScenarioRange,
      applyRealismOverlay: src.applyRealismOverlay !== undefined ? Boolean(src.applyRealismOverlay) : DEFAULT_REALISM_PREFS.applyRealismOverlay,
      showRealValues: src.showRealValues !== undefined ? Boolean(src.showRealValues) : DEFAULT_REALISM_PREFS.showRealValues,
      inflationAnnualPct: clamp(numOrDefault(src.inflationAnnualPct, DEFAULT_REALISM_PREFS.inflationAnnualPct), 0, 25),
      stockBuyFeePct: clamp(numOrDefault(src.stockBuyFeePct, DEFAULT_REALISM_PREFS.stockBuyFeePct), 0, 10),
      stockSellFeePct: clamp(numOrDefault(src.stockSellFeePct, DEFAULT_REALISM_PREFS.stockSellFeePct), 0, 10),
      stockDividendTaxPct: clamp(numOrDefault(src.stockDividendTaxPct, DEFAULT_REALISM_PREFS.stockDividendTaxPct), 0, 35),
      usFxInFeePct: clamp(numOrDefault(src.usFxInFeePct, DEFAULT_REALISM_PREFS.usFxInFeePct), 0, 10),
      usFxOutFeePct: clamp(numOrDefault(src.usFxOutFeePct, DEFAULT_REALISM_PREFS.usFxOutFeePct), 0, 10),
      usDividendWithholdingPct: clamp(numOrDefault(src.usDividendWithholdingPct, DEFAULT_REALISM_PREFS.usDividendWithholdingPct), 0, 35),
      usDividendShareOfReturnPct: clamp(numOrDefault(src.usDividendShareOfReturnPct, DEFAULT_REALISM_PREFS.usDividendShareOfReturnPct), 0, 100),
      usCapitalGainTaxPct: clamp(numOrDefault(src.usCapitalGainTaxPct, DEFAULT_REALISM_PREFS.usCapitalGainTaxPct), 0, 40),
      btcBuyFeePct: clamp(numOrDefault(src.btcBuyFeePct, DEFAULT_REALISM_PREFS.btcBuyFeePct), 0, 10),
      btcSellFeeAndTaxPct: clamp(numOrDefault(src.btcSellFeeAndTaxPct, DEFAULT_REALISM_PREFS.btcSellFeeAndTaxPct), 0, 10),
      spreadStockPricePct: clamp(numOrDefault(src.spreadStockPricePct, DEFAULT_REALISM_PREFS.spreadStockPricePct), 0, 30),
      spreadEtfReturnPct: clamp(numOrDefault(src.spreadEtfReturnPct, DEFAULT_REALISM_PREFS.spreadEtfReturnPct), 0, 30),
      spreadBtcReturnPct: clamp(numOrDefault(src.spreadBtcReturnPct, DEFAULT_REALISM_PREFS.spreadBtcReturnPct), 0, 50),
      spreadDividendGrowthPct: clamp(numOrDefault(src.spreadDividendGrowthPct, DEFAULT_REALISM_PREFS.spreadDividendGrowthPct), 0, 20),
    };
  }

  function loadPrefs(storage = globalScope.localStorage) {
    try {
      const raw = storage?.getItem(REALISM_PREFS_KEY);
      if (!raw) return normalizePrefs(DEFAULT_REALISM_PREFS);
      return normalizePrefs(JSON.parse(raw));
    } catch {
      return normalizePrefs(DEFAULT_REALISM_PREFS);
    }
  }

  function savePrefs(prefs, storage = globalScope.localStorage) {
    const normalized = normalizePrefs(prefs);
    try {
      storage?.setItem(REALISM_PREFS_KEY, JSON.stringify(normalized));
    } catch {
      // Abaikan jika kuota penyimpanan lokal penuh
    }
    return normalized;
  }

  /**
   * Mengagregasi seluruh catatan aktual Program 2 hingga dan termasuk bulan jangkar (`anchorYm`).
   * Tidak memutasi objek investasi maupun memanggil fungsi terkunci.
   */
  function aggregateActualThrough(investments = {}, anchorYm, baseInputs = {}) {
    const stockPurchases = Array.isArray(investments.stockPurchases) ? investments.stockPurchases : [];
    const etfPurchases = Array.isArray(investments.etfPurchases)
      ? investments.etfPurchases
      : Array.isArray(investments.rdpuPurchases)
      ? investments.rdpuPurchases
      : [];
    const btcPurchases = Array.isArray(investments.btcPurchases) ? investments.btcPurchases : [];
    const marketPrices = investments.simulatorConfig?.marketPrices || {};

    let bmriLots = 0;
    let bbriLots = 0;
    let stockCostTotal = 0;
    let dividendFundedTotal = 0;
    let nonCoreStockCost = 0;
    const nonCoreTickers = new Set();
    const activeMonthSet = new Set();
    const latestPricePerTicker = {};

    stockPurchases.forEach((p) => {
      const ym = toYm(p.year, p.month);
      if (ym > anchorYm) return;
      const ticker = String(p.ticker || "").toUpperCase();
      const lots = Number(p.lots) || 0;
      const lotPrice = Number(p.lotPrice) || 0;
      const value = lotPrice * lots;
      const divUsed = Math.min(Number(p.dividendAmount) || 0, value);
      activeMonthSet.add(ym);
      stockCostTotal += value;
      dividendFundedTotal += divUsed;
      if (lotPrice > 0) latestPricePerTicker[ticker] = lotPrice / 100;
      if (ticker === "BMRI") bmriLots += lots;
      else if (ticker === "BBRI") bbriLots += lots;
      else if (ticker && lots > 0) {
        nonCoreTickers.add(ticker);
        nonCoreStockCost += value;
      }
    });

    let etfCost = 0;
    etfPurchases.forEach((p) => {
      const ym = toYm(p.year, p.month);
      if (ym > anchorYm) return;
      activeMonthSet.add(ym);
      etfCost += Number(p.amount) || 0;
    });

    let btcCost = 0;
    btcPurchases.forEach((p) => {
      const ym = toYm(p.year, p.month);
      if (ym > anchorYm) return;
      activeMonthSet.add(ym);
      btcCost += Number(p.amount) || 0;
    });

    const bmriPrice = numOrDefault(marketPrices.BMRI, numOrDefault(baseInputs.bmriPrice, latestPricePerTicker.BMRI || 4130));
    const bbriPrice = numOrDefault(marketPrices.BBRI, numOrDefault(baseInputs.bbriPrice, latestPricePerTicker.BBRI || 4000));
    const bmriValue = bmriLots * 100 * bmriPrice;
    const bbriValue = bbriLots * 100 * bbriPrice;
    const outOfPocketCost = Math.max(0, stockCostTotal - dividendFundedTotal) + etfCost + btcCost;
    const coreValue = bmriValue + bbriValue + etfCost + btcCost;
    const totalEstimatedValue = coreValue + nonCoreStockCost;

    return {
      anchorYm,
      bmriLots,
      bbriLots,
      bmriPrice,
      bbriPrice,
      bmriValue,
      bbriValue,
      etfCost,
      btcCost,
      nonCoreStockCost,
      nonCoreTickers: [...nonCoreTickers],
      stockCostTotal,
      dividendFundedTotal,
      outOfPocketCost,
      coreValue,
      totalEstimatedValue,
      activeMonthsCount: activeMonthSet.size,
      hasCoreHoldings: bmriLots > 0 || bbriLots > 0 || etfCost > 0 || btcCost > 0,
    };
  }

  function normalizeEngineInputs(raw = {}) {
    const stockAllocation = Number.isFinite(Number(raw.stockAllocation)) ? Number(raw.stockAllocation) : 80;
    const rdpuAllocation = Number.isFinite(Number(raw.rdpuAllocation)) ? Number(raw.rdpuAllocation) : 100 - stockAllocation;
    const durationMonths = Number.isFinite(Number(raw.durationMonths)) && Number(raw.durationMonths) > 0
      ? Number(raw.durationMonths)
      : 180;
    return {
      ...raw,
      stockAllocation,
      rdpuAllocation,
      durationMonths,
    };
  }

  /**
   * Fitur A1: Membungkus `simulateLocked` sebagai kotak hitam agar proyeksi
   * dapat dimulai ulang dari posisi aktual saat ini tanpa mengisi ulang bulan lampau yang kosong.
   */
  function simulateAnchoredProjection(investments, rawBaseInputs, options = {}, simulateLocked) {
    if (typeof simulateLocked !== "function") {
      throw new Error("simulateLocked wajib disediakan sebagai fungsi kotak hitam.");
    }
    const baseInputs = normalizeEngineInputs(rawBaseInputs);
    const anchorDate = options.anchorDate instanceof Date ? options.anchorDate : new Date();
    const anchorMonth = clamp(options.anchorMonth || (anchorDate.getMonth() + 1), 1, 12);
    const anchorYear = clamp(options.anchorYear || anchorDate.getFullYear(), 2000, 2100);
    const anchorYm = toYm(anchorYear, anchorMonth);
    const anchorSnapshot = aggregateActualThrough(investments, anchorYm, baseInputs);
    const anchorEnabled = options.anchorToActual !== false;
    const horizonOverride = Number.isFinite(options.horizonMonthsOverride) && options.horizonMonthsOverride > 0
      ? clamp(Math.round(options.horizonMonthsOverride), 1, 600)
      : null;

    if (!anchorEnabled || (!anchorSnapshot.hasCoreHoldings && !horizonOverride)) {
      const targetInputs = horizonOverride
        ? { ...baseInputs, durationMonths: horizonOverride }
        : { ...baseInputs };
      const plain = simulateLocked(targetInputs);
      return {
        ...plain,
        isAnchored: false,
        anchorInfo: {
          anchorMonth,
          anchorYear,
          anchorLabel: formatYmLabel(anchorYear, anchorMonth),
          ...anchorSnapshot,
        },
      };
    }

    const nextDate = addMonths(anchorYear, anchorMonth, 1);
    const elapsedSinceStart = Math.max(
      0,
      (anchorYear - baseInputs.startYear) * 12 + (anchorMonth - baseInputs.startMonth) + 1,
    );
    const forwardMonths = horizonOverride
      || clamp(Math.max(12, baseInputs.durationMonths - elapsedSinceStart), 1, 600);

    // Panggil fungsi terkunci SEBAGAI KOTAK HITAM hanya untuk bulan-bulan masa depan (> anchorYm)
    const forwardInputs = {
      ...baseInputs,
      startMonth: nextDate.month,
      startYear: nextDate.year,
      durationMonths: forwardMonths,
    };
    const forwardResult = simulateLocked(forwardInputs);

    // Kembangkan posisi awal aktual (bmriLots0, bbriLots0, etfCost0, btcCost0) sejajar ke depan
    let anchorBmriPrice = baseInputs.bmriPrice;
    let anchorBbriPrice = baseInputs.bbriPrice;
    let anchorEtfBal = anchorSnapshot.etfCost;
    let anchorBtcBal = anchorSnapshot.btcCost;
    let anchorDividendsAnnual = 0;
    let anchorDividendsTotal = 0;
    const monthlyEtfRate = baseInputs.rdpuReturnAnnual / 12 / 100;
    const monthlyBtcRate = baseInputs.btcReturnAnnual / 12 / 100;
    const yearlyAnchors = [];

    for (let m = 1; m <= forwardMonths; m += 1) {
      const simYear = Math.ceil(m / 12);
      const cal = addMonths(nextDate.year, nextDate.month, m - 1);
      if (m > 1 && (m - 1) % 12 === 0 && baseInputs.priceChangeEnabled) {
        anchorBmriPrice = Math.max(0.01, anchorBmriPrice * (1 + baseInputs.bmriPriceChangeAnnual / 100));
        anchorBbriPrice = Math.max(0.01, anchorBbriPrice * (1 + baseInputs.bbriPriceChangeAnnual / 100));
      }
      if (cal.month === 5 && (anchorSnapshot.bmriLots > 0 || anchorSnapshot.bbriLots > 0)) {
        const divBmri = anchorSnapshot.bmriLots * 100 * baseInputs.bmriDividendInitial * Math.pow(1 + baseInputs.dividendGrowthAnnual / 100, simYear - 1);
        const divBbri = anchorSnapshot.bbriLots * 100 * baseInputs.bbriDividendInitial * Math.pow(1 + baseInputs.dividendGrowthAnnual / 100, simYear - 1);
        const divMonth = divBmri + divBbri;
        anchorDividendsAnnual += divMonth;
        anchorDividendsTotal += divMonth;
        anchorEtfBal += divMonth;
      }
      anchorEtfBal *= 1 + monthlyEtfRate;
      anchorBtcBal *= 1 + monthlyBtcRate;

      if (m % 12 === 0 || m === forwardMonths) {
        const anchorBmriVal = anchorSnapshot.bmriLots * 100 * anchorBmriPrice;
        const anchorBbriVal = anchorSnapshot.bbriLots * 100 * anchorBbriPrice;
        const anchorTotalVal = anchorBmriVal + anchorBbriVal + anchorEtfBal + anchorBtcBal;
        yearlyAnchors.push({
          anchorBmriVal,
          anchorBbriVal,
          anchorEtfBal,
          anchorBtcBal,
          anchorTotalVal,
          anchorDividendsAnnual,
        });
        anchorDividendsAnnual = 0;
      }
    }

    const coreActualOutOfPocket = Math.max(0, anchorSnapshot.outOfPocketCost - anchorSnapshot.nonCoreStockCost);
    const mergedRows = forwardResult.yearlyRows.map((row, idx) => {
      const anc = yearlyAnchors[idx] || yearlyAnchors[yearlyAnchors.length - 1] || {
        anchorBmriVal: 0, anchorBbriVal: 0, anchorEtfBal: 0, anchorBtcBal: 0, anchorTotalVal: 0, anchorDividendsAnnual: 0,
      };
      return {
        ...row,
        totalContribution: row.totalContribution + coreActualOutOfPocket,
        bmriLots: row.bmriLots + anchorSnapshot.bmriLots,
        bbriLots: row.bbriLots + anchorSnapshot.bbriLots,
        annualDividends: row.annualDividends + anc.anchorDividendsAnnual,
        rdpuBalance: row.rdpuBalance + anc.anchorEtfBal,
        btcBalance: row.btcBalance + anc.anchorBtcBal,
        portfolioValue: row.portfolioValue + anc.anchorTotalVal,
      };
    });

    const lastAnchor = yearlyAnchors[yearlyAnchors.length - 1] || {
      anchorBmriVal: anchorSnapshot.bmriValue,
      anchorBbriVal: anchorSnapshot.bbriValue,
      anchorEtfBal: anchorSnapshot.etfCost,
      anchorBtcBal: anchorSnapshot.btcCost,
      anchorTotalVal: anchorSnapshot.coreValue,
    };
    const bmriLots = forwardResult.bmriLots + anchorSnapshot.bmriLots;
    const bbriLots = forwardResult.bbriLots + anchorSnapshot.bbriLots;
    const bmriValue = forwardResult.bmriValue + lastAnchor.anchorBmriVal;
    const bbriValue = forwardResult.bbriValue + lastAnchor.anchorBbriVal;
    const stockValue = bmriValue + bbriValue;
    const rdpuBalance = forwardResult.rdpuBalance + lastAnchor.anchorEtfBal;
    const btcBalance = forwardResult.btcBalance + lastAnchor.anchorBtcBal;
    const finalAsset = stockValue + rdpuBalance + btcBalance;
    const totalContribution = forwardResult.totalContribution + coreActualOutOfPocket;
    const totalRdpuContributions = forwardResult.totalRdpuContributions + anchorSnapshot.etfCost;
    const totalBtcContributions = forwardResult.totalBtcContributions + anchorSnapshot.btcCost;
    const sellingFee = stockValue * 0.0035;
    const netProfit = finalAsset - sellingFee - totalContribution;
    const finalYear = Math.ceil(forwardMonths / 12);
    const passiveIncomeFinalYear =
      bmriLots * 100 * baseInputs.bmriDividendInitial * Math.pow(1 + baseInputs.dividendGrowthAnnual / 100, finalYear - 1) +
      bbriLots * 100 * baseInputs.bbriDividendInitial * Math.pow(1 + baseInputs.dividendGrowthAnnual / 100, finalYear - 1);

    return {
      ...forwardResult,
      isAnchored: true,
      forwardInputs,
      anchorInfo: {
        anchorMonth,
        anchorYear,
        anchorLabel: formatYmLabel(anchorYear, anchorMonth),
        forwardStartLabel: formatYmLabel(nextDate.year, nextDate.month),
        forwardMonths,
        ...anchorSnapshot,
      },
      totalContribution,
      finalAsset,
      netProfit,
      passiveIncomeFinalYear,
      sellingFee,
      totalDividends: forwardResult.totalDividends + anchorDividendsTotal,
      totalRdpuContributions,
      rdpuReturnGain: rdpuBalance - totalRdpuContributions,
      btcBalance,
      totalBtcContributions,
      btcReturnGain: btcBalance - totalBtcContributions,
      bmriLots,
      bbriLots,
      bmriValue,
      bbriValue,
      rdpuBalance,
      yearlyRows: mergedRows,
      chartYears: mergedRows.map((r) => `T${r.year}: ${r.periodLabel}`),
      chartContributions: mergedRows.map((r) => Math.round(r.totalContribution)),
      chartAssets: mergedRows.map((r) => Math.round(r.portfolioValue)),
    };
  }

  /**
   * Fitur B1: Menghasilkan 3 jalur skenario (Pesimis, Dasar, Optimis)
   * dengan memanggil proyeksi berjangkar / kotak hitam.
   */
  function buildScenarioInputs(rawBaseInputs, prefs, sign) {
    const baseInputs = normalizeEngineInputs(rawBaseInputs);
    if (sign === 0) return baseInputs;
    const baseBmriPct = baseInputs.priceChangeEnabled ? baseInputs.bmriPriceChangeAnnual : 0;
    const baseBbriPct = baseInputs.priceChangeEnabled ? baseInputs.bbriPriceChangeAnnual : 0;
    return {
      ...baseInputs,
      priceChangeEnabled: true,
      bmriPriceChangeAnnual: clamp(baseBmriPct + sign * prefs.spreadStockPricePct, -95, 1000),
      bbriPriceChangeAnnual: clamp(baseBbriPct + sign * prefs.spreadStockPricePct, -95, 1000),
      rdpuReturnAnnual: Math.max(0, baseInputs.rdpuReturnAnnual + sign * prefs.spreadEtfReturnPct),
      btcReturnAnnual: clamp(baseInputs.btcReturnAnnual + sign * prefs.spreadBtcReturnPct, -95, 1000),
      dividendGrowthAnnual: Math.max(0, baseInputs.dividendGrowthAnnual + sign * prefs.spreadDividendGrowthPct),
    };
  }

  function simulateScenarioRange(investments, baseInputs, rawPrefs, options = {}, simulateLocked) {
    const prefs = normalizePrefs(rawPrefs);
    const pessimisticInputs = buildScenarioInputs(baseInputs, prefs, -1);
    const baseRunInputs = buildScenarioInputs(baseInputs, prefs, 0);
    const optimisticInputs = buildScenarioInputs(baseInputs, prefs, 1);

    return {
      prefs,
      pessimisticInputs,
      baseInputs: baseRunInputs,
      optimisticInputs,
      pessimistic: simulateAnchoredProjection(investments, pessimisticInputs, options, simulateLocked),
      base: simulateAnchoredProjection(investments, baseRunInputs, options, simulateLocked),
      optimistic: simulateAnchoredProjection(investments, optimisticInputs, options, simulateLocked),
    };
  }

  /**
   * Fitur E1 & E2: Lapisan post-processing realisme konservatif & dapat diedit
   * (inflasi + pajak dividen 10% tanpa pembebasan + biaya FX & pajak ETF AS + Tokocrypto PMK 50/2025).
   */
  function applyRealismOverlay(simResult, baseInputs, rawPrefs) {
    const prefs = normalizePrefs(rawPrefs);
    const years = Math.max(1 / 12, (simResult.forwardInputs?.durationMonths || baseInputs.durationMonths || 12) / 12);
    const inflationFactor = Math.pow(1 + prefs.inflationAnnualPct / 100, years);

    if (!prefs.applyRealismOverlay) {
      const passiveMonthlyNom = simResult.passiveIncomeFinalYear / 12;
      return {
        applied: false,
        years,
        inflationFactor,
        grossFinalAsset: simResult.finalAsset,
        adjustedFinalNominal: simResult.finalAsset - simResult.sellingFee,
        adjustedFinalReal: (simResult.finalAsset - simResult.sellingFee) / inflationFactor,
        adjustedNetProfitNominal: simResult.netProfit,
        adjustedNetProfitReal: (simResult.finalAsset - simResult.sellingFee) / inflationFactor - simResult.totalContribution / inflationFactor,
        adjustedPassiveMonthlyNominal: passiveMonthlyNom,
        adjustedPassiveMonthlyReal: passiveMonthlyNom / inflationFactor,
        totalFriction: simResult.sellingFee,
        breakdown: { sellingFeeOnly: simResult.sellingFee },
      };
    }

    const stockGross = (simResult.bmriValue || 0) + (simResult.bbriValue || 0);
    const etfContrib = simResult.totalRdpuContributions || 0;
    const btcContrib = simResult.totalBtcContributions || 0;
    const estStockContrib = Math.max(0, (simResult.totalContribution || 0) - etfContrib - btcContrib);

    const stockBuyFee = estStockContrib * (prefs.stockBuyFeePct / 100);
    const stockSellFee = stockGross * (prefs.stockSellFeePct / 100);
    const stockDividendTax = (simResult.totalDividends || 0) * (prefs.stockDividendTaxPct / 100);

    const etfGain = Math.max(0, simResult.rdpuReturnGain || 0);
    const divShare = prefs.usDividendShareOfReturnPct / 100;
    const usFxFee = etfContrib * (prefs.usFxInFeePct / 100) + (simResult.rdpuBalance || 0) * (prefs.usFxOutFeePct / 100);
    const usDivWithholding = etfGain * divShare * (prefs.usDividendWithholdingPct / 100);
    const usCapGainTax = etfGain * (1 - divShare) * (prefs.usCapitalGainTaxPct / 100);

    const btcBuyFee = btcContrib * (prefs.btcBuyFeePct / 100);
    const btcSellFeeAndTax = (simResult.btcBalance || 0) * (prefs.btcSellFeeAndTaxPct / 100);

    const totalFriction = stockBuyFee + stockSellFee + stockDividendTax + usFxFee + usDivWithholding + usCapGainTax + btcBuyFee + btcSellFeeAndTax;
    const adjustedFinalNominal = Math.max(0, simResult.finalAsset - totalFriction);
    const adjustedFinalReal = adjustedFinalNominal / inflationFactor;
    const adjustedNetProfitNominal = adjustedFinalNominal - simResult.totalContribution;
    const adjustedNetProfitReal = adjustedFinalReal - simResult.totalContribution / inflationFactor;
    const adjustedPassiveMonthlyNominal = (simResult.passiveIncomeFinalYear * (1 - prefs.stockDividendTaxPct / 100)) / 12;
    const adjustedPassiveMonthlyReal = adjustedPassiveMonthlyNominal / inflationFactor;

    return {
      applied: true,
      years,
      inflationFactor,
      grossFinalAsset: simResult.finalAsset,
      adjustedFinalNominal,
      adjustedFinalReal,
      adjustedNetProfitNominal,
      adjustedNetProfitReal,
      adjustedPassiveMonthlyNominal,
      adjustedPassiveMonthlyReal,
      totalFriction,
      breakdown: {
        stockBuyFee,
        stockSellFee,
        stockDividendTax,
        usFxFee,
        usDivWithholding,
        usCapGainTax,
        btcBuyFee,
        btcSellFeeAndTax,
      },
    };
  }

  /** Solver XIRR Newton-Raphson aman untuk arus kas aktual pengguna. */
  function computeXirrAnnualPct(cashflows) {
    if (!Array.isArray(cashflows) || cashflows.length < 2) return null;
    const hasNeg = cashflows.some((c) => c.amount < 0);
    const hasPos = cashflows.some((c) => c.amount > 0);
    if (!hasNeg || !hasPos) return null;

    const t0 = cashflows[0].date.getTime();
    const daysMs = 365 * 24 * 60 * 60 * 1000;
    const years = cashflows.map((c) => (c.date.getTime() - t0) / daysMs);
    if (Math.max(...years) <= 0.02) return null;

    let rate = 0.08;
    for (let iter = 0; iter < 60; iter += 1) {
      let npv = 0;
      let deriv = 0;
      for (let i = 0; i < cashflows.length; i += 1) {
        const t = years[i];
        const base = 1 + rate;
        if (base <= 0.01) {
          rate = -0.9;
          break;
        }
        const disc = Math.pow(base, t);
        npv += cashflows[i].amount / disc;
        if (t !== 0) deriv -= (t * cashflows[i].amount) / (disc * base);
      }
      if (Math.abs(npv) < 1e-4) return clamp(rate * 100, -99, 500);
      if (Math.abs(deriv) < 1e-10) break;
      const next = rate - npv / deriv;
      if (!Number.isFinite(next)) break;
      rate = clamp(next, -0.95, 5.0);
    }
    return Number.isFinite(rate) ? clamp(rate * 100, -99, 500) : null;
  }

  /**
   * Fitur A2 & A3: Analitik Realisasi vs Rencana, XIRR berpelindung SAMPEL KECIL,
   * dan detektor asumsi default `4.14` vs produksi.
   */
  function analyzeActualVsPlan(investments = {}, baseInputs = {}, options = {}) {
    const nowDate = options.nowDate instanceof Date ? options.nowDate : new Date();
    const nowMonth = options.nowMonth || (nowDate.getMonth() + 1);
    const nowYear = options.nowYear || nowDate.getFullYear();
    const nowYm = toYm(nowYear, nowMonth);
    const anchorSnapshot = aggregateActualThrough(investments, nowYm, baseInputs);

    const stockPurchases = Array.isArray(investments.stockPurchases) ? investments.stockPurchases : [];
    const etfPurchases = Array.isArray(investments.etfPurchases)
      ? investments.etfPurchases
      : Array.isArray(investments.rdpuPurchases) ? investments.rdpuPurchases : [];
    const btcPurchases = Array.isArray(investments.btcPurchases) ? investments.btcPurchases : [];

    const monthlyTotals = new Map();
    const cashflows = [];
    let minYm = Infinity;

    const addBucket = (ym, key, val) => {
      if (!monthlyTotals.has(ym)) monthlyTotals.set(ym, { ym, stock: 0, etf: 0, btc: 0 });
      monthlyTotals.get(ym)[key] += val;
      if (ym < minYm) minYm = ym;
    };

    stockPurchases.forEach((p) => {
      const ym = toYm(p.year, p.month);
      if (ym > nowYm) return;
      const out = Math.max(0, (Number(p.lotPrice) || 0) * (Number(p.lots) || 0) - (Number(p.dividendAmount) || 0));
      addBucket(ym, "stock", out);
      if (out > 0) cashflows.push({ date: new Date(p.year, p.month - 1, 15), amount: -out });
    });

    etfPurchases.forEach((p) => {
      const ym = toYm(p.year, p.month);
      if (ym > nowYm) return;
      const amt = Number(p.amount) || 0;
      addBucket(ym, "etf", amt);
      if (amt > 0) cashflows.push({ date: new Date(p.year, p.month - 1, 15), amount: -amt });
    });

    btcPurchases.forEach((p) => {
      const ym = toYm(p.year, p.month);
      if (ym > nowYm) return;
      const amt = Number(p.amount) || 0;
      addBucket(ym, "btc", amt);
      if (amt > 0) cashflows.push({ date: new Date(p.year, p.month - 1, 15), amount: -amt });
    });

    const buckets = [...monthlyTotals.values()].sort((a, b) => a.ym - b.ym);
    const activeMonthsCount = buckets.length;
    const minYear = Number.isFinite(minYm) ? Math.floor(minYm / 100) : nowYear;
    const minMonth = Number.isFinite(minYm) ? (minYm % 100) : nowMonth;
    const spanMonths = activeMonthsCount > 0
      ? Math.max(1, (nowYear - minYear) * 12 + (nowMonth - minMonth) + 1)
      : 0;

    const recentWindow = buckets.slice(-12);
    const denom = Math.max(recentWindow.length, 1);
    const avgMonthlyStock = recentWindow.reduce((s, b) => s + b.stock, 0) / denom;
    const avgMonthlyEtf = recentWindow.reduce((s, b) => s + b.etf, 0) / denom;
    const avgMonthlyStockEtf = avgMonthlyStock + avgMonthlyEtf;
    const avgMonthlyBtc = recentWindow.reduce((s, b) => s + b.btc, 0) / denom;
    const avgStockAllocationPct = avgMonthlyStockEtf > 0 ? Math.round((avgMonthlyStock / avgMonthlyStockEtf) * 100) : baseInputs.stockAllocation;

    cashflows.sort((a, b) => a.date - b.date);
    if (anchorSnapshot.totalEstimatedValue > 0 && cashflows.length > 0) {
      cashflows.push({ date: nowDate, amount: anchorSnapshot.totalEstimatedValue });
    }
    const xirrAnnualPct = spanMonths >= 1 && cashflows.length >= 2 ? computeXirrAnnualPct(cashflows) : null;
    const isSmallSample = spanMonths < SMALL_SAMPLE_MIN_COUNT || activeMonthsCount < SMALL_SAMPLE_MIN_COUNT;

    return {
      nowYm,
      nowLabel: formatYmLabel(nowYear, nowMonth),
      activeMonthsCount,
      spanMonths,
      isSmallSample,
      xirrReliable: spanMonths >= SMALL_SAMPLE_MIN_COUNT,
      xirrAnnualPct,
      avgMonthlyStockEtf,
      avgMonthlyBtc,
      avgStockAllocationPct,
      depositDiffPct: baseInputs.monthlyDeposit > 0
        ? ((avgMonthlyStockEtf - baseInputs.monthlyDeposit) / baseInputs.monthlyDeposit) * 100
        : 0,
      btcDepositDiffPct: baseInputs.btcMonthlyContribution > 0
        ? ((avgMonthlyBtc - baseInputs.btcMonthlyContribution) / baseInputs.btcMonthlyContribution) * 100
        : 0,
      isLegacyRdpuDefault414: Math.abs(Number(baseInputs.rdpuReturnAnnual) - 4.14) < 0.001,
      anchorSnapshot,
    };
  }

  /**
   * Fitur D1-lite: Jurnal Prakiraan Ringan (lokal localStorage + Export/Import JSON)
   * dan evaluasi akurasi berlabel `SAMPEL KECIL` hingga jatuh tempo >= 12.
   */
  function loadJournal(storage = globalScope.localStorage) {
    try {
      const raw = storage?.getItem(FORECAST_JOURNAL_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveJournal(entries, storage = globalScope.localStorage) {
    const clean = Array.isArray(entries) ? entries.slice(-120) : [];
    try {
      storage?.setItem(FORECAST_JOURNAL_KEY, JSON.stringify(clean));
    } catch {
      // Abaikan jika penyimpanan browser penuh
    }
    return clean;
  }

  function createForecastSnapshot(investments, baseInputs, prefs, simulateLocked, nowDate = new Date()) {
    const anchorMonth = nowDate.getMonth() + 1;
    const anchorYear = nowDate.getFullYear();
    const anchorYm = toYm(anchorYear, anchorMonth);
    const baseline = aggregateActualThrough(investments, anchorYm, baseInputs);

    const buildTarget = (horizonMonths) => {
      const targetDate = addMonths(anchorYear, anchorMonth, horizonMonths);
      const res = simulateScenarioRange(
        investments,
        baseInputs,
        prefs,
        {
          anchorDate: nowDate,
          anchorMonth,
          anchorYear,
          anchorToActual: true,
          horizonMonthsOverride: horizonMonths,
        },
        simulateLocked,
      );
      return {
        horizonMonths,
        targetYm: toYm(targetDate.year, targetDate.month),
        targetLabel: formatYmLabel(targetDate.year, targetDate.month),
        pessimistic: Math.round(res.pessimistic.finalAsset),
        base: Math.round(res.base.finalAsset),
        optimistic: Math.round(res.optimistic.finalAsset),
      };
    };

    return {
      id: `fc_${anchorYm}_${Date.now()}`,
      createdAt: nowDate.toISOString(),
      anchorYm,
      anchorLabel: formatYmLabel(anchorYear, anchorMonth),
      baselinePortfolioValue: Math.round(baseline.coreValue),
      inputsSummary: {
        monthlyDeposit: baseInputs.monthlyDeposit,
        btcMonthlyContribution: baseInputs.btcMonthlyContribution,
        rdpuReturnAnnual: baseInputs.rdpuReturnAnnual,
        btcReturnAnnual: baseInputs.btcReturnAnnual,
        stockAllocation: baseInputs.stockAllocation,
      },
      targets: {
        m1: buildTarget(1),
        m3: buildTarget(3),
        m6: buildTarget(6),
        m12: buildTarget(12),
      },
    };
  }

  function median(numbers) {
    if (!numbers.length) return null;
    const sorted = [...numbers].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function evaluateForecastJournal(entries = [], investments = {}, baseInputs = {}, nowDate = new Date()) {
    const currentYm = toYm(nowDate.getFullYear(), nowDate.getMonth() + 1);
    const maturedRecords = [];

    entries.forEach((entry) => {
      if (!entry?.targets || typeof entry.targets !== "object") return;
      ["m1", "m3", "m6", "m12"].forEach((key) => {
        const t = entry.targets[key];
        if (!t || !Number.isFinite(t.targetYm) || t.targetYm > currentYm) return;
        const actualSnap = aggregateActualThrough(investments, t.targetYm, baseInputs);
        const actualVal = actualSnap.coreValue;
        const denom = Math.max(actualVal, 1);
        const apePct = (Math.abs(t.base - actualVal) / denom) * 100;
        const signedPct = ((t.base - actualVal) / denom) * 100;
        const inRange = actualVal >= t.pessimistic && actualVal <= t.optimistic;
        maturedRecords.push({
          snapshotId: entry.id,
          anchorLabel: entry.anchorLabel,
          horizonKey: key,
          horizonMonths: t.horizonMonths,
          targetLabel: t.targetLabel,
          targetYm: t.targetYm,
          predictedBase: t.base,
          predictedLow: t.pessimistic,
          predictedHigh: t.optimistic,
          actualVal: Math.round(actualVal),
          apePct,
          signedPct,
          inRange,
        });
      });
    });

    const maturedCount = maturedRecords.length;
    const isSmallSample = maturedCount < SMALL_SAMPLE_MIN_COUNT;
    const apes = maturedRecords.map((r) => r.apePct);
    const signeds = maturedRecords.map((r) => r.signedPct);
    const inCount = maturedRecords.filter((r) => r.inRange).length;

    return {
      totalSnapshots: entries.length,
      maturedCount,
      isSmallSample,
      sampleLabel: isSmallSample
        ? `SAMPEL KECIL (${maturedCount}/${SMALL_SAMPLE_MIN_COUNT} jatuh tempo)`
        : `Sampel Memadai (${maturedCount} jatuh tempo)`,
      mdapePct: maturedCount > 0 ? median(apes) : null,
      mpePct: maturedCount > 0 ? signeds.reduce((s, v) => s + v, 0) / maturedCount : null,
      picpPct: maturedCount > 0 ? (inCount / maturedCount) * 100 : null,
      maturedRecords,
    };
  }

  function mergeImportedJournal(existing = [], importedRaw) {
    const incoming = Array.isArray(importedRaw) ? importedRaw : importedRaw?.snapshots;
    if (!Array.isArray(incoming)) throw new Error("Format JSON jurnal tidak valid.");
    const map = new Map();
    existing.forEach((e) => { if (e?.id) map.set(e.id, e); });
    let added = 0;
    incoming.forEach((e) => {
      if (!e || typeof e !== "object" || !e.id || !e.targets) return;
      if (!map.has(e.id)) added += 1;
      map.set(e.id, e);
    });
    return {
      entries: [...map.values()].sort((a, b) => Number(a.anchorYm || 0) - Number(b.anchorYm || 0)),
      added,
    };
  }

  /**
   * Menghitung jadwal kenaikan setoran bulanan (Saham+ETF, BTC, dan total) per tahun
   * agar daya beli setoran tetap sama setelah terkena laju inflasi tahunan.
   */
  function buildInflationDepositSchedule(rawBaseInputs = {}, rawPrefs = {}, options = {}) {
    const prefs = normalizePrefs(rawPrefs);
    const baseStockEtf = Math.max(0, Math.round(Number(rawBaseInputs.monthlyDeposit) || 0));
    const baseBtc = Math.max(0, Math.round(Number(rawBaseInputs.btcMonthlyContribution) || 0));
    const baseTotal = baseStockEtf + baseBtc;
    const inflationAnnualPct = prefs.inflationAnnualPct;
    const nowDate = options.nowDate instanceof Date ? options.nowDate : new Date();
    const startYear = Number(rawBaseInputs.startYear) || nowDate.getFullYear();
    const baseYear = Number.isFinite(Number(options.baseYear))
      ? Math.round(Number(options.baseYear))
      : Math.max(nowDate.getFullYear(), startYear);
    const yearsCount = clamp(Math.ceil((Number(rawBaseInputs.durationMonths) || 180) / 12), 1, 50);

    if (baseTotal <= 0) {
      return {
        baseYear,
        yearsCount,
        inflationAnnualPct,
        baseStockEtf,
        baseBtc,
        baseTotal: 0,
        nextYearRow: null,
        finalYearRow: null,
        rows: [],
      };
    }

    const rows = [];
    for (let offset = 0; offset <= yearsCount; offset += 1) {
      const factor = Math.pow(1 + inflationAnnualPct / 100, offset);
      const monthlyStockEtf = offset === 0 ? baseStockEtf : Math.round(baseStockEtf * factor);
      const monthlyBtc = offset === 0 ? baseBtc : Math.round(baseBtc * factor);
      const monthlyTotal = monthlyStockEtf + monthlyBtc;
      rows.push({
        yearOffset: offset,
        year: baseYear + offset,
        isBase: offset === 0,
        factor,
        monthlyStockEtf,
        monthlyBtc,
        monthlyTotal,
        deltaMonthly: monthlyTotal - baseTotal,
        cumulativeInflationPct: (factor - 1) * 100,
      });
    }

    return {
      baseYear,
      yearsCount,
      inflationAnnualPct,
      baseStockEtf,
      baseBtc,
      baseTotal,
      nextYearRow: rows[1] || rows[0],
      finalYearRow: rows[rows.length - 1],
      rows,
    };
  }

  // Penghubung antarmuka DOM untuk panel proyeksi realistis (#panelRealismSection).
  let uiPrefs = loadPrefs();
  let uiJournal = loadJournal();
  let activeRealismTab = "inflation";
  let lastOverlayState = null;

  function formatPctId(value, digits = 1, signed = false) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "-";
    const sign = signed && n > 0 ? "+" : "";
    return `${sign}${n.toFixed(digits).replace(".", ",")}%`;
  }

  function switchRealismTab(nextTab) {
    const valid = nextTab === "journal" || nextTab === "costs" ? nextTab : "inflation";
    activeRealismTab = valid;
    const panelMap = {
      inflation: "#realismTabInflation",
      journal: "#realismTabJournal",
      costs: "#realismTabCosts",
    };
    document.querySelectorAll("#panelRealismSection [data-realism-tab]").forEach((btn) => {
      const isActive = btn.getAttribute("data-realism-tab") === valid;
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });
    Object.entries(panelMap).forEach(([key, sel]) => {
      const panel = document.querySelector(sel);
      if (panel) panel.classList.toggle("hidden", key !== valid);
    });
  }

  function renderGrowthChartWithRange(chart, rangeResult, prefs) {
    if (!chart || !chart.data) return;
    const baseRes = rangeResult.base;
    if (!prefs.showScenarioRange) {
      chart.data.labels = baseRes.chartYears;
      chart.data.datasets = [
        {
          label: "Total Modal",
          data: baseRes.chartContributions,
          borderColor: "#dc2626",
          backgroundColor: "rgba(220, 38, 38, 0.10)",
          borderWidth: 2.5,
          pointRadius: 2.5,
          tension: 0.25,
        },
        {
          label: "Pertumbuhan Total Aset",
          data: baseRes.chartAssets,
          borderColor: "#059669",
          backgroundColor: "rgba(5, 150, 105, 0.12)",
          borderWidth: 2.5,
          pointRadius: 2.5,
          tension: 0.25,
          fill: true,
        },
      ];
      if (chart.options?.scales?.y) chart.options.scales.y.beginAtZero = true;
      chart.update();
      return;
    }

    chart.data.labels = baseRes.chartYears;
    chart.data.datasets = [
      {
        label: "Total Modal",
        data: baseRes.chartContributions,
        borderColor: "#dc2626",
        backgroundColor: "rgba(220, 38, 38, 0.08)",
        borderWidth: 2,
        pointRadius: 2,
        tension: 0.25,
      },
      {
        label: "Optimis (Batas atas)",
        data: rangeResult.optimistic.chartAssets,
        borderColor: "#10b981",
        backgroundColor: "rgba(16, 185, 129, 0.06)",
        borderDash: [6, 4],
        borderWidth: 1.8,
        pointRadius: 1.5,
        tension: 0.25,
        fill: false,
      },
      {
        label: "Pesimis (Batas bawah)",
        data: rangeResult.pessimistic.chartAssets,
        borderColor: "#d97706",
        backgroundColor: "rgba(16, 185, 129, 0.12)",
        borderDash: [4, 4],
        borderWidth: 1.8,
        pointRadius: 1.5,
        tension: 0.25,
        fill: "-1",
      },
      {
        label: baseRes.isAnchored ? "Utama (Dari tabungan kini)" : "Utama (Sesuai rencana)",
        data: baseRes.chartAssets,
        borderColor: "#047857",
        backgroundColor: "rgba(4, 120, 87, 0.10)",
        borderWidth: 2.6,
        pointRadius: 2.5,
        tension: 0.25,
        fill: false,
      },
    ];
    if (chart.options?.scales?.y) chart.options.scales.y.beginAtZero = true;
    chart.update();
  }

  function renderScenarioCards(rangeResult, bridge) {
    const host = document.querySelector("#realismScenarioCards");
    if (!host) return;
    const cards = [
      {
        key: "pessimistic",
        title: "Pesimis",
        badge: "Batas bawah",
        badgeCls: "badge-amber",
        extraCls: "",
        res: rangeResult.pessimistic,
      },
      {
        key: "base",
        title: "Utama",
        badge: "Sesuai rencana",
        badgeCls: "badge-blue",
        extraCls: " is-base",
        res: rangeResult.base,
      },
      {
        key: "optimistic",
        title: "Optimis",
        badge: "Batas atas",
        badgeCls: "badge-emerald",
        extraCls: "",
        res: rangeResult.optimistic,
      },
    ].map((item) => ({
      ...item,
      ov: applyRealismOverlay(item.res, rangeResult.baseInputs, uiPrefs),
    }));

    host.innerHTML = cards.map((item) => {
      const ov = item.ov;
      const mainText = bridge.fmtCompact(ov.adjustedFinalNominal);
      const mainTitle = bridge.formatMoney(ov.adjustedFinalNominal);
      const realText = bridge.fmtCompact(ov.adjustedFinalReal);
      const frictionText = bridge.fmtCompact(ov.totalFriction);
      const profitClass = ov.adjustedNetProfitNominal >= 0 ? "positive" : "negative";
      const subHero = uiPrefs.showRealValues
        ? `Setara <strong>${realText}</strong> uang hari ini`
        : `Untung bersih <strong>${bridge.fmtCompact(ov.adjustedNetProfitNominal)}</strong>`;
      const divVal = uiPrefs.showRealValues ? ov.adjustedPassiveMonthlyReal : ov.adjustedPassiveMonthlyNominal;
      const divLabel = uiPrefs.showRealValues ? "Dividen/bln (riil)" : "Dividen/bln";
      const rightLabel = ov.applied ? "Est. biaya &amp; pajak" : "Nilai kotor";
      const rightVal = ov.applied ? frictionText : bridge.fmtCompact(item.res.finalAsset);
      const rightTitle = ov.applied ? bridge.formatMoney(ov.totalFriction) : bridge.formatMoney(item.res.finalAsset);

      return `
        <article class="realism-scenario-card${item.extraCls}">
          <div class="realism-scenario-top">
            <span class="realism-scenario-name">${item.title}</span>
            <span class="badge ${item.badgeCls}">${item.badge}</span>
          </div>
          <strong class="realism-scenario-figure ${profitClass} num" title="${mainTitle}">${mainText}</strong>
          <div class="realism-scenario-real num">${subHero}</div>
          <div class="realism-scenario-meta">
            <div>
              <span>${divLabel}</span>
              <strong class="num" title="${bridge.formatMoney(divVal)}">${bridge.fmtCompact(divVal)}</strong>
            </div>
            <div>
              <span>${rightLabel}</span>
              <strong class="num" title="${rightTitle}">${rightVal}</strong>
            </div>
          </div>
        </article>
      `;
    }).join("");

    const [, base] = cards;
    const heroFinalEl = document.querySelector("#kpiFinalAsset");
    if (heroFinalEl) {
      heroFinalEl.textContent = bridge.fmtCompact(base.ov.adjustedFinalNominal);
      heroFinalEl.title = base.ov.applied
        ? `${bridge.formatMoney(base.ov.adjustedFinalNominal)} (Skenario Utama setelah est. pajak & biaya ${bridge.formatMoney(base.ov.totalFriction)})`
        : `${bridge.formatMoney(base.ov.adjustedFinalNominal)} (Skenario Utama setelah fee jual 0,35%)`;
      heroFinalEl.classList.toggle("positive", base.ov.adjustedNetProfitNominal >= 0);
      heroFinalEl.classList.toggle("negative", base.ov.adjustedNetProfitNominal < 0);
    }
    const heroSubEl = document.querySelector("#kpiFinalAssetSub");
    if (heroSubEl) {
      heroSubEl.textContent = base.ov.applied
        ? "setelah pajak & biaya (utama)"
        : "setelah fee jual 0,35% (utama)";
      heroSubEl.title = base.ov.applied
        ? `Skenario Utama sudah dipotong estimasi biaya & pajak sebesar ${bridge.formatMoney(base.ov.totalFriction)}`
        : "Mode potongan biaya & pajak sedang nonaktif (hanya dipotong fee jual 0,35%)";
    }
    const heroMultEl = document.querySelector("#kpiMultiple");
    if (heroMultEl) {
      const mult = base.ov.adjustedFinalNominal / Math.max(base.res.totalContribution, 1);
      heroMultEl.textContent = `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(mult)}x`;
      heroMultEl.title = base.ov.applied
        ? "Rasio Aset Akhir Skenario Utama (setelah est. pajak & biaya) terhadap Total Modal"
        : "Rasio Aset Akhir Skenario Utama (setelah fee jual 0,35%) terhadap Total Modal";
    }

    const summaryHost = document.querySelector("#realismPlainSummary");
    if (summaryHost) {
      const [pess, base, opt] = cards;
      const statusNote = base.ov.applied ? "(setelah biaya &amp; pajak)" : "(angka kotor)";
      const riskNote = pess.ov.adjustedNetProfitNominal < 0 ? " · Pesimis di bawah modal" : "";
      summaryHost.innerHTML = `Total modal <strong>${bridge.fmtCompact(base.res.totalContribution)}</strong> · Perkiraan akhir <strong>${bridge.fmtCompact(pess.ov.adjustedFinalNominal)}</strong> s.d. <strong>${bridge.fmtCompact(opt.ov.adjustedFinalNominal)}</strong> ${statusNote}${riskNote}`;
    }

    const anchorMeta = document.querySelector("#realismAnchorMeta");
    if (anchorMeta) {
      const info = rangeResult.base.anchorInfo || {};
      const parts = [];
      if (rangeResult.base.isAnchored) {
        parts.push(`Mulai dari posisi ${info.anchorLabel} (${bridge.fmtCompact(info.coreValue)}) · lanjut ${info.forwardMonths} bln`);
      } else {
        parts.push("Mulai dari Rp 0 sesuai jadwal awal");
      }
      if (Array.isArray(info.nonCoreTickers) && info.nonCoreTickers.length > 0) {
        parts.push(`${info.nonCoreTickers.join(", ")} belum masuk simulasi`);
      }
      anchorMeta.textContent = parts.join(" · ");
    }
  }

  function renderInflationDepositPanel(inputs, prefs, bridge) {
    const box = document.querySelector("#realismInflationDepositBox");
    if (!box) return;
    const sched = buildInflationDepositSchedule(inputs, prefs, { nowDate: new Date() });

    if (sched.baseTotal <= 0) {
      box.innerHTML = `<div class="empty-box" role="status">Belum ada nominal setoran bulanan di simulator. Isi Setoran Bulanan atau Setoran BTC di panel kiri untuk melihat tabel penyesuaian inflasi.</div>`;
      return;
    }

    const rowsHtml = sched.rows.map((r) => {
      const yearCell = r.isBase
        ? `<span class="realism-year-cell"><strong>${r.year}</strong> <span class="badge badge-secondary">Dasar</span></span>`
        : r.yearOffset === 1
        ? `<span class="realism-year-cell"><strong>${r.year}</strong> <span class="badge badge-blue">Tahun depan</span></span>`
        : `<strong>${r.year}</strong> <small style="color:var(--realism-muted)">+${r.yearOffset} thn</small>`;
      const deltaCell = r.isBase
        ? `<span style="color:var(--realism-muted)">Dasar</span>`
        : `+${bridge.formatMoney(r.deltaMonthly)} <small style="color:var(--realism-muted)">(+${formatPctId(r.cumulativeInflationPct, 1)})</small>`;
      return `
        <tr${r.yearOffset === 1 ? ' class="realism-row-next"' : ""}>
          <td>${yearCell}</td>
          <td class="right num">${bridge.formatMoney(r.monthlyStockEtf)}</td>
          <td class="right num">${bridge.formatMoney(r.monthlyBtc)}</td>
          <td class="right num"><strong>${bridge.formatMoney(r.monthlyTotal)}</strong></td>
          <td class="right num">${deltaCell}</td>
        </tr>
      `;
    }).join("");

    box.innerHTML = `
      <div class="realism-status-bar" style="margin-bottom:10px;">
        <span>Agar nilai setoran tetap setara <strong>${bridge.formatMoney(sched.baseTotal)}/bln</strong> hari ini (inflasi <strong>${formatPctId(sched.inflationAnnualPct, 1)}/thn</strong>).</span>
        <button class="btn btn-outline btn-sm" id="btnJumpToInflationInput" type="button">Ubah inflasi</button>
      </div>
      <div class="realism-stat-grid" style="margin-bottom:12px;">
        <div class="mini-stat">
          <span>Setoran dasar (${sched.baseYear})</span>
          <strong class="num">${bridge.formatMoney(sched.baseTotal)} / bln</strong>
          <small class="realism-meaning">Saham+ETF ${bridge.fmtCompact(sched.baseStockEtf)} · BTC ${bridge.fmtCompact(sched.baseBtc)}</small>
        </div>
        <div class="mini-stat">
          <span>Target tahun depan (${sched.nextYearRow.year})</span>
          <strong class="num">${bridge.formatMoney(sched.nextYearRow.monthlyTotal)} / bln</strong>
          <small class="realism-meaning">Naik +${bridge.formatMoney(sched.nextYearRow.deltaMonthly)}/bln (+${formatPctId(sched.nextYearRow.cumulativeInflationPct, 1)})</small>
        </div>
        <div class="mini-stat">
          <span>Target akhir (${sched.finalYearRow.year})</span>
          <strong class="num">${bridge.formatMoney(sched.finalYearRow.monthlyTotal)} / bln</strong>
          <small class="realism-meaning">Naik +${bridge.formatMoney(sched.finalYearRow.deltaMonthly)}/bln (+${formatPctId(sched.finalYearRow.cumulativeInflationPct, 1)})</small>
        </div>
      </div>
      <div class="table-wrap scroll-y" style="max-height:290px;">
        <table aria-label="Jadwal kenaikan setoran tahunan mengikuti inflasi">
          <thead>
            <tr>
              <th>Tahun</th>
              <th class="right">Saham + ETF / bln</th>
              <th class="right">BTC / bln</th>
              <th class="right">Total setoran / bln</th>
              <th class="right">Kenaikan vs ${sched.baseYear}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <small class="realism-meaning" style="margin-top:8px;">Panduan jadwal setoran agar daya beli tetap. Grafik dan skenario di atas tetap memakai setoran nominal tetap dari panel kiri.</small>
    `;

    document.querySelector("#btnJumpToInflationInput")?.addEventListener("click", () => {
      switchRealismTab("costs");
      const inputEl = document.querySelector("#realInflationPct");
      if (inputEl) {
        inputEl.focus();
        inputEl.select?.();
      }
    });
  }

  function renderJournalPanel(bridge) {
    const countBadge = document.querySelector("#realismJournalCountBadge");
    if (countBadge) countBadge.textContent = String(uiJournal.length);

    const host = document.querySelector("#realismJournalBox");
    if (!host) return;
    const state = bridge.getState();
    const inputs = bridge.getInputs();
    const evalRes = evaluateForecastJournal(uiJournal, state.investments, inputs, new Date());
    const sampleBadge = evalRes.isSmallSample
      ? `<span class="badge badge-amber">SAMPEL KECIL (${evalRes.maturedCount}/${SMALL_SAMPLE_MIN_COUNT} jatuh tempo)</span>`
      : `<span class="badge badge-emerald">Sampel memadai (${evalRes.maturedCount} jatuh tempo)</span>`;

    const mdapeHint = evalRes.mdapePct === null
      ? "Makin dekat 0%, makin tepat"
      : `Selisih rata-rata sekitar ${formatPctId(evalRes.mdapePct, 1)}`;

    let biasHint = "+ ketinggian · - kerendahan";
    if (evalRes.mpePct !== null) {
      if (evalRes.mpePct > 2) biasHint = "Cenderung ketinggian (+)";
      else if (evalRes.mpePct < -2) biasHint = "Cenderung kerendahan (-)";
      else biasHint = "Arah tebakan seimbang";
    }

    const picpHint = evalRes.picpPct === null
      ? "Target sehat 70% s.d. 90%"
      : `${evalRes.picpPct.toFixed(0)}% nyata masuk rentang`;

    const rowsHtml = uiJournal.slice().reverse().map((entry) => `
      <tr>
        <td><strong>${bridge.escapeHtml(entry.anchorLabel)}</strong><br><small style="color:var(--realism-muted)">${String(entry.createdAt || "").slice(0, 10)}</small></td>
        <td class="right num">${bridge.fmtCompact(entry.baselinePortfolioValue)}</td>
        <td class="right num">${bridge.fmtCompact(entry.targets?.m1?.base)} <small style="color:var(--realism-muted)">(${bridge.fmtCompact(entry.targets?.m1?.pessimistic)} s.d. ${bridge.fmtCompact(entry.targets?.m1?.optimistic)})</small></td>
        <td class="right num">${bridge.fmtCompact(entry.targets?.m6?.base)}</td>
        <td class="right num">${bridge.fmtCompact(entry.targets?.m12?.base)}</td>
        <td class="right"><button class="btn btn-destructive-ghost btn-sm" data-del-forecast="${bridge.escapeHtml(entry.id)}" type="button">Hapus</button></td>
      </tr>
    `).join("") || `<tr><td colspan="6"><div class="empty-box">Belum ada catatan. Klik "Simpan catatan bulan ini" sebulan sekali untuk memantau ketepatan simulasi.</div></td></tr>`;

    host.innerHTML = `
      <div class="realism-status-bar" style="margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          ${sampleBadge}
          <span class="realism-meaning">Disimpan di browser ini</span>
        </div>
        <div class="row-actions" style="gap:6px;flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" id="btnSaveForecastSnap" type="button">Simpan catatan bulan ini</button>
          <button class="btn btn-outline btn-sm" id="btnExportForecastJson" type="button" ${uiJournal.length === 0 ? "disabled" : ""}>Ekspor JSON</button>
          <label class="btn btn-outline btn-sm realism-file-label">
            <input id="inputImportForecastJson" type="file" accept="application/json,.json" class="sr-only-input" />
            Impor JSON
          </label>
        </div>
      </div>
      <div class="realism-stat-grid" style="margin-bottom:12px;">
        <div class="mini-stat">
          <span>Rata-rata meleset (MdAPE)</span>
          <strong class="num">${evalRes.mdapePct !== null ? formatPctId(evalRes.mdapePct, 1) : "-"}</strong>
          <small class="realism-meaning">${mdapeHint}</small>
        </div>
        <div class="mini-stat">
          <span>Arah tebakan (Bias)</span>
          <strong class="num">${evalRes.mpePct !== null ? formatPctId(evalRes.mpePct, 1, true) : "-"}</strong>
          <small class="realism-meaning">${biasHint}</small>
        </div>
        <div class="mini-stat">
          <span>Masuk rentang (PICP)</span>
          <strong class="num">${evalRes.picpPct !== null ? `${evalRes.picpPct.toFixed(0)}%` : "-"}</strong>
          <small class="realism-meaning">${picpHint}</small>
        </div>
      </div>
      <div class="table-wrap scroll-y" style="max-height:220px;">
        <table>
          <thead>
            <tr>
              <th>Bulan dicatat</th>
              <th class="right">Nilai awal</th>
              <th class="right">Tebakan 1 bln</th>
              <th class="right">6 bln</th>
              <th class="right">12 bln</th>
              <th class="right">Aksi</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;

    document.querySelector("#btnSaveForecastSnap")?.addEventListener("click", () => {
      const snap = createForecastSnapshot(bridge.getState().investments, bridge.getInputs(), uiPrefs, bridge.simulateLocked, new Date());
      uiJournal = saveJournal([...uiJournal, snap]);
      renderJournalPanel(bridge);
      bridge.showToast(`Catatan ${snap.anchorLabel} tersimpan.`, "success");
    });

    document.querySelector("#btnExportForecastJson")?.addEventListener("click", () => {
      const payload = JSON.stringify({ exportedAt: new Date().toISOString(), disclaimer: REALISM_DISCLAIMER_TEXT, snapshots: uiJournal }, null, 2);
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jurnal-prakiraan-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.querySelector("#inputImportForecastJson")?.addEventListener("change", async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const merged = mergeImportedJournal(uiJournal, parsed);
        uiJournal = saveJournal(merged.entries);
        renderJournalPanel(bridge);
        bridge.showToast(`Impor selesai (+${merged.added} catatan baru).`, "success");
      } catch (err) {
        bridge.showToast(`Impor gagal: ${err.message}`, "info");
      } finally {
        ev.target.value = "";
      }
    });

    host.querySelectorAll("[data-del-forecast]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-del-forecast");
        uiJournal = saveJournal(uiJournal.filter((item) => item.id !== id));
        renderJournalPanel(bridge);
      });
    });
  }

  function syncPrefsControlsToDom() {
    const mapping = [
      ["#flagAnchorToActual", "anchorToActual", "checked"],
      ["#flagShowScenarioRange", "showScenarioRange", "checked"],
      ["#flagApplyRealismOverlay", "applyRealismOverlay", "checked"],
      ["#flagShowRealValues", "showRealValues", "checked"],
      ["#realInflationPct", "inflationAnnualPct", "value"],
      ["#realStockBuyFeePct", "stockBuyFeePct", "value"],
      ["#realStockSellFeePct", "stockSellFeePct", "value"],
      ["#realStockDivTaxPct", "stockDividendTaxPct", "value"],
      ["#realUsFxInPct", "usFxInFeePct", "value"],
      ["#realUsFxOutPct", "usFxOutFeePct", "value"],
      ["#realUsDivTaxPct", "usDividendWithholdingPct", "value"],
      ["#realUsCgTaxPct", "usCapitalGainTaxPct", "value"],
      ["#realBtcBuyFeePct", "btcBuyFeePct", "value"],
      ["#realBtcSellFeeTaxPct", "btcSellFeeAndTaxPct", "value"],
    ];
    mapping.forEach(([sel, key, prop]) => {
      const el = document.querySelector(sel);
      if (!el) return;
      el[prop] = prop === "checked" ? Boolean(uiPrefs[key]) : String(uiPrefs[key]);
    });
  }

  function readPrefsFromDom() {
    const val = (sel, fallback) => {
      const el = document.querySelector(sel);
      return el ? numOrDefault(el.value, fallback) : fallback;
    };
    const chk = (sel, fallback) => {
      const el = document.querySelector(sel);
      return el ? Boolean(el.checked) : fallback;
    };
    uiPrefs = savePrefs({
      ...uiPrefs,
      anchorToActual: chk("#flagAnchorToActual", uiPrefs.anchorToActual),
      showScenarioRange: chk("#flagShowScenarioRange", uiPrefs.showScenarioRange),
      applyRealismOverlay: chk("#flagApplyRealismOverlay", uiPrefs.applyRealismOverlay),
      showRealValues: chk("#flagShowRealValues", uiPrefs.showRealValues),
      inflationAnnualPct: val("#realInflationPct", uiPrefs.inflationAnnualPct),
      stockBuyFeePct: val("#realStockBuyFeePct", uiPrefs.stockBuyFeePct),
      stockSellFeePct: val("#realStockSellFeePct", uiPrefs.stockSellFeePct),
      stockDividendTaxPct: val("#realStockDivTaxPct", uiPrefs.stockDividendTaxPct),
      usFxInFeePct: val("#realUsFxInPct", uiPrefs.usFxInFeePct),
      usFxOutFeePct: val("#realUsFxOutPct", uiPrefs.usFxOutFeePct),
      usDividendWithholdingPct: val("#realUsDivTaxPct", uiPrefs.usDividendWithholdingPct),
      usCapitalGainTaxPct: val("#realUsCgTaxPct", uiPrefs.usCapitalGainTaxPct),
      btcBuyFeePct: val("#realBtcBuyFeePct", uiPrefs.btcBuyFeePct),
      btcSellFeeAndTaxPct: val("#realBtcSellFeeTaxPct", uiPrefs.btcSellFeeAndTaxPct),
    });
  }

  function bindRealismEvents(bridge) {
    const controlsWrap = document.querySelector("#panelRealismSection");
    if (!controlsWrap) return;
    if (controlsWrap.dataset?.realismBound === "1") {
      syncPrefsControlsToDom();
      switchRealismTab(activeRealismTab);
      return;
    }
    if (controlsWrap.dataset) controlsWrap.dataset.realismBound = "1";
    syncPrefsControlsToDom();
    switchRealismTab(activeRealismTab);

    controlsWrap.querySelectorAll("input[data-realism-control]").forEach((input) => {
      input.addEventListener("change", () => {
        readPrefsFromDom();
        bridge.refreshSimulatorView();
      });
    });

    const tabButtons = [...controlsWrap.querySelectorAll("[data-realism-tab]")];
    tabButtons.forEach((btn, idx) => {
      btn.addEventListener("click", () => {
        switchRealismTab(btn.getAttribute("data-realism-tab"));
      });
      btn.addEventListener("keydown", (ev) => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(ev.key) || !tabButtons.length) return;
        ev.preventDefault();
        let nextIdx = idx;
        if (ev.key === "ArrowRight") nextIdx = (idx + 1) % tabButtons.length;
        else if (ev.key === "ArrowLeft") nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
        else if (ev.key === "Home") nextIdx = 0;
        else if (ev.key === "End") nextIdx = tabButtons.length - 1;
        const targetBtn = tabButtons[nextIdx];
        switchRealismTab(targetBtn.getAttribute("data-realism-tab"));
        targetBtn.focus();
      });
    });

    const helpBtn = document.querySelector("#btnToggleRealismHelp");
    const helpDrawer = document.querySelector("#realismHelpDrawer");
    if (helpBtn && helpDrawer) {
      const setHelpOpen = (open) => {
        helpDrawer.classList.toggle("hidden", !open);
        helpBtn.setAttribute("aria-expanded", open ? "true" : "false");
      };
      helpBtn.addEventListener("click", () => {
        setHelpOpen(helpDrawer.classList.contains("hidden"));
      });
      controlsWrap.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && !helpDrawer.classList.contains("hidden")) {
          setHelpOpen(false);
          helpBtn.focus();
        }
      });
    }

    document.querySelector("#btnResetRealismDefaults")?.addEventListener("click", () => {
      uiPrefs = savePrefs(DEFAULT_REALISM_PREFS);
      syncPrefsControlsToDom();
      bridge.refreshSimulatorView();
      bridge.showToast("Asumsi inflasi, biaya, dan pajak dikembalikan ke angka aman.", "info");
    });
  }

  function handleProjectionUpdate(payload) {
    const bridge = globalScope.__catatanKasBridge;
    if (!bridge || !bridge.getIsInvestmentsOnlyLayout()) return;
    bindRealismEvents(bridge);
    const state = bridge.getState();
    const inputs = payload?.inputs || bridge.getInputs();
    const chart = payload?.chart || bridge.getGrowthChart();

    const rangeResult = simulateScenarioRange(
      state.investments,
      inputs,
      uiPrefs,
      { anchorToActual: uiPrefs.anchorToActual, nowDate: new Date() },
      bridge.simulateLocked,
    );
    lastOverlayState = rangeResult;
    renderGrowthChartWithRange(chart, rangeResult, uiPrefs);
    renderScenarioCards(rangeResult, bridge);

    renderInflationDepositPanel(inputs, uiPrefs, bridge);
    renderJournalPanel(bridge);
  }

  globalScope.initProjectionRealism = function initProjectionRealism() {
    const bridge = globalScope.__catatanKasBridge;
    if (!bridge || !bridge.getIsInvestmentsOnlyLayout()) return;
    bindRealismEvents(bridge);
  };

  globalScope.onProjectionRealismUpdate = handleProjectionUpdate;

  // Inisialisasi otomatis apabila modul dimuat sesudah app.js
  if (globalScope.__catatanKasBridge) {
    globalScope.initProjectionRealism();
    handleProjectionUpdate({});
  }

  // API bersih untuk pengujian Node / integrasi
  globalScope.ProjectionRealism = {
    REALISM_PREFS_KEY,
    FORECAST_JOURNAL_KEY,
    REALISM_DISCLAIMER_TEXT,
    SMALL_SAMPLE_MIN_COUNT,
    DEFAULT_REALISM_PREFS,
    normalizePrefs,
    loadPrefs,
    savePrefs,
    aggregateActualThrough,
    simulateAnchoredProjection,
    simulateScenarioRange,
    applyRealismOverlay,
    computeXirrAnnualPct,
    analyzeActualVsPlan,
    loadJournal,
    saveJournal,
    createForecastSnapshot,
    evaluateForecastJournal,
    mergeImportedJournal,
    buildInflationDepositSchedule,
    getLastOverlayState: () => lastOverlayState,
  };
})(typeof window !== "undefined" ? window : globalThis);
