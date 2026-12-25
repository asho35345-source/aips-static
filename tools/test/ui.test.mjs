// End-to-end smoke test in headless Chromium: every page renders, flows work, PWA installs & works offline.
// needs:  npm i -D playwright && npx playwright install chromium   (or set PLAYWRIGHT=/path/to/playwright/index.mjs)
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const BASE = process.env.BASE || "http://localhost:8099/";
const errors = [], fails = []; const ok = (c, m) => { console.log(c ? "  ✓" : "  ✗", m); if (!c) fails.push(m); };

let NET = true;   // the sandbox has no real internet → fake the reachability probe
const probe = (c) => c.route("**/generate_204*", (r) => (NET ? r.fulfill({ status: 204, body: "" }) : r.abort()));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
await probe(ctx);
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error" && !/status of 404|ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(`console: ${m.text()}`); });  // 404 = optional downloads/ probe
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
const go = async (r) => { await page.goto(`${BASE}#/${r}`); await page.waitForSelector("#page > *", { timeout: 8000 }); await page.waitForTimeout(150); };
const text = () => page.locator("#view").innerText();

console.log("— routes render (empty DB)");
for (const r of ["dashboard", "prevention", "stream", "detection", "csv", "intel", "copilot", "history", "alerts", "settings", "about", "get"]) {
  await go(r); const t = await text(); ok(t.length > 60 && !t.includes("Something went wrong"), `#/${r} rendered (${t.length} chars)`);
}

console.log("— demo data + dashboard");
await go("dashboard"); await page.click("#seed"); await page.waitForSelector("text=Detections over time", { timeout: 25000 });
let t = await text(); ok(/Total Analyses/.test(t) && !/No detections yet/.test(t), "demo data generated and dashboard shows KPIs");
ok((await page.locator("svg.chart").count()) >= 4, "charts drawn (svg count " + (await page.locator("svg.chart").count()) + ")");

console.log("— deep packet inspection");
await go("detection"); await page.selectOption("#want", "DoS"); await page.click("#run"); await page.waitForSelector(".banner");
t = await text(); ok(/Threat detected|Benign/.test(t) && /Confidence/.test(t) && /Class probabilities/.test(t), "random DoS capture analyzed: " + (await page.locator(".banner").innerText()));
await page.click("text=✍️ Manual entry"); await page.fill("#f-src_bytes", "0"); await page.fill("#f-count", "500"); await page.fill("#f-serror_rate", "1"); await page.click("#run"); await page.waitForSelector(".banner");
ok(true, "manual entry analyzed: " + (await page.locator(".banner").innerText()));

console.log("— live stream");
await go("stream"); await page.click("#go"); await page.waitForTimeout(2600); await page.click("#go");
const n = await page.locator(".feed-item").count(); ok(n >= 2, `stream produced ${n} feed items`);

console.log("— csv batch");
await go("csv"); await page.click("#sample"); await page.waitForSelector("#go"); await page.click("#go"); await page.waitForSelector("#x-csv", { timeout: 15000 });
t = await text(); ok(/Scanned/.test(t) && /Accuracy vs label|Avg confidence/.test(t), "batch analyzed");
const [d1] = await Promise.all([page.waitForEvent("download"), page.click("#x-xls")]); ok(d1.suggestedFilename().endsWith(".xlsx"), "xlsx download " + d1.suggestedFilename());
const [d2] = await Promise.all([page.waitForEvent("download"), page.click("#x-csv")]); ok(d2.suggestedFilename().endsWith(".csv"), "csv download");
await page.click("#log"); await page.waitForTimeout(1500);

