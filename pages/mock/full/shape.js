// The full mock's document, part by part: what the listening, reading and
// writing pages (and the server that marks them) read out of it. Pure
// functions, no browser and no Firebase.
const stageOf = (test, id) => (test?.stages || []).find((s) => s.id === id) || {};
const copy = (v) => JSON.parse(JSON.stringify(v ?? null));

/**
 * The listening part as the listening page reads a test. A recording
 * uploaded as one file sits on the stage; the page wants it on each part
 * (one file shared by every part is played once, see buildTracks).
 */
export function listeningData(test) {
  const stage = stageOf(test, "listening");
  let sections = copy(stage.sections) || [];
  if (stage.audioUrl && (stage.audioMode === "single" || !sections.some((s) => s.audioUrl))) {
    sections = sections.map((s) => ({ ...s, audioUrl: stage.audioUrl }));
  }
  return { title: test?.title || "", sections };
}

export function readingData(test) {
  return { title: test?.title || "", passages: copy(stageOf(test, "reading").passages) || [] };
}

/** Both shapes the add tool has saved writing in. */
export function writingData(test) {
  const tasks = stageOf(test, "writing").tasks || [];
  let task1 = tasks[0]?.task1;
  let task2 = tasks[0]?.task2;
  if (!task1 && tasks.length >= 2 && tasks[0]?.instructions) {
    task1 = { question: `${tasks[0].instructions}\n\n${tasks[0].prompt || ""}`.trim(), imageUrl: tasks[0].imageUrl };
    task2 = { question: `${tasks[1].instructions}\n\n${tasks[1].topic || ""}\n\n${tasks[1].prompt || ""}`.replace(/\n{3,}/g, "\n\n").trim() };
  }
  return {
    title: test?.title || "",
    task1: { question: task1?.question || "", imageUrl: task1?.imageUrl || null },
    task2: { question: task2?.question || "" },
  };
}

export const countWords = (text) => (String(text || "").trim() === "" ? 0 : String(text).trim().split(/\s+/).length);
