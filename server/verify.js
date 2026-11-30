/**
 * verify.js — Checks the AI's output in CODE, after the model responds.
 *
 * WHY THIS EXISTS (good presentation point: "defense in depth")
 *   The prompt ASKS the model not to invent anything. But a prompt is a
 *   request, not a guarantee, and small local models in particular can
 *   still slip. So we don't trust the model's output; we check it with
 *   simple rules that can't hallucinate:
 *
 *   1. Template check: every required section is present, in order.
 *      Missing sections are added as [NOT STATED]; unexpected ones are removed.
 *   2. Number check: every number in the draft must also appear in the
 *      transcript. A number the transcript doesn't contain (a vital sign,
 *      a dose, a time) is exactly the kind of fabrication that harms
 *      patients, so it gets flagged.
 *   3. Flag consistency: every inline [REVIEW: ...] marker shows up in the
 *      flags list, and every [CONFIRM] (an undictated template sentence) is flagged.
 *
 *   Each flag is tagged with a `source`: "model" (the AI flagged it) or
 *   "verifier" (this code caught it). The UI shows the difference.
 *
 * LIMITATION (be honest about it in the presentation):
 *   The number check compares digits. If the transcript says "fifty" and
 *   the note says "50", it will raise a false alarm. We accept that,
 *   because an extra flag costs seconds and a missed fabrication could cost much more.
 */

/** Finds numbers like 54, 0.5, 120, including the "4" in a unit name like "SUA4". */
const NUMBER_PATTERN = /\d+(?:\.\d+)?/g;

/**
 * Medical terms that contain digits but aren't measurements (SpO2, EtCO2, ...).
 * We blank them out (with spaces, so positions don't shift) before looking for numbers.
 */
const DIGIT_TERMS = /\b(SpO2|EtCO2|CO2|O2|A1c|B12|D5W|D10|D50|12-lead|COVID-19)\b/gi;
/** Numbered-list markers at the start of a line ("1. ", "2) ") are not measurements either. */
const LIST_MARKERS = /^(\s*)(\d+)([.)]\s)/gm;
const maskTerms = (text) =>
  text
    .replace(DIGIT_TERMS, (m) => " ".repeat(m.length))
    .replace(LIST_MARKERS, (_m, space, num, rest) => space + " ".repeat(num.length) + rest);

function numbersIn(text) {
  return new Set(maskTerms(text).match(NUMBER_PATTERN) ?? []);
}

/** A few characters of surrounding text, so the user can find the number. */
function contextAround(text, index, length) {
  const start = Math.max(0, index - 25);
  const end = Math.min(text.length, index + length + 25);
  return (start > 0 ? "…" : "") + text.slice(start, end).trim() + (end < text.length ? "…" : "");
}

/**
 * @param {object} note        parsed JSON from the model
 * @param {string} transcript  what the user dictated
 * @param {string[]} headings  expected section headings, in order
 * @returns {object} a cleaned-up note with extra verifier flags
 */
export function verifyNote(note, transcript, headings) {
  const modelSections = Array.isArray(note?.sections) ? note.sections : [];
  const flags = (Array.isArray(note?.flags) ? note.flags : []).map((f) => ({ ...f, source: "model" }));
  const notStated = Array.isArray(note?.not_stated) ? [...note.not_stated] : [];

  // ── 1. Template check ───────────────────────────────────────────────
  const findSection = (heading) =>
    modelSections.find((s) => s?.heading?.trim().toLowerCase() === heading.toLowerCase());

  const sections = headings.map((heading) => {
    const found = findSection(heading);
    if (found && typeof found.content === "string" && found.content.trim()) {
      return { heading, content: found.content.trim() };
    }
    notStated.push(`${heading}: (entire section)`);
    return { heading, content: "[NOT STATED]" };
  });

  for (const s of modelSections) {
    if (s?.heading && !headings.some((h) => h.toLowerCase() === s.heading.trim().toLowerCase())) {
      flags.push({
        excerpt: s.heading,
        reason: "The AI added a section that isn't part of this template. It was removed; check whether its content belongs elsewhere.",
        category: "other",
        source: "verifier",
      });
    }
  }

  // ── 2. Number check ─────────────────────────────────────────────────
  const transcriptNumbers = numbersIn(transcript);
  for (const section of sections) {
    for (const match of maskTerms(section.content).matchAll(NUMBER_PATTERN)) {
      if (!transcriptNumbers.has(match[0])) {
        flags.push({
          excerpt: contextAround(section.content, match.index, match[0].length),
          reason: `The number "${match[0]}" does not appear in the transcript. The AI may have added or changed it. Verify before signing.`,
          category: "number",
          source: "verifier",
          section: section.heading,
        });
      }
    }
  }

  // ── 3. Flag consistency ─────────────────────────────────────────────
  for (const section of sections) {
    for (const match of section.content.matchAll(/\[REVIEW:([^\]]*)\]/g)) {
      const reason = match[1].trim();
      const alreadyListed = flags.some((f) => f.reason?.trim() === reason || section.content.includes(`${f.excerpt} [REVIEW`));
      if (!alreadyListed) {
        flags.push({ excerpt: contextAround(section.content, match.index, 0), reason, category: "other", source: "verifier" });
      }
    }
  }

  // Every [CONFIRM] (routine template sentence that wasn't dictated) must be
  // reviewed. If the model listed fewer flags than markers, add one reminder.
  const confirmCount = sections.reduce((n, s) => n + (s.content.match(/\[CONFIRM\]/g) ?? []).length, 0);
  const confirmFlags = flags.filter((f) => f.category === "template_assumption").length;
  if (confirmCount > confirmFlags) {
    flags.push({
      excerpt: `${confirmCount} sentence(s) marked [CONFIRM]`,
      reason:
        "These are standard template sentences that were not in the dictation. Confirm each one actually happened, or delete it, before signing.",
      category: "template_assumption",
      source: "verifier",
    });
  }

  return { sections, flags, not_stated: [...new Set(notStated)] };
}