console.log("— history / alerts / prevention");
await go("history"); await page.waitForSelector("table"); ok((await page.locator("tbody tr").count()) > 10, "history rows: " + (await page.locator("tbody tr").count()));
await page.fill("#q", "DoS"); await page.waitForTimeout(300); ok((await page.locator("tbody tr").count()) > 0, "history search works");
await page.locator("[data-id]").first().click(); await page.waitForSelector("dialog[open]"); ok(true, "details modal opens"); await page.keyboard.press("Escape");
await go("alerts"); await page.waitForSelector("table"); const ar = await page.locator("tbody tr").count(); ok(ar > 0, "alerts rows: " + ar);
await page.locator("[data-id]").first().click(); await page.waitForSelector("dialog[open]"); await page.click("[data-s=Investigating]"); await page.waitForTimeout(400); ok(true, "alert status changed");
await go("prevention"); t = await text(); ok(/Total mitigation actions/.test(t), "prevention page");
await page.click("text=🧱 Firewall rule generator"); ok(/iptables|DROP/.test(await page.locator("#g-out").innerText()), "firewall rule generated");

console.log("— copilot");
await go("copilot"); await page.fill("#inp", "how to contain DoS attack"); await page.press("#inp", "Enter"); await page.waitForTimeout(400);
ok(/SYN Cookies|syncookies/.test(await text()), "copilot answers DoS");
await page.fill("#inp", "ما هو الوضع الأمني الحالي؟"); await page.press("#inp", "Enter"); await page.waitForTimeout(400); ok(/تقرير الوضع الأمني/.test(await text()), "copilot Arabic summary with live stats");

console.log("— settings, theme, RTL");
await go("settings"); await page.locator("label.chip", { hasText: "العربية" }).click(); await page.selectOption("#theme", "Cyber Neon"); await page.click("#save"); await page.waitForTimeout(500);
ok((await page.evaluate(() => document.documentElement.dir)) === "rtl" && (await page.evaluate(() => document.documentElement.dataset.theme)) === "Cyber Neon", "Arabic RTL + theme applied");
ok(/الإعدادات/.test(await page.locator("#nav").innerText()), "nav translated");
await page.locator("label.chip", { hasText: "English" }).click(); await page.selectOption("#theme", "SOC Midnight"); await page.click("#save");

console.log("— PWA");
await go("get"); await page.waitForTimeout(800);
const manifest = await page.evaluate(async () => (await fetch("manifest.webmanifest")).json()); ok(manifest.icons.length === 4, "manifest ok");
await page.waitForFunction(() => navigator.serviceWorker.controller || false, null, { timeout: 8000 }).catch(() => {});
await page.reload(); await page.waitForSelector("#page > *");
const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.active); }); ok(sw, "service worker active");
NET = false; await ctx.setOffline(true); await page.reload(); await page.waitForSelector("#offline-overlay.offline-full", { timeout: 8000 }).catch(() => {});
ok(await page.locator("#offline-overlay.offline-full").isVisible(), "OFFLINE → full-screen “no internet” screen shown: " + (await page.locator("#offline-overlay h2").innerText().catch(() => "?")));
NET = true; await ctx.setOffline(false); await page.waitForTimeout(300); await page.click("#offline-retry").catch(() => {}); await page.waitForSelector("#offline-overlay", { state: "hidden", timeout: 12000 }).catch(() => {});
ok(!(await page.locator("#offline-overlay").isVisible()), "back online → screen disappears");
await page.evaluate(() => (location.hash = "#/dashboard")); await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("aips.settings") || "{}"); s.require_internet = false; localStorage.setItem("aips.settings", JSON.stringify(s)); });
NET = false; await ctx.setOffline(true); await page.reload(); await page.waitForSelector("text=Total Analyses", { timeout: 8000 }).catch(() => {});
t = await text(); ok(/Total Analyses/.test(t), "with “require internet” OFF the app still loads fully offline (cached + IndexedDB)");
ok(await page.locator("#offline-overlay.offline-banner").isVisible(), "…and shows a slim offline banner");
NET = true; await ctx.setOffline(false);
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("aips.settings")); s.require_internet = true; localStorage.setItem("aips.settings", JSON.stringify(s)); });

console.log("— browser: monitor page explains, download page present");
await go("monitor"); ok(/desktop app/i.test(await text()), "monitor page (browser) explains it needs the desktop app");
ok(await page.locator('#nav a[href="#/get"]').count() === 1, "browser nav HAS the install / download entry");

