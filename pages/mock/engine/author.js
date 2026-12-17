// ═══════════════════════════════════════════════════════════════════════
// Question engine — AUTHOR side: one set of editor forms + collectors for
// every question kind, shared by the add AND edit tools of the listening
// test, the reading test and the full mock.
//
//   editorHTML(target, kind, uid, prefill)  form markup; prefill = legacy
//                                           item → the same forms serve
//                                           the edit tools
//   collectEditor(rootEl, target)           form → legacy-compatible JSON
//                                           (throws readable validation
//                                           errors; no numbering — the
//                                           tools assign qN on save)
//   detectKind(item, target)                legacy item → editor kind
//   authorKinds(target)                     menu list incl. NEW types:
//                                           drag-slots, drag-inline,
//                                           map-labelling
//
// Saved shapes stay 100% legacy-compatible: the test engine's
// normalize.js already reads everything emitted here.
// ═══════════════════════════════════════════════════════════════════════

import { mapAnswerMode } from "./normalize.js?v=3.12";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/* ─────────────────────────── kind registry ─────────────────────────── */

const KINDS = {
  // content blocks (listening flow)
  "text":               { label: "Text line",            targets: ["listening"] },
  "subheading":         { label: "Subheading",           targets: ["listening"] },
  "text-question":      { label: "Text block",           targets: ["reading"] },
  // gradeable
  "gap-fill":           { label: "Gap fill",             targets: ["listening", "reading"] },
  "multiple-choice":    { label: "Multiple choice",      targets: ["listening", "reading"] },
  "true-false-notgiven":{ label: "True / False / NG",    targets: ["listening", "reading"] },
  "yes-no-notgiven":    { label: "Yes / No / NG",        targets: ["reading"] },
  "paragraph-matching": { label: "Paragraph matching",   targets: ["reading"] },
  "match-person":       { label: "Match person",         targets: ["reading"] },
  "match-purpose":      { label: "Match purpose",        targets: ["reading"] },
  "question-group":     { label: "Group (multi-select / matching)", targets: ["listening", "reading"] },
  "table":              { label: "Table completion",     targets: ["listening", "reading"] },
  // NEW types
  "drag-slots":         { label: "Drag & drop: match (headings / features / endings)", targets: ["listening", "reading"], isNew: true },
  "drag-inline":        { label: "Drag & drop: word bank in text (summary)",           targets: ["listening", "reading"], isNew: true },
  "map-labelling":      { label: "Map / plan labelling",                               targets: ["listening", "reading"], isNew: true },
};

export function authorKinds(target) {
  return Object.entries(KINDS)
    .filter(([, def]) => def.targets.includes(target))
    .map(([kind, def]) => ({ kind, label: def.label, isNew: !!def.isNew }));
}

// legacy item (as stored in Firestore) → editor kind
export function detectKind(item, target) {
  if (!item || typeof item !== "object") return null;
  if (target === "listening") {
    if (item.type === "text" || item.type === "title") return "text";
    if (item.type === "subheading") return "subheading";
    if (item.type === "question") {
      if (item.format === "multiple-choice") return "multiple-choice";
      if (item.format === "true-false-notgiven") return "true-false-notgiven";
      return "gap-fill";
    }
    if (item.type === "question-group" || item.type === "matching") return "question-group";
    if (item.type === "table") return "table";
  } else {
    if (item.type === "text-question") return "text-question";
    if (item.type === "gap-fill") return "gap-fill";
    if (item.type === "question-group" || item.type === "multi-select") return "question-group";
    if (KINDS[item.type]) return item.type;
  }
  if (item.type === "drag_drop") return item.inlineText ? "drag-inline" : "drag-slots";
  if (item.type === "map-labelling") return "map-labelling";
  return null;
}


// Admins sometimes type option letters in Cyrillic ("С" for "C") — those
// answers can never match a student's Latin input. Normalise homoglyphs.
const HOMOGLYPHS = { "А": "A", "В": "B", "С": "C", "Е": "E", "Н": "H", "К": "K", "М": "M", "О": "O", "Р": "P", "Т": "T", "Х": "X" };
export function latinizeLetter(letter) {
  return String(letter || "")
    .split("")
    .map((ch) => HOMOGLYPHS[ch] || ch)
    .join("");
}

/* ─────────────────────────── form helpers ─────────────────────────── */

const giField = (value) =>
  `<textarea placeholder="Group instruction (optional — instruction band shown above)" class="au-gi form-input" rows="2">${esc(value || "")}</textarea>`;

function optionRows(list, { labelPh = "A", textPh = "Option text" } = {}) {
  const rows = list.length ? list : [{ label: "A", text: "" }, { label: "B", text: "" }];
  return rows
    .map(
      (o) => `<div class="au-opt-row">
        <input type="text" class="au-opt-label form-input" value="${esc(o.label)}" placeholder="${labelPh}">
        <input type="text" class="au-opt-text form-input" value="${esc(o.text)}" placeholder="${textPh}">
        <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
      </div>`
    )
    .join("");
}

// options prefill: object {A: "..."} or array [{label,text}]
function optsList(options) {
  if (!options) return [];
  if (Array.isArray(options)) return options.map((o) => ({ label: o.label ?? "", text: o.text ?? "" }));
  return Object.keys(options).sort().map((label) => ({ label, text: options[label] }));
}

// Map labelling has two answer modes, picked with two buttons; the lit
// one decides which half of the form is live.
const MAP_GAP_PH = "Correct answer — variants via comma: canteen, cafeteria";

