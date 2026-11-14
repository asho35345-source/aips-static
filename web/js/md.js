// Tiny markdown renderer for the Copilot (headings, bold/italic/code, lists, tables, fenced code).
import { esc } from "./util.js";

const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");

export function md(src) {
  const lines = src.split("\n"); const out = []; let i = 0;
  while (i < lines.length) {
    const raw = lines[i], line = raw.trim();
    if (line.startsWith("```")) {                                  // fenced code (possibly indented)
      const indent = raw.length - raw.trimStart().length, code = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) { code.push(lines[i].slice(Math.min(indent, lines[i].length - lines[i].trimStart().length))); i++; }
      i++; out.push(`<pre class="code"><code>${esc(code.join("\n"))}</code></pre>`); continue;
    }
    if (/^#{1,4}\s/.test(line)) { const n = line.match(/^#+/)[0].length; out.push(`<h${n + 2}>${inline(line.replace(/^#+\s*/, ""))}</h${n + 2}>`); i++; continue; }
    if (line.startsWith("|")) {                                    // table
      const rows = []; while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++].trim());
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(rows[0]), body = rows.slice(2).map(cells);
      out.push(`<div class="table-wrap"><table class="table"><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^(-|\d+\.)\s/.test(line)) {                               // list (code fences nested inside items stay attached)
      const ordered = /^\d+\./.test(line), items = [];
      while (i < lines.length && /^(-|\d+\.)\s/.test(lines[i].trim())) {
        let item = lines[i].trim().replace(/^(-|\d+\.)\s+/, ""), extra = ""; i++;
        while (i < lines.length && lines[i].trim().startsWith("```")) {
          const indent = lines[i].length - lines[i].trimStart().length, code = []; i++;
          while (i < lines.length && !lines[i].trim().startsWith("```")) { code.push(lines[i].slice(Math.min(indent, lines[i].length - lines[i].trimStart().length))); i++; }
          i++; extra += `<pre class="code"><code>${esc(code.join("\n"))}</code></pre>`;
        }
        items.push(`<li>${inline(item)}${extra}</li>`);
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`); continue;
    }
    if (!line) { i++; continue; }
    out.push(`<p>${inline(line)}</p>`); i++;
  }
  return out.join("");
}
