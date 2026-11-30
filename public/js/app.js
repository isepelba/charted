/**
 * app.js — Main controller for the frontend.
 *
 * Responsibilities (so far):
 *   1. Hold the app's state in ONE in-memory object.
 *   2. Build the role and note-type choices from templates.js.
 *   3. Update the UI when the user changes their selection.
 *
 * PRIVACY NOTE: `state` lives only in this browser tab's memory.
 * We deliberately do NOT use localStorage, sessionStorage, cookies, or a
 * database, so refreshing or closing the tab erases everything.
 */

import { ROLES, defaultNoteType } from "./templates.js";
import { createDictation, isSpeechSupported } from "./dictation.js";
import * as api from "./api.js";
import { renderTranscript, renderDraft } from "./review.js";

// ── Single source of truth for the session ──────────────────────────────
const state = {
  role: "emt",
  noteType: defaultNoteType("emt"),
  // Filled in by later build steps:
  transcript: "",
  draft: null,
  reviewed: false,
};

// ── Cached DOM references ───────────────────────────────────────────────
const els = {
  roleOptions: document.getElementById("role-options"),
  noteTypeOptions: document.getElementById("notetype-options"),
  sectionPreview: document.getElementById("section-preview"),
  // Dictation (step b)
  micBtn: document.getElementById("mic-btn"),
  micBtnLabel: document.getElementById("mic-btn-label"),
  speechLang: document.getElementById("speech-lang"),
  dictationControls: document.getElementById("dictation-controls"),
  speechUnsupported: document.getElementById("speech-unsupported"),
  dictationStatus: document.getElementById("dictation-status"),
  transcriptInput: document.getElementById("transcript-input"),
  interimText: document.getElementById("interim-text"),
  clearTranscriptBtn: document.getElementById("clear-transcript-btn"),
  wordCount: document.getElementById("word-count"),
  // AI generation (step c)
  generateBtn: document.getElementById("generate-btn"),
  aiStatus: document.getElementById("ai-status"),
  generateError: document.getElementById("generate-error"),
  transcriptPanel: document.getElementById("transcript-panel"),
  draftPanel: document.getElementById("draft-panel"),
};

/**
 * Creates one radio-button "card".
 * We use real <input type="radio"> elements, which means arrow-key
 * navigation and screen-reader support work with no extra code.
 */
function makeChoice({ name, value, title, description, checked }) {
  const label = document.createElement("label");
  label.className = "choice";

  const input = document.createElement("input");
  input.type = "radio";
  input.name = name;
  input.value = value;
  input.checked = checked;

  const text = document.createElement("span");
  const titleEl = document.createElement("span");
  titleEl.className = "choice-title";
  titleEl.textContent = title; // textContent (not innerHTML) avoids HTML injection
  text.append(titleEl);

  if (description) {
    const descEl = document.createElement("span");
    descEl.className = "choice-desc";
    descEl.textContent = description;
    text.append(descEl);
  }

  label.append(input, text);
  return label;
}

/** Draws the role options once at startup. */
function renderRoles() {
  els.roleOptions.replaceChildren(
    ...Object.values(ROLES).map((role) =>
      makeChoice({
        name: "role",
        value: role.id,
        title: role.label,
        description: role.description,
        checked: role.id === state.role,
      })
    )
  );
}

/** Redraws note-type options for the current role. */
function renderNoteTypes() {
  const noteTypes = Object.values(ROLES[state.role].noteTypes);
  els.noteTypeOptions.replaceChildren(
    ...noteTypes.map((nt) =>
      makeChoice({
        name: "noteType",
        value: nt.id,
        title: nt.label,
        checked: nt.id === state.noteType,
      })
    )
  );
}

/** Shows which sections the chosen template will contain. */
function renderSectionPreview() {
  const { sections, outline } = ROLES[state.role].noteTypes[state.noteType];
  els.sectionPreview.replaceChildren(
    ...(outline || sections).map((s) => {
      const li = document.createElement("li");
      li.textContent = s;
      return li;
    })
  );
}

// ── Event handling ──────────────────────────────────────────────────────
// One listener per group ("event delegation") instead of one per radio button.

els.roleOptions.addEventListener("change", (e) => {
  state.role = e.target.value;
  state.noteType = defaultNoteType(state.role); // reset to that role's first template
  renderNoteTypes();
  renderSectionPreview();
});

els.noteTypeOptions.addEventListener("change", (e) => {
  state.noteType = e.target.value;
  renderSectionPreview();
});

// ── Dictation + transcript (step b) ─────────────────────────────────────
// Design choice: the <textarea> is the single source of truth for the
// transcript. Speech recognition only APPENDS finalized text to it, so the
// user can always correct recognition mistakes by hand before sending it to the AI.