export function applyMapMode(item, mode) {
  const gap = mode === "gap";
  item.querySelector(".au-map-mode").value = gap ? "gap" : "labels";
  item.querySelectorAll(".au-mode-btn").forEach((b) =>
    b.classList.toggle("on", (b.dataset.mode === "gap") === gap)
  );
  item.querySelector(".au-map-letters").style.display = gap ? "none" : "";
  item.querySelector(".au-map-typed").style.display = gap ? "" : "none";
  item.querySelectorAll(".au-sub-answer").forEach((a) => {
    a.placeholder = gap ? MAP_GAP_PH : "Letter";
  });
}

// The map image is uploaded, not pasted: the button holds the picked
// file, the hidden input holds the Storage URL the collector reads.
function imageField(url) {
  return `<div class="au-upload">
    <input type="hidden" class="au-image-url" value="${esc(url)}">
    <input type="file" class="au-image-file" accept="image/*" hidden>
    <button type="button" class="au-upload-btn">${url ? "Replace image" : "Upload image"}</button>
    <span class="au-upload-status"></span>
    <div class="au-image-preview">${url ? imagePreview(url) : ""}</div>
  </div>`;
}

const imagePreview = (url) =>
  `<img src="${esc(url)}" alt="Map"><button type="button" class="au-remove au-image-clear">Remove</button>`;

const addRowBtn = (cls, label) =>
  `<button type="button" class="au-add-row nav-btn secondary" data-add="${cls}">+ ${label}</button>`;

function header(kind, badge) {
  return `<div class="au-head"><span class="au-badge">${badge || KINDS[kind].label}</span><button type="button" class="au-remove au-remove-item" onclick="this.closest('.au-item').remove()">Remove</button></div>`;
}

const wrap = (kind, uid, inner) =>
  `<div class="au-item question-item" data-au-kind="${kind}" data-au-uid="${uid}">${inner}</div>`;

/* ─────────────────────────── editor forms ─────────────────────────── */

