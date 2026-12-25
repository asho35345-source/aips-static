// Internet connectivity: browser events + a real reachability probe, and a full-screen
// "no internet" overlay (or a slim banner when the setting "require internet" is off).
import { t } from "./i18n.js";
import { esc } from "./util.js";

const DEFAULT_PROBE = "https://www.gstatic.com/generate_204";
let online = navigator.onLine !== false, probeUrl = DEFAULT_PROBE, require = true, timer = null, checking = false;
const subs = new Set();
export const isOnline = () => online;
export const onStatus = (fn) => { subs.add(fn); return () => subs.delete(fn); };

export async function probe() {
  if (navigator.onLine === false) return false;
  try {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000);
    await fetch(`${probeUrl}${probeUrl.includes("?") ? "&" : "?"}_=${Date.now()}`, { mode: "no-cors", cache: "no-store", signal: ctl.signal });
    clearTimeout(to); return true;
  } catch { return false; }
}

function render() {
  let ov = document.getElementById("offline-overlay");
  if (!ov) { ov = document.createElement("div"); ov.id = "offline-overlay"; document.body.append(ov); }
  const blocking = !online && require;
  ov.className = blocking ? "offline-full" : !online ? "offline-banner" : "";
  ov.hidden = online;
  document.body.classList.toggle("is-offline", !online);
  if (!online) {
    ov.setAttribute("role", blocking ? "alertdialog" : "status"); ov.setAttribute("aria-live", "assertive");
    ov.innerHTML = blocking
      ? `<div class="offline-card"><div class="offline-ico">📡</div><h2>${esc(t("offline.title"))}</h2><p>${esc(t("offline.msg"))}</p><button class="btn" id="offline-retry">${esc(checking ? t("offline.checking") : t("offline.retry"))}</button></div>`
      : `<span>📡 ${esc(t("offline.title"))}</span> <button class="btn sm ghost" id="offline-retry">${esc(t("offline.retry"))}</button>`;
    document.getElementById("offline-retry")?.addEventListener("click", () => check(true));
  }
  document.querySelectorAll("[data-net-dot]").forEach((el) => { el.textContent = online ? `🟢 ${t("offline.connected")}` : `🔴 ${t("offline.disconnected")}`; });
}

async function check(manual = false) {
  if (manual) { checking = true; render(); }
  const ok = await probe(); checking = false;
  if (ok !== online) { online = ok; subs.forEach((f) => f(online)); }
  render(); schedule();
}
function schedule() { clearTimeout(timer); timer = setTimeout(check, online ? 30000 : 5000); }

export function startConnectivity({ probe: url, requireInternet = true } = {}) {
  if (url) probeUrl = url; require = requireInternet;
  addEventListener("offline", () => { online = false; subs.forEach((f) => f(false)); render(); schedule(); });
  addEventListener("online", () => check());
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  render(); check();
}
export const setRequireInternet = (v) => { require = !!v; render(); };
export const refreshConnectivityUi = render;
