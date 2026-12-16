/*
 * What the student sees while the AI examiner reads their writing (about 40
 * seconds, sometimes over a minute). The server answers once, at the end, so
 * the steps are paced by time: they show what is being done, the bar slows
 * down as it goes and never claims to be full before the answer is here.
 */

const STEPS = [
  { at: 0, text: "Reading your answers and the Task 1 chart" },
  { at: 9, text: "Marking Task 1 against the band descriptors" },
  { at: 20, text: "Marking your Task 2 essay" },
  { at: 33, text: "Writing your corrections and advice" },
];

const USUAL_SECONDS = 45;
const LONG_SECONDS = 75;

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Draws the panel into `el` and starts it; returns { finish, stop }. */
export function startAiWait(el) {
  el.innerHTML = `
    <div class="ai-wait-top">
      <span class="ai-wait-title">Your writing is being marked</span>
      <span class="ai-wait-clock" aria-hidden="true">0:00</span>
    </div>
    <div class="ai-wait-bar" aria-hidden="true"><span></span></div>
    <ol class="ai-wait-steps">
      ${STEPS.map((s) => `<li><i aria-hidden="true"></i><span>${s.text}</span></li>`).join("")}
    </ol>
    <p class="ai-wait-note">This usually takes about a minute. Please keep this page open.</p>
    <p class="ai-wait-live" role="status"></p>`;
  el.hidden = false;

  const bar = el.querySelector(".ai-wait-bar span");
  const time = el.querySelector(".ai-wait-clock");
  const note = el.querySelector(".ai-wait-note");
  const live = el.querySelector(".ai-wait-live");
  const items = [...el.querySelectorAll(".ai-wait-steps li")];
  const startedAt = Date.now();
  let current = -1;

  function show(step) {
    if (step === current) return;
    current = step;
    items.forEach((li, i) => {
      li.classList.toggle("is-done", i < step);
      li.classList.toggle("is-now", i === step);
    });
    live.textContent = STEPS[step]?.text ?? "Your feedback is ready";
  }

  function tick() {
    const s = Math.floor((Date.now() - startedAt) / 1000);
    time.textContent = clock(s);
    bar.style.width = `${Math.round(95 * (1 - Math.exp((-1.6 * s) / USUAL_SECONDS)))}%`;
    show(STEPS.filter((step) => s >= step.at).length - 1);
    if (s >= LONG_SECONDS) note.textContent = "Still working: longer essays take a little more time. Please keep this page open.";
  }

  tick();
  const timer = setInterval(tick, 1000);

  return {
    /** The answer is here: every step ticked, the bar full. */
    finish() {
      clearInterval(timer);
      show(STEPS.length);
      bar.style.width = "100%";
      note.textContent = "Done! Opening your feedback…";
    },
    /** It failed: the panel goes away. */
    stop() {
      clearInterval(timer);
      el.hidden = true;
      el.innerHTML = "";
    },
  };
}