export function editorHTML(target, kind, uid, prefill = null) {
  const p = prefill || {};
  const gi = p.groupInstruction || "";

  switch (kind) {
    case "text":
    case "subheading":
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <textarea class="au-value form-input" rows="2" placeholder="${kind === "text" ? "Text line" : "Subheading text"}">${esc(p.value ?? p.text ?? p.title ?? "")}</textarea>`);

    case "text-question":
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <input type="text" class="au-title form-input" placeholder="Title (optional)" value="${esc(p.title || "")}">
        <input type="text" class="au-subheading form-input" placeholder="Subheading (optional)" value="${esc(p.subheading || "")}">
        <input type="text" class="au-text form-input" placeholder="Plain text (optional)" value="${esc(p.text || "")}">`);

    case "gap-fill": {
      const answer = target === "listening" ? p.correctAnswer : Array.isArray(p.answer) ? p.answer.join(", ") : p.answer;
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <textarea class="au-text form-input" rows="2" placeholder="Question text (use _____ for the gap)">${esc(p.text ?? p.question ?? "")}</textarea>
        <input type="text" class="au-postfix form-input" placeholder="Postfix (optional)" value="${esc(p.postfix || "")}">
        <input type="text" class="au-answer form-input" placeholder="Correct answer — several variants via comma: holiday, holidays" value="${esc(answer || "")}">
        <input type="number" class="au-word-limit form-input" placeholder="Word limit (optional)" min="1" max="10" value="${esc(p.wordLimit || "")}">`);
    }

    case "multiple-choice": {
      const opts = optsList(p.options);
      const answer = (p.correctAnswer ?? p.answer ?? "").toString();
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <input type="text" class="au-text form-input" placeholder="Question text" value="${esc(p.text ?? p.question ?? "")}">
        <div class="au-options">${optionRows(opts)}</div>
        ${addRowBtn("option", "Add option")}
        <input type="text" class="au-answer form-input" placeholder="Correct letter (A, B, C...)" value="${esc(answer)}">`);
    }

    case "true-false-notgiven":
    case "yes-no-notgiven": {
      const values = kind === "true-false-notgiven" ? ["TRUE", "FALSE", "NOT GIVEN"] : ["YES", "NO", "NOT GIVEN"];
      const answer = (p.correctAnswer ?? p.answer ?? "").toString().toUpperCase();
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <input type="text" class="au-text form-input" placeholder="Statement" value="${esc(p.text ?? p.question ?? "")}">
        <select class="au-answer settings-select form-input"><option value="">Select answer</option>${values
          .map((v) => `<option value="${v}" ${answer === v ? "selected" : ""}>${v}</option>`)
          .join("")}</select>`);
    }

    case "paragraph-matching":
    case "match-person":
    case "match-purpose": {
      const opts = optsList(p.options);
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <input type="text" class="au-text form-input" placeholder="Question text" value="${esc(p.question ?? p.text ?? "")}">
        <div class="au-options">${optionRows(opts, { textPh: "Option text (paragraph / person / purpose)" })}</div>
        ${addRowBtn("option", "Add option")}
        <input type="text" class="au-answer form-input" placeholder="Correct letter" value="${esc(p.answer ?? p.correctAnswer ?? "")}">`);
    }

    case "question-group": {
      const isMatching = p.groupType === "matching" || p.type === "matching";
      const opts = optsList(p.options);
      const line = p.instructions || (p.type === "matching" ? p.title : "") || "";
      const subs = (p.questions || []).map((q) => ({
        text: q.text || q.question || "",
        answer: q.correctAnswer ?? q.correct ?? q.answer ?? "",
      }));
      const letters = (p.questions || [])
        .map((q) => q.correctAnswer ?? q.answer)
        .filter(Boolean)
        .join(",") || (Array.isArray(p.correctAnswers) ? p.correctAnswers.join(",") : "");
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <select class="au-group-type settings-select form-input" onchange="this.closest('.au-item').dataset.groupType=this.value; this.closest('.au-item').querySelector('.au-ms-only').style.display=this.value==='multi-select'?'':'none'; this.closest('.au-item').querySelector('.au-match-only').style.display=this.value==='matching'?'':'none';">
          <option value="multi-select" ${!isMatching ? "selected" : ""}>Multi select (choose TWO/THREE)</option>
          <option value="matching" ${isMatching ? "selected" : ""}>Matching</option>
        </select>
        <input type="text" class="au-stem form-input" placeholder="Group question / stem" value="${esc(p.text || "")}">
        ${line ? `<input type="text" class="au-instructions form-input" placeholder="Line under the question (optional)" value="${esc(line)}">` : ""}
        <div class="au-options">${optionRows(opts)}</div>
        ${addRowBtn("option", "Add option")}
        <div class="au-ms-only" style="${isMatching ? "display:none" : ""}">
          <input type="text" class="au-ms-answers form-input" placeholder="Correct letters, comma-separated (e.g. A,C)" value="${esc(isMatching ? "" : letters)}">
        </div>
        <div class="au-match-only" style="${isMatching ? "" : "display:none"}">
          <div class="au-subs">${(subs.length ? subs : [{ text: "", answer: "" }])
            .map(
              (s) => `<div class="au-sub-row">
                <input type="text" class="au-sub-text form-input" placeholder="Question / statement" value="${esc(s.text)}">
                <input type="text" class="au-sub-answer form-input" placeholder="Answer (A, B...)" value="${esc(s.answer)}">
                <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
              </div>`
            )
            .join("")}</div>
          ${addRowBtn("sub", "Add question")}
        </div>`);
    }

    case "table": {
      const columns = p.columns && p.columns.length ? p.columns : ["Field", "Information"];
      const colKey = (c) => c.toLowerCase().replace(/\s+/g, "");
      // Saved tables carry GLOBAL question numbers (___q37___); the editor
      // always works with per-table local numbers (q1..qN) — the save pass
      // renumbers back to the global sequence. Localize markers + answers.
      const globalToLocal = {};
      let localN = 0;
      const rows = (p.rows && p.rows.length ? p.rows : [{}]).map((row) => {
        const out = {};
        Object.entries(row).forEach(([k, v]) => {
          out[k] =
            typeof v === "string"
              ? v.replace(/___(?:reading_)?q(\d+)___/g, (_, g) => {
                  if (!globalToLocal[g]) globalToLocal[g] = ++localN;
                  return `___q${globalToLocal[g]}___`;
                })
              : v;
        });
        return out;
      });
      const answers = Object.entries(p.answer || {})
        .map(([k, v]) => {
          const g = String(k).replace(/\D/g, "");
          const local = globalToLocal[g] || g;
          return `q${local}=${v}`;
        })
        .join(", ");
      const bodyRows = rows
        .map((row) => {
          const cells = columns
            .map((c) => {
              // reading tables put the first column in row.column
              const raw =
                row[colKey(c)] ?? (c === columns[0] ? row.column : row[c.toLowerCase()]) ?? "";
              return `<td><textarea class="au-cell form-input" rows="2" placeholder="Cell text (use ___q1___ or 1____ for a gap)">${esc(String(raw).replace(/<br\s*\/?>/g, "\n"))}</textarea></td>`;
            })
            .join("");
          return `<tr class="au-table-row">${cells}<td><button type="button" class="au-remove" onclick="this.closest('tr').remove()">×</button></td></tr>`;
        })
        .join("");
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <input type="text" class="au-title form-input" placeholder="Table title (optional)" value="${esc(p.title || "")}">
        <div class="au-table-wrap"><table class="au-table">
          <thead><tr class="au-table-head">${columns
            .map((c) => `<th><input type="text" class="au-col form-input" value="${esc(c)}" placeholder="Column"></th>`)
            .join("")}<th></th></tr></thead>
          <tbody class="au-table-body">${bodyRows}</tbody>
        </table></div>
        <div class="au-btn-row">${addRowBtn("table-col", "Add column")}${addRowBtn("table-row", "Add row")}</div>
        <label class="au-label">Answers (q1=answer1, q2=answer2; variants via comma: q3=holiday, holidays)</label>
        <textarea class="au-table-answers form-input" rows="3" placeholder="q1=theatre, q2=4.30...">${esc(answers)}</textarea>`);
    }

    case "drag-slots": {
      const items = (p.items || []).map((i) => ({ id: i.id, text: i.text }));
      const slots = (p.slots || []).map((s) => ({ label: s.label || "", correctId: s.correctId || "" }));
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <input type="text" class="au-title form-input" placeholder="Title (optional)" value="${esc(p.title || "")}">
        <input type="text" class="au-text form-input" placeholder="Task text (e.g. Match each heading to a paragraph)" value="${esc(p.question || "")}">
        <label class="au-label">Draggable cards (the bank)</label>
        <div class="au-dd-items">${(items.length ? items : [{ id: "A", text: "" }, { id: "B", text: "" }])
          .map(
            (i) => `<div class="au-opt-row">
              <input type="text" class="au-dd-id form-input" value="${esc(i.id)}" placeholder="A">
              <input type="text" class="au-dd-text form-input" value="${esc(i.text)}" placeholder="Card text (heading / feature / ending)">
              <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
            </div>`
          )
          .join("")}</div>
        ${addRowBtn("dd-item", "Add card")}
        <label class="au-label">Slots (each slot = one question number)</label>
        <div class="au-dd-slots">${(slots.length ? slots : [{ label: "", correctId: "" }])
          .map(
            (s) => `<div class="au-sub-row">
              <input type="text" class="au-slot-label form-input" value="${esc(s.label)}" placeholder="Slot label (question / paragraph / sentence start)">
              <input type="text" class="au-slot-correct form-input" value="${esc(s.correctId)}" placeholder="Correct card (A, B...)">
              <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
            </div>`
          )
          .join("")}</div>
        ${addRowBtn("dd-slot", "Add slot")}`);
    }

    case "drag-inline": {
      const items = (p.items || []).map((i) => ({ id: i.id, text: i.text }));
      const correct = (p.slots || []).map((s) => s.correctId).join(",");
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <input type="text" class="au-title form-input" placeholder="Title (optional)" value="${esc(p.title || "")}">
        <label class="au-label">Text with numbered gaps {0}, {1}, {2}...</label>
        <textarea class="au-inline-text form-input" rows="5" placeholder="MLB still wanted umpires to shout decisions as in their {0}. The job required a {1}...">${esc(p.inlineText || "")}</textarea>
        <label class="au-label">Word bank (extra distractor cards are fine)</label>
        <div class="au-dd-items">${(items.length ? items : [{ id: "A", text: "" }, { id: "B", text: "" }])
          .map(
            (i) => `<div class="au-opt-row">
              <input type="text" class="au-dd-id form-input" value="${esc(i.id)}" placeholder="A">
              <input type="text" class="au-dd-text form-input" value="${esc(i.text)}" placeholder="Word / phrase">
              <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
            </div>`
          )
          .join("")}</div>
        ${addRowBtn("dd-item", "Add card")}
        <input type="text" class="au-inline-correct form-input" placeholder="Correct card for each gap in order, comma-separated (e.g. C,A,D)" value="${esc(correct)}">`);
    }

    case "map-labelling": {
      const opts = optsList(p.options);
      const rows = (p.questions || []).map((r) => ({ text: r.text || r.label || "", answer: r.correctAnswer ?? r.answer ?? "" }));
      const isGap = mapAnswerMode(p) === "gap";
      return wrap(kind, uid, `${header(kind)}${giField(gi)}
        <label class="au-label">How are the labels answered?</label>
        <div class="au-mode-switch">
          <button type="button" class="au-mode-btn ${isGap ? "" : "on"}" data-mode="labels">Letters on the map</button>
          <button type="button" class="au-mode-btn ${isGap ? "on" : ""}" data-mode="gap">Typed answers</button>
        </div>
        <input type="hidden" class="au-map-mode" value="${isGap ? "gap" : "labels"}">
        <input type="text" class="au-title form-input" placeholder="Title (e.g. Plan of the sports centre)" value="${esc(p.title || "")}">
        <label class="au-label">Map image</label>
        ${imageField(p.imageUrl || "")}
        <div class="au-map-letters" style="${isGap ? "display:none" : ""}">
          <label class="au-label">Locations on the map (letters)</label>
          <div class="au-options">${optionRows(opts, { textPh: "Location name (optional)" })}</div>
          ${addRowBtn("option", "Add letter")}
        </div>
        <div class="au-map-typed" style="${isGap ? "" : "display:none"}">
          <label class="au-label">Word limit for typed answers</label>
          <input type="number" class="au-map-word-limit form-input" placeholder="Word limit (optional)" min="1" max="10" value="${esc(p.wordLimit || "")}">
        </div>
        <label class="au-label">Labels to identify (each = one question number)</label>
        <div class="au-subs">${(rows.length ? rows : [{ text: "", answer: "" }])
          .map(
            (r) => `<div class="au-sub-row">
              <input type="text" class="au-sub-text form-input" placeholder="Label (e.g. Main entrance)" value="${esc(r.text)}">
              <input type="text" class="au-sub-answer form-input" placeholder="${isGap ? MAP_GAP_PH : "Letter"}" value="${esc(r.answer)}">
              <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
            </div>`
          )
          .join("")}</div>
        ${addRowBtn("sub", "Add label")}`);
    }

    default:
      return "";
  }
}

