// Small DOM / formatting helpers shared by every page.
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fmtInt = (n) => Number(n).toLocaleString("en-US");
export const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;

const p2 = (n) => String(n).padStart(2, "0");
export const fmtDate = (d = new Date()) =>
  `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
export const fmtTime = (d = new Date()) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, "0")}`;

export const pill = (text, kind = "blue") => `<span class="pill pill-${kind}">${esc(text)}</span>`;
export const sevPill = (s) => pill(String(s).toUpperCase(), { None: "green", Low: "blue", Medium: "amber", High: "amber", Critical: "red" }[s] || "blue");
export const statusPill = (s) => pill(String(s).toUpperCase(), { New: "red", Investigating: "amber", Resolved: "green", BLOCKED: "red", UNBLOCKED: "green", ACTIVE: "red", RESOLVED: "green" }[s] || "blue");
export const card = (title, body, cls = "") => `<section class="card ${cls}">${title ? `<div class="card-title">${title}</div>` : ""}${body}</section>`;
export const metric = (label, value, sub = "") => `<div class="metric"><div class="metric-label">${label}</div><div class="metric-value">${value}</div>${sub ? `<div class="metric-sub">${sub}</div>` : ""}</div>`;
export const emptyState = (icon, title, hint, extra = "") =>
  `<div class="empty"><div class="empty-icon">${icon}</div><div class="empty-title">${esc(title)}</div><div class="empty-hint">${esc(hint)}</div>${extra}</div>`;
export const statusCard = (label, badge) => `<div class="card status-card"><div class="muted small">${label}</div><div class="status-badge">${badge}</div></div>`;

export function toast(msg, icon = "🛡️", ms = 3200) {
  let box = document.getElementById("toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.append(box); }
  const el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status");
  el.innerHTML = `<span>${icon}</span><span>${esc(msg)}</span>`;
  box.append(el); setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, ms);
}

// Inside the Android (Capacitor) app a blob download does nothing, so write the file and open the share sheet instead.
async function nativeSave(filename, blob) {
  const P = window.Capacitor?.Plugins; if (!P?.Filesystem || !P?.Share) return false;
  const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });
  const { uri } = await P.Filesystem.writeFile({ path: filename, data: b64, directory: "CACHE" });
  await P.Share.share({ title: filename, url: uri, dialogTitle: "Save / share" });
  return true;
}

export function download(filename, data, mime = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  if (window.Capacitor?.isNativePlatform?.()) { nativeSave(filename, blob).catch(() => toast("Could not save the file", "⚠️")); return; }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied to clipboard", "📋"); }
  catch { const t = Object.assign(document.createElement("textarea"), { value: text }); document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); toast("Copied to clipboard", "📋"); }
}

export function openModal(title, html, onMount) {
  const dlg = document.createElement("dialog"); dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-head"><strong>${title}</strong><button class="btn ghost sm" data-close aria-label="Close">✕</button></div><div class="modal-body">${html}</div>`;
  document.body.append(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) close(); });
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  dlg.showModal(); onMount?.(dlg, close); return close;
}

// <table> from [{key,label,render?}] + rows. Values are escaped unless render() returns html.
export function table(cols, rows, { cls = "", max = 300 } = {}) {
  const head = cols.map((c) => `<th>${c.label}</th>`).join("");
  const body = rows.slice(0, max).map((r) => `<tr>${cols.map((c) => `<td>${c.render ? c.render(r) : esc(r[c.key])}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table class="table ${cls}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${rows.length > max ? `<div class="muted small">Showing first ${max} of ${fmtInt(rows.length)} rows</div>` : ""}`;
}

// Tabs: returns html; wireTabs() makes it interactive.
export const tabsHtml = (labels) => `<div class="tabs" role="tablist">${labels.map((l, i) => `<button class="tab${i ? "" : " active"}" role="tab" data-tab="${i}">${l}</button>`).join("")}</div>`;
export function wireTabs(root, onChange) {
  const tabs = $$(".tab", root), panes = $$(".tab-pane", root);
  tabs.forEach((t) => t.addEventListener("click", () => {
    tabs.forEach((x) => x.classList.toggle("active", x === t));
    panes.forEach((p) => (p.hidden = p.dataset.pane !== t.dataset.tab));
    onChange?.(+t.dataset.tab);
  }));
}
export const radioGroup = (name, options, value) =>
  `<div class="radio-group" data-name="${name}">${options.map(([v, l]) => `<label class="chip${v === value ? " on" : ""}"><input type="radio" name="${name}" value="${esc(v)}" ${v === value ? "checked" : ""}>${l}</label>`).join("")}</div>`;
export function wireRadios(root, cb) {
  $$(".radio-group", root).forEach((g) => g.addEventListener("change", (e) => {
    $$(".chip", g).forEach((c) => c.classList.toggle("on", c.contains(e.target)));
    cb?.(g.dataset.name, e.target.value);
  }));
}
export const select = (id, options, value, label = "") =>
  `<label class="field">${label ? `<span>${label}</span>` : ""}<select id="${id}">${options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(value) ? " selected" : ""}>${esc(l)}</option>`; }).join("")}</select></label>`;
export const field = (id, label, value = "", attrs = "") => `<label class="field"><span>${label}</span><input id="${id}" value="${esc(value)}" ${attrs}></label>`;
