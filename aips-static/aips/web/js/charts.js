// Dependency-free SVG/HTML charts. Colours come from CSS variables so every theme works.
import { esc } from "./util.js";

const niceMax = (v) => { if (v <= 0) return 1; const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };
const T = (x, y, s, extra = "") => `<text x="${x}" y="${y}" fill="var(--muted)" font-size="11" ${extra}>${esc(s)}</text>`;
const svg = (w, h, inner, label = "chart") => `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;

export function legend(items) {
  return `<div class="legend">${items.map((i) => `<span><i style="background:${i.color}"></i>${esc(i.label)}${i.value !== undefined ? ` <b>${esc(i.value)}</b>` : ""}</span>`).join("")}</div>`;
}

// series: [{name,color,values}], labels: x categories
export function area({ labels, series, height = 260 }) {
  const W = 640, H = height, l = 40, r = 12, t = 12, b = 28, iw = W - l - r, ih = H - t - b;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const x = (i) => l + (labels.length === 1 ? iw / 2 : (i / (labels.length - 1)) * iw), y = (v) => t + ih - (v / max) * ih;
  let g = "";
  for (let k = 0; k <= 4; k++) { const v = (max / 4) * k, yy = y(v); g += `<line x1="${l}" x2="${W - r}" y1="${yy}" y2="${yy}" stroke="var(--border)" stroke-dasharray="3 4"/>${T(l - 6, yy + 4, Math.round(v), 'text-anchor="end"')}`; }
  const step = Math.max(1, Math.ceil(labels.length / 7));
  labels.forEach((lb, i) => { if (i % step === 0) g += T(x(i), H - 8, lb, 'text-anchor="middle"'); });
  series.forEach((s, si) => {
    const pts = s.values.map((v, i) => [x(i), y(v)]);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
    g += `<defs><linearGradient id="ag${si}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".35"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs>`;
    g += `<path d="${line}L${pts.at(-1)[0]},${t + ih}L${pts[0][0]},${t + ih}Z" fill="url(#ag${si})"/><path d="${line}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round"/>`;
    g += pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${s.color}"><title>${esc(s.name)} · ${esc(labels[i])}: ${s.values[i]}</title></circle>`).join("");
  });
  return svg(W, H, g, "Timeline") + legend(series.map((s) => ({ label: s.name, color: s.color })));
}

export function donut(items, { center = "", sub = "" } = {}) {
  const total = items.reduce((a, i) => a + i.value, 0) || 1, R = 70, C = 2 * Math.PI * R;
  let off = 0, g = `<circle cx="110" cy="110" r="${R}" fill="none" stroke="var(--panel-2)" stroke-width="26"/>`;
  for (const i of items) {
    const len = (i.value / total) * C;
    g += `<circle cx="110" cy="110" r="${R}" fill="none" stroke="${i.color}" stroke-width="26" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 110 110)"><title>${esc(i.label)}: ${i.value} (${((i.value / total) * 100).toFixed(1)}%)</title></circle>`;
    off += len;
  }
  g += `<text x="110" y="108" text-anchor="middle" fill="var(--text)" font-size="24" font-weight="700">${esc(center)}</text>${T(110, 128, sub, 'text-anchor="middle"')}`;
  return `<div class="donut">${svg(220, 220, g, "Distribution")}${legend(items.map((i) => ({ label: i.label, color: i.color, value: `${i.value} · ${((i.value / total) * 100).toFixed(0)}%` })))}</div>`;
}

export function bars(items, { height = 230, color = "var(--accent)" } = {}) {
  const W = 640, H = height, l = 36, r = 8, t = 10, b = 28, iw = W - l - r, ih = H - t - b;
  const max = niceMax(Math.max(1, ...items.map((i) => i.value))), bw = Math.min(60, (iw / items.length) * 0.6);
  let g = "";
  for (let k = 0; k <= 4; k++) { const v = (max / 4) * k, y = t + ih - (v / max) * ih; g += `<line x1="${l}" x2="${W - r}" y1="${y}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4"/>${T(l - 6, y + 4, Number.isInteger(v) ? v : v.toFixed(1), 'text-anchor="end"')}`; }
  items.forEach((it, i) => {
    const cx = l + (i + 0.5) * (iw / items.length), h = (it.value / max) * ih;
    g += `<rect x="${cx - bw / 2}" y="${t + ih - h}" width="${bw}" height="${h}" rx="4" fill="${it.color || color}"><title>${esc(it.label)}: ${it.value}</title></rect>${T(cx, H - 9, it.label, 'text-anchor="middle"')}`;
  });
  return svg(W, H, g, "Bar chart");
}