// A saved item none of the forms understands. It stays visible and stops the
// save (collectEditor fails on it): skipping it would delete the question.
export function unknownHTML(item) {
  return `<div class="au-item" data-au-kind="unknown">
    <p style="color:#b91c1c"><strong>This question cannot be edited here</strong> (type "${esc(item?.type)}"). Saving would delete it.</p>
    <button type="button" class="au-remove" onclick="this.closest('.au-item').remove()">Delete the question</button>
  </div>`;
}

/* ─────────────────────────── collectors ─────────────────────────── */

const val = (el, sel) => el.querySelector(sel)?.value?.trim() ?? "";

// "(D", "E)", "iv.", a Russian "С" → the letter that was meant
const letterOf = (value) =>
  latinizeLetter(String(value || "").replace(/[^\p{L}\p{N}]+/gu, "").toUpperCase());

// "(D, E)", "D/E", "D E" → ["D", "E"]
const lettersOf = (value) =>
  String(value || "").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((a) => latinizeLetter(a.toUpperCase()));

// What was typed into the small letter box → { label, text }. People also put
// "Paragraph A" or the whole option ("A Giulio Tononi") there.
export function tidyOption(rawLabel, rawText) {
  const label = String(rawLabel || "").trim();
  const text = String(rawText || "").trim();
  const roman = /^[ivx]{1,5}$/;
  const bare = label.replace(/^[\s(.]+|[\s).:]+$/g, "");
  if (/^\p{L}$/u.test(bare)) return { label: latinizeLetter(bare.toUpperCase()), text };
  if (roman.test(bare)) return { label: bare, text };
  const named = bare.match(/^(?:paragraph|section|option)\s+(\p{L})$/iu);
  if (named) return { label: latinizeLetter(named[1].toUpperCase()), text: text || bare };
  const whole = text ? null : bare.match(/^([A-Z])(?:\s+|[.):]\s*)(\S.*)$/);
  return whole ? { label: whole[1], text: whole[2] } : { label: bare, text };
}

