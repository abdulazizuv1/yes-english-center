// Draws one part: the band at the top ("Part 1 · You should spend about 20
// minutes on this task. Write at least 150 words."), the task with its
// picture on the left, and that part's answer box on the right.
import { writingState } from "./state.js?v=3.12";
import { paintPart } from "./marks.js?v=3.12";

/** What the real test says about each part. */
export const PARTS = [
  { minutes: 20, minWords: 150 },
  { minutes: 40, minWords: 250 },
];

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const countWords = (text) =>
  String(text || "").trim() === "" ? 0 : String(text).trim().split(/\s+/).length;

/** The task's words as paragraphs: blank lines part them, single breaks stay. */
function promptHTML(question) {
  return String(question || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function renderPart(index, { prompt, answers }) {
  const task = writingState.tasks[index] || { question: "" };
  const { minutes, minWords } = PARTS[index];

  document.getElementById("partTitle").textContent = `Part ${index + 1}`;
  document.getElementById("partInstr").textContent =
    `You should spend about ${minutes} minutes on this task. Write at least ${minWords} words.`;

  const figure = task.imageUrl
    ? `<figure class="cd-prompt-figure no-mark"><img src="${esc(task.imageUrl)}" alt="The chart, graph or diagram for Part 1" /></figure>`
    : "";
  prompt.innerHTML = promptHTML(task.question || "The task could not be loaded.") + figure;

  answers.forEach((box, i) => { box.hidden = i !== index; });
  paintPart(index, { passage: prompt });
}
