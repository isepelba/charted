/**
 * app.js — Main controller for the frontend.
 *
 * It holds the app's state and wires the modules together:
 *   templates.js  → role and note-type choices
 *   dictation.js  → speech recognition → transcript
 *   api.js        → our server → AI draft        (live mode)
 *   demo.js       → pre-written fictional draft  (demo mode)
 *   review.js     → editable draft + safeguards
 *   export.js     → copy / download, only after review
 *
 * PRIVACY NOTE: `state` lives only in this browser tab's memory.
 * We deliberately do NOT use localStorage, sessionStorage, cookies, or a
 * database, so refreshing or closing the tab erases everything.
 */

import { ROLES, defaultNoteType, REQUIRES_AUTHENTICATION } from "./templates.js";
import { createDictation, isSpeechSupported } from "./dictation.js";
import * as api from "./api.js";
import { getDemoCase, generateDemoNote } from "./demo.js";
import { renderTranscript, renderReview, blockingReasons } from "./review.js";
import { buildExportText, copyText, downloadText } from "./export.js";

// ── Single source of truth for the session ──────────────────────────────
const state = {
  role: "emt",
  noteType: defaultNoteType("emt"),
  transcript: "",
  demoMode: false,
  demoLoaded: false,     // has the sample transcript been loaded in demo mode?
  demoSampleText: "",    // the exact sample text, to tell if the visitor edited it
  serverAvailable: false, // false on the static online version (no AI server)
  draft: null,            // { sections, flags, not_stated }
  draftAi: "",            // which AI produced it, for the export header
  review: { flagChecked: [] },
  reviewed: false,        // the "I have reviewed this note" attestation
  isGenerating: false,
};

// ── Cached DOM references ───────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const els = {
  roleOptions: $("role-options"),
  noteTypeOptions: $("notetype-options"),
  sectionPreview: $("section-preview"),
  // Dictation
  micBtn: $("mic-btn"),
  micBtnLabel: $("mic-btn-label"),
  speechLang: $("speech-lang"),
  dictationControls: $("dictation-controls"),
  speechUnsupported: $("speech-unsupported"),
  dictationStatus: $("dictation-status"),
  transcriptInput: $("transcript-input"),
  interimText: $("interim-text"),
  clearTranscriptBtn: $("clear-transcript-btn"),
  wordCount: $("word-count"),
  // Demo mode
  demoToggle: $("demo-toggle"),
  demoNotice: $("demo-notice"),
  loadSampleBtn: $("load-sample-btn"),
  // Generation
  generateBtn: $("generate-btn"),
  aiStatus: $("ai-status"),
  generateError: $("generate-error"),
  transcriptPanel: $("transcript-panel"),
  draftPanel: $("draft-panel"),
  // Review + export
  reviewTools: $("review-tools"),
  flagList: $("flag-list"),
  authorName: $("author-name"),
  authorRequired: $("author-required"),
  reviewedCheck: $("reviewed-check"),
  gateReason: $("gate-reason"),
  copyBtn: $("copy-btn"),
  downloadBtn: $("download-btn"),
  exportStatus: $("export-status"),
};

// ═════════════════════════════════════════════════════════════════════════
// STEP 1: Role and note type
// ═════════════════════════════════════════════════════════════════════════

/** Creates one radio-button "card" (real radio inputs = free keyboard + screen-reader support). */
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

function renderRoles() {
  els.roleOptions.replaceChildren(
    ...Object.values(ROLES).map((role) =>
      makeChoice({ name: "role", value: role.id, title: role.label, description: role.description, checked: role.id === state.role })
    )
  );
}

function renderNoteTypes() {
  els.noteTypeOptions.replaceChildren(
    ...Object.values(ROLES[state.role].noteTypes).map((nt) =>
      makeChoice({ name: "noteType", value: nt.id, title: nt.label, description: nt.description, checked: nt.id === state.noteType })
    )
  );
}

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

/**
 * Shows only the "How Charted works" content for the current role
 * (elements with data-roles="..."), then renumbers the reference links
 * so [1], [2], ... always match the order of the visible Sources list.
 */
function applyRoleContent() {
  document.querySelectorAll("[data-roles]").forEach((el) => {
    el.hidden = !el.dataset.roles.split(" ").includes(state.role);
  });
  $("about-role").textContent = ROLES[state.role].label;

  const visibleSources = [...document.querySelectorAll(".sources li")].filter((li) => !li.hidden);
  const number = new Map(visibleSources.map((li, i) => [li.id, i + 1]));
  document.querySelectorAll('sup a[href^="#ref-"]').forEach((a) => {
    const n = number.get(a.getAttribute("href").slice(1));
    a.textContent = n ? `[${n}]` : "";
    a.setAttribute("aria-label", n ? `Source ${n}` : "");
  });
}

