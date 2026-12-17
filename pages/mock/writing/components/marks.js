// Highlights and notes on the task, from the shared system in
// pages/mock/engine/marks.js (character offsets painted onto the text, so
// nothing is ever replaced). This file only wires it to this page's session.
import { writingState } from "./state.js?v=3.12";
import { saveSession } from "./session.js?v=3.12";
import { paintMarks, initMarks as initSharedMarks } from "../../engine/marks.js?v=3.12";

export function paintPart(part, zones) {
  paintMarks(writingState.session.marks, zones, part);
}

export function initMarks({ zones, getPart }) {
  return initSharedMarks({
    zones,
    getPart,
    getMarks: () => writingState.session.marks,
    setMarks: (list) => { writingState.session.marks = list; },
    save: saveSession,
  });
}
