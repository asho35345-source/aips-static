// "PDF export": renders a clean printable report in a hidden iframe and opens the print dialog
// (choose "Save as PDF"). Works offline in browsers and the desktop app. In the Android app
// (WebView cannot print) it shares a standalone HTML report instead.
import { esc, fmtDate, download } from "./util.js";

const REPORT_CSS = `body{font:13px/1.5 system-ui,Segoe UI,Tahoma,sans-serif;color:#111;margin:24px}h1{margin:0;color:#0f3d5e}h2{color:#0f3d5e;border-bottom:2px solid #4fd1c5;padding-bottom:4px;margin-top:22px}
.meta{color:#555;margin-bottom:12px}.kpis{display:flex;flex-wrap:wrap;gap:10px}.k{border:1px solid #ccd;border-radius:8px;padding:8px 14px;min-width:130px}.k b{display:block;font-size:20px;color:#0f3d5e}
table{border-collapse:collapse;width:100%;margin-top:8px;font-size:11px}th{background:#0f3d5e;color:#fff;text-align:left}th,td{border:1px solid #ccd;padding:4px 6px}tr:nth-child(even) td{background:#f4f7fb}
.foot{margin-top:24px;color:#777;font-size:11px}@page{margin:14mm}`;

const reportDoc = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${REPORT_CSS}</style></head><body>
  <h1>🛡️ ${esc(title)}</h1><div class="meta">AI Prevention System · generated ${esc(fmtDate())}</div>${body}
  <div class="foot">Generated locally — no data left this device.</div></body></html>`;

export function printReport(title, bodyHtml) {
  if (window.Capacitor?.isNativePlatform?.()) { download(`${title.replace(/\W+/g, "_")}.html`, reportDoc(title, bodyHtml), "text/html"); return; }
  const f = document.createElement("iframe"); f.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  document.body.append(f);
  const d = f.contentDocument; d.open(); d.write(reportDoc(title, bodyHtml)); d.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1500); }, 300);
}

export const kpis = (pairs) => `<div class="kpis">${pairs.map(([l, v]) => `<div class="k">${esc(l)}<b>${esc(v)}</b></div>`).join("")}</div>`;
export const simpleTable = (cols, rows) => `<table><thead><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${esc(c.get(r))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
