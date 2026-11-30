/**
 * review.js — Shows the transcript and the AI draft side by side.
 *
 * (Step c version: read-only display. Step d adds editing, highlighting,
 * and the "I have reviewed this note" safeguard.)
 *
 * All text is inserted with textContent, never innerHTML. AI output is
 * untrusted, and textContent guarantees it can't inject HTML or scripts.
 */

/** Shows the transcript that was sent to the AI (a frozen copy). */
export function renderTranscript(container, transcript) {
  const p = document.createElement("p");
  p.className = "transcript-copy";
  p.textContent = transcript;
  container.replaceChildren(p);
}

/** Renders the draft note: one block per section, then the review list. */
export function renderDraft(container, note) {
  const parts = note.sections.map((s) => {
    const block = document.createElement("div");
    block.className = "note-section";
    const h = document.createElement("h4");
    h.textContent = s.heading;
    const body = document.createElement("p");
    body.textContent = s.content;
    block.append(h, body);
    return block;
  });

  if (note.flags.length) {
    const box = document.createElement("div");
    box.className = "flag-list";
    const h = document.createElement("h4");
    h.textContent = `Needs review (${note.flags.length})`;
    const ul = document.createElement("ul");
    for (const f of note.flags) {
      const li = document.createElement("li");
      li.textContent = `“${f.excerpt}”: ${f.reason}${f.source === "verifier" ? " (caught by automatic check)" : ""}`;
      ul.append(li);
    }
    box.append(h, ul);
    parts.push(box);
  }

  container.replaceChildren(...parts);
}

/** Converts the note to plain text (for copy/download in step e). */
export function noteToPlainText(note) {
  return note.sections.map((s) => `${s.heading.toUpperCase()}\n${s.content}`).join("\n\n");
}
