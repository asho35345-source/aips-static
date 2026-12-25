// Static configuration: taxonomy, severity model, defaults.
export const APP = { name: "AI Prevention System", short: "AIPS", version: "3.0.0" };

export const CATEGORY_INFO = {
  normal: { name: "Normal Traffic", severity: "None", rank: 0,
    description: "Traffic matches learned baseline behaviour. No indicators of compromise.",
    recommendation: "No action required. Continue passive monitoring." },
  DoS: { name: "Denial of Service (DoS)", severity: "Critical", rank: 4,
    description: "Flood-style attack attempting to exhaust bandwidth, sockets or service capacity.",
    recommendation: "Rate-limit the source, enable SYN cookies, and block the offending IP at the perimeter firewall." },
  Probe: { name: "Reconnaissance / Probe", severity: "Medium", rank: 2,
    description: "Port scanning or network mapping activity used to enumerate exposed services.",
    recommendation: "Add the source to a watchlist, throttle its connections and review exposed services." },
  R2L: { name: "Remote to Local (R2L)", severity: "High", rank: 3,
    description: "Unauthorized remote access attempt, e.g. password guessing or protocol abuse.",
    recommendation: "Force credential rotation, enable MFA and inspect authentication logs for the targeted host." },
  U2R: { name: "User to Root (U2R)", severity: "Critical", rank: 4,
    description: "Privilege-escalation attempt aiming to obtain root/administrator access.",
    recommendation: "Isolate the host, capture forensic artifacts and patch the exploited service immediately." },
};

export const SEVERITY_COLORS = { None: "#22c55e", Low: "#38bdf8", Medium: "#facc15", High: "#fb923c", Critical: "#ef4444" };
export const CAT_COLORS = { normal: "#22c55e", DoS: "#ef4444", Probe: "#facc15", R2L: "#fb923c", U2R: "#ec4899" };
export const SEVERITIES = ["None", "Low", "Medium", "High", "Critical"];

export const DEFAULT_SETTINGS = {
  theme: "SOC Midnight",
  language: "en",
  reduce_motion: false,
  confidence_threshold: 0.5,
  prevention_mode: "Active Prevention",       // or "Passive Monitoring"
  auto_block_severity: "High & Critical",     // "All Attacks" | "High & Critical" | "Critical Only"
  auto_quarantine_enabled: true,
  firewall_format: "iptables",
  logging_enabled: true,
  pdf_reports_enabled: true,
  excel_export_enabled: true,
  require_internet: true,                 // show a "no internet" screen and pause the app while offline
  monitor_autostart: true,                // desktop app: start watching this device automatically
  monitor_interval_sec: 3,
  enforce_blocks: true,                   // desktop app: really block hostile public IPs in the OS firewall (needs admin)
  block_minutes: 60,
};

export const THEMES = ["SOC Midnight", "Dark", "Light", "Cyber Neon", "Blue Matrix"];
export const FIREWALL_FORMATS = {
  iptables: "🐧 Linux iptables", ufw: "🛡️ Linux UFW", windows_firewall: "🪟 Windows Defender Firewall",
  suricata: "🦁 Suricata / Snort IPS", cisco_acl: "🌐 Cisco IOS ACL", nftables: "⚙️ Linux nftables",
};

// Raw NSL-KDD attack names -> category (used to score uploaded CSVs that include a `label` column)
export const ATTACK_TO_CATEGORY = {"normal":"normal","back":"DoS","land":"DoS","neptune":"DoS","pod":"DoS","smurf":"DoS","teardrop":"DoS","apache2":"DoS","udpstorm":"DoS","processtable":"DoS","worm":"DoS","mailbomb":"DoS","satan":"Probe","ipsweep":"Probe","nmap":"Probe","portsweep":"Probe","mscan":"Probe","saint":"Probe","guess_passwd":"R2L","ftp_write":"R2L","imap":"R2L","phf":"R2L","multihop":"R2L","warezmaster":"R2L","warezclient":"R2L","spy":"R2L","xlock":"R2L","xsnoop":"R2L","snmpguess":"R2L","snmpgetattack":"R2L","httptunnel":"R2L","sendmail":"R2L","named":"R2L","buffer_overflow":"U2R","loadmodule":"U2R","rootkit":"U2R","perl":"U2R","sqlattack":"U2R","xterm":"U2R","ps":"U2R"};
