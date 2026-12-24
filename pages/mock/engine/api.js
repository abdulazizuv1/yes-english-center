// Tests come from the server, and answers are marked there.
//
// The browser never holds a test's answers or its PIN: it asks the function
// `mockTest` (functions/mockTests.js) for the test, checks a PIN through it
// and hands the finished answers to it. Shared by the test pages, the result
// pages and the dashboard.
const ENDPOINT = "https://asia-south1-yes-english-center.cloudfunctions.net/mockTest";
const TIMEOUT_MS = 30000;   // the first call after a quiet spell wakes the server up

const fail = (code) => Object.assign(new Error(code), { code });

function within(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(fail("offline")), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * callTests(auth, { action, ... }) → the server's answer.
 * A refusal is an error with a `code`:
 *   "offline"     no connection, or no answer in time (worth trying again)
 *   "signed-out"  nobody is signed in, or the sign-in is no longer accepted
 *   anything else is the server's own word: "not-found", "pin", "pin-needed",
 *                 "pin-limit", "taken", "server" ...
 */
export async function callTests(auth, body, { timeout = TIMEOUT_MS } = {}) {
  const ask = async (renew) => {
    const user = auth.currentUser;
    if (!user) throw fail("signed-out");
    if (navigator.onLine === false) throw fail("offline");
    let res;
    try {
      const token = await within(user.getIdToken(renew), timeout);
      res = await within(fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      }), timeout);
    } catch (err) {
      // a closed or removed account is not a connection problem
      const refused = String(err?.code || "").startsWith("auth/") && err.code !== "auth/network-request-failed";
      throw fail(refused ? "signed-out" : "offline");
    }
    const data = await within(res.json(), timeout).catch(() => ({}));
    if (res.ok) return data;
    throw fail(res.status === 401 ? "signed-out" : data.error || "server");
  };
  try {
    return await ask(false);
  } catch (err) {
    // a stale sign-in can be refused: renew it and ask once more
    if (err.code !== "signed-out" || !auth.currentUser) throw err;
    return ask(true);
  }
}
