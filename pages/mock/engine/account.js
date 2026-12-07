// Who is signed in when a finished test is sent.
//
// A result is only accepted from the student it belongs to (firestore.rules:
// its userId must be the uid of whoever writes it). An open test can lose
// that student without noticing: signing out in another tab, or another
// student signing in on the same computer, changes the sign-in under every
// open page. The answers are still safe on this computer, so instead of a
// dead end the page says what happened and how to get them sent. Shared by
// the listening, reading and writing pages (and so the full mock).

/** null when the right student is signed in, otherwise "signed-out" or "other-account". */
export function accountProblem(auth, ownerUid) {
  const who = auth.currentUser;
  if (!who) return "signed-out";
  return who.uid === ownerUid ? null : "other-account";
}

/** What the send screen says about it. */
export function accountMessage(problem, email) {
  const as = email && email !== "Unknown" && email !== "unknown" ? ` as ${email}` : "";
  return problem === "other-account"
    ? {
        title: "Another account is signed in",
        text: `These answers belong to another student. Sign in again${as} to send them: they go out by themselves as soon as you do. Until then they are safe on this computer.`,
      }
    : {
        title: "You are signed out",
        text: `Your answers are safe on this computer. Sign in again${as} and they will be sent straight away.`,
      };
}

/** The home page's sign-in, which brings the student back to this page. */
export function signInAgainUrl() {
  return `/?login=1&next=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
}

/** Runs `fn` whenever the sign-in on this computer changes, other tabs included. */
export function onAccountChange(auth, fn) {
  return auth.onAuthStateChanged(() => fn());
}

/** Renews the page's sign-in token (a stale one can be refused). */
export async function renewSignIn(auth) {
  const who = auth.currentUser;
  if (who) await who.getIdToken(true);
}

/** Hands the student a plain-text file. */
export function saveTextFile(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
