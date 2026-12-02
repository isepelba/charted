/**
 * review.js — The human-in-the-loop review screen.
 *
 * SAFEGUARDS ENFORCED IN CODE (not just suggested):
 *   1. Markers are highlighted: [NOT STATED] (missing info), [REVIEW: ...]
 *      (uncertain), and [CONFIRM] (an undictated template sentence).
 *   2. Every flag must be ticked "checked" individually.
 *   3. [REVIEW] and [CONFIRM] markers must be removed from the text. The
 *      clinician deletes each one after verifying (or fixing) that sentence.
 *      [NOT STATED] may stay, because "not obtained" is a legitimate entry.
 *   4. Only then can "I have reviewed this note" be ticked, and only that
 *      unlocks Copy and Download (see app.js / export.js).
 *   5. Any edit after ticking un-ticks it, so the approval always matches
 *      the final text.
 *
 * All text is inserted with textContent, never innerHTML. AI output is
 * untrusted, and textContent guarantees it can't inject HTML or scripts.
 */

const MARKER_PATTERN = /(\[NOT STATED\]|\[REVIEW:[^\]]*\]|\[CONFIRM\])/g;

/** Shows the transcript that was sent to the AI (a frozen copy). */
export function renderTranscript(container, transcript) {
  const p = document.createElement("p");
  p.className = "transcript-copy";
  p.textContent = transcript;
  container.replaceChildren(p);
}

/**
 * Splits text into plain parts and highlighted markers.
 *   [NOT STATED]            → a highlighted <mark> (it may legitimately stay in the note)
 *   [CONFIRM], [REVIEW: …]  → a <button>: once the clinician has checked that sentence,
 *                             one click removes the marker (via onRemove).
 * Real <button> elements mean keyboard users can Tab to each marker and press Enter.
 */
function highlight(text, onRemove) {
  const nodes = [];
  let offset = 0;
  for (const part of text.split(MARKER_PATTERN)) {
    const start = offset;
    const end = offset + part.length; // fixed per marker (offset keeps changing as the loop runs)
    offset = end;
    if (!part) continue;
    if (part === "[NOT STATED]") nodes.push(makeMark(part, "mark-missing"));
    else if (part === "[CONFIRM]") nodes.push(makeMarkerButton(part, "mark-confirm", "Confirmed: remove this [CONFIRM] marker", () => onRemove(start, end)));
    else if (part.startsWith("[REVIEW:")) nodes.push(makeMarkerButton(part, "mark-review", "Reviewed: remove this [REVIEW] marker", () => onRemove(start, end)));
    else nodes.push(document.createTextNode(part));
  }
  return nodes;
}
function makeMark(text, cls) {
  const m = document.createElement("mark");
  m.className = cls;
  m.textContent = text;
  return m;
}
function makeMarkerButton(text, cls, label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `mark-btn ${cls}`;
  btn.title = label;                       // tooltip on hover
  btn.setAttribute("aria-label", `${label}: ${text}`);
  const t = document.createElement("span");
  t.textContent = text;
  const x = document.createElement("span");
  x.className = "mark-x";
  x.setAttribute("aria-hidden", "true");
  x.textContent = "×";
  btn.append(t, x);
  btn.addEventListener("click", (e) => {
    e.stopPropagation(); // don't also open the section editor
    onClick();
  });
  return btn;
}

/** Removes text[start:end] plus one neighbouring space, so no double spaces are left behind. */
function removeRange(text, start, end) {
  if (text[start - 1] === " ") start -= 1;
  else if (text[end] === " ") end += 1;
  return text.slice(0, start) + text.slice(end);
}

/** Counts the markers left in the note (used by the approval gate). */
export function countMarkers(note) {
  const all = note.sections.map((s) => s.content).join("\n");
  return {
    notStated: (all.match(/\[NOT STATED\]/g) ?? []).length,
    review: (all.match(/\[REVIEW:[^\]]*\]/g) ?? []).length,
    confirm: (all.match(/\[CONFIRM\]/g) ?? []).length,
  };
}

/**
 * Builds the editable draft and the flag checklist.
 *
 * @param {object} els        { draftPanel, flagList }
 * @param {object} note       the draft (sections are edited in place)
 * @param {object} reviewState { flagChecked: boolean[] }
 * @param {() => void} onChange called after any edit or checkbox change
 */