function onTemplateChanged() {
  renderSectionPreview();
  applyRoleContent();
  // Nurse and physician notes must be authenticated (NYS documentation standard).
  els.authorRequired.textContent = REQUIRES_AUTHENTICATION.has(state.role)
    ? "required (NYS documentation standard)"
    : "optional";
  // A draft written for the previous template no longer matches. Clear it so
  // it can't be reviewed or exported under the wrong role or note type.
  if (state.draft) clearDraft();
  updateGate();
  if (state.demoMode && state.demoLoaded && state.transcript === state.demoSampleText) loadDemoTranscript();
}

/** Removes the current draft and resets review + approval to their starting state. */
function clearDraft() {
  state.draft = null;
  state.review = { flagChecked: [] };
  state.reviewed = false;
  const note = document.createElement("p");
  note.className = "placeholder-text";
  note.textContent = `Template changed to ${ROLES[state.role].label}: ${ROLES[state.role].noteTypes[state.noteType].label}. Click \u201cGenerate draft note\u201d to create a new draft.`;
  els.draftPanel.replaceChildren(note);
  const t = document.createElement("p");
  t.className = "placeholder-text";
  t.textContent = "Your transcript will appear here.";
  els.transcriptPanel.replaceChildren(t);
  els.reviewTools.hidden = true;
  els.flagList.replaceChildren();
  els.reviewedCheck.checked = false;
  els.reviewedCheck.disabled = true;
  els.copyBtn.disabled = true;
  els.downloadBtn.disabled = true;
  els.gateReason.textContent = "Generate a draft first.";
  els.gateReason.classList.remove("is-ok");
  els.exportStatus.textContent = "";
  els.generateError.hidden = true;
}

els.roleOptions.addEventListener("change", (e) => {
  state.role = e.target.value;
  state.noteType = defaultNoteType(state.role);
  renderNoteTypes();
  onTemplateChanged();
});

els.noteTypeOptions.addEventListener("change", (e) => {
  state.noteType = e.target.value;
  onTemplateChanged();
});

// ═════════════════════════════════════════════════════════════════════════
// STEP 2: Dictation + transcript
// ═════════════════════════════════════════════════════════════════════════
// The <textarea> is the single source of truth for the transcript. Speech
// recognition only APPENDS finalized text, so the user can always correct
// recognition mistakes before anything is sent to the AI.

function showDictationStatus(message, isError = false) {
  els.dictationStatus.textContent = message;
  els.dictationStatus.hidden = !message;
  els.dictationStatus.classList.toggle("is-error", isError);
}

function syncTranscript() {
  state.transcript = els.transcriptInput.value;
  const words = state.transcript.trim().split(/\s+/).filter(Boolean).length;
  els.wordCount.textContent = `${words} word${words === 1 ? "" : "s"}`;
  updateGenerateButton();
}

function appendToTranscript(text) {
  if (!text) return;
  const current = els.transcriptInput.value;
  const needsSpace = current && !/\s$/.test(current);
  els.transcriptInput.value = current + (needsSpace ? " " : "") + text;
  syncTranscript();
}

