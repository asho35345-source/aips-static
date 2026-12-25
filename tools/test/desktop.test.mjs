// Tests for the desktop agent: OS-output parsers (fixtures) + a LIVE read of this machine's connection table.
import { createRequire } from "node:module";
import net from "node:net";
const require = createRequire(import.meta.url);
const agent = require("../../desktop/net-snapshot.js"), P = agent._parsers;
let fails = 0; const ok = (c, m) => { console.log(c ? "  ✓" : "  ✗", m); if (!c) fails++; };

console.log("— Windows netstat -ano");
const wn = `
Active Connections

  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1060
  TCP    192.168.1.20:50234     142.250.1.1:443        ESTABLISHED     4412
  TCP    192.168.1.20:3389      203.0.113.9:51000      SYN_RECEIVED    4
  TCP    [::]:445               [::]:0                 LISTENING       4
  TCP    [fe80::1%12]:49670     [fe80::2%12]:135       TIME_WAIT       0
  UDP    0.0.0.0:5353           *:*                                    1234
`;
let r = P.parseWindowsNetstat(wn);
ok(r.length === 6 && r[1].state === "ESTABLISHED" && r[1].rPort === 443 && r[1].rAddr === "142.250.1.1", "established row parsed");
ok(r[2].state === "SYN_RECV" && r[2].lPort === 3389, "SYN_RECEIVED → SYN_RECV");
ok(r[3].lAddr === "::" && r[3].state === "LISTEN" && r[4].lAddr === "fe80::1", "IPv6 + scope id parsed");
ok(r[5].proto === "udp" && r[5].lPort === 5353, "UDP row parsed");

console.log("— Windows PowerShell JSON");
const wj = P.parseWindowsJson(JSON.stringify([{ LocalAddress: "10.0.0.5", LocalPort: 50000, RemoteAddress: "8.8.8.8", RemotePort: 443, State: "Established", OwningProcess: 99 }, { LocalAddress: "0.0.0.0", LocalPort: 80, RemoteAddress: "0.0.0.0", RemotePort: 0, State: "Listen", OwningProcess: 4 }]), "tcp");
ok(wj[0].state === "ESTABLISHED" && wj[1].state === "LISTEN", "enum names mapped");
ok(P.parseWindowsJson(JSON.stringify({ LocalAddress: "0.0.0.0", LocalPort: 5353, OwningProcess: 1 }), "udp")[0].rAddr === "*", "single object + UDP endpoint handled");

console.log("— Linux /proc/net");
const lt = `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000:0016 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 12345 1
   1: 1401A8C0:C350 01010101:01BB 01 00000000:00000000 00:00000000 00000000  1000        0 23456 1
   2: 1401A8C0:0050 090071CB:C738 03 00000000:00000000 00:00000000 00000000     0        0 0 1`;
r = P.parseProcNet(lt, "tcp");
ok(r[0].state === "LISTEN" && r[0].lPort === 22 && r[0].rAddr === "*", "LISTEN :22 (0x16)");
ok(r[1].lAddr === "192.168.1.20" && r[1].rAddr === "1.1.1.1" && r[1].rPort === 443 && r[1].state === "ESTABLISHED", "little-endian IPv4 decoded (C0A80114 → 192.168.1.20)");
ok(r[2].state === "SYN_RECV" && r[2].rAddr === "203.113.0.9", "SYN_RECV + remote decoded");
ok(P.hexIp("00000000000000000000000001000000") === "::1", "IPv6 ::1 decoded");
ok(P.hexIp("0000000000000000FFFF00000100A8C0") === "192.168.0.1", "IPv4-mapped IPv6 decoded");

console.log("— macOS netstat");
r = P.parseMacNetstat(`Proto Recv-Q Send-Q  Local Address          Foreign Address        (state)\ntcp4       0      0  192.168.1.5.50234      142.250.1.1.443        ESTABLISHED\ntcp4       0      0  *.22                   *.*                    LISTEN\nudp4       0      0  *.5353                 *.*`);
ok(r[0].rPort === 443 && r[0].lAddr === "192.168.1.5" && r[1].state === "LISTEN" && r[2].proto === "udp", "mac rows parsed");

console.log("— Windows firewall log");
const d = P.parseFirewallLog(`#Version: 1.5\n#Fields: date time action protocol src-ip dst-ip src-port dst-port size tcpflags tcpsyn tcpack tcpwin icmptype icmpcode info path\n2026-11-16 10:00:01 DROP TCP 203.0.113.5 192.168.1.20 55555 3389 60 S 123 0 8192 - - - RECEIVE\n2026-11-16 10:00:02 ALLOW TCP 192.168.1.20 8.8.8.8 50000 443 60 S 1 0 8192 - - - SEND\n2026-11-16 10:00:03 DROP UDP 203.0.113.5 192.168.1.20 5000 1900 100 - - - - - - - RECEIVE`);
ok(d.length === 2 && d[0].dPort === 3389 && d[1].proto === "udp", "only inbound DROP lines kept");

console.log("— block safety");
ok(!agent.isSafeToBlock("192.168.1.1") && !agent.isSafeToBlock("127.0.0.1") && !agent.isSafeToBlock("10.1.2.3") && !agent.isSafeToBlock("::1") && !agent.isSafeToBlock("not-an-ip") && !agent.isSafeToBlock("8.8.8.8; rm -rf /"), "private / loopback / invalid / injection refused");
ok(agent.isSafeToBlock("203.0.113.5") && agent.isSafeToBlock("2001:db8::1"), "public addresses allowed");
ok((await agent.blockIp("192.168.1.1")).ok === false, "blockIp refuses LAN address");

if (process.platform === "linux") {
  console.log("— LIVE: this machine's real connection table");
  const srv = net.createServer((s) => s.on("data", () => {})).listen(0, "127.0.0.1"); await new Promise((r) => srv.once("listening", r));
  const port = srv.address().port, cli = net.connect(port, "127.0.0.1"); await new Promise((r) => cli.once("connect", r));
  const conns = await agent.getConnections();
  ok(conns.some((c) => c.state === "LISTEN" && c.lPort === port), `real LISTEN socket on :${port} found among ${conns.length} entries`);
  ok(conns.some((c) => c.state === "ESTABLISHED" && c.rPort === port && c.rAddr === "127.0.0.1"), "real ESTABLISHED client connection found");
  const info = await agent.getInfo(); ok(!!info.platform && typeof info.isAdmin === "boolean", `info: ${info.platform}, admin=${info.isAdmin}`);
  cli.destroy(); srv.close();
}
process.exit(fails ? 1 : 0);
