import { card, tabsHtml, wireTabs } from "../util.js";
import { APP } from "../config.js";

export default async function about(root) {
  root.innerHTML = `${tabsHtml(["Security concepts", "IDS vs IPS", "Machine learning", "Architecture", "Roadmap"])}
  <div class="tab-pane" data-pane="0">${card("Cybersecurity", "<p>The practice of protecting systems, networks and data from digital attacks that aim to access, alter or destroy sensitive information, extort money, or disrupt operations.</p>")}
    ${card("Network Security", "<p>The subset of cybersecurity focused on protecting data in transit — combining firewalls, segmentation, encryption and monitoring systems such as IDS/IPS.</p>")}
    ${card("Common attack classes in this project", "<ul><li><b>DoS</b> — flooding a target to exhaust its resources (e.g. neptune, smurf).</li><li><b>Probe</b> — scanning to map hosts and open ports (e.g. nmap, portsweep).</li><li><b>R2L</b> — unauthorized remote-to-local access attempts (e.g. guess_passwd).</li><li><b>U2R</b> — privilege escalation to root (e.g. buffer_overflow, rootkit).</li></ul>")}</div>
  <div class="tab-pane" data-pane="1" hidden>${card("Intrusion Detection System (IDS)", "<p>A monitoring system that inspects traffic and raises alerts when malicious activity is suspected. It is <b>passive</b>: it detects and notifies but does not block.</p><ul><li><b>NIDS</b> — network-based, watches traffic on network segments.</li><li><b>HIDS</b> — host-based, watches logs, file integrity and processes on a single machine.</li></ul>")}
    ${card("Detection techniques", "<ul><li><b>Signature detection</b> — matches traffic against known attack patterns. Precise, but blind to new attacks.</li><li><b>Anomaly detection</b> — learns a baseline of normal behaviour and flags deviations. Catches zero-days, but can produce false positives.</li><li><b>Hybrid / ML IDS</b> — combines both; machine learning models learn discriminative patterns from labelled traffic, as this project does.</li></ul>")}
    ${card("Intrusion Prevention System (IPS)", "<p>An <b>inline, active</b> control placed in the traffic path. Beyond detecting, it drops packets, resets sessions, blocks sources and updates firewall policy in real time.</p>")}
    ${card("IDS vs IPS — key differences", `<div class="table-wrap"><table class="table"><thead><tr><th>Aspect</th><th>IDS</th><th>IPS</th></tr></thead><tbody><tr><td>Placement</td><td>Out-of-band (tap/span)</td><td>Inline in traffic path</td></tr><tr><td>Action</td><td>Detect &amp; alert</td><td>Detect &amp; block</td></tr><tr><td>Latency impact</td><td>None</td><td>Adds processing delay</td></tr><tr><td>Risk</td><td>Missed response</td><td>False positive may block legit traffic</td></tr></tbody></table></div>`)}</div>
  <div class="tab-pane" data-pane="2" hidden>${card("Why machine learning?", "<p>Signature databases cannot keep pace with novel attacks. ML models generalize from examples: after training on labelled traffic they can flag suspicious patterns they have never seen verbatim.</p>")}
    ${card("Dataset — NSL-KDD", "<p>A refined version of the classic KDD'99 benchmark. Each row describes one network connection with 41 features (protocol, service, byte counts, error rates, host statistics, …) plus an attack label.</p>")}
    ${card("Pipeline", "<ol><li><b>Preprocessing</b> — one-hot encoding of categorical features, standard scaling of numeric features.</li><li><b>Training</b> — Random Forest, XGBoost, Decision Tree and Logistic Regression were trained side by side (offline).</li><li><b>Evaluation</b> — accuracy, precision, recall, F1, ROC-AUC and confusion matrices on a held-out test set.</li><li><b>Selection</b> — the best model (weighted F1, a Decision Tree) was exported to <code>data/model.json</code>.</li><li><b>Inference</b> — the tree runs in your browser; feature importances justify every verdict next to confidence and risk scoring.</li></ol>")}</div>
  <div class="tab-pane" data-pane="3" hidden>${card(`System architecture · v${APP.version}`, `<pre class="code">web/
  index.html        app shell (single-page app, hash routing)
  css/app.css       themes + responsive layout (RTL aware)
  js/engine.js      decision-tree inference (exact port of the sklearn model)
  js/store.js       IndexedDB persistence (incidents, alerts, IPS actions)
  js/services.js    history · alerts · active prevention · firewall rules
  js/charts.js      dependency-free SVG charts
  js/pages/         dashboard, prevention, stream, detection, csv, intel, copilot…
  data/             model.json · metrics.json · samples.json · intel.json
  sw.js             service worker → offline-capable PWA
desktop/            Electron wrapper  → Windows .exe
android/            Capacitor wrapper → .apk</pre>`)}
    ${card("Design principles", "<ul><li>No server and no build step: static files you can host anywhere.</li><li>Data never leaves the device (IndexedDB), so it is private by default.</li><li>Detection logic is separated from UI; the model is a plain JSON file.</li></ul>")}</div>
  <div class="tab-pane" data-pane="4" hidden>${card("Future improvements", "<ul><li>Live packet capture through a local agent instead of sample replay.</li><li>Deep-learning models (LSTM / autoencoders) for anomaly detection, exported to ONNX / TF.js.</li><li>SIEM integration (Syslog / Elastic) and e-mail/SMS alert delivery.</li><li>Optional sync backend for multi-device incident sharing.</li><li>Online learning to adapt the model to traffic drift.</li></ul>")}</div>`;
  wireTabs(root);
}
