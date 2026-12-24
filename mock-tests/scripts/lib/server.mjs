// functions/mockTests.js with the in-memory database in place of Firebase.
import { execFileSync } from "node:child_process";
import { registerHooks } from "node:module";

const root = new URL("../../../", import.meta.url);
execFileSync(process.execPath, [new URL("functions/sync-mock.mjs", root).pathname.replace(/%20/g, " ")]);
const fakeUrl = new URL("./fake-firebase.mjs", import.meta.url).href;
registerHooks({
  resolve: (specifier, context, next) => (/(^|\/)firebase\.js$/.test(specifier) ? { url: fakeUrl, shortCircuit: true } : next(specifier, context)),
});
export const server = await import(new URL("functions/mockTests.js", root));
export const stats = await import(new URL("functions/studentStats.js", root));
export const { fake, Timestamp } = await import(fakeUrl);
export const { withoutKeys } = await import(new URL("functions/mock/engine/keys.js", root));
