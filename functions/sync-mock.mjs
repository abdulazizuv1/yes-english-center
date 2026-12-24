// Copies the test engine out of pages/mock into functions/mock.
//
// The server numbers, reads and marks a test with the very same code as the
// test pages, but a deploy uploads this folder only. So the files are copied
// here before every deploy (firebase.json, "predeploy") and before the
// emulator starts. functions/mock is not in git: change pages/mock instead.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const from = join(here, "../pages/mock");
const to = join(here, "mock");

const START = [
  "engine/keys.js",
  "engine/grade.js",
  "reading/components/questions.js",
  "listening/components/questions.js",
  "full/shape.js",
];
const PROGRESS = ["progress.js", "coverage.js"];   // how a level is counted, from the dashboard

rmSync(to, { recursive: true, force: true });
const done = new Set();
const copy = (file) => {
  if (done.has(file)) return;
  done.add(file);
  const text = readFileSync(join(from, file), "utf8").replace(/(from\s+"[^"]+\.js)\?v=[\d.]+"/g, "$1\"");
  mkdirSync(dirname(join(to, file)), { recursive: true });
  writeFileSync(join(to, file), text);
  for (const [, next] of text.matchAll(/from\s+"(\.[^"]+)"/g)) {
    copy(relative(from, join(from, dirname(file), next)));
  }
};
START.forEach(copy);
mkdirSync(join(to, "progress"));
PROGRESS.forEach((f) => cpSync(join(here, "../pages/dashboard/src/hooks", f), join(to, "progress", f)));
console.log(`functions/mock: ${done.size + PROGRESS.length} files copied`);
