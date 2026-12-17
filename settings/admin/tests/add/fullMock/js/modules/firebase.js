// firebase.js - Encapsulates all interactions with Firebase
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";
import { firebaseConfig } from "/config.js";
import { createTest, findNextTestSlot } from "/settings/admin/tests/shared/nextTestSlot.js";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Check if user is admin
export async function checkAdminAccess() {
  return new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribe();

      if (!user) {
        alert("🔒 Please login first to access this page");
        window.location.href = "/";
        return reject("Not logged in");
      }

      try {
        const userDocRef = doc(db, "users", user.uid);
        const userDoc = await getDoc(userDocRef);

        if (!userDoc.exists() || userDoc.data().role !== "admin") {
          alert("🚫 Access denied. Admin privileges required.");
          window.location.href = "/";
          return reject("Not admin");
        }

        resolve(user);
      } catch (error) {
        console.error("❌ Error checking user role:", error);
        alert("❌ Error verifying admin access.");
        window.location.href = "/";
        reject(error);
      }
    });
  });
}

// Get the next Full Mock Test number
export async function getNextFullMockTestNumber() {
  // Fills a hole left by a deleted test when no results reference it
  const slot = await findNextTestSlot(db, "fullmockTests", "resultFullmock");
  return slot.number;
}

// Upload file helper
export async function uploadFile(file, path) {
  try {
    const storageRef = ref(storage, path);
    const snapshot = await uploadBytes(storageRef, file);
    return await getDownloadURL(snapshot.ref);
  } catch (error) {
    console.error(`❌ Error uploading to ${path}:`, error);
    throw error;
  }
}

// Save Full Mock Test
export async function saveFullMockTest(testData, testId) {
    try {
        const number = Number(testId.replace(/\D/g, ""));
        return await createTest(db, "fullmockTests", "resultFullmock", number, (n) => {
            const id = `test-${n}`;
            return {
                ...testData,
                testId: id,
                stages: testData.stages.map((s) => (s.id === "writing"
                    ? { ...s, tasks: (s.tasks || []).map((t) => ({ ...t, testId: id })) }
                    : s)),
            };
        });
    } catch(err) {
        console.error("Failed to save full mock test details", err);
        throw err;
    }
}