function setListeningUI(listening) {
  els.micBtn.setAttribute("aria-pressed", String(listening));
  els.micBtnLabel.textContent = listening ? "Stop dictation" : "Start dictation";
  els.speechLang.disabled = listening;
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
  els.dictationControls.hidden = true;
  els.speechUnsupported.hidden = false;
} else {
  els.micBtn.addEventListener("click", () => {
    if (els.micBtn.getAttribute("aria-pressed") === "true") {
      dictation.stop();
    } else {
      els.dictationStatus.classList.remove("is-error");
      showDictationStatus("");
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

// ═════════════════════════════════════════════════════════════════════════
// DEMO MODE
// ═════════════════════════════════════════════════════════════════════════
// The transcript box starts EMPTY, and dictation and typing still work, so
// visitors can try speech-to-text. "Load sample case" fills in the fictional
// sample for the chosen role and note type, and Generate returns that
// sample's pre-written draft. For any other text, Generate explains that
// live AI drafting isn't available here, instead of showing a draft that
// doesn't match what was said. Honesty matters more than a flashy demo.

const PLACEHOLDER_LIVE = "Press Start dictation and speak, or type/paste a fictional case here.";
const PLACEHOLDER_DEMO = "Dictate or type to try speech-to-text, or click \u201cLoad sample case\u201d for a fictional example with a pre-written draft.";

function loadDemoTranscript() {
  const demo = getDemoCase(state.role, state.noteType);
  els.transcriptInput.value = demo ? demo.transcript : "";
  state.demoLoaded = Boolean(demo);
  state.demoSampleText = demo ? demo.transcript : "";
  els.loadSampleBtn.textContent = "Reload sample case";
  syncTranscript();
}

els.loadSampleBtn.addEventListener("click", loadDemoTranscript);

function setDemoMode(on, { keepText = false } = {}) {
  state.demoMode = on;
  els.demoToggle.checked = on;
  if (on) {
    if (els.micBtn.getAttribute("aria-pressed") === "true") dictation?.stop();
    if (!keepText) els.transcriptInput.value = "";
    state.demoLoaded = false;
    els.loadSampleBtn.textContent = "Load sample case";
    els.loadSampleBtn.hidden = false;
    els.transcriptInput.placeholder = PLACEHOLDER_DEMO;
    syncTranscript();
    els.demoNotice.textContent = state.serverAvailable
      ? "Demo mode: choose a role and note type, then click \u201cLoad sample case\u201d. Generate shows a pre-written draft, so no AI runs. You can still dictate or type to try speech-to-text."
      : "Try dictating or typing to see speech-to-text in action. To see a full draft, choose a role and note type, then click \u201cLoad sample case\u201d. The review, approval and export steps work fully.";
    els.demoNotice.hidden = false;
  } else {
    els.transcriptInput.value = "";
    state.demoLoaded = false;
    els.loadSampleBtn.hidden = true;
    els.transcriptInput.placeholder = PLACEHOLDER_LIVE;
    syncTranscript();
    els.demoNotice.hidden = true;
  }
  showAiStatus();
}

els.demoToggle.addEventListener("change", () => setDemoMode(els.demoToggle.checked));

// ═════════════════════════════════════════════════════════════════════════
// AI GENERATION
// ═════════════════════════════════════════════════════════════════════════

function updateGenerateButton() {
  els.generateBtn.disabled = state.isGenerating || !state.transcript.trim();
}

let health = null;
let connecting = true; // true while the first health check is in progress

/** Shows which AI is configured next to the Generate button. */
async function showAiStatus() {
  const set = (text, ready) => {
    els.aiStatus.textContent = text;
    els.aiStatus.classList.toggle("is-ready", ready);
    els.aiStatus.classList.toggle("is-problem", !ready);
  };
  if (state.demoMode) return set("Demo mode: pre-written sample drafts", true);
  if (connecting) return set("Connecting to live AI… (the free online server can take up to a minute to wake up)", false);
  if (!health) return set("AI server not running. Start it with: npm start", false);
  const label = {
    claude: "Claude (cloud)",
    gemini: "Live AI: Google Gemini (cloud, free tier)",
    ollama: "Local AI",
  }[health.provider] ?? "AI";
  set(health.ready ? `${label} ready: ${health.model}` : `${label} not ready. ${health.message}`, health.ready);
}

function setGenerating(on) {
  state.isGenerating = on;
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

/** Shows a message above the review panels (red for errors, neutral for info). */
function showGenerateMessage(text, isError) {
  els.generateError.textContent = text;
  els.generateError.classList.toggle("is-error", isError);
  els.generateError.classList.toggle("is-info", !isError);
  els.generateError.hidden = false;
  els.generateError.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

els.generateBtn.addEventListener("click", async () => {
  els.generateError.hidden = true;

  // Demo mode + the visitor's own text: there is no AI to draft it, so say so.
  const sample = getDemoCase(state.role, state.noteType);
  if (state.demoMode && state.transcript.trim() !== (sample?.transcript ?? "").trim()) {
    showGenerateMessage(
      state.serverAvailable
        ? "Demo mode only drafts the sample cases. Turn demo mode off to draft your own text with the live AI, or click \u201cLoad sample case\u201d."
        : "Live AI drafting isn't available in this online demo. It runs on the presenter's own computer. To see how a draft and review work, click \u201cLoad sample case\u201d above.",
      false
    );
    return;
  }
  // Freeze a copy of what's being sent, so the side-by-side view shows
  // exactly the transcript the AI saw.
  const sentTranscript = state.transcript.trim();
  renderTranscript(els.transcriptPanel, sentTranscript);
  setGenerating(true);

  try {
    const result = state.demoMode
      ? await generateDemoNote(state.role, state.noteType)
      : await api.generateNote({ role: state.role, noteType: state.noteType, transcript: sentTranscript });
    state.draftAi = result.provider === "demo" ? "demo mode, pre-written sample" : `${result.provider}: ${result.model}`;
    showDraft(result.note);
    els.draftPanel.closest("section").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    showGenerateMessage(err.message, true);
  } finally {
    setGenerating(false);
  }
});

// ═════════════════════════════════════════════════════════════════════════
// STEP 3 + 4: Review, approve, export
// ═════════════════════════════════════════════════════════════════════════

function showDraft(note) {
  state.draft = note;
  state.review = { flagChecked: note.flags.map(() => false) };
  state.reviewed = false;
  renderReview({ draftPanel: els.draftPanel, flagList: els.flagList }, note, state.review, onReviewChange);
  els.reviewTools.hidden = false;
  els.exportStatus.textContent = "";
  updateGate();
}

/** Called after any edit or checkbox change in the review screen. */
function onReviewChange({ edited }) {
  // SAFEGUARD: editing after approval withdraws the approval.
  if (edited && state.reviewed) {
    state.reviewed = false;
    els.exportStatus.textContent = "The note changed, so please review and tick the box again.";
  }
  updateGate();
}

/** Enables the attestation checkbox and export buttons only when allowed. */
function updateGate() {
  if (!state.draft) return;
  const reasons = blockingReasons(state.draft, state.review);
  // NYS standard: nurse/physician entries must be authenticated by the author.
  if (REQUIRES_AUTHENTICATION.has(state.role) && !els.authorName.value.trim()) {
    reasons.push("enter your name and credentials (NYS documentation standard)");
  }
  const canAttest = reasons.length === 0;
  if (!canAttest) state.reviewed = false;

  els.reviewedCheck.disabled = !canAttest;
  els.reviewedCheck.checked = state.reviewed;
  els.gateReason.textContent = canAttest
    ? state.reviewed
      ? "Approved. You can now copy or download the note."
      : "Ready for your approval. [NOT STATED] items may remain if the information truly wasn't obtained."
    : `Before approving: ${reasons.join("; ")}.`;
  els.gateReason.classList.toggle("is-ok", canAttest);

  els.copyBtn.disabled = !state.reviewed;
  els.downloadBtn.disabled = !state.reviewed;
}

// Changing the name after approval also withdraws approval.
els.authorName.addEventListener("input", () => onReviewChange({ edited: true }));

els.reviewedCheck.addEventListener("change", () => {
  state.reviewed = els.reviewedCheck.checked;
  state.reviewedAt = new Date();
  els.exportStatus.textContent = "";
  updateGate();
});

function exportText() {
  const role = ROLES[state.role];
  return buildExportText(state.draft, {
    roleLabel: role.label,
    noteLabel: role.noteTypes[state.noteType].label,
    aiLabel: state.draftAi,
    reviewedAt: state.reviewedAt,
    author: els.authorName.value.trim(),
  });
}

els.copyBtn.addEventListener("click", async () => {
  if (!state.reviewed) return; // defense in depth: never export unreviewed notes
  const ok = await copyText(exportText());
  els.exportStatus.textContent = ok ? "Copied to clipboard." : "Copy failed. Try Download instead.";
});

els.downloadBtn.addEventListener("click", () => {
  if (!state.reviewed) return;
  const date = new Date().toISOString().slice(0, 10);
  downloadText(exportText(), `charted-${state.role}-${state.noteType}-${date}.txt`);
  els.exportStatus.textContent = "Downloaded.";
});

// ═════════════════════════════════════════════════════════════════════════
// START-UP
// ═════════════════════════════════════════════════════════════════════════

renderRoles();
renderNoteTypes();
onTemplateChanged();
syncTranscript();

(async () => {
  showAiStatus(); // "Connecting to live AI…"
  try {
    health = await api.getHealth();
    state.serverAvailable = true;
    connecting = false;
  } catch {
    connecting = false;
    // No server (e.g. the GitHub Pages copy): demo mode is the only option.
    state.serverAvailable = false;
    els.demoToggle.disabled = true;
    els.demoToggle.closest(".switch").hidden = true; // a locked switch is confusing
    $("online-demo-label").hidden = false;
    setDemoMode(true, { keepText: true }); // never wipe what the visitor already typed
  }
  showAiStatus();
})();