export const histogram = (values, { bins = 20, min = 0, max = 1 } = {}) => {
  const counts = new Array(bins).fill(0);
  for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor(((v - min) / (max - min)) * bins)))]++;
  return bars(counts.map((c, i) => ({ label: i % 4 === 0 ? (min + ((max - min) * i) / bins).toFixed(2) : "", value: c })), { height: 220 });
};

// Horizontal bars as HTML (long labels, responsive). items: [{label,value,color,text}]
export function hbars(items, { max } = {}) {
  const m = max ?? Math.max(1e-9, ...items.map((i) => i.value));
  return `<div class="hbars">${items.map((i) => `<div class="hbar"><span class="hb-l" title="${esc(i.label)}">${esc(i.label)}</span><span class="hb-t"><span class="hb-f" style="width:${Math.max(1, (i.value / m) * 100)}%;background:${i.color || "var(--accent)"}"></span></span><span class="hb-v">${esc(i.text ?? i.value)}</span></div>`).join("")}</div>`;
}

export function heatmap(matrix, classes) {
  const max = Math.max(1, ...matrix.flat());
  const rows = matrix.map((row, i) => `<tr><th>${esc(classes[i])}</th>${row.map((v, j) => { const a = v / max; return `<td class="hm${i === j ? " diag" : ""}" style="background:rgba(61,214,255,${(0.08 + a * 0.85).toFixed(2)});color:${a > 0.55 ? "#05121f" : "var(--text)"}" title="Actual ${esc(classes[i])} → Predicted ${esc(classes[j])}">${v}</td>`; }).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table class="heatmap"><thead><tr><th>Actual ↓ / Pred →</th>${classes.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function xy({ series, xTitle = "", yTitle = "", diagonal = false, height = 300 }) {
  const W = 480, H = height, l = 46, r = 12, t = 12, b = 40, iw = W - l - r, ih = H - t - b;
  const x = (v) => l + v * iw, y = (v) => t + ih - v * ih; let g = "";
  for (let k = 0; k <= 5; k++) { const v = k / 5; g += `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--border)" stroke-dasharray="3 4"/>${T(l - 6, y(v) + 4, v.toFixed(1), 'text-anchor="end"')}${T(x(v), H - 22, v.toFixed(1), 'text-anchor="middle"')}`; }
  if (diagonal) g += `<line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}" stroke="var(--muted)" stroke-dasharray="6 5"/>`;
  for (const s of series) g += `<polyline fill="none" stroke="${s.color}" stroke-width="2.4" points="${s.x.map((v, i) => `${x(v).toFixed(1)},${y(s.y[i]).toFixed(1)}`).join(" ")}"/>`;
  g += T(l + iw / 2, H - 4, xTitle, 'text-anchor="middle"') + `<text transform="translate(12 ${t + ih / 2}) rotate(-90)" fill="var(--muted)" font-size="11" text-anchor="middle">${esc(yTitle)}</text>`;
  return svg(W, H, g, "XY chart") + legend(series.map((s) => ({ label: s.name, color: s.color })));
}

export function radar({ axes, series, max = 10 }) {
  const S = 360, c = S / 2, R = 120, n = axes.length, pt = (i, v) => { const a = (Math.PI * 2 * i) / n - Math.PI / 2; return [c + Math.cos(a) * R * (v / max), c + Math.sin(a) * R * (v / max)]; };
  let g = "";
  for (let k = 1; k <= 5; k++) g += `<polygon points="${axes.map((_, i) => pt(i, (max / 5) * k).join(",")).join(" ")}" fill="none" stroke="var(--border)"/>`;
  axes.forEach((a, i) => { const [x, y] = pt(i, max * 1.18); g += `<line x1="${c}" y1="${c}" x2="${pt(i, max)[0]}" y2="${pt(i, max)[1]}" stroke="var(--border)"/>${T(x, y + 4, a, 'text-anchor="middle"')}`; });
  for (const s of series) g += `<polygon points="${s.values.map((v, i) => pt(i, v).join(",")).join(" ")}" fill="${s.color}" fill-opacity=".18" stroke="${s.color}" stroke-width="2"><title>${esc(s.name)}</title></polygon>`;
  return svg(S, S, g, "Radar") + legend(series.map((s) => ({ label: s.name, color: s.color })));
}
