import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const OUT_DIR = "C:\\Users\\daffa\\.gemini\\antigravity\\brain\\4807bbcb-74b3-4a4d-8ed2-bd469be254b0\\scratch\\audit_shots";
const PROF_DIR = "C:\\Users\\daffa\\.gemini\\antigravity\\brain\\4807bbcb-74b3-4a4d-8ed2-bd469be254b0\\scratch\\chrome_prof";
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
  "--remote-debugging-port=9229",
  `--user-data-dir=${PROF_DIR}`,
  "--no-first-run",
  "--no-default-browser-check",
  "about:blank",
], { stdio: "ignore" });

try {
  let target = null;
  for (let i = 0; i < 30; i++) {
    try {
      const list = await fetch("http://127.0.0.1:9229/json/list").then((r) => r.json());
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

  async function inspectPage(url, prefix, waitSync = false) {
    await cdp.setViewport(1440, 900);
    await cdp.send("Page.navigate", { url });
    await sleep(1500);
    await cdp.evalExpr(`localStorage.removeItem("sidebar-collapsed"); localStorage.removeItem("catatan-kas-theme");`);
    await cdp.send("Page.reload", { ignoreCache: true });
    await sleep(1500);
    if (waitSync) {
      for (let i = 0; i < 20; i++) {
        const st = await cdp.evalExpr(`document.querySelector("#syncStatusText")?.textContent`);
        if (st && st.includes("Cloud")) break;
        await sleep(250);
      }
      await sleep(600);
    }

    const styles = {};
    const tabs = [
      { key: "p1", tab: "simulator" },
      { key: "p2", tab: "actual" },
      { key: "tools", tab: "analysis" },
    ];
    for (const t of tabs) {
      await cdp.evalExpr(`document.querySelector('.tab-trigger[data-tab="${t.tab}"]')?.click()`);
      await sleep(500);
      await cdp.evalExpr(`window.scrollTo(0, 0)`);
      await sleep(150);
      await cdp.shot(`${prefix}_1440_${t.key}.png`);
      styles[t.key] = await cdp.evalExpr(STYLE_SCRIPT);
    }
    const desktopMetrics = await cdp.evalExpr(`({
      htmlW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      mainW: document.querySelector("main")?.getBoundingClientRect().width,
      sidebarW: document.querySelector(".sidebar")?.getBoundingClientRect().width,
    })`);

    await cdp.setViewport(390, 844);
    await sleep(400);
    const mobileMetrics = {};
    for (const t of tabs) {
      await cdp.evalExpr(`document.querySelector('.tab-trigger[data-tab="${t.tab}"]')?.click()`);
      await sleep(400);
      await cdp.evalExpr(`window.scrollTo(0, 0)`);
      await sleep(150);
      await cdp.shot(`${prefix}_390_${t.key}.png`);
      mobileMetrics[t.key] = await cdp.evalExpr(`({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        mainW: document.querySelector("main")?.getBoundingClientRect().width,
      })`);
    }
    return { styles, desktopMetrics, mobileMetrics };
  }

  const mockupRes = await inspectPage("http://localhost:4173/mockup-investasi.html", "mockup", false);
  const indexRes = await inspectPage("http://localhost:4173/index.html", "index", true);

  // Capture Audit 4 offline banner + button:disabled on index.html (Program 2 tab)
  await cdp.setViewport(1440, 900);
  await cdp.evalExpr(`document.querySelector('.tab-trigger[data-tab="actual"]')?.click(); setOfflineReadOnlyMode(true, { hasCache: true }); setSyncStatus("Offline (Read-only)", "error"); window.scrollTo(0, 0);`);
  await sleep(300);
  await cdp.shot("audit4_offline_banner_and_disabled.png");

  // Capture Audit 4 before-fix at 390x844 (injecting mockup's original @media (max-width:1024px) rule temporarily in DOM)
  await cdp.setViewport(390, 844);
  await cdp.evalExpr(`setOfflineReadOnlyMode(false); document.querySelector('.tab-trigger[data-tab="simulator"]')?.click(); const st = document.createElement('style'); st.textContent='@media (max-width: 1024px) { .app-shell { grid-template-columns: 0 minmax(0, 1fr) !important; } }'; document.head.appendChild(st);`);
  await sleep(300);
  const beforeFix390 = await cdp.evalExpr(`document.querySelector("main")?.getBoundingClientRect().width`);
  await cdp.shot("audit4_before_fix_390.png");

  // Compare styles on matching IDs per tab
  const diffs = {};
  for (const tabKey of ["p1", "p2", "tools"]) {
    const mMap = mockupRes.styles[tabKey];
    const iMap = indexRes.styles[tabKey];
    const tabDiffs = [];
    for (const id of Object.keys(mMap)) {
      if (!iMap[id]) continue;
      for (const prop of Object.keys(mMap[id])) {
        if (mMap[id][prop] !== iMap[id][prop]) {
          tabDiffs.push({ id, prop, mockup: mMap[id][prop], index: iMap[id][prop] });
        }
      }
    }
    diffs[tabKey] = tabDiffs;
  }

  fs.writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify({
    mockupDesktop: mockupRes.desktopMetrics,
    mockupMobile: mockupRes.mobileMetrics,
    indexDesktop: indexRes.desktopMetrics,
    indexMobile: indexRes.mobileMetrics,
    beforeFix390MainWidth: beforeFix390,
    styleDiffCounts: Object.fromEntries(Object.entries(diffs).map(([k, v]) => [k, v.length])),
    diffs,
  }, null, 2));

  console.log("DONE VISUAL AUDIT");
  console.log("mockupDesktop:", JSON.stringify(mockupRes.desktopMetrics));
  console.log("mockupMobile:", JSON.stringify(mockupRes.mobileMetrics));
  console.log("indexDesktop:", JSON.stringify(indexRes.desktopMetrics));
  console.log("indexMobile:", JSON.stringify(indexRes.mobileMetrics));
  console.log("beforeFix390MainWidth:", beforeFix390);
  console.log("styleDiffCounts:", JSON.stringify(Object.fromEntries(Object.entries(diffs).map(([k, v]) => [k, v.length]))));

  cdp.close();
} finally {
  chrome.kill();
}
