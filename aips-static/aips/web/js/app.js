// App shell: boot, hash router, sidebar, settings application, PWA install hook.
import { t, setLang } from "./i18n.js";
import { APP } from "./config.js";
import { loadSettings, saveSettings } from "./settings.js";
import { setLogging, log } from "./log.js";
import { initModel } from "./engine.js";
import { initSamples } from "./samples.js";
import { seedDemo } from "./workflow.js";
import { $, $$, esc, toast } from "./util.js";
import { isInstalledApp, hasMonitor } from "./platform.js";
import { startConnectivity, setRequireInternet, refreshConnectivityUi } from "./online.js";
import { monitor } from "./monitor-service.js";

const ALL_ROUTES = [["dashboard", "📊"], ["prevention", "🛡️"], ["monitor", "🖥️"], ["stream", "📡"], ["detection", "🔬"], ["csv", "📁"], ["intel", "🧬"], ["copilot", "🤖"], ["history", "🗂️"], ["alerts", "🔔"], ["settings", "⚙️"], ["about", "📚"], ["get", "📲"]];
// Inside an installed app (desktop / Android / installed PWA) the "install / download" page makes no sense → hidden.
const ROUTES = ALL_ROUTES.filter(([r]) => !(r === "get" && isInstalledApp()));
const PAGES = Object.fromEntries(ALL_ROUTES.map(([r]) => [r, () => import(`./pages/${r}.js`)]));

let settings = loadSettings(), data = null, cleanup = null, deferredPrompt = null, token = 0;
const pwa = {
  canInstall: () => !!deferredPrompt,
  async prompt() { if (!deferredPrompt) return null; deferredPrompt.prompt(); const { outcome } = await deferredPrompt.userChoice; deferredPrompt = null; return outcome; },
};
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; $("#top-install")?.classList.add("show"); if (location.hash.includes("get")) route(); });
addEventListener("appinstalled", () => { deferredPrompt = null; $("#top-install")?.classList.remove("show"); toast("App installed", "✅"); });

function applySettings(next, persist = true) {
  settings = { ...settings, ...next };
  if (persist) saveSettings(settings);
  setLang(settings.language); setLogging(settings.logging_enabled);
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.classList.toggle("reduce-motion", !!settings.reduce_motion);
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#090d18";
  if (data) { buildNav(); setRequireInternet(settings.require_internet); refreshConnectivityUi(); }
}

const ctx = {
  get settings() { return settings; }, get data() { return data; }, t, pwa,
  applySettings, rerender: () => route(), go: (r) => (location.hash = `#/${r}`),
  seed: () => seedDemo(settings, 150),
};

function currentRoute() { const r = (location.hash.replace(/^#\/?/, "") || "dashboard").split("?")[0]; return PAGES[r] && ROUTES.some(([x]) => x === r) ? r : "dashboard"; }

function buildNav() {
  const cur = currentRoute();
  $("#nav").innerHTML = ROUTES.map(([r, ico]) => `<a href="#/${r}" class="${r === cur ? "active" : ""}" ${r === cur ? 'aria-current="page"' : ""}><span class="ico">${ico}</span>${esc(t("nav." + r))}</a>`).join("");
  $("#brand-name").textContent = t("app.name"); $("#brand-tag").textContent = t("app.tagline");
  $("#side-model").innerHTML = `${esc(t("sidebar.model"))}: <b>${esc(data.metrics.best_model)}</b><br>${esc(t("sidebar.engine"))}`;
  $("#top-title").textContent = t("app.name");
}

async function route() {
  const my = ++token, r = currentRoute();
  cleanup?.(); cleanup = null; document.body.classList.remove("nav-open");
  buildNav();
  const root = $("#view");
  const title = t(`${r}.title`) !== `${r}.title` ? t(`${r}.title`) : t(`nav.${r}`);
  const sub = t(`${r}.subtitle`) !== `${r}.subtitle` ? t(`${r}.subtitle`) : "";
  document.title = `${title} · ${APP.short}`;
  root.innerHTML = `<div class="page-head"><h1>${esc(ROUTES.find(([x]) => x === r)[1])} ${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ""}</div><div id="page"><p class="muted">Loading…</p></div>`;
  try {
    const mod = await PAGES[r]();
    if (my !== token) return;
    const page = $("#page"); page.innerHTML = "";
    const out = await mod.default(page, ctx);
    if (my === token && typeof out === "function") cleanup = out;
    else if (my !== token) out?.();
    if (!location.hash.includes("keep")) scrollTo({ top: 0 });
  } catch (err) {
    console.error(err); log("ERROR", `Page ${r} failed: ${err.message}`);
    $("#page").innerHTML = `<div class="card"><b>⚠️ Something went wrong loading this page.</b><pre class="code">${esc(err.stack || err.message)}</pre></div>`;
  }
}

async function boot() {
  applySettings({}, false);
  let cfg = {}; try { cfg = await (await fetch("data/config.json")).json(); } catch { /* defaults */ }
  startConnectivity({ probe: cfg.internetProbe, requireInternet: settings.require_internet });   // first, so the "no internet" screen also covers a failed load
  try {
    const get = async (f) => { const r = await fetch(`data/${f}`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); };
    const [model, metrics, samples, intel] = await Promise.all([get("model.json"), get("metrics.json"), get("samples.json"), get("intel.json")]);
    initModel(model); initSamples(samples); data = { model, metrics, samples, intel };
  } catch (e) {
    $("#view").innerHTML = `<div class="card"><h2>Can't load the app data</h2><p class="muted">${esc(e.message)}</p><p>This app must be opened from a web server (https://… or http://localhost), not by double-clicking <code>index.html</code>.</p></div>`; return;
  }
  applySettings({}, false);
  addEventListener("hashchange", route);
  $("#burger").onclick = () => document.body.classList.toggle("nav-open");
  $("#scrim").onclick = () => document.body.classList.remove("nav-open");
  $("#top-install").onclick = () => (deferredPrompt ? pwa.prompt() : ctx.go("get"));
  if (matchMedia("(display-mode: standalone)").matches) $("#top-install").remove();
  await route();
  if (hasMonitor() && settings.monitor_autostart) monitor.start(() => settings);
  registerSW();
  log("INFO", "App started");
}

function registerSW() {
  if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol) || window.AIPS_NO_SW) return;
  navigator.serviceWorker.register("sw.js").then((reg) => {
    reg.addEventListener("updatefound", () => {
      const w = reg.installing; w?.addEventListener("statechange", () => {
        if (w.state === "installed" && navigator.serviceWorker.controller) {
          const box = document.createElement("div"); box.className = "toast"; box.innerHTML = `<span>⬆️</span><span>New version available.</span><button class="btn sm">Reload</button>`;
          $("#toasts")?.append(box) ?? (document.body.append(Object.assign(document.createElement("div"), { id: "toasts" })), $("#toasts").append(box));
          $("button", box).onclick = () => { w.postMessage("skipWaiting"); };
        }
      });
    });
  }).catch((e) => console.warn("SW registration failed", e));
  // Reload once when an UPDATED worker takes over (not on the very first install, which would interrupt the user).
  const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}

boot();
