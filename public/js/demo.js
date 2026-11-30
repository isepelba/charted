/**
 * demo.js — Demo mode: works with no AI, no server, and no microphone.
 *
 * Why it exists:
 *   1. Presentation safety net: if Wi-Fi, the microphone, or the local AI
 *      fails during a live demo, demo mode still shows the whole workflow.
 *   2. Shareable online version: the GitHub Pages copy of Charted has no
 *      AI server, so it runs in demo mode automatically.
 *
 * The cases (demo-data.js) are fictional and were run through the REAL
 * verifier (server/verify.js) by scripts/build-demo.mjs, so the flags
 * shown are what the live pipeline produces for those drafts.
 */

import { DEMO_CASES } from "./demo-data.js";

/** Returns the demo case for a role + note type, or null. */
export function getDemoCase(role, noteType) {
  return DEMO_CASES[`${role}.${noteType}`] ?? null;
}

/**
 * Pretends to call the AI: waits briefly (so the loading state is visible),
 * then returns a deep copy of the pre-written draft. The copy matters
 * because the review screen edits the note in place.
 */
export async function generateDemoNote(role, noteType) {
  const demo = getDemoCase(role, noteType);
  if (!demo) throw new Error("No demo case exists for this note type.");
  await new Promise((resolve) => setTimeout(resolve, 1200));
  return { note: structuredClone(demo.note), provider: "demo", model: "pre-written sample" };
}
