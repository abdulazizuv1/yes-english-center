// Abuse protection for the public lead forms (the landing's contact form and
// the free level test). Visitors are not signed in, so everything here keys
// on what a request carries: its address (stored only as a salted hash), the
// phone number it submits, and a signed start token for the level test.
//
// Layers, cheapest first:
//   1. origin  — browsers on other sites cannot post here (CORS + check)
//   2. shape   — JSON only, small body, honeypot field must stay empty
//   3. values  — name / phone / choices validated, everything length-capped
//   4. token   — the level test hands out a signed, single-use token when the
//                test starts; it is only accepted after MIN_TEST_MS, so a
//                script cannot fire leads without sitting through the clock
//   5. limits  — per address, per phone and site-wide sliding windows kept
//                in Firestore (`leadGuard`, a server-only collection: no
//                rule opens it, so clients can neither read nor reset it)
//
// Repeats of the same phone are answered "ok" without another Telegram
// message, so a double-click or an impatient resend never spams the chat and
// a bot learns nothing from the reply.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { db, FieldValue, Timestamp } from "./firebase.js";

const ALLOWED_ORIGINS = new Set([
  "https://yescenter.uz",
  "https://www.yescenter.uz",
]);
const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export const MIN_TEST_MS = 45 * 1000;          // nobody honest finishes 20 questions faster
export const MAX_TEST_MS = 6 * 60 * 60 * 1000; // a token is good for one sitting
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

const col = () => db.collection("leadGuard");

/** Origin check + CORS headers. Returns false (and answers) when refused. */
export function allowOrigin(req, res) {
  const origin = req.headers.origin || "";
  const ok = ALLOWED_ORIGINS.has(origin) || DEV_ORIGIN.test(origin);
  if (ok) {
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Vary", "Origin");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.set("Access-Control-Max-Age", "3600");
  }
  if (req.method === "OPTIONS") {
    res.status(ok ? 204 : 403).send("");
    return false;
  }
  if (!ok) {
    res.status(403).json({ error: "origin" });
    return false;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "method" });
    return false;
  }
  if (!String(req.headers["content-type"] || "").includes("application/json")) {
    res.status(415).json({ error: "type" });
    return false;
  }
  const size = Number(req.headers["content-length"] || 0);
  if (size > 4096) {
    res.status(413).json({ error: "size" });
    return false;
  }
  return true;
}

function secret() {
  const base = process.env.LEAD_TOKEN_SECRET || process.env.TELEGRAM_BOT_TOKEN || "";
  if (!base) throw new Error("No secret configured for lead tokens");
  return createHash("sha256").update(`yes-lead-guard:${base}`).digest();
}

/** The caller's address, hashed (raw addresses are never stored). */
export function clientKey(req) {
  // Google's front end appends the real client address after anything the
  // client sent itself (which is not trusted), and a load balancer may add
  // its own after that: so the address is the last public one
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ip = [...fwd].reverse().find((a) => !isInternal(a)) ||
    req.ip || req.socket?.remoteAddress || "unknown";
  return createHmac("sha256", secret()).update(`ip:${ip}`).digest("hex").slice(0, 32);
}

/** Private, loopback, link-local and Google load-balancer addresses. */
function isInternal(addr) {
  const a = addr.replace(/^::ffff:/, "");
  if (/^(10\.|127\.|192\.168\.|169\.254\.|35\.191\.|130\.211\.[0-3]\.)/.test(a)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(a)) return true;
  if (/^(::1$|f[cd][0-9a-f]{2}:|fe80:)/i.test(a)) return true;
  return false;
}

function phoneKey(phone) {
  return createHmac("sha256", secret()).update(`phone:${phone}`).digest("hex").slice(0, 32);
}

const b64 = (buf) => Buffer.from(buf).toString("base64url");

/** A signed start token: { iat, nonce } + HMAC. */
export function issueToken() {
  const body = b64(JSON.stringify({ iat: Date.now(), n: randomBytes(12).toString("base64url") }));
  const sig = b64(createHmac("sha256", secret()).update(body).digest());
  return `${body}.${sig}`;
}

/**
 * Checks a start token. Returns { ok, reason, nonce }.
 * reason: "token" (missing/forged), "early" (too fast), "expired".
 */