// "II" → the option's own spelling of it ("ii"), or undefined
const labelIn = (options, letter) =>
  (Array.isArray(options) ? options.map((o) => o.label) : Object.keys(options)).find((l) => l.toUpperCase() === letter);

function collectOptionRows(el, asObject, fail) {
  const list = [];
  el.querySelectorAll(".au-options .au-opt-row").forEach((row) => {
    const { label, text } = tidyOption(row.querySelector(".au-opt-label")?.value, row.querySelector(".au-opt-text")?.value);
    if (!label && !text) return;
    if (!label) fail(`the option "${text}" has no letter.`);
    if (list.some((o) => o.label === label)) fail(`the option ${label} is there twice.`);
    list.push({ label, text });
  });
  // i, ii, iii, iv, v: a lone "i" or "v" belongs to the numerals, not to the letters
  if (list.some((o) => /^[ivx]{2,}$/.test(o.label))) {
    list.forEach((o) => { if (/^[IVX]$/.test(o.label)) o.label = o.label.toLowerCase(); });
  }
  if (!asObject) return list;
  return Object.fromEntries(list.map((o) => [o.label, o.text]));
}

// element (rendered by editorHTML) → legacy-compatible JSON item.
// `fail` prefixes errors with the tool's own position label.
export function collectEditor(el, target, positionLabel = "") {
  const kind = el.dataset.auKind;
  const fail = (msg) => {
    throw new Error(`${positionLabel ? positionLabel + ": " : ""}${KINDS[kind]?.label || kind}: ${msg}`);
  };
  const gi = val(el, ".au-gi") || null;
  const need = (v, what) => {
    if (!v) fail(`${what} is required.`);
    return v;
  };

  switch (kind) {
    case "text":
    case "subheading": {
      // Empty content blocks exist in older tests — skip them silently
      const value = val(el, ".au-value");
      if (!value && !gi) return null;
      return { type: kind, groupInstruction: gi, value };
    }

    case "text-question": {
      const item = {
        type: "text-question", groupInstruction: gi,
        title: val(el, ".au-title"), subheading: val(el, ".au-subheading"), text: val(el, ".au-text"),
      };
      // Empty text blocks exist in older tests — skip them silently
      if (!item.title && !item.subheading && !item.text && !gi) return null;
      return item;
    }

    case "gap-fill": {
      // Text may be empty ("31 ____" style rows exist in older tests);
      // the answer is what makes the question gradeable.
      const text = val(el, ".au-text");
      const answer = need(val(el, ".au-answer"), "answer");
      const wordLimit = parseInt(val(el, ".au-word-limit"), 10) || null;
      if (target === "listening") {
        return {
          type: "question", format: "gap-fill", groupInstruction: gi,
          text, postfix: val(el, ".au-postfix"), correctAnswer: answer, wordLimit,
        };
      }
      return { type: "gap-fill", groupInstruction: gi, question: text, postfix: val(el, ".au-postfix"), answer: [answer], wordLimit };
    }

    case "multiple-choice": {
      const text = need(val(el, ".au-text"), "question text");
      const answer = letterOf(need(val(el, ".au-answer"), "correct letter"));
      if (target === "listening") {
        const options = collectOptionRows(el, true, fail);
        if (!Object.keys(options).length) fail("options are required.");
        if (!(answer in options)) fail(`correct letter "${answer}" is not among the options.`);
        return { type: "question", format: "multiple-choice", groupInstruction: gi, text, options, correctAnswer: answer };
      }
      const options = collectOptionRows(el, false, fail);
      if (!options.length) fail("options are required.");
      if (!options.some((o) => o.label === answer)) fail(`correct letter "${answer}" is not among the options.`);
      return { type: "multiple-choice", groupInstruction: gi, question: text, options, answer };
    }

    case "true-false-notgiven":
    case "yes-no-notgiven": {
      const text = need(val(el, ".au-text"), "statement");
      const answer = need(val(el, ".au-answer"), "answer");
      if (target === "listening") {
        return { type: "question", format: "true-false-notgiven", groupInstruction: gi, text, correctAnswer: answer };
      }
      return { type: kind, groupInstruction: gi, question: text, answer };
    }

    case "paragraph-matching":
    case "match-person":
    case "match-purpose": {
      const options = collectOptionRows(el, false, fail);
      if (!options.length) fail("options are required.");
      const answer = letterOf(need(val(el, ".au-answer"), "correct letter"));
      if (!labelIn(options, answer)) fail(`correct letter "${answer}" is not among the options.`);
      return { type: kind, groupInstruction: gi, question: need(val(el, ".au-text"), "question text"), options, answer: labelIn(options, answer) };
    }

    case "question-group": {
      const groupType = el.querySelector(".au-group-type")?.value || "multi-select";
      const options = collectOptionRows(el, true, fail);
      if (!Object.keys(options).length) fail("options are required.");
      const stem = val(el, ".au-stem");
      const line = val(el, ".au-instructions");
      const instructions = line ? { instructions: line } : {};
      if (groupType === "matching") {
        const questions = [];
        el.querySelectorAll(".au-subs .au-sub-row").forEach((row) => {
          const text = row.querySelector(".au-sub-text")?.value?.trim();
          const answer = letterOf(row.querySelector(".au-sub-answer")?.value);
          if (!text && !answer) return;
          if (!text || !answer) fail("every matching row needs both a question and an answer.");
          if (!labelIn(options, answer)) fail(`the answer "${answer}" is not among the options.`);
          questions.push({ text, correctAnswer: labelIn(options, answer) });
        });
        if (!questions.length) fail("at least one matching question is required.");
        return { type: "question-group", groupType: "matching", groupInstruction: gi, text: stem, ...instructions, options, questions };
      }
      const letters = lettersOf(need(val(el, ".au-ms-answers"), "correct letters"));
      if (!letters.length) fail("at least one correct letter is required.");
      letters.forEach((a) => {
        if (!labelIn(options, a)) fail(`correct letter "${a}" is not among the options.`);
      });
      if (new Set(letters).size !== letters.length) fail("the same correct letter is written twice.");
      if (!gi) need(stem, "group question"); // some older tests ask it in the instruction
      return {
        type: "question-group", groupType: "multi-select", groupInstruction: gi,
        text: stem, ...instructions, options,
        questions: letters.map((ans) => ({ correctAnswer: labelIn(options, ans) })),
      };
    }

    case "table": {
      const columns = [...el.querySelectorAll(".au-table-head .au-col")]
        .map((c) => c.value.trim());
      if (columns.length < 2) fail("at least two columns are required.");
      const colKey = (c) => c.toLowerCase().replace(/\s+/g, "");
      const rows = [];
      let gapCount = 0;
      el.querySelectorAll(".au-table-body .au-table-row").forEach((tr) => {
        const cells = [...tr.querySelectorAll(".au-cell")];
        const row = {};
        columns.forEach((c, i) => {
          let cell = (cells[i]?.value ?? "").trim().replace(/\n/g, "<br>");
          // Normalise every gap marker style to sequential ___qN___.
          // Full ___qN___ markers are numbered first (via a sentinel that
          // never appears in text) so a loose leading digit ("2 ___q2___")
          // can never swallow part of a marker.
          cell = cell.replace(/___q\d+___/g, () => {
            gapCount += 1;
            return `\u0001${gapCount}\u0001`;
          });
          cell = cell.replace(/(?<!_)\d+\s*_{2,}|_{3,}/g, () => {
            gapCount += 1;
            return `\u0001${gapCount}\u0001`;
          });
          cell = cell.replace(/\u0001(\d+)\u0001/g, (_, n) => `___q${n}___`);
          if (target === "reading") {
            // the reading renderer shows row.column first, then
            // row[column.toLowerCase()] for the remaining columns
            if (i === 0) row.column = cell;
            else row[c.toLowerCase() || `col${i}`] = cell;
          } else {
            row[colKey(c) || `col${i + 1}`] = cell;
          }
        });
        if (Object.values(row).some((v) => v !== "")) rows.push(row);
      });
      if (!rows.length) fail("at least one row is required.");
      if (!gapCount) fail("no gaps found — put ___q1___ or 1____ where students type.");
      // answers typed against q1..qN of THIS table; variants keep commas
      const pairs = [];
      val(el, ".au-table-answers").split(",").forEach((seg) => {
        if (seg.includes("=")) pairs.push(seg);
        else if (pairs.length) pairs[pairs.length - 1] += `,${seg}`;
      });
      const answer = {};
      pairs.forEach((pair) => {
        const eq = pair.indexOf("=");
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (!k || !v) return;
        const num = parseInt(k.replace(/\D/g, ""), 10);
        if (!num || num > gapCount) fail(`answer key "${k}" does not match any gap (this table has q1–q${gapCount}).`);
        answer[`q${num}`] = v;
      });
      for (let n = 1; n <= gapCount; n++) {
        if (!answer[`q${n}`]) fail(`gap q${n} has no answer — add "q${n}=..." to the answers field.`);
      }
      return { type: "table", groupInstruction: gi, title: val(el, ".au-title"), columns, rows, answer };
    }

    case "drag-slots": {
      const items = collectDdItems(el, fail);
      const slots = [];
      el.querySelectorAll(".au-dd-slots .au-sub-row").forEach((row, i) => {
        const label = row.querySelector(".au-slot-label")?.value?.trim() ?? "";
        const correctId = letterOf(row.querySelector(".au-slot-correct")?.value);
        if (!label && !correctId) return;
        if (!correctId) fail(`slot ${i + 1} has no correct card.`);
        if (!items.some((it) => it.id === correctId)) fail(`slot ${i + 1}: card "${correctId}" is not in the bank.`);
        slots.push({ slotId: `s${slots.length + 1}`, label, correctId });
      });
      if (!slots.length) fail("at least one slot is required.");
      return {
        type: "drag_drop", groupInstruction: gi,
        title: val(el, ".au-title"), question: val(el, ".au-text"),
        items, slots,
      };
    }

    case "drag-inline": {
      const items = collectDdItems(el, fail);
      const inlineText = need(val(el, ".au-inline-text"), "text with {0} gaps");
      const gapCount = (inlineText.match(/\{(\d+)\}/g) || []).length;
      if (!gapCount) fail("no {0} gaps found in the text.");
      const correct = lettersOf(need(val(el, ".au-inline-correct"), "correct cards list"));
      if (correct.length !== gapCount) fail(`the text has ${gapCount} gaps but ${correct.length} correct cards are listed.`);
      correct.forEach((c) => {
        if (!items.some((it) => it.id === c)) fail(`correct card "${c}" is not in the bank.`);
      });
      return {
        type: "drag_drop", groupInstruction: gi,
        title: val(el, ".au-title"), inlineText,
        items, slots: correct.map((correctId) => ({ correctId })),
      };
    }

    case "map-labelling": {
      const mode = val(el, ".au-map-mode") === "gap" ? "gap" : "labels";
      const options = collectOptionRows(el, true, fail);
      if (mode === "labels" && !Object.keys(options).length) fail("location letters are required.");
      const questions = [];
      el.querySelectorAll(".au-subs .au-sub-row").forEach((row) => {
        const text = row.querySelector(".au-sub-text")?.value?.trim();
        const typed = row.querySelector(".au-sub-answer")?.value?.trim() || "";
        if (!text && !typed) return;
        if (!text || !typed) fail(`every label needs both a name and ${mode === "gap" ? "an answer" : "a letter"}.`);
        if (mode === "gap") {
          questions.push({ text, correctAnswer: typed });
          return;
        }
        const answer = letterOf(typed);
        if (!labelIn(options, answer)) fail(`label letter "${answer}" is not among the locations.`);
        questions.push({ text, correctAnswer: labelIn(options, answer) });
      });
      if (!questions.length) fail("at least one label is required.");
      const item = {
        type: "map-labelling", groupInstruction: gi, answerMode: mode,
        title: val(el, ".au-title"), imageUrl: val(el, ".au-image-url"),
        questions,
      };
      // only the live half is saved, so switching modes leaves nothing behind
      if (mode === "labels") item.options = options;
      else item.wordLimit = parseInt(val(el, ".au-map-word-limit"), 10) || null;
      return item;
    }

    default:
      fail("this question cannot be edited here. Delete it or leave the test as it is.");
  }
}

