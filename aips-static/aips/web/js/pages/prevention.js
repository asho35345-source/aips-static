import { prevention, firewallRule, STATUSES } from "../services.js";
import { enforceBlock, enforceUnblock, canEnforce } from "../enforce.js";
import { isPublicIp } from "../monitor-core.js";
import { FIREWALL_FORMATS, SEVERITIES } from "../config.js";
import { card, metric, tabsHtml, wireTabs, table, statusPill, sevPill, select, field, esc, $, toast, copyText, radioGroup, wireRadios, pill, emptyState } from "../util.js";

export default async function page(root, ctx) {
  const { t, settings } = ctx, st = await prevention.stats();
  const blocks = (await prevention.quarantined()), acts = await prevention.list(100);
  const active = blocks.filter((b) => b.status === "BLOCKED");
  root.innerHTML = `<div class="grid cols-4">${metric("Total mitigation actions", st.total_actions)}${metric("Active IP blocks", st.active_blocks)}${metric("Critical interventions", st.critical_blocks)}${metric("DoS drops", st.dos_blocks)}</div>
  ${tabsHtml(["🔒 Quarantine list", "🧱 Firewall rule generator", "📜 Action audit log", "⚙️ Active policy"])}
  <div class="tab-pane" data-pane="0">
    ${card("Block an IP manually", `<div class="row">${field("m-ip", "IP address", "10.10.10.10")}${select("m-thr", ["DoS", "Probe", "R2L", "U2R"], "DoS", "Threat")}${select("m-sev", SEVERITIES.slice(1), "High", "Severity")}${field("m-note", "Notes", "Manual block")}<button class="btn" id="m-add">${t("btn.enforce")}</button></div>`)}
    ${active.length ? table([{ key: "ip_address", label: "IP" }, { key: "threat_category", label: "Threat" }, { label: "Severity", render: (r) => sevPill(r.severity) }, { key: "blocked_at", label: "Blocked at" }, { key: "expires_at", label: "Expires" }, { key: "notes", label: "Notes" },
      { label: "", render: (r) => `<button class="btn sm ghost" data-unblock="${esc(r.ip_address)}">${t("btn.unblock")}</button>` }], active) : emptyState("🔓", "No active blocks", "Quarantined IPs appear here when the IPS drops hostile traffic.")}
  </div>
  <div class="tab-pane" data-pane="1" hidden>${card("Generate an enforcement rule", `<div class="row">${field("g-ip", "Source IP", "203.0.113.42")}${select("g-thr", ["DoS", "Probe", "R2L", "U2R"], "DoS", "Threat")}${select("g-svc", ["http", "https", "ssh", "ftp", "smtp", "telnet", "dns"], "http", "Service")}${select("g-proto", ["tcp", "udp", "icmp"], "tcp", "Protocol")}</div>
    ${radioGroup("g-fmt", Object.entries(FIREWALL_FORMATS), settings.firewall_format)}<div class="codebox"><button class="btn sm ghost" id="g-copy">${t("btn.copy")}</button><pre class="code" id="g-out"></pre></div>`)}</div>
  <div class="tab-pane" data-pane="2" hidden>${acts.length ? table([{ key: "timestamp", label: "Time" }, { key: "source_ip", label: "Source IP" }, { key: "attack_type", label: "Threat" }, { label: "Severity", render: (r) => sevPill(r.severity) }, { key: "action_taken", label: "Action" }, { label: "Conf.", render: (r) => `${(r.confidence * 100).toFixed(0)}%` }, { label: "Status", render: (r) => statusPill(r.status) }, { key: "notes", label: "Reason" }], acts) : emptyState("📜", "No actions yet", "Run the live stream or Deep Packet Inspection with Active Prevention enabled.")}</div>
  <div class="tab-pane" data-pane="3" hidden>${card("Current prevention policy", `<ul class="steps"><li>Mode: ${pill(settings.prevention_mode, settings.prevention_mode === "Active Prevention" ? "green" : "amber")}</li><li>Auto-block policy: <b>${esc(settings.auto_block_severity)}</b></li><li>Alert confidence threshold: <b>${settings.confidence_threshold}</b></li><li>Default firewall format: <b>${esc(FIREWALL_FORMATS[settings.firewall_format])}</b></li></ul><p class="muted small">Change these in Settings → Prevention & Mitigation Policy.</p>`)}</div>`;
  wireTabs(root);
  const gen = () => { $("#g-out", root).textContent = firewallRule($("#g-thr", root).value, $("#g-ip", root).value.trim() || "0.0.0.0", $("#g-svc", root).value, $("#g-proto", root).value, fmt); };
  let fmt = settings.firewall_format; wireRadios(root, (n, v) => { if (n === "g-fmt") { fmt = v; gen(); } });
  ["g-ip", "g-thr", "g-svc", "g-proto"].forEach((id) => $(`#${id}`, root).addEventListener("input", gen)); gen();
  $("#g-copy", root).onclick = () => copyText($("#g-out", root).textContent);
  $("#m-add", root).onclick = async () => {
    const ip = $("#m-ip", root).value.trim(); if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip)) return toast("Enter a valid IP address", "⚠️");
    let enforced = false, msg = "recorded";
    if (canEnforce() && settings.enforce_blocks) { if (isPublicIp(ip)) { const r = await enforceBlock(ip); enforced = !!r.ok; msg = r.ok ? "blocked in the OS firewall" : `not enforced: ${r.error}`; } else msg = "LAN address: recorded only"; }
    await prevention.manual(ip, $("#m-thr", root).value, $("#m-sev", root).value, $("#m-note", root).value, enforced); toast(`${ip} — ${msg}`, enforced ? "🚫" : "ℹ️"); ctx.rerender();
  };
  root.querySelectorAll("[data-unblock]").forEach((b) => (b.onclick = async () => { await enforceUnblock(b.dataset.unblock); await prevention.unquarantine(b.dataset.unblock); toast("IP unblocked", "🔓"); ctx.rerender(); }));
}
