import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { firebaseConfig } from "/config.js";
import { initFullMock } from "./launcher.js?v=3.12";

const app = initializeApp(firebaseConfig);

initFullMock({ db: getFirestore(app), auth: getAuth(app), doc, getDoc, onAuthStateChanged });

// Keeps a copy of this page on the computer so it opens with no internet
// (see /sw.js).
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
