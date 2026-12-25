// Regenerates the precache list + cache version inside web/sw.js. Run after adding/changing files:  node tools/build-sw.mjs
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(fileURLToPath(new URL(".", import.meta.url)), "..", "web");
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(WEB).map((f) => relative(WEB, f).replaceAll("\\", "/"))
  .filter((f) => f !== "sw.js" && !f.startsWith("downloads/") && !f.endsWith("package.json") && !f.endsWith(".map")).sort();
const hash = createHash("sha1"); for (const f of files) hash.update(f).update(readFileSync(join(WEB, f)));
const version = `aips-${hash.digest("hex").slice(0, 10)}`;

let sw = readFileSync(join(WEB, "sw.js"), "utf8");
sw = sw.replace(/const VERSION = .*?;/, `const VERSION = "${version}";`).replace(/const PRECACHE = \[[\s\S]*?\];/, `const PRECACHE = ${JSON.stringify(["./", ...files], null, 2)};`);
writeFileSync(join(WEB, "sw.js"), sw);
console.log(`sw.js → ${version}, ${files.length + 1} files precached`);