export function readToken(token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig || body.length > 200) return { ok: false, reason: "token" };
  const expected = createHmac("sha256", secret()).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "token" };
  let data;
  try { data = JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return { ok: false, reason: "token" }; }
  const age = Date.now() - Number(data.iat);
  if (!Number.isFinite(age) || age < 0) return { ok: false, reason: "token" };
  if (age < MIN_TEST_MS) return { ok: false, reason: "early", wait: MIN_TEST_MS - age };
  if (age > MAX_TEST_MS) return { ok: false, reason: "expired" };
  return { ok: true, nonce: String(data.n || ""), age };
}

/** Marks a token's nonce as used. False when it was used before. */
export async function spendNonce(nonce) {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(nonce)) return false;
  try {
    await col().doc(`n_${nonce}`).create({
      at: FieldValue.serverTimestamp(),
      expireAt: Timestamp.fromMillis(Date.now() + MAX_TEST_MS + HOUR),
    });
    return true;
  } catch (err) {
    if (err?.code === 6 || /already exists/i.test(String(err?.message))) return false;
    throw err;
  }
}

/** Gives a nonce back (the lead could not be sent, so the sitting may retry). */
export async function releaseNonce(nonce) {
  if (/^[A-Za-z0-9_-]{8,40}$/.test(nonce)) await col().doc(`n_${nonce}`).delete().catch(() => {});
}

/**
 * Sliding-window counter. Records a hit for `key` and says whether it fits
 * every window in `limits` ([{ ms, max }]). A refused hit is not recorded,
 * so the window frees up on time instead of being held shut by retries.
 */
export async function hit(key, limits, { record = true } = {}) {
  const ref = col().doc(key);
  const longest = Math.max(...limits.map((l) => l.ms));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const times = (snap.exists ? snap.get("t") || [] : []).filter((t) => now - t < longest);
    const fits = limits.every(({ ms, max }) => times.filter((t) => now - t < ms).length < max);
    if (fits && record) {
      times.push(now);
      tx.set(ref, {
        t: times.slice(-50),
        expireAt: Timestamp.fromMillis(now + longest),
      });
    }
    return fits;
  });
}

/** Ready-made windows. */
export const LIMITS = {
  // any request from one address, accepted or not: stops hammering
  attemptsPerIp: [{ ms: 10 * 60 * 1000, max: 12 }, { ms: HOUR, max: 30 }],
  // start tokens from one address
  tokensPerIp: [{ ms: HOUR, max: 20 }, { ms: DAY, max: 60 }],
  // leads that reach Telegram from one address. One address is often many
  // people: a shared Wi-Fi, or everyone behind one mobile operator
  leadsPerIp: [{ ms: 2 * 60 * 1000, max: 1 }, { ms: DAY, max: 15 }],
  // one lead per phone number per 12 hours
  leadsPerPhone: [{ ms: 12 * HOUR, max: 1 }],
  // signed-in students: Telegram notices about finished tests and feedback
  noticesPerStudent: [{ ms: HOUR, max: 20 }, { ms: DAY, max: 40 }],
  // signed-in students: links that connect the Daily Plan bot
  linkCodesPerStudent: [{ ms: HOUR, max: 15 }],
  // signed-in students: wrong PINs for a mock test
  wrongPins: [{ ms: 10 * 60 * 1000, max: 10 }, { ms: DAY, max: 40 }],
  // the whole site: a flood never buries the chat
  leadsSiteWide: [{ ms: HOUR, max: 40 }, { ms: DAY, max: 300 }],
};

export const ipDoc = (kind, req) => `${kind}_${clientKey(req)}`;
export const phoneDoc = (phone) => `p_${phoneKey(phone)}`;

/* ── values ── */

/** "Ali Valiev" → ok; digits, links, markup or 1 letter → null. */
export function cleanName(value) {
  const name = String(value ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 60) return null;
  if (!/^[\p{L}][\p{L}\p{M}' .’‘ʼ`-]*$/u.test(name)) return null;
  return name;
}

/**
 * Phone → "+998901234567" style. Uzbek numbers must be 998 + 9 digits;
 * other countries 10–15 digits.
 */
export function cleanPhone(value) {
  const raw = String(value ?? "");
  if (raw.length > 30 || /[^\d+\s()-]/.test(raw)) return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 9) digits = `998${digits}`;      // typed without the code
  if (digits.startsWith("998")) return digits.length === 12 ? `+${digits}` : null;
  return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
}

export function pick(value, allowed) {
  return allowed.includes(value) ? value : null;
}

/** Honeypot: a field people never see. Anything in it means a script. */
export function isBot(body) {
  return !!String(body?.website ?? "").trim();
}