export function renderReview(els, note, reviewState, onChange) {
  const editors = []; // one per section, used by "Find in note"

  // ── Editable sections ──
  const sectionEls = note.sections.map((section, i) => {
    const wrap = document.createElement("div");
    wrap.className = "note-section";

    const headerRow = document.createElement("div");
    headerRow.className = "note-section-header";
    const h = document.createElement("h4");
    h.id = `section-heading-${i}`;
    h.textContent = section.heading;
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-small";
    editBtn.textContent = "Edit";
    editBtn.setAttribute("aria-label", `Edit ${section.heading}`);
    headerRow.append(h, editBtn);

    // Read view with highlighted markers ([CONFIRM]/[REVIEW] are clickable)
    const view = document.createElement("p");
    view.className = "note-view";
    const renderView = () => view.replaceChildren(...highlight(section.content, removeMarker));
    function removeMarker(start, end) {
      section.content = removeRange(section.content, start, end);
      editor.value = section.content;
      renderView();
      onChange({ edited: true }); // counts as an edit: approval must be given again
      // Keep keyboard focus nearby after the button disappears.
      (view.querySelector(".mark-btn") ?? editBtn).focus();
    }

    // Edit view (a plain textarea: fully keyboard and screen-reader accessible)
    const editor = document.createElement("textarea");
    editor.className = "note-editor";
    editor.value = section.content;
    editor.hidden = true;
    editor.setAttribute("aria-labelledby", h.id);
    renderView();

    const openEditor = (selectText) => {
      view.hidden = true;
      editor.hidden = false;
      editBtn.textContent = "Done";
      editor.style.height = "auto";
      editor.style.height = `${editor.scrollHeight + 4}px`; // grow to fit content
      editor.focus();
      if (selectText) {
        const at = editor.value.indexOf(selectText);
        if (at >= 0) editor.setSelectionRange(at, at + selectText.length);
      }
    };
    const closeEditor = () => {
      editor.hidden = true;
      view.hidden = false;
      editBtn.textContent = "Edit";
      renderView();
    };

    editBtn.addEventListener("click", () => (editor.hidden ? openEditor() : closeEditor()));
    view.addEventListener("click", () => openEditor());
    editor.addEventListener("input", () => {
      section.content = editor.value; // edit the note in place
      editor.style.height = "auto";
      editor.style.height = `${editor.scrollHeight + 4}px`;
      onChange({ edited: true });
    });
    editor.addEventListener("blur", closeEditor);

    editors.push({ section, openEditor });
    wrap.append(headerRow, view, editor);
    return wrap;
  });
  els.draftPanel.replaceChildren(...sectionEls);

  // ── Flag checklist ──
  const items = note.flags.map((f, i) => {
    const li = document.createElement("li");
    li.className = `flag-item flag-${f.source}`;

    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = reviewState.flagChecked[i];
    box.addEventListener("change", () => {
      reviewState.flagChecked[i] = box.checked;
      onChange({ edited: false });
    });

    const text = document.createElement("span");
    const excerpt = document.createElement("strong");
    excerpt.textContent = `“${f.excerpt}”`;
    const source = document.createElement("span");
    source.className = "flag-source";
    source.textContent = f.source === "verifier" ? "Automatic check" : "AI flagged";
    text.append(source, " ", excerpt, ` ${f.reason}`);
    label.append(box, text);

    // "Find in note" opens the section editor with the excerpt selected.
    const find = document.createElement("button");
    find.type = "button";
    find.className = "btn btn-small";
    find.textContent = "Find in note";
    const cleanExcerpt = f.excerpt.replace(/^…|…$/g, "");
    const target =
      editors.find((e) => e.section.heading === f.section) ??
      editors.find((e) => e.section.content.includes(cleanExcerpt));
    if (target) find.addEventListener("click", () => target.openEditor(cleanExcerpt));
    else find.hidden = true;

    li.append(label, find);
    return li;
  });

  if (items.length) {
    els.flagList.replaceChildren(...items);
  } else {
    const li = document.createElement("li");
    li.className = "flag-empty";
    li.textContent = "No items were flagged. You still need to read the whole note against the transcript.";
    els.flagList.replaceChildren(li);
  }
}

/**
 * The approval gate: returns what still blocks "I have reviewed this note".
 * Returns an empty array when the note may be approved.
 */
export function blockingReasons(note, reviewState) {
  const reasons = [];
  const unchecked = reviewState.flagChecked.filter((c) => !c).length;
  const m = countMarkers(note);
  if (unchecked) reasons.push(`${unchecked} flagged item${unchecked > 1 ? "s" : ""} not yet checked`);
  if (m.review) reasons.push(`${m.review} [REVIEW] marker${m.review > 1 ? "s" : ""} still in the text`);
  if (m.confirm) reasons.push(`${m.confirm} [CONFIRM] marker${m.confirm > 1 ? "s" : ""} still in the text`);
  return reasons;
}
