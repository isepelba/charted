/**
 * export.js — Copy to clipboard and download as .txt.
 *
 * These functions are only reachable once the clinician has ticked
 * "I have reviewed this note" (app.js keeps the buttons disabled until then).
 *
 * Transparency: the exported text says it was drafted with AI assistance
 * and reviewed by the clinician. Disclosing AI involvement is part of
 * responsible use; nobody reading the chart should be misled about how it was written.
 */

/** Builds the final plain-text note. */
export function buildExportText(note, { noteLabel, roleLabel, aiLabel, reviewedAt, author }) {
  const header = [
    `${roleLabel}: ${noteLabel}`,
    `Drafted with AI assistance (${aiLabel}) and reviewed by the clinician on ${reviewedAt.toLocaleString()}.`,
    "FICTIONAL DEMO DATA. Not a real patient record.",
  ].join("\n");

  // A single "Narrative" section doesn't need its heading repeated.
  const body =
    note.sections.length === 1
      ? note.sections[0].content
      : note.sections.map((s) => `${s.heading.toUpperCase()}\n${s.content}`).join("\n\n");

  // Authentication line (NYS: entries must be authenticated, dated and timed).
  const signature = author
    ? `\n\nAuthenticated by: ${author}\nDate/time: ${reviewedAt.toLocaleString()}`
    : "";

  return `${header}\n\n${body}${signature}\n`;
}

/** Copies text to the clipboard. Returns true on success. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text); // modern API (needs https or localhost)
    return true;
  } catch {
    // Fallback for older browsers: select a hidden textarea and copy.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/**
 * Downloads text as a .txt file. The file is created in the browser
 * (a "Blob"), so the note is never sent to or stored on a server.
 */
export function downloadText(text, filename) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
