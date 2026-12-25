import { history, alerts, prevention, firewallRule } from "../services.js";
import { md } from "../md.js";
import { card, esc, $, fmtInt } from "../util.js";

const has = (p, words) => words.some((k) => p.includes(k));
const hasWord = (p, words) => words.some((k) => new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(p));

async function reply(prompt) {
  const p = prompt.toLowerCase(), ar = /[\u0600-\u06FF]/.test(prompt);
  if (has(p, ["status", "summary", "وضع", "ملخص", "إحصائيات", "stats", "recent"])) {
    const [s, pv, al] = await Promise.all([history.stats(), prevention.stats(), alerts.stats()]);
    return ar
      ? `### 🛡️ تقرير الوضع الأمني اللحظي للنظام:\n\n- **إجمالي العمليات المفحوصة:** \`${fmtInt(s.total)}\`\n- **الهجمات المكتشفة:** \`${fmtInt(s.attacks)}\`\n- **الحوادث الحرجة:** \`${fmtInt(s.critical)}\`\n- **التنبيهات المفتوحة حالياً:** \`${al.open}\`\n- **إجراءات المنع التلقائي (IPS Actions):** \`${pv.total_actions}\`\n- **عناوين IP المحظورة في العزل:** \`${pv.active_blocks}\`\n\n**التوصية:** ${pv.active_blocks === 0 ? "الوضع الأمني مستقر حالياً، استمر في المراقبة الدورية." : "يوجد عناوين محظورة قيد العزل، راجع صفحة الدفاع والوقاية النشطة لمتابعة التدقيق الجنائي."}`
      : `### 🛡️ Live Security Posture Summary:\n\n- **Total Scanned Packets:** \`${fmtInt(s.total)}\`\n- **Detected Attacks:** \`${fmtInt(s.attacks)}\`\n- **Critical Incidents:** \`${fmtInt(s.critical)}\`\n- **Active Open Alerts:** \`${al.open}\`\n- **Automated IPS Mitigations:** \`${pv.total_actions}\`\n- **Active Quarantined IPs:** \`${pv.active_blocks}\`\n\n**SOC Recommendation:** ${pv.active_blocks === 0 ? "Perimeter is healthy. Continue continuous baseline monitoring." : "Active threats have been isolated in quarantine. Review the Prevention & Firewall Center for containment details."}`;
  }
  if (has(p, ["dos", "ddos", "neptune", "smurf", "flood", "حجب الخدمة"])) {
    const rule = firewallRule("DoS", "192.168.1.150", "http", "tcp", "iptables");
    return ar
      ? `### 🚨 خطة التعامل مع هجوم حجب الخدمة (Denial of Service - DoS):\n\nهجمات الـ DoS تهدف لاستنزاف موارد السيرفر (CPU/RAM/Sockets) أو إغراق الشبكة بالباندويث.\n\n**خطوات الاستجابة الفورية:**\n1. **تفعيل إسقاط الحزم التلقائي:** يتم حظر الـ IP المهاجم عبر محرك الوقاية النشط (AIPS).\n2. **تفعيل SYN Cookies:** لحماية السيرفر من هجمات SYN Flood:\n   \`\`\`bash\n   sysctl -w net.ipv4.tcp_syncookies=1\n   \`\`\`\n3. **قاعدة جدار الحماية المقترحة لعزل المهاجم:**\n   \`\`\`bash\n${rule}\n   \`\`\`\n4. **تحديد سقف الطلبات (Rate Limiting):** تحديد عدد الاتصالات في الثانية لكل IP في Nginx/Apache.`
      : `### 🚨 Denial of Service (DoS) Containment Playbook:\n\nDoS floods aim to exhaust memory, socket connections, or network bandwidth.\n\n**Immediate Containment Steps:**\n1. **Automated Drop:** The AI Prevention System drops inbound SYN floods inline.\n2. **Enable Kernel SYN Cookies:**\n   \`\`\`bash\n   sysctl -w net.ipv4.tcp_syncookies=1\n   \`\`\`\n3. **Suggested Perimeter Firewall Rule:**\n   \`\`\`bash\n${rule}\n   \`\`\`\n4. **Deploy Ingress Rate Limiting:** Apply leaky-bucket rate limits at the edge reverse proxy.`;
  }
  if (has(p, ["u2r", "buffer", "overflow", "root", "privilege", "ترقية الصلاحيات"])) {
    return ar
      ? "### ⚠️ التعامل مع محاولات ترقية الصلاحيات (User to Root - U2R):\n\nهذا الهجوم يعتبر **الأخطر (Critical Severity)** لأنه يستهدف السيطرة الكاملة على النظام (Root/Admin).\n\n**إجراءات الطوارئ:**\n1. **عزل السيرفر فوراً عن الشبكة الداخلية (Network Isolation)** لمنع انتشار المهاجم.\n2. **فحص العمليات المشبوهة:**\n   ```bash\n   ps aux --sort=-%cpu | head -n 15\n   ```\n3. **مراجعة ملفات الـ SUID الثنائية:**\n   ```bash\n   find / -perm -4000 -type f 2>/dev/null\n   ```\n4. **تثبيت التحديثات الأمنية وتطبيق SELinux/AppArmor بوضع Enforcing.**"
      : "### ⚠️ User to Root (U2R) High-Severity Playbook:\n\nU2R attacks exploit local vulnerabilities or memory corruptions to gain root access.\n\n**Emergency Containment Steps:**\n1. **Isolate the Host:** Sever internal LAN access to stop lateral movement.\n2. **Audit Suspicious Setuid Binaries:**\n   ```bash\n   find / -perm -4000 -type f 2>/dev/null\n   ```\n3. **Kill Exploited Process & Inspect Core Dumps:**\n   ```bash\n   kill -9 <PID> && journalctl -xe\n   ```\n4. **Enforce Mandatory Access Control:** Verify SELinux or AppArmor profiles.";
  }
  if (has(p, ["probe", "scan", "nmap", "portsweep", "فحص"])) {
    return ar
      ? "### 🔍 استراتيجية التصدي لمحاولات الفحص والاستطلاع (Probe / Port Scan):\n\nالمهاجم يقوم برسم خريطة للمنافذ والخدمات المفتوحة للبحث عن ثغرات قابلة للاستغلال.\n\n**الحلول الوقائية:**\n1. **إسقاط حزم الفحص الصامت (Silent Drop):** عدم الرد بـ ICMP Unreachable لمنع المهاجم من معرفة حالة المنفذ.\n2. **نشر مصائد وهمية (Honeypot Decoys):** تضليل أدوات مثل Nmap وتسجيل IP المهاجم تلقائياً.\n3. **تطبيق Port Knocking:** إخفاء منافذ الإدارة مثل SSH وRDP خلف تسلسل أرقام سري."
      : "### 🔍 Reconnaissance & Port Scan Defense Strategy:\n\nProbing indicates an adversary mapping exposed services prior to exploitation.\n\n**Recommended Defenses:**\n1. **Silent Drop Policy:** Configure firewall to drop unsolicited SYN packets without ICMP replies.\n2. **Deploy Honeypot Decoys:** Direct scans into isolated honeypots and automatically blacklist the source.\n3. **Conceal Service Banners:** Disable version disclosure headers across web, FTP, and SSH daemons.";
  }
  if (hasWord(p, ["ids", "ips"]) || has(p, ["difference", "فرق"])) {
    return ar
      ? "### ⚖️ ما هو الفرق بين IDS و IPS؟\n\n| وجه المقارنة | نظام كشف التسلل (IDS) | نظام منع التسلل (IPS) |\n| :--- | :--- | :--- |\n| **طريقة العمل** | سلبي (Passive / Out-of-band) | نشط وحيوي (Inline / Active) |\n| **رد الفعل** | يكتشف ويرسل تنبيه فقط | يكتشف ويحظر فوراً ويسقط الحزمة |\n| **تعديل الجدار الناري** | يتطلب تدخل بشري | يقوم بإنشاء قواعد الحظر تلقائياً |\n| **تطبيق هذا النظام** | يدعم النمطين | **AI Prevention System** يعمل كـ IPS نشط لحماية الشبكة ذاتياً! |"
      : "### ⚖️ Intrusion Detection (IDS) vs Intrusion Prevention (IPS):\n\n| Dimension | IDS (Detection) | IPS (Prevention) |\n| :--- | :--- | :--- |\n| **Positioning** | Out-of-band / TAP / SPAN port | Inline in network traffic flow |\n| **Action** | Detects threat & generates alerts | Drops packet, kills session, updates firewall |\n| **Intervention** | Requires manual SOC response | Automated, sub-second autonomous mitigation |\n| **Platform Role** | Legacy mode | **AI Prevention System** defaults to Active Prevention! |";
  }
  return ar
    ? "### 🤖 مرحباً بك في مساعد الأمان السيبراني الذكي!\n\nأنا جاهز لمساعدتك في:\n- 🛡️ تحليل بيانات الحوادث المسجلة في النظام واقتراح إجراءات المعالجة.\n- 📜 توليد أوامر جدار الحماية (iptables, Windows netsh, UFW, Suricata) لعزل التهديدات.\n- 🔍 شرح أي نوع هجوم (DoS, Probe, R2L, U2R) واستراتيجيات التصدي له.\n- 📊 توضيح كيفية تدريب وتقييم نماذج الذكاء الاصطناعي على حزم الشبكة.\n\nجرب أن تسألني: *'ما هو الوضع الأمني الحالي؟'* أو *'كيف أحمي السيرفر من هجوم DoS؟'*"
    : "### 🤖 AI Prevention System — SOC Copilot Ready!\n\nI can assist you with:\n- 🛡️ Live database forensic analysis and threat breakdown.\n- 📜 Automated firewall command generation (iptables, Windows netsh, Suricata rules).\n- 🔍 MITRE ATT&CK alignment and incident remediation playbooks.\n- 🧠 Explaining AI explainability (XAI) feature importance rankings.\n\nTry asking: *'Summarize current security posture'*, *'How to contain DoS attacks?'*, or *'What is the difference between IDS and IPS?'*";
}

