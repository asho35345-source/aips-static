import { card, esc, $, tabsHtml, wireTabs, radioGroup, wireRadios, table, sevPill } from "../util.js";
import { radar } from "../charts.js";
import { CAT_COLORS } from "../config.js";

export default async function intel(root, ctx) {
  const { mitre, cves, playbooks } = ctx.data.intel; let cat = "DoS";
  root.innerHTML = `${tabsHtml(["🧬 MITRE ATT&CK mapping", "📊 Threat vector radar", "📘 NIST response playbook", "🐞 CVE reference"])}
  <div class="tab-pane" data-pane="0">${radioGroup("cat", Object.keys(mitre).map((k) => [k, k]), cat)}<div id="mitre"></div></div>
  <div class="tab-pane" data-pane="1" hidden>${card("Comparative threat profile", radar({ axes: ["Severity", "Stealth", "Frequency", "Speed", "Resource drain"], max: 10,
      series: Object.entries(mitre).map(([k, v]) => ({ name: k, color: CAT_COLORS[k], values: v.radar })) }))}</div>
  <div class="tab-pane" data-pane="2" hidden>${playbooks.map((p) => card(esc(p.title), `<p>${esc(p.text)}</p>`)).join("")}</div>
  <div class="tab-pane" data-pane="3" hidden>${table([{ key: "CVE", label: "CVE" }, { key: "Type", label: "Type" }, { key: "CVSS", label: "CVSS" }, { key: "Affected", label: "Affected" }, { key: "Mitigation", label: "Mitigation" }], cves)}</div>`;
  wireTabs(root);
  const draw = () => {
    const m = mitre[cat];
    $("#mitre", root).innerHTML = `<h3 style="color:${CAT_COLORS[cat]}">${esc(m.title)}</h3><p>${m.tactics.map((x) => `<span class="pill pill-blue">${esc(x)}</span>`).join(" ")}</p>
      <div class="grid cols-2">${card("Techniques", table([{ key: "id", label: "ID" }, { key: "name", label: "Technique" }, { key: "sub", label: "Observed behaviour" }], m.techniques))}
      ${card("Defensive strategy", `<ol class="steps">${m.defense_strategy.map((d) => `<li>${esc(d)}</li>`).join("")}</ol>`)}</div>
      <div class="grid cols-2">${card("Known threat actors", `<ul class="steps">${m.threat_actors.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>`)}${card("Related CVEs", `<ul class="steps">${m.cves.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`)}</div>
      <a class="btn ghost" href="${esc(m.mitre_url)}" target="_blank" rel="noopener noreferrer">Open on attack.mitre.org ↗</a>`;
  };
  wireRadios(root, (n, v) => { cat = v; draw(); }); draw();
}
