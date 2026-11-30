/**
 * templates.js — Role and note-type definitions for the FRONTEND.
 *
 * Why this file exists:
 *   Each clinical role writes different kinds of notes. Instead of hard-coding
 *   options in the HTML, we describe them here as data. The UI is generated
 *   from this data, so adding a new role or template means editing ONE object.
 *
 * Important:
 *   The `id` values here (e.g. "emt", "chart") must match the keys used in
 *   server/prompts.js. The frontend only shows labels and section names;
 *   the detailed instructions for the AI live on the server in prompts.js.
 */

export const ROLES = {
  emt: {
    id: "emt",
    label: "EMT / Paramedic",
    description: "Prehospital patient care report (PCR) narrative",
    noteTypes: {
      // Listed first, so it's the default for EMTs.
      narrative: {
        id: "narrative",
        label: "Narrative (agency template)",
        description: "Your agency's standard narrative, from dispatch to return to service",
        sections: ["Narrative"],
        // A single-section note, so the preview shows its paragraph outline instead.
        outline: [
          "Dispatch & arrival",
          "Patient contact & vitals",
          "ALS intercept (if any)",
          "Transport & transfer of care, or refusal",
          "Return to service",
        ],
      },
      chart: {
        id: "chart",
        label: "CHART narrative",
        description: "Chief complaint, History, Assessment, Rx (treatment), Transport",
        sections: ["Chief Complaint", "History", "Assessment", "Rx (Treatment)", "Transport"],
      },
      soap: {
        id: "soap",
        label: "SOAP (prehospital)",
        description: "Subjective, Objective, Assessment, Plan",
        sections: ["Subjective", "Objective", "Assessment", "Plan / Transport"],
      },
    },
  },

  nurse: {
    id: "nurse",
    label: "Nurse",
    description: "Shift handoff or assessment note, NYS documentation standards",
    noteTypes: {
      sbar: {
        id: "sbar",
        label: "SBAR handoff",
        description: "Situation, Background, Assessment, Recommendation",
        sections: ["Situation", "Background", "Assessment", "Recommendation"],
      },
      dar: {
        id: "dar",
        label: "DAR focus note",
        description: "Data, Action, Response (organized around one focus)",
        sections: ["Focus", "Data", "Action", "Response"],
      },
    },
  },

  physician: {
    id: "physician",
    label: "Physician",
    description: "Encounter / progress note, NYS documentation standards",
    noteTypes: {
      soap: {
        id: "soap",
        label: "SOAP note",
        description: "Subjective, Objective, Assessment, Plan",
        sections: ["Subjective", "Objective", "Assessment", "Plan"],
      },
    },
  },
};

/** Returns the first note type for a role (used as the default selection). */
export function defaultNoteType(roleId) {
  return Object.keys(ROLES[roleId].noteTypes)[0];
}

/** Roles whose notes must be authenticated (name + credentials) before approval, per NYS standards. */
export const REQUIRES_AUTHENTICATION = new Set(["nurse", "physician"]);
