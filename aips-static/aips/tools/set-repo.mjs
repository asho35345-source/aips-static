// Usage: node tools/set-repo.mjs owner/repo   → makes the site's download buttons fall back to that repo's latest Release.
import { readFileSync, writeFileSync } from "node:fs";
const f = new URL("../web/data/config.json", import.meta.url), repo = process.argv[2] || "";
const c = JSON.parse(readFileSync(f, "utf8")); c.repo = repo; writeFileSync(f, JSON.stringify(c, null, 2) + "\n"); console.log("config.json repo =", repo || "(empty)");
