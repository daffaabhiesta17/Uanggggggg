import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const OUT_DIR = "C:\\Users\\daffa\\.gemini\\antigravity\\brain\\4807bbcb-74b3-4a4d-8ed2-bd469be254b0\\scratch\\audit_final";
const PROF_DIR = "C:\\Users\\daffa\\.gemini\\antigravity\\brain\\4807bbcb-74b3-4a4d-8ed2-bd469be254b0\\scratch\\chrome_prof2";
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.rmSync(PROF_DIR, { recursive: true, force: true });
fs.mkdirSync(PROF_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener("open", res);
      this.ws.addEventListener("error", rej);
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalExpr(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || "Eval error");
    return r.result.value;
  }
  async setViewport(width, height) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  }
  async shot(filename) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT_DIR, filename), Buffer.from(data, "base64"));
  }
  close() {
    this.ws.close();
  }
}

const chrome = spawn(CHROME_PATH, [
  "--headless=new",
  "--disable-gpu",
  "--remote-debugging-port=9230",
  `--user-data-dir=${PROF_DIR}`,
  "--no-first-run",
  "--no-default-browser-check",
  "about:blank",
], { stdio: "ignore" });

try {
  let target = null;
  for (let i = 0; i < 30; i++) {
    try {
      const list = await fetch("http://127.0.0.1:9230/json/list").then((r) => r.json());
      target = list.find((t) => t.type === "page");
      if (target) break;
    } catch {}
    await sleep(250);
  }
  if (!target) throw new Error("Chrome CDP target not ready");

  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  const STYLE_SCRIPT = `(() => {
    const props = ["fontFamily", "fontSize", "color", "background", "padding", "margin", "border", "borderRadius", "display"];
    const out = {};
    document.querySelectorAll("[id]").forEach((el) => {
      const cs = getComputedStyle(el);
      const row = {};
      for (const p of props) row[p] = cs[p];
      out[el.id] = row;
    });
    return out;
  })()`;

  const KPI_OVERFLOW_SCRIPT = `(() => {
    return [...document.querySelectorAll(".kpi-card .kpi-value")].map((el) => {
      const card = el.closest(".kpi-card");
      const er = el.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      const visible = cr.width > 0;
      return {
        id: el.id,
        visible,
        text: el.textContent.trim(),
        title: el.getAttribute("title") || "",
        fontSize: getComputedStyle(el).fontSize,
        elRight: Math.round(er.right),
        cardRight: Math.round(cr.right),
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
        overflows: visible && (el.scrollWidth > el.clientWidth + 1 || er.right > cr.right - 2),
      };
    });
  })()`;

  async function runPage(url, prefix, waitSync) {
    await cdp.setViewport(1440, 900);
    await cdp.send("Page.navigate", { url });
    await sleep(1400);
    await cdp.evalExpr(`localStorage.removeItem("sidebar-collapsed"); localStorage.removeItem("catatan-kas-theme");`);
    await cdp.send("Page.reload", { ignoreCache: true });
    await sleep(1400);
    if (waitSync) {
      for (let i = 0; i < 20; i++) {
        const st = await cdp.evalExpr(`document.querySelector("#syncStatusText")?.textContent`);
        if (st && st.includes("Cloud")) break;
        await sleep(250);
      }
      await sleep(500);
    }

    const styles = { d1440: {}, m390: {} };
    const kpiOverflow = { d1440: {}, d1000: {}, m390: {} };
    const tabs = [
      { key: "p1", tab: "simulator" },
      { key: "p2", tab: "actual" },
      { key: "tools", tab: "analysis" },
    ];

    for (const t of tabs) {
      await cdp.evalExpr(`document.querySelector('.tab-trigger[data-tab="${t.tab}"]')?.click(); window.scrollTo(0, 0);`);
      await sleep(450);
      await cdp.shot(`${prefix}_1440_${t.key}.png`);
      styles.d1440[t.key] = await cdp.evalExpr(STYLE_SCRIPT);
      if (t.key !== "tools") kpiOverflow.d1440[t.key] = await cdp.evalExpr(KPI_OVERFLOW_SCRIPT);
    }

    await cdp.setViewport(1000, 800);
    await sleep(300);
    for (const t of tabs.slice(0, 2)) {
      await cdp.evalExpr(`document.querySelector('.tab-trigger[data-tab="${t.tab}"]')?.click(); window.scrollTo(0, 0);`);
      await sleep(400);
      await cdp.shot(`${prefix}_1000_${t.key}.png`);
      kpiOverflow.d1000[t.key] = await cdp.evalExpr(KPI_OVERFLOW_SCRIPT);
    }

    await cdp.setViewport(390, 844);
    await sleep(300);
    for (const t of tabs) {
      await cdp.evalExpr(`document.querySelector('.tab-trigger[data-tab="${t.tab}"]')?.click(); window.scrollTo(0, 0);`);
      await sleep(400);
      await cdp.shot(`${prefix}_390_${t.key}.png`);
      styles.m390[t.key] = await cdp.evalExpr(STYLE_SCRIPT);
      if (t.key !== "tools") kpiOverflow.m390[t.key] = await cdp.evalExpr(KPI_OVERFLOW_SCRIPT);
    }

    return { styles, kpiOverflow };
  }

  const mockupRes = await runPage("http://localhost:4173/mockup-investasi.html", "mockup", false);
  const indexRes = await runPage("http://localhost:4173/index.html", "index", true);

  // Audit 3 dynamic markup + Audit 4 functional Tools check on index.html (1440x900)
  await cdp.setViewport(1440, 900);
  await cdp.evalExpr(`document.querySelector('.tab-trigger[data-tab="simulator"]')?.click()`);
  await sleep(300);
  const dynamicMarkupAudit = await cdp.evalExpr(`({
    syncStatusClass: document.querySelector("#syncStatus")?.className,
    syncDotCount: document.querySelectorAll("#syncStatus .pulse-dot").length,
    histRowClass: document.querySelector("#simHistoryBody tr")?.className,
    histActualCellClass: document.querySelector("#simHistoryBody tr td:nth-child(2) > div")?.className || null,
    histActualCellText: document.querySelector("#simHistoryBody tr td:nth-child(2)")?.innerText.replace(/\\s+/g, " ").trim(),
    divRowClass: document.querySelector("#simDividendBody tr")?.className,
    stockRowBtns: [...document.querySelectorAll("#actualStockBody tr:first-child button")].map(b => b.className),
    tickerChipClasses: [...document.querySelectorAll("#tickerChips > span")].map(s => s.className),
    emptyBoxInDiv: Boolean(document.querySelector("#simDividendBody .empty-box")),
    badgeTitles: {
      kpiMultiple: document.querySelector("#kpiMultiple")?.getAttribute("title") || "",
      chartMultipleBadge: document.querySelector("#chartMultipleBadge")?.getAttribute("title") || "",
      stratRoiBadge: document.querySelector("#stratRoiBadge")?.getAttribute("title") || "",
    },
  })`);

  // Test toast + Tools functional check
  const toolsCheck = await cdp.evalExpr(`(() => {
    document.querySelector('.tab-trigger[data-tab="analysis"]')?.click();
    // 1. Kalkulator Komposisi
    const ks = document.querySelector("#kalcSaham");
    const ke = document.querySelector("#kalcEtf");
    ks.value = "40.000.000"; ks.dispatchEvent(new Event("input", { bubbles: true }));
    ke.value = "60.000.000"; ke.dispatchEvent(new Event("input", { bubbles: true }));
    const kalcText = document.querySelector("#kalcOutput").innerText.replace(/\\s+/g, " ").trim();
    // 2. Average Down/Up
    document.querySelector("#avgNow").value = "4.350";
    document.querySelector("#lotNow").value = "25";
    document.querySelector("#hargaBaru").value = "3.980";
    document.querySelector("#lotBaru").value = "10";
    document.querySelector("#avgCalcBtn").click();
    const avgText = document.querySelector("#avgOutput").innerText.replace(/\\s+/g, " ").trim();
    // 3. Simulator Persentase Aset
    document.querySelector("#apTotalAset").value = "100.000.000";
    const rows = document.querySelectorAll("#apRows .ap-row");
    rows[0].querySelector(".ap-row-name").value = "Saham";
    rows[0].querySelector(".ap-row-value").value = "60.000.000";
    rows[1].querySelector(".ap-row-name").value = "RDPU";
    rows[1].querySelector(".ap-row-value").value = "40.000.000";
    document.querySelector("#apCalcBtn").click();
    const apText = document.querySelector("#apOutput").innerText.replace(/\\s+/g, " ").trim();
    const apPie = document.querySelector("#apOutput .ap-pie")?.getAttribute("style") || "";
    const toastCount = document.querySelectorAll("#toastStack .toast-item").length;
    return { kalcText, avgText, apText, hasPie: apPie.includes("conic-gradient"), toastCount };
  })()`);
  await cdp.shot("index_1440_tools_filled_and_toast.png");

  // Style diff comparison across all 3 tabs x 2 sizes
  const styleDiffs = {};
  for (const vp of ["d1440", "m390"]) {
    styleDiffs[vp] = {};
    for (const tabKey of ["p1", "p2", "tools"]) {
      const mMap = mockupRes.styles[vp][tabKey];
      const iMap = indexRes.styles[vp][tabKey];
      const list = [];
      for (const id of Object.keys(mMap)) {
        if (!iMap[id]) continue;
        for (const prop of Object.keys(mMap[id])) {
          if (mMap[id][prop] !== iMap[id][prop]) {
            list.push({ id, prop, mockup: mMap[id][prop], index: iMap[id][prop] });
          }
        }
      }
      styleDiffs[vp][tabKey] = list;
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, "final_report.json"), JSON.stringify({
    kpiOverflow: indexRes.kpiOverflow,
    mockupKpiOverflow: mockupRes.kpiOverflow,
    styleDiffCounts: {
      d1440: Object.fromEntries(Object.entries(styleDiffs.d1440).map(([k, v]) => [k, v.length])),
      m390: Object.fromEntries(Object.entries(styleDiffs.m390).map(([k, v]) => [k, v.length])),
    },
    styleDiffs,
    dynamicMarkupAudit,
    toolsCheck,
  }, null, 2));

  console.log("STYLE DIFF COUNTS d1440:", JSON.stringify(Object.fromEntries(Object.entries(styleDiffs.d1440).map(([k, v]) => [k, v.length]))));
  console.log("STYLE DIFF COUNTS m390:", JSON.stringify(Object.fromEntries(Object.entries(styleDiffs.m390).map(([k, v]) => [k, v.length]))));
  console.log("DYNAMIC MARKUP:", JSON.stringify(dynamicMarkupAudit));
  console.log("TOOLS CHECK:", JSON.stringify(toolsCheck));
  for (const vp of ["d1440", "d1000", "m390"]) {
    for (const tab of ["p1", "p2"]) {
      const ov = (indexRes.kpiOverflow[vp][tab] || []).filter(x => x.overflows);
      console.log(`KPI OVERFLOW index ${vp} ${tab}:`, ov.length ? JSON.stringify(ov) : "NONE");
    }
  }

  cdp.close();
} finally {
  chrome.kill();
}
