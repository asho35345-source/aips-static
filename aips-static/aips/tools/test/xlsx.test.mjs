import { makeXlsx } from "../../web/js/xlsx.js";
import { writeFileSync } from "node:fs";
const blob = makeXlsx([{ name: "Results", rows: [["a", "b", "c"], [1, "x & <y>", 2.5], [null, "عربي", 3]] }, { name: "S2", rows: [["h"], ["v"]] }]);
writeFileSync("/tmp/t.xlsx", Buffer.from(await blob.arrayBuffer())); console.log("written", blob.size);