function collectDdItems(el, fail) {
  const items = [];
  el.querySelectorAll(".au-dd-items .au-opt-row").forEach((row) => {
    const id = letterOf(row.querySelector(".au-dd-id")?.value);
    const text = row.querySelector(".au-dd-text")?.value?.trim();
    if (!id && !text) return;
    if (!id || !text) fail("every card needs both a letter and a text.");
    if (items.some((i) => i.id === id)) fail(`duplicate card letter "${id}".`);
    items.push({ id, text });
  });
  if (items.length < 2) fail("at least two cards are required.");
  return items;
}

/* ───────────── generic add-row handling (one listener per tool) ───────────── */

/* Uploads the map image straight to Firebase Storage. The tools all
   initialise the Firebase app themselves, so the SDK is pulled in at
   click time (by then the app exists) and pages that never upload never
   load it. Version pinned to the one every tool already uses. */
const FB = "https://www.gstatic.com/firebasejs/10.12.0";
const MAX_IMAGE_MB = 5;

export async function uploadMapImage(file) {
  if (!file.type.startsWith("image/")) throw new Error("that file is not an image.");
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) throw new Error(`the image must be under ${MAX_IMAGE_MB} MB.`);
  const [{ getApp }, storageSdk] = await Promise.all([
    import(`${FB}/firebase-app.js`),
    import(`${FB}/firebase-storage.js`),
  ]);
  const { getStorage, ref, uploadBytes, getDownloadURL } = storageSdk;
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `test-images/maps/${Date.now()}_${safe}`;
  const snapshot = await uploadBytes(ref(getStorage(getApp()), path), file);
  return getDownloadURL(snapshot.ref);
}

