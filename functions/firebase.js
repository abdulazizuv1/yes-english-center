// The one place that connects to Firebase. Everything else imports from here,
// so the app is always set up before the first read.
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";

initializeApp();

export { FieldValue, Timestamp };
export const db = getFirestore();
export const auth = getAuth();
/** The Realtime Database holds only the weekly AI counters. */
export const counter = (path) => getDatabase().ref(path);
