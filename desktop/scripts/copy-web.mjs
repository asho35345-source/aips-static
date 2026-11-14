// Copies ../web into ./app-web (without the downloads folder) so electron-builder can package it.
import { cpSync, rmSync } from "node:fs";
rmSync("app-web", { recursive: true, force: true });
cpSync("../web", "app-web", { recursive: true, filter: (src) => !/[\\/]downloads([\\/]|$)/.test(src) });
console.log("web/ → desktop/app-web");
