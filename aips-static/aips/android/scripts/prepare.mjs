// 1) copy ../web -> www   2) (after `npx cap add android`) drop the AIPS launcher icons into the Android project.
import { cpSync, rmSync, existsSync } from "node:fs";
const step = process.argv[2];
if (step === "web") {
  rmSync("www", { recursive: true, force: true });
  cpSync("../web", "www", { recursive: true, filter: (s) => !/[\\/]downloads([\\/]|$)/.test(s) });
  console.log("web/ → android/www");
} else if (step === "icons") {
  const res = "android/app/src/main/res";
  if (!existsSync(res)) { console.error("Run `npx cap add android` first"); process.exit(1); }
  cpSync("res-overrides", res, { recursive: true }); console.log("launcher icons applied");
}
