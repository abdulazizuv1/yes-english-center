// Who may call the signed-in endpoints, and checks on what they send.

import admin from "firebase-admin";
import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";

const ALLOWED_ORIGIN = /^(https:\/\/(www\.)?yescenter\.uz|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;

/** CORS: only the site's own pages may read the answers. */
export function siteOrigin(origin, done) {
  done(null, !origin || ALLOWED_ORIGIN.test(origin));
}

/**
 * The caller as a member of the centre: a valid ID token AND a profile in
 * `users`, which only an admin can create. An account made directly through
 * Firebase Auth has no profile and is refused.
 * Returns { uid, email, role } or { error, status }.
 */
export async function memberFrom(req) {
  const header = req.headers.authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) {
    return { status: 401, error: "Missing or invalid Authorization header." };
  }
  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(header.slice("Bearer ".length));
  } catch {
    return { status: 401, error: "Invalid ID token." };
  }
  try {
    const profile = await admin.firestore().collection("users").doc(decoded.uid).get();
    if (!profile.exists) return { status: 403, error: "not_a_member" };
    return { uid: decoded.uid, email: decoded.email || null, role: profile.data().role || "student" };
  } catch (err) {
    console.error("Profile read failed:", err);
    return { status: 500, error: "firestore_failed" };
  }
}

/** A string that is safe to use as a Firestore document id. */
export function isDocId(value) {
  return typeof value === "string" && /^[^/]{1,200}$/.test(value) && value !== "." && value !== "..";
}

/* ── files ── */

const BUCKET = "yes-english-center.firebasestorage.app";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** A link to a file in the centre's own Storage bucket. */
export function isSiteFile(value) {
  if (typeof value !== "string" || value.length > 1000 || /[\s)]/.test(value)) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === "https:" && url.hostname === "firebasestorage.googleapis.com" &&
    !url.port && !url.username && url.pathname.startsWith(`/v0/b/${BUCKET}/o/`);
}

/** The Task 1 chart. The link comes from the student's document, so only our own files are fetched. */
export async function fetchTaskImage(link) {
  if (!isSiteFile(link)) throw new Error("not a file of this site");
  const res = await fetch(link, { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get("content-length") || 0) > MAX_IMAGE_BYTES) throw new Error("too large");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES) throw new Error("too large");
  const mime = imageType(buf) || String(res.headers.get("content-type") || "").split(";")[0].trim();
  if (!IMAGE_TYPES.includes(mime)) throw new Error(`unsupported type ${mime}`);
  return { base64: buf.toString("base64"), mime };
}

/** The type by the file's first bytes: uploads are sometimes labelled wrongly. */
function imageType(buf) {
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  if (buf.toString("latin1", 0, 4) === "GIF8") return "image/gif";
  if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/* ── Daily Plan bot: one-time link codes (`telegramCodes`, server-only) ── */

const CODE_MS = 30 * 60 * 1000;
const codes = () => admin.firestore().collection("telegramCodes");

export async function issueLinkCode(uid) {
  const code = randomBytes(18).toString("base64url");
  await codes().doc(code).create({ uid, expireAt: admin.firestore.Timestamp.fromMillis(Date.now() + CODE_MS) });
  return code;
}

/** The uid a code was made for, or null when it is unknown, used or expired. */
export async function spendLinkCode(code) {
  const ref = codes().doc(code);
  return admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    tx.delete(ref);
    return snap.get("expireAt").toMillis() > Date.now() ? snap.get("uid") : null;
  });
}
