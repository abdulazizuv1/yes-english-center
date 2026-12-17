// Runs the admin tools' own check (pages/mock/engine/validate.js) over every
// saved test. Reads only.
//   node mock-tests/scripts/check-tests.mjs                 the live database
//   node mock-tests/scripts/check-tests.mjs --dir <folder>  saved <collection>.json files
//   add --warnings to see the warnings too
import fs from "node:fs";
import { createRequire } from "node:module";
import { checkTest } from "../../pages/mock/engine/validate.js";

const COLLECTIONS = ["readingTests", "listeningTests", "fullmockTests"];
const args = process.argv.slice(2);
const dir = args.includes("--dir") ? args[args.indexOf("--dir") + 1] : null;

async function load() {
  if (dir) return Object.fromEntries(COLLECTIONS.map((c) => [c, JSON.parse(fs.readFileSync(`${dir}/${c}.json`, "utf8"))]));
  const require = createRequire(import.meta.url);
  const admin = require("firebase-admin");
  admin.initializeApp({ credential: admin.credential.cert(require("../serviceAccountKey.json")) });
  const out = {};
  for (const c of COLLECTIONS) {
    out[c] = {};
    (await admin.firestore().collection(c).get()).forEach((d) => { out[c][d.id] = d.data(); });
  }
  return out;
}

const data = await load();
let errors = 0, warnings = 0, tests = 0;
for (const c of COLLECTIONS) {
  for (const [id, test] of Object.entries(data[c])) {
    const r = checkTest(c, test);
    tests++; errors += r.errors.length; warnings += r.warnings.length;
    const lines = [...r.errors.map((m) => `  ERROR  ${m}`), ...(args.includes("--warnings") ? r.warnings.map((m) => `  check  ${m}`) : [])];
    if (lines.length) console.log(`${c}/${id}\n${lines.join("\n")}`);
  }
}
console.log(`\n${tests} tests, ${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
