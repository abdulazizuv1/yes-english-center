// The part bar: Part 1 and Part 2, each with the words written so far. The
// part on screen is marked; clicking the other one goes to it.
import { writingState } from "./state.js?v=3.12";
import { countWords } from "./render.js?v=3.12";

let host = null;

export function buildFooter({ onPart }) {
  host = document.getElementById("cdParts");
  host.innerHTML = "";
  writingState.tasks.forEach((_, index) => {
    const block = document.createElement("section");
    block.className = "cd-part";
    block.dataset.part = String(index);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cd-part-btn";
    btn.innerHTML =
      `<span class="cd-part-name">Part ${index + 1}</span>` +
      `<span class="cd-part-count" aria-live="polite"></span>`;
    btn.addEventListener("click", () => onPart(index));
    block.appendChild(btn);
    host.appendChild(block);
  });
}

export function updateFooter() {
  if (!host) return;
  const s = writingState.session;
  host.querySelectorAll(".cd-part").forEach((block) => {
    const index = Number(block.dataset.part);
    block.classList.toggle("is-active", index === s.part);
    const n = countWords(s.answers[index]);
    const label = `${n} ${n === 1 ? "word" : "words"}`;
    const count = block.querySelector(".cd-part-count");
    if (count.textContent !== label) count.textContent = label;
  });
}
