/**
 * scripts/build-demo.mjs — Builds public/js/demo-data.js for DEMO MODE.
 *
 * Each demo case is a FICTIONAL transcript plus a hand-written "AI draft".
 * We run every draft through the real verifier (server/verify.js), so the
 * flags shown in demo mode are exactly what the live app would produce.
 * Some drafts contain a deliberate AI-style mistake (e.g. an invented
 * respiratory rate) so the demo shows the safety checks catching it.
 *
 * Run with:  node scripts/build-demo.mjs
 */
import fs from "node:fs";
import { verifyNote } from "../server/verify.js";
import { getTemplateHeadings } from "../server/prompts.js";

const flag = (excerpt, reason, category) => ({ excerpt, reason, category });

const cases = {
  "emt.narrative": {
    transcript:
      "Unit 3 priority 2 for a 21 year old male, chest pain. Found sitting on a bench outside the gym, DPS on scene. He said the pain started about an hour ago while lifting, sharp, worse when he breathes in, denies shortness of breath. He uses an albuterol inhaler and maybe Flovent, he wasn't sure. BP 132 over 84, pulse 96, SpO2 98 percent. Transported priority 3, care to RN Garcia.",
    raw: {
      sections: [{
        heading: "Narrative",
        content:
`SUA3 was dispatched priority 2 to the listed address for a 21 y/o male with chest pain. SUA3 responded and arrived on scene without incident or delay. [CONFIRM] Upon arrival patient was found sitting on a bench outside the gym. DPS was on scene. Patient was speaking, indicating an open and patent airway. Airway, breathing, and circulation appeared intact. [CONFIRM]

Patient stated the pain began approximately one hour prior while lifting, described as sharp and worse on inspiration, and denied shortness of breath. Patient reported using an albuterol inhaler and possibly Flovent [REVIEW: patient unsure of this medication]. Vitals were assessed: BP 132/84, HR 96, RR 18, SpO2 98%. Patient was assisted onto the stretcher and all appropriate buckles were secured. [CONFIRM] Patient was moved to the ambulance without incident or delay. [CONFIRM]

SUA3 transported priority 3 to the listed hospital. Throughout transport patient was continuously reassessed. [CONFIRM] Vitals were reassessed as listed. [CONFIRM] SUA3 arrived at the hospital without incident or delay. [CONFIRM] SUA moved patient into the hospital on the stretcher. [CONFIRM] Patient was assisted onto the hospital bed and care was transferred to RN Garcia.

SUA3 returned to service without incident or delay. [CONFIRM]

SUID: [NOT STATED]`,
      }],
      flags: [flag("possibly Flovent", "Patient was unsure whether he takes this medication.", "medication_name")],
      not_stated: ["Narrative: SUID"],
    },
  },

  "emt.chart": {
    transcript:
      "Responded to a 67 year old female who fell in the bathroom at home. She says she slipped on the wet floor, didn't pass out, and hit her left hip. Pain 8 out of 10 in the left hip, can't bear weight. History of high blood pressure and a-fib, takes hydralazine and Eliquis. No known allergies. Alert and oriented times 4, GCS 15. BP 148 over 92, heart rate 88 irregular, sat 97 on room air. Left leg shortened and rotated. Splinted with pillows, gave fentanyl 50 micrograms IV. Pain down to 5 out of 10. Transported routine to County General, no changes en route.",
    raw: {
      sections: [
        { heading: "Chief Complaint", content: "67 y/o female c/o left hip pain after a fall at home." },
        { heading: "History", content: "Pt states she slipped on a wet bathroom floor and struck her left hip. Pt denies loss of consciousness. Onset time of the fall was not given. Pt has a history of hypertension and atrial fibrillation and takes hydralazine [REVIEW: sound-alike with hydroxyzine, confirm medication] and Eliquis. Pt reports no known allergies.\n[NOT STATED]: onset/timing, last oral intake." },
        { heading: "Assessment", content: "Pt alert and oriented x4, GCS 15. Pain 8/10 in the left hip; pt unable to bear weight. Left leg shortened and rotated. BP 148/92, HR 88 irregular, RR 16, SpO2 97% on room air." },
        { heading: "Rx (Treatment)", content: "Left leg splinted with pillows. Fentanyl 50 micrograms IV administered (time [NOT STATED]). Pain decreased to 5/10 after treatment." },
        { heading: "Transport", content: "Pt transported routine to County General with no changes en route.\n[NOT STATED]: handoff / transfer of care." },
      ],
      flags: [flag("hydralazine", "Sound-alike medication (hydralazine vs hydroxyzine). Confirm with the patient's medication list.", "medication_name")],
      not_stated: ["History: Onset/timing", "History: Last oral intake", "Rx (Treatment): medication time", "Transport: Handoff / transfer of care"],
    },
  },

  "emt.soap": {
    transcript:
      "Called for a 45 year old male, confused at work. Coworker says he's diabetic and skipped lunch. Blood sugar 42. Alert but confused, GCS 14. BP 124 over 80, pulse 104, resp 16, sat 99. Gave oral glucose, one tube. Rechecked sugar 96 after 10 minutes, now alert and oriented. Transported to St. Luke's, priority 3, report given to the triage nurse.",
    raw: {
      sections: [
        { heading: "Subjective", content: "45 y/o male with altered mental status at work. Per coworker, pt is diabetic and skipped lunch.\n[NOT STATED]: onset/timing, past medical history beyond diabetes, current medications, allergies." },
        { heading: "Objective", content: "Pt alert but confused, GCS 14. BGL 42. BP 124/80, HR 104, RR 16, SpO2 99%." },
        { heading: "Assessment", content: "[NOT STATED]" },
        { heading: "Plan / Transport", content: "Oral glucose, one tube [REVIEW: dose in grams not stated], administered PO. BGL rechecked after 10 minutes: 96; pt now alert and oriented. Pt transported priority 3 to St. Luke's; report given to the triage nurse." },
      ],
      flags: [flag("one tube", "The glucose dose was given as 'one tube' with no amount in grams.", "dose_or_unit")],
      not_stated: ["Subjective: Onset/timing", "Subjective: Current medications", "Subjective: Allergies", "Assessment: Field impression"],
    },
  },

  "nurse.sbar": {
    transcript:
      "Room 412, Ana Ruiz, post-op day 1 from a right knee replacement. History of type 2 diabetes, allergic to penicillin, full code. Vitals at 1800: temp 100.4, heart rate 102, BP 118 over 70, resp 20, sat 95 on 2 liters. Pain 6 out of 10, got oxycodone 5 at 1600. Incision has some redness, dressing is dry. IV in the left forearm, saline running at 75. Need to recheck temp at 2000, and the surgeon wants a call if it's over 101. Blood sugar check due at 2100.",
    raw: {
      sections: [
        { heading: "Situation", content: "Date/time of note: [NOT STATED]. Ana Ruiz, Room 412, post-op day 1 after right knee replacement, now with a low-grade temperature of 100.4 and HR 102." },
        { heading: "Background", content: "Admitted for right knee replacement. History of type 2 diabetes. Allergy: penicillin. Code status: full code." },
        { heading: "Assessment", content: "VS at 1800: T 100.4, HR 102, BP 118/70, RR 20, SpO2 95% on 2 L. Pain 6/10; oxycodone 5 [REVIEW: unit not stated] given at 1600. Incision with some redness; dressing dry. IV in the left forearm with saline infusing at 75 [REVIEW: rate unit not stated]." },
        { heading: "Recommendation", content: "Recheck temperature at 2000 and notify the surgeon if it is over 101. Blood glucose check due at 2100." },
      ],
      flags: [
        flag("oxycodone 5", "Dose given without a unit.", "dose_or_unit"),
        flag("saline infusing at 75", "Infusion rate given without a unit.", "dose_or_unit"),
      ],
      not_stated: ["Situation: Date and time of note"],
    },
  },

  "nurse.dar": {
    transcript:
      "Focus is acute pain. Patient says her abdominal pain is a 7 out of 10, cramping. She's guarding and grimacing. BP 136 over 88, pulse 94. Gave morphine 2 milligrams IV at 1415 per PRN order. Repositioned to her left side. Rechecked at 1445, pain 3 out of 10, resting comfortably.",
    raw: {
      sections: [
        { heading: "Focus", content: "Acute pain.\n[NOT STATED]: date and time of note." },
        { heading: "Data", content: "Pt reports abdominal pain 7/10, described as cramping. Pt observed guarding and grimacing. BP 136/88, HR 94." },
        { heading: "Action", content: "Morphine 2 mg IV administered at 1415 per PRN order. Pt repositioned to her left side.\n[NOT STATED]: provider notified." },
        { heading: "Response", content: "Reassessed at 1445: pain 3/10, pt resting comfortably." },
      ],
      flags: [],
      not_stated: ["Focus: Date and time of note", "Action: Provider notified"],
    },
  },

  "physician.soap": {
    transcript:
      "Follow-up visit, 58 year old man with hypertension. He says he's been taking lisinopril 20 daily, gets occasional morning headaches, no chest pain or shortness of breath. Home readings around the 150s over 90s. Today BP 152 over 94, pulse 76. Heart regular, lungs clear. BMP last month was normal. Assessment: uncontrolled hypertension. Plan: increase lisinopril to 40 daily, recheck BMP in 2 weeks, follow up in 1 month, low-salt diet.",
    raw: {
      sections: [
        { heading: "Subjective", content: "58 y/o male presents for follow-up of hypertension. Reports adherence to lisinopril 20 [REVIEW: unit not stated] daily. Endorses occasional morning headaches. Denies chest pain and shortness of breath. Home BP readings approximately 150s/90s.\n[NOT STATED]: date and time of encounter, allergies, past medical history beyond hypertension." },
        { heading: "Objective", content: "BP 152/94, HR 76. Cardiac: regular rhythm. Lungs: clear. BMP last month reported as normal (values not stated)." },
        { heading: "Assessment", content: "1. Hypertension, uncontrolled." },
        { heading: "Plan", content: "1. Increase lisinopril to 40 [REVIEW: unit not stated] daily.\n2. Recheck BMP in 2 weeks.\n3. Low-salt diet counseling.\n4. Follow up in 1 month." },
      ],
      flags: [
        flag("lisinopril 20", "Current dose given without a unit.", "dose_or_unit"),
        flag("lisinopril to 40", "New dose given without a unit.", "dose_or_unit"),
      ],
      not_stated: ["Subjective: Date and time of encounter", "Subjective: Allergies"],
    },
  },
};

const out = {};
for (const [key, c] of Object.entries(cases)) {
  const [role, noteType] = key.split(".");
  out[key] = { transcript: c.transcript, note: verifyNote(c.raw, c.transcript, getTemplateHeadings(role, noteType)) };
}

const file = `/**
 * demo-data.js — GENERATED by scripts/build-demo.mjs. Do not edit by hand.
 * Fictional demo cases (transcript + verified draft) used by demo mode.
 * All names, places and details are invented.
 */
export const DEMO_CASES = ${JSON.stringify(out, null, 2)};
`;
fs.writeFileSync(new URL("../public/js/demo-data.js", import.meta.url), file);
for (const [k, v] of Object.entries(out)) {
  console.log(k.padEnd(16), "flags:", v.note.flags.map((f) => `${f.source}/${f.category}`).join(", ") || "none");
}
