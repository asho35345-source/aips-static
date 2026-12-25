import { card, esc, $, toast, copyText } from "../util.js";

const platform = () => { const u = navigator.userAgent; return /android/i.test(u) ? "android" : /iphone|ipad|ipod/i.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "ios" : /windows/i.test(u) ? "windows" : /mac/i.test(u) ? "mac" : "other"; };

async function resolve(cfg, key) {                        // 1) file hosted next to the site  2) latest GitHub Release
  const local = cfg[key];
  if (local) { try { const r = await fetch(local, { method: "HEAD", cache: "no-store" }); if (r.ok && !(r.headers.get("content-type") || "").includes("text/html")) return { href: local, src: "this site" }; } catch { /* offline */ } }
  if (cfg.repo) return { href: `https://github.com/${cfg.repo}/releases/latest/download/${cfg[key + "_asset"]}`, src: "GitHub Releases" };
  return null;
}

export default async function getPage(root, ctx) {
  const { t, pwa } = ctx, me = platform(), here = location.origin + location.pathname;
  let cfg = {}; try { cfg = await (await fetch("data/config.json")).json(); } catch { /* keep defaults */ }
  const [apk, exe] = await Promise.all([resolve(cfg, "apk"), resolve(cfg, "exe")]);
  const rec = (k) => (me === k ? `<span class="pill pill-green">Recommended for your device</span>` : "");
  const dl = (r, label, note) => (r ? `<a class="btn" href="${esc(r.href)}" download>${label}</a><div class="muted small">${note} · from ${r.src}</div>` : `<button class="btn" disabled>${label}</button><div class="muted small">Not published yet — see README (build via GitHub Actions) or use the installable web app.</div>`);
  const installed = matchMedia("(display-mode: standalone)").matches;
  root.innerHTML = `${installed ? card("", `<p>✅ You are already running the installed app.</p>`) : ""}
  <div class="grid cols-3">
    ${card("📲 Install as web app (PWA)", `<div class="dl"><p>Fastest and works on phones, tablets and PCs. Adds an icon, opens in its own window and <b>runs offline</b>.</p>${rec("ios")}
      <button class="btn" id="pwa" ${pwa.canInstall() ? "" : "disabled"}>${t("btn.install")}</button>
      <div class="muted small" id="pwa-n">${pwa.canInstall() ? "Ready to install." : me === "ios" ? "iPhone/iPad: tap Share <b>⎋</b> → <b>Add to Home Screen</b>." : "If the button is disabled: browser menu → <b>Install app</b> / <b>Add to Home screen</b>."}</div></div>`)}
    ${card("🤖 Android app (APK)", `<div class="dl"><p>Standalone Android app with the full console and the AI engine inside — no internet required after install.</p>${rec("android")}${dl(apk, "Download APK", "~5 MB")}
      <ol class="steps"><li>Open the downloaded file</li><li>Allow “install unknown apps” if asked</li><li>Tap Install</li></ol></div>`)}
    ${card("🖥️ Windows app (EXE)", `<div class="dl"><p>Desktop installer with its own window. Works offline and keeps your incidents on the PC.</p>${rec("windows")}${dl(exe, "Download for Windows", "Installer")}
      <ol class="steps"><li>Run <code>AIPS-Setup.exe</code></li><li>If SmartScreen warns: <i>More info → Run anyway</i> (unsigned build)</li></ol></div>`)}
  </div>
  ${card("🔗 Open on another device", `<div class="row"><input id="lnk" readonly value="${esc(here)}"><button class="btn ghost" id="cp">${t("btn.copy")}</button>${navigator.share ? `<button class="btn ghost" id="sh">Share</button>` : ""}</div><p class="muted small">Send this link to your phone, open it, then install from this page.</p>`)}
  ${card("✅ Offline status", `<p id="off" class="muted">Checking…</p>`)}`;
  $("#cp", root).onclick = () => copyText(here);
  $("#sh", root)?.addEventListener("click", () => navigator.share({ title: "AI Prevention System", url: here }).catch(() => {}));
  $("#pwa", root)?.addEventListener("click", async () => { const r = await pwa.prompt(); if (r === "accepted") toast("Installing…", "📲"); });
  const keys = await (globalThis.caches?.keys?.() ?? []);
  $("#off", root).innerHTML = navigator.serviceWorker?.controller || keys.length ? "🟢 The app is cached on this device and works without internet." : "🟡 Offline mode becomes available after the first full load (reload once).";
}