let MESSAGES = [{ role: "assistant", content: "🛡️ Hello Analyst! I am your AI Security Copilot. Ask me about detected intrusions, firewall containment rules, or live system posture." }];

export default async function copilot(root) {
  const quick = [["📊 Live System Summary", "Summarize current system security posture and database stats.", "summary"], ["🚨 DoS Mitigation Playbook", "How do I contain a DoS attack?", "dos"], ["⚖️ IDS vs IPS Architecture", "Explain the difference between IDS and IPS.", "difference ids ips"], ["🔍 خطة صد هجمات الفحص؟", "ما هي خطة صد هجمات الفحص والاستطلاع؟", "فحص probe"]];
  root.innerHTML = `<div class="muted">⚡ Quick analysis prompts</div><div class="grid cols-4" style="margin-top:8px">${quick.map((q, i) => `<button class="btn ghost" data-q="${i}">${esc(q[0])}</button>`).join("")}</div>
    <div class="chat" id="chat"></div><form class="chat-input" id="f"><input id="inp" placeholder="Ask SOC Copilot anything about threats, rules, or system stats…" autocomplete="off"><button class="btn">➤</button></form>`;
  const draw = () => { const c = $("#chat", root); c.innerHTML = MESSAGES.map((m) => `<div class="msg ${m.role}">${m.role === "user" ? esc(m.content) : md(m.content)}</div>`).join(""); c.lastElementChild?.scrollIntoView({ block: "end" }); };
  const ask = async (shown, query) => { MESSAGES.push({ role: "user", content: shown }); draw(); MESSAGES.push({ role: "assistant", content: await reply(query) }); draw(); };
  root.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => ask(quick[b.dataset.q][1], quick[b.dataset.q][2])));
  $("#f", root).onsubmit = (e) => { e.preventDefault(); const v = $("#inp", root).value.trim(); if (!v) return; $("#inp", root).value = ""; ask(v, v); };
  draw();
}
