import { monitor } from "../monitor-service.js";
import { hasMonitor, isCapacitor } from "../platform.js";
import { CAT_COLORS } from "../config.js";
import { card, metric, esc, $, pill, sevPill, table, toast, emptyState, fmtInt } from "../util.js";

const RULE_LABEL = { SYN_FLOOD: "SYN flood", CONN_FLOOD: "Connection flood", PORT_SCAN: "Port scan", BRUTE_FORCE: "Brute force", DROP_FLOOD: "Packet flood", OUTBOUND_SCAN: "Outbound scan", SUSPICIOUS_PORT: "Suspicious port" };

export default async function monitorPage(root, ctx) {
  const { t, settings } = ctx;
  if (!hasMonitor()) {
    const android = isCapacitor();
    root.innerHTML = card("🖥️ " + (android ? "Not available on Android yet" : "Available in the desktop app"),
      `<p>${android
        ? "Android does not let apps read the device's network connections. Real monitoring on a phone needs a separate native build that uses Android's VPN service. This version still gives you the full console (analysis, CSV scanning, alerts, history)."
        : "A web page cannot see your computer's network connections — that is a browser security rule. The <b>Windows / Linux / macOS desktop app</b> includes a small local agent that reads the real connection table, detects attacks and can block hostile IPs in the system firewall."}</p>
      ${android ? "" : `<a class="btn" href="#/get">📲 Get the desktop app</a>`}`);
    return;
  }

  const S = monitor.state; let unsub = null;
  root.innerHTML = `<div class="card"><div class="row"><button class="btn" id="tg"></button><div id="meta" class="muted small" style="flex:3"></div></div><div id="warn"></div></div><div id="live"></div>`;
  const tg = $("#tg", root);
  const label = () => (tg.textContent = S.running ? "⏸ Stop monitoring" : "▶ Start monitoring");
  tg.onclick = async () => { S.running ? monitor.stop() : await monitor.start(() => ctx.settings); label(); draw(S); };

  function draw(st) {
    label();
    const info = st.info, sm = st.summary;
    $("#meta", root).innerHTML = `${st.running ? pill("MONITORING", "green") : pill("STOPPED", "amber")} ${info ? `· ${esc(info.platform)} · ${info.isAdmin ? pill("administrator", "green") : pill("not administrator", "amber")}` : ""} ${st.ticks ? `· ${fmtInt(st.ticks)} checks` : ""} ${st.error ? pill("error: " + st.error, "red") : ""}`;
    $("#warn", root).innerHTML = info && !info.isAdmin && ctx.settings.enforce_blocks
      ? `<p class="muted small">⚠️ Blocking attackers in the firewall needs administrator rights. Detection and alerts work without it. Re-open the app as administrator to enable blocking.</p>` : "";
    const fw = info?.platform === "win32" ? `<button class="btn sm ghost" id="fwlog">Enable Windows firewall logging (see scans)</button>` : "";
    $("#live", root).innerHTML = !sm ? emptyState("🖥️", "Waiting for the first scan…", "The agent reads the connection table every few seconds.") : `
      <div class="grid cols-6">${metric("Connections", fmtInt(sm.connections))}${metric("Remote hosts", fmtInt(sm.hosts))}${metric("Inbound", fmtInt(sm.inbound))}${metric("Outbound", fmtInt(sm.outbound))}${metric("Half-open", fmtInt(sm.halfOpen))}${metric("Dropped pkts (30s)", fmtInt(sm.dropsInWindow))}</div>
      ${card("🚨 Attacks detected on this device", st.feed.length ? table([{ key: "time", label: "Time" }, { key: "ip", label: "Source" }, { label: "Rule", render: (r) => esc(RULE_LABEL[r.rule] || r.rule) }, { label: "Type", render: (r) => `<b style="color:${CAT_COLORS[r.category]}">${esc(r.category)}</b>` }, { label: "Severity", render: (r) => sevPill(r.severity) }, { label: "Conf.", render: (r) => `${Math.round(r.conf * 100)}%` }, { key: "evidence", label: "Evidence" }, { key: "ai", label: "AI second opinion" }, { label: "Action", render: (r) => (r.enforced ? pill("BLOCKED", "red") : pill("ALERT", "amber")) + `<div class="muted small">${esc(r.note)}</div>` }], st.feed, { max: 50 })
        : `<p class="muted">✅ No attacks detected since monitoring started.</p>`)}
      ${card("🌐 Remote hosts right now", sm.hosts || st.groups.length ? table([{ key: "ip", label: "Host" }, { label: "Direction", render: (r) => (r.kind === "drops" ? "dropped by firewall" : r.inbound ? "inbound" : "outbound") }, { key: "n", label: "Conns" }, { label: "Service", render: (r) => `${esc(r.proto)}/${esc(r.service)}` }, { label: "Rules", render: (r) => (r.rules.length ? r.rules.map((x) => pill(RULE_LABEL[x] || x, "red")).join(" ") : pill("clean", "green")) }, { label: "AI second opinion", render: (r) => (r.rules.length ? `${esc(r.ai)} <span class="muted small">${Math.round(r.aiConf * 100)}%</span>` : `<span class="muted">—</span>`) }], st.groups, { max: 60 }) : `<p class="muted">No remote connections.</p>`)}
      <div class="row">${fw}</div>
      <p class="muted small">How it decides: alerts come from transparent rules (SYN flood, port scan, brute force on remote-access ports, backdoor ports, outbound scanning). The AI model re-scores each host as a second opinion; on live data it is advisory only, because the model was trained on 1999 lab traffic and a connection table has no byte counters.</p>`;
    $("#fwlog", root)?.addEventListener("click", async () => { const r = await window.aipsNative.enableFirewallLog(); toast(r.ok ? "Firewall logging enabled — scans will now be visible" : `Could not enable: ${r.error}`, r.ok ? "✅" : "⚠️", 6000); });
  }
  label(); draw(S); unsub = monitor.subscribe(draw);
  return () => unsub?.();
}
