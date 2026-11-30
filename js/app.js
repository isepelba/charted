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
  const { sections } = ROLES[state.role].noteTypes[state.noteType];
  els.sectionPreview.replaceChildren(
    ...sections.map((s) => {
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

// ── Start-up ────────────────────────────────────────────────────────────
renderRoles();
renderNoteTypes();
renderSectionPreview();

// Exported so later modules (dictation, review, export) can share the same state.
export { state };