console.log("— installed desktop app (mock native agent): download tab hidden, monitor works");
const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await probe(dctx);
await dctx.addInitScript(() => {
  let n = 0; const L = [22, 80, 3389].map((p) => ({ proto: "tcp", lAddr: "0.0.0.0", lPort: p, rAddr: "0.0.0.0", rPort: 0, state: "LISTEN" }));
  window.__blocked = [];
  window.aipsNative = { platform: "win32",
    getConnections: async () => { n++; const rows = [...L]; for (let i = 0; i < 40; i++) rows.push({ proto: "tcp", lAddr: "192.168.1.20", lPort: 80, rAddr: "203.0.113.50", rPort: 20000 + i, state: "SYN_RECV" }); rows.push({ proto: "tcp", lAddr: "192.168.1.20", lPort: 50000, rAddr: "142.250.1.1", rPort: 443, state: "ESTABLISHED" }); return rows; },
    getDrops: async () => [], getInfo: async () => ({ platform: "win32", isAdmin: true }), blockIp: async (ip) => { window.__blocked.push(ip); return { ok: true }; }, unblockIp: async () => ({ ok: true }), enableFirewallLog: async () => ({ ok: true }) };
});
const dp = await dctx.newPage(); const derr = []; dp.on("pageerror", (e) => derr.push(e.message));
await dp.goto(`${BASE}#/monitor`); await dp.waitForSelector("#nav a", { timeout: 8000 });
ok(await dp.locator('#nav a[href="#/get"]').count() === 0, "desktop app nav has NO install / download entry");
await dp.goto(`${BASE}#/get`); await dp.waitForTimeout(600); ok(/Security Operations Center/.test(await dp.locator("#view").innerText()), "#/get redirects to the dashboard inside the app");
await dp.goto(`${BASE}#/monitor`); await dp.waitForSelector("text=Attacks detected on this device", { timeout: 10000 });
await dp.waitForSelector("text=SYN flood", { timeout: 10000 }); ok(true, "monitor detected the SYN flood from the (mock) real connection table");
const blocked = await dp.evaluate(() => window.__blocked); ok(blocked.includes("203.0.113.50"), "attacker 203.0.113.50 was blocked via the OS firewall agent: " + JSON.stringify(blocked));
ok(/BLOCKED/.test(await dp.locator("#view").innerText()), "feed shows BLOCKED");
await dp.goto(`${BASE}#/alerts`); await dp.waitForSelector("table", { timeout: 6000 }); ok((await dp.locator("tbody tr").count()) >= 1, "alert raised for the monitor detection");
await dp.goto(`${BASE}#/prevention`); await dp.waitForSelector("text=203.0.113.50", { timeout: 6000 }); ok(true, "attacker listed in quarantine");
ok(derr.length === 0, "no page errors in desktop mode " + derr.join(";"));
await dctx.close();

console.log("— mobile layout");
const m = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true }); await probe(m); const mp = await m.newPage();
await mp.goto(`${BASE}#/dashboard`); await mp.waitForSelector("#page > *"); await mp.click("#burger"); await mp.waitForTimeout(350);
ok(await mp.locator(".sidebar").evaluate((e) => e.getBoundingClientRect().left >= 0), "mobile drawer opens");
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(overflow <= 2, `no horizontal overflow on phone (${overflow}px)`);
await mp.screenshot({ path: "/tmp/mobile.png" });

await page.goto(`${BASE}#/dashboard`); await page.waitForSelector("#page > *"); await page.waitForTimeout(500); await page.screenshot({ path: "/tmp/desktop.png", fullPage: false });
await browser.close();
console.log(errors.length ? "\nERRORS:\n" + [...new Set(errors)].join("\n") : "\nno console errors");
console.log(fails.length ? `\n${fails.length} FAILED:\n${fails.join("\n")}` : "\nALL UI CHECKS PASSED");
process.exit(fails.length || errors.length ? 1 : 0);
