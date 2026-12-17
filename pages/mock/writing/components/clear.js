// "Clear all" for staff, to check a test again: empties both answers and
// every highlight and note on the tasks. The clock is left alone. The page
// asks first, in its own dialog that says exactly what will go, because
// nothing cleared can be brought back. Never offered inside the full mock.
import { writingState } from "./state.js?v=3.12";
import { saveSession } from "./session.js?v=3.12";
import { countWords } from "./render.js?v=3.12";

const TOAST_MS = 2600;

function counts() {
  const s = writingState.session;
  const notes = s.marks.filter((m) => m.note != null).length;
  return [
    [countWords(s.answers[0]), "word in Part 1", "words in Part 1"],
    [countWords(s.answers[1]), "word in Part 2", "words in Part 2"],
    [s.marks.length - notes, "highlight", "highlights"],
    [notes, "note", "notes"],
  ];
}

let toastTimer = null;
function toast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; el.classList.remove("show"); }, TOAST_MS);
}

export function initClear({ onCleared }) {
  const btn = document.getElementById("clearBtn");
  const modal = document.getElementById("clearModal");
  const list = modal.querySelector("[data-clear=list]");
  const cancelBtn = modal.querySelector("[data-clear=cancel]");
  btn.hidden = false;

  const close = () => {
    modal.hidden = true;
    document.removeEventListener("keydown", onKey);
    btn.focus();
  };
  const onKey = (e) => { if (e.key === "Escape") close(); };

  btn.addEventListener("click", () => {
    list.replaceChildren(...counts().map(([n, one, many]) => {
      const li = document.createElement("li");
      const b = document.createElement("b");
      b.textContent = String(n);
      li.append(b, ` ${n === 1 ? one : many}`);
      li.classList.toggle("none", n === 0);
      return li;
    }));
    modal.hidden = false;
    cancelBtn.focus();
    document.addEventListener("keydown", onKey);
  });

  modal.addEventListener("click", (e) => {
    const act = e.target.closest("[data-clear]")?.dataset.clear;
    if (act === "confirm") {
      const s = writingState.session;
      s.answers = ["", ""];
      s.caret = [0, 0];
      s.marks = [];
      s.scroll = {};
      onCleared();
      saveSession();
      close();
      toast("Everything has been cleared.");
    } else if (act === "cancel" || e.target === modal) {
      close();
    }
  });
}