/** Shows a status or error message (or hides the box when message is ""). */
function showDictationStatus(message, isError = false) {
  els.dictationStatus.textContent = message;
  els.dictationStatus.hidden = !message;
  els.dictationStatus.classList.toggle("is-error", isError);
}

/** Keeps state.transcript and the word count in sync with the textarea. */
function syncTranscript() {
  state.transcript = els.transcriptInput.value;
  const words = state.transcript.trim().split(/\s+/).filter(Boolean).length;
  els.wordCount.textContent = `${words} word${words === 1 ? "" : "s"}`;
  updateGenerateButton();
}

/** Adds a finalized speech chunk to the end of the transcript. */
function appendToTranscript(text) {
  if (!text) return;
  const current = els.transcriptInput.value;
  const needsSpace = current && !/\s$/.test(current);
  els.transcriptInput.value = current + (needsSpace ? " " : "") + text;
  syncTranscript();
}

/** Updates the mic button to show whether we're listening. */
function setListeningUI(listening) {
  els.micBtn.setAttribute("aria-pressed", String(listening)); // screen readers hear "pressed"
  els.micBtnLabel.textContent = listening ? "Stop dictation" : "Start dictation";
  els.speechLang.disabled = listening; // can't switch language mid-session
  if (listening) showDictationStatus("Listening… speak clearly. Press Stop when finished.");
  else if (!els.dictationStatus.classList.contains("is-error")) showDictationStatus("");
}

const dictation = createDictation({
  onFinal: appendToTranscript,
  onInterim: (text) => (els.interimText.textContent = text),
  onListeningChange: setListeningUI,
  onError: (msg) => showDictationStatus(msg, true),
});

if (!isSpeechSupported) {
  // Graceful fallback: hide mic controls, keep the textarea fully usable.
  els.dictationControls.hidden = true;
  els.speechUnsupported.hidden = false;
} else {
  els.micBtn.addEventListener("click", () => {
    const listening = els.micBtn.getAttribute("aria-pressed") === "true";
    if (listening) {
      dictation.stop();
    } else {
      showDictationStatus(""); // clear old errors
      els.dictationStatus.classList.remove("is-error");
      dictation.start(els.speechLang.value);
    }
  });
}

els.transcriptInput.addEventListener("input", syncTranscript);

els.clearTranscriptBtn.addEventListener("click", () => {
  if (state.transcript && !confirm("Clear the whole transcript?")) return;
  els.transcriptInput.value = "";
  els.interimText.textContent = "";
  syncTranscript();
  els.transcriptInput.focus();
});

// ── AI generation (step c) ──────────────────────────────────────────────

let isGenerating = false;

/** The Generate button only works when there's a transcript and no request in flight. */
function updateGenerateButton() {
  els.generateBtn.disabled = isGenerating || !state.transcript.trim();
}

/** Asks the server which AI is configured and shows it next to the button. */
async function showAiStatus() {
  try {
    const h = await api.getHealth();
    const label = h.provider === "claude" ? "Claude (cloud)" : "Local AI";
    els.aiStatus.textContent = h.ready ? `${label} ready: ${h.model}` : `${label} not ready. ${h.message}`;
    els.aiStatus.classList.toggle("is-ready", h.ready);
    els.aiStatus.classList.toggle("is-problem", !h.ready);
  } catch {
    // Page opened without our Node server (e.g. a plain static server).
    els.aiStatus.textContent = "AI server not running. Start it with: npm start";
    els.aiStatus.classList.add("is-problem");
  }
}

function setGenerating(on) {
  isGenerating = on;
  els.draftPanel.setAttribute("aria-busy", String(on));
  if (on) {
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-hidden", "true");
    els.generateBtn.replaceChildren(spinner, " Drafting note…");
  } else {
    els.generateBtn.textContent = "Generate draft note";
  }
  updateGenerateButton();
}

els.generateBtn.addEventListener("click", async () => {
  els.generateError.hidden = true;
  // Freeze a copy of what's being sent, so the side-by-side view shows
  // exactly the transcript the AI saw (even if the box is edited later).
  const sentTranscript = state.transcript.trim();
  renderTranscript(els.transcriptPanel, sentTranscript);
  setGenerating(true);

  try {
    const result = await api.generateNote({ role: state.role, noteType: state.noteType, transcript: sentTranscript });
    state.draft = result.note;
    state.reviewed = false;
    renderDraft(els.draftPanel, result.note);
    els.draftPanel.closest("section").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    els.generateError.textContent = err.message;
    els.generateError.hidden = false;
  } finally {
    setGenerating(false);
  }
});

// ── Start-up ────────────────────────────────────────────────────────────
renderRoles();
renderNoteTypes();
renderSectionPreview();
syncTranscript();
showAiStatus();

// Exported so later modules (dictation, review, export) can share the same state.
export { state };