async function handleImagePick(item, input) {
  const file = input.files?.[0];
  if (!file) return;
  const status = item.querySelector(".au-upload-status");
  const button = item.querySelector(".au-upload-btn");
  status.className = "au-upload-status busy";
  status.textContent = `Uploading ${file.name}…`;
  button.disabled = true;
  try {
    const url = await uploadMapImage(file);
    item.querySelector(".au-image-url").value = url;
    item.querySelector(".au-image-preview").innerHTML = imagePreview(url);
    button.textContent = "Replace image";
    status.className = "au-upload-status ok";
    status.textContent = "Uploaded";
  } catch (err) {
    status.className = "au-upload-status error";
    status.textContent = `Upload failed — ${err.message || err}`;
  } finally {
    button.disabled = false;
    input.value = ""; // picking the same file again must still fire
  }
}

// Call once per page: wires every "+ Add ..." button inside author forms.
export function setupAuthorForms(root = document) {
  root.addEventListener("change", (e) => {
    const picker = e.target.closest(".au-image-file");
    if (picker) handleImagePick(picker.closest(".au-item"), picker);
  });

  root.addEventListener("click", (e) => {
    const modeBtn = e.target.closest(".au-mode-btn");
    if (modeBtn) return applyMapMode(modeBtn.closest(".au-item"), modeBtn.dataset.mode);

    const upload = e.target.closest(".au-upload-btn");
    if (upload) return upload.closest(".au-item").querySelector(".au-image-file").click();

    const clear = e.target.closest(".au-image-clear");
    if (clear) {
      const item = clear.closest(".au-item");
      item.querySelector(".au-image-url").value = "";
      item.querySelector(".au-image-preview").innerHTML = "";
      item.querySelector(".au-upload-btn").textContent = "Upload image";
      item.querySelector(".au-upload-status").textContent = "";
      return;
    }

    const btn = e.target.closest(".au-add-row");
    if (!btn) return;
    const item = btn.closest(".au-item");
    const add = btn.dataset.add;
    if (add === "option") {
      btn.previousElementSibling?.insertAdjacentHTML?.("beforeend", optionRows([{ label: "", text: "" }]));
    } else if (add === "sub") {
      const typed = item.querySelector(".au-map-mode")?.value === "gap";
      item.querySelector(".au-subs")?.insertAdjacentHTML(
        "beforeend",
        `<div class="au-sub-row">
          <input type="text" class="au-sub-text form-input" placeholder="Question / statement / label">
          <input type="text" class="au-sub-answer form-input" placeholder="${typed ? MAP_GAP_PH : "Answer (A, B...)"}">
          <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
        </div>`
      );
    } else if (add === "dd-item") {
      item.querySelector(".au-dd-items")?.insertAdjacentHTML(
        "beforeend",
        `<div class="au-opt-row">
          <input type="text" class="au-dd-id form-input" placeholder="C">
          <input type="text" class="au-dd-text form-input" placeholder="Card text">
          <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
        </div>`
      );
    } else if (add === "dd-slot") {
      item.querySelector(".au-dd-slots")?.insertAdjacentHTML(
        "beforeend",
        `<div class="au-sub-row">
          <input type="text" class="au-slot-label form-input" placeholder="Slot label">
          <input type="text" class="au-slot-correct form-input" placeholder="Correct card (A, B...)">
          <button type="button" class="au-remove" onclick="this.parentElement.remove()">×</button>
        </div>`
      );
    } else if (add === "table-row") {
      const head = item.querySelectorAll(".au-table-head .au-col").length;
      item.querySelector(".au-table-body")?.insertAdjacentHTML(
        "beforeend",
        `<tr class="au-table-row">${Array.from({ length: head })
          .map(() => `<td><textarea class="au-cell form-input" rows="2" placeholder="Cell text"></textarea></td>`)
          .join("")}<td><button type="button" class="au-remove" onclick="this.closest('tr').remove()">×</button></td></tr>`
      );
    } else if (add === "table-col") {
      item.querySelector(".au-table-head")?.querySelector("th:last-child")
        ?.insertAdjacentHTML("beforebegin", `<th><input type="text" class="au-col form-input" placeholder="Column"></th>`);
      item.querySelectorAll(".au-table-body .au-table-row").forEach((tr) => {
        tr.querySelector("td:last-child")?.insertAdjacentHTML(
          "beforebegin",
          `<td><textarea class="au-cell form-input" rows="2" placeholder="Cell text"></textarea></td>`
        );
      });
    }
  });
}

