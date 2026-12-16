// The full mock's own page: the way into the sitting and the way back to it.
//
// It shows the three parts and where the student has got to, asks for the
// PIN when the test has one, then opens the part the student is on. The
// parts themselves run in the listening, reading and writing pages, exactly
// as those tests do (see flow.js).
import {
  STAGES, readSitting, newSitting, writeSitting, currentStage, loadFullmockTest, stageUrl,
} from "./flow.js?v=3.10";

const NAMES = { listening: "Listening", reading: "Reading", writing: "Writing" };

function showLoadError(message) {
  const el = document.getElementById("loadError");
  el.querySelector("p").textContent = message;
  el.hidden = false;
  document.body.classList.remove("loading");
}

/** Resolves true with the right PIN, false when the student goes back. */
function askPin(correctPin) {
  return new Promise((resolve) => {
    const modal = document.getElementById("pinModal");
    const input = document.getElementById("pinInput");
    const error = document.getElementById("pinError");
    modal.hidden = false;
    input.value = "";
    input.focus();
    const close = (ok) => { modal.hidden = true; resolve(ok); };
    const attempt = () => {
      if (input.value.trim() === String(correctPin)) close(true);
      else { error.hidden = false; input.value = ""; input.focus(); }
    };
    document.getElementById("pinConfirm").onclick = attempt;
    modal.querySelector("[data-pin=cancel]").onclick = () => close(false);
    input.onkeydown = (e) => { if (e.key === "Enter") attempt(); };
  });
}

/** Ticks off the finished parts and marks the one the student is on. */
function showProgress(sitting) {
  const at = sitting ? currentStage(sitting) : null;
  document.querySelectorAll("#fmParts li").forEach((li) => {
    const stage = li.dataset.stage;
    const done = !!sitting && (at === "done" || STAGES.indexOf(stage) < STAGES.indexOf(at));
    const current = !!sitting && stage === at;
    li.classList.toggle("is-done", done);
    li.classList.toggle("is-current", current);
    li.querySelector(".fm-part-state").textContent = done ? "Finished" : current ? "In progress" : "";
  });
  const note = document.getElementById("fmProgress");
  note.hidden = !sitting;
  if (sitting) note.textContent = `Your test is in progress: you are on Part ${STAGES.indexOf(at) + 1}, ${NAMES[at]}.`;
}

export async function initFullMock(deps) {
  const { auth, onAuthStateChanged } = deps;
  const user = await new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (u) => { unsub(); resolve(u); });
  });
  if (!user) {
    // not signed in: the home page opens its sign-in dialog and sends the student back here
    window.location.replace(`/?login=1&next=${encodeURIComponent(location.pathname + location.search + location.hash)}`);
    return;
  }

  const testId = new URLSearchParams(window.location.search).get("testId") || "test-1";
  let sitting = readSitting(user.uid, testId);

  // submitted already, maybe still waiting for internet: the writing page sends it
  if (sitting && currentStage(sitting) === "done") {
    window.location.replace(stageUrl("writing", testId));
    return;
  }

  let test;
  try {
    test = await loadFullmockTest(deps, testId, { preferCache: !!sitting });
  } catch {
    showLoadError("The test could not be loaded. Check the internet connection and refresh the page.");
    return;
  }
  if (!test) {
    showLoadError("This test could not be found.");
    return;
  }

  document.querySelector("[data-intro=title]").textContent = test.title || "";
  showProgress(sitting);
  document.getElementById("introModal").hidden = false;
  document.body.classList.remove("loading");

  const startBtn = document.getElementById("startBtn");
  startBtn.textContent = sitting ? "Continue the test" : "Start the full mock";
  startBtn.disabled = false;
  startBtn.focus();
  startBtn.addEventListener("click", async () => {
    if (!sitting) {
      const pin = test.accessPin ? String(test.accessPin).trim() : "";
      if (pin && !(await askPin(pin))) return;
      sitting = newSitting(user.uid, testId);
      sitting.pinOk = true;
      writeSitting(user.uid, testId, sitting);
      // the old page's progress cannot be carried into the new parts
      try {
        localStorage.removeItem(`fullmockTest_${testId}`);
        localStorage.removeItem("fullmock_task1Answer");
        localStorage.removeItem("fullmock_task2Answer");
      } catch { /* nothing to clean */ }
    }
    window.location.href = stageUrl(currentStage(sitting), testId);
  });
}

