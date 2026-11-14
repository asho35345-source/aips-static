// The detect -> record -> alert -> prevent pipeline shared by Deep Packet Inspection, Live Stream, CSV and demo data.
import { analyzeRecord } from "./engine.js";
import { history, alerts, prevention, shouldPrevent, firewallRule, syntheticIp } from "./services.js";
import { randomSample } from "./samples.js";
import { fmtDate } from "./util.js";

export async function process(d, settings, { source = "live", details = null, ip = null, ts = null, raiseAlert = true, preventNow = true } = {}) {
  const detectionId = await history.record(d, source, details, ts);
  let alertId = null, decision = null;
  if (d.is_attack && raiseAlert && d.confidence >= settings.confidence_threshold) alertId = await alerts.raise(d, detectionId, ts);
  if (preventNow) {
    const [act, action, reason] = shouldPrevent(d.category, d.severity, d.confidence, settings);
    decision = { act, action, reason, ip: ip || syntheticIp(d.category) };
    if (act) {
      decision.rule = firewallRule(d.category, decision.ip, d.service, d.protocol, settings.firewall_format);
      await prevention.record({ attack_type: d.category, severity: d.severity, confidence: d.confidence, source_ip: decision.ip,
        target_service: d.service, action_taken: action, mitigation_rule: decision.rule, notes: reason }, ts);
    }
  }
  return { detectionId, alertId, decision };
}

export async function seedDemo(settings, n = 150) {
  const hours = 24;
  for (let i = 0; i < n; i++) {
    const wantNormal = Math.random() < 0.55;
    const s = randomSample(wantNormal ? "normal" : null);
    const d = analyzeRecord(s.record);
    const when = fmtDate(new Date(Date.now() - Math.random() * hours * 3600e3));
    await process(d, settings, { source: "demo", ts: when });
  }
}