// Collect every author form inside a container, in DOM order.
export function collectAll(container, target, labelPrefix = "") {
  const out = [];
  container.querySelectorAll(".au-item").forEach((el, i) => {
    const item = collectEditor(el, target, `${labelPrefix}item ${i + 1}`);
    if (item) out.push(item); // empty content blocks collect to null
  });
  return out;
}

// Reading tests are numbered BY ORDER at render time, so most questions
// carry no ids in Firestore — but TABLE answer keys must be saved against
// the final global numbers. Walk every passage in order, renumber table
// markers from editor-local (q1..qN) to global and remap their answers.
export function assignReadingNumbers(passages) {
  let c = 1;
  passages.forEach((p) => (p.questions || []).forEach((q) => {
    if (q.question && q.type !== "drag_drop") c++;
    if (q.type === "question-group" && q.questions) c += q.questions.length;
    if (q.type === "drag_drop" && q.slots) c += q.slots.length;
    if (q.type === "map-labelling" && q.questions) c += q.questions.length;
    if (q.type === "table" && q.rows) {
      const localToGlobal = {};
      q.rows.forEach((row) => {
        Object.keys(row).forEach((k) => {
          if (typeof row[k] !== "string") return;
          row[k] = row[k].replace(/___q(\d+)___/g, (_, local) => {
            if (!localToGlobal[local]) localToGlobal[local] = c++;
            return `___q${localToGlobal[local]}___`;
          });
        });
      });
      const remapped = {};
      Object.entries(q.answer || {}).forEach(([k, v]) => {
        const local = String(k).replace(/\D/g, "");
        if (localToGlobal[local]) remapped[`q${localToGlobal[local]}`] = v;
      });
      q.answer = remapped;
    }
  }));
  return c - 1;
}

// Assigns final sequential listening q-numbers to every gradeable entry.
// Author tables come with per-table local markers (___q1___...), which are
// remapped to the global sequence together with their answer keys.
export function assignListeningNumbers(items, start = 1) {
  let n = start;
  for (const item of items) {
    switch (item.type) {
      case "question":
        item.questionId = `q${n++}`;
        break;
      case "question-group": {
        const startN = n;
        (item.questions || []).forEach((q) => { q.questionId = `q${n++}`; });
        const end = n - 1;
        item.questionId = end > startN ? `q${startN}_${end}` : `q${startN}`;
        break;
      }
      case "table": {
        const localToGlobal = {};
        item.rows.forEach((row) => {
          Object.keys(row).forEach((k) => {
            if (typeof row[k] !== "string") return;
            row[k] = row[k].replace(/___q(\d+)___/g, (_, local) => {
              if (!localToGlobal[local]) localToGlobal[local] = n++;
              return `___q${localToGlobal[local]}___`;
            });
          });
        });
        const remapped = {};
        Object.entries(item.answer || {}).forEach(([k, v]) => {
          const local = String(k).replace(/\D/g, "");
          if (localToGlobal[local]) remapped[`q${localToGlobal[local]}`] = v;
        });
        item.answer = remapped;
        break;
      }
      case "drag_drop":
        (item.slots || []).forEach((s) => { s.qId = `q${n++}`; });
        break;
      case "map-labelling":
        (item.questions || []).forEach((q) => { q.questionId = `q${n++}`; });
        break;
      default:
        break; // text / subheading
    }
  }
  return n;
}
