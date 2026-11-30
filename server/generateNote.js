/**
 * generateNote.js — The single function that turns a transcript into a draft note.
 *
 * Pipeline:
 *   1. Validate the request (known role/template, non-empty, not too long).
 *   2. Build the prompt (prompts.js).
 *   3. Send it to the chosen AI provider (Ollama by default, or Claude).
 *   4. Check the result in code (verify.js).
 *
 * The provider is picked by AI_PROVIDER in .env, so switching AI models
 * means changing one line of configuration, not the code.
 *
 * PRIVACY: nothing here writes the transcript or note to disk, a database,
 * or the logs. Data exists only in memory for the length of the request.
 */

import { buildSystemPrompt, buildUserMessage, getTemplateHeadings, isValidSelection, NOTE_SCHEMA } from "./prompts.js";
import { verifyNote } from "./verify.js";
import { NoteError } from "./errors.js";
import { generateWithOllama, OLLAMA_MODEL } from "./providers/ollama.js";
import { generateWithClaude, CLAUDE_MODEL } from "./providers/claude.js";

export const PROVIDER = (process.env.AI_PROVIDER || "ollama").toLowerCase();
export const MODEL = PROVIDER === "claude" ? CLAUDE_MODEL : OLLAMA_MODEL;

// Upper limit on transcript size: about 20 minutes of dictation. Stops
// accidental (or deliberate) huge requests.
const MAX_TRANSCRIPT_CHARS = 20_000;

export async function generateNote({ role, noteType, transcript }) {
  // ── 1. Validate input (never trust what the browser sends) ──
  if (!isValidSelection(role, noteType)) {
    throw new NoteError(400, "Unknown role or note type.");
  }
  if (typeof transcript !== "string" || !transcript.trim()) {
    throw new NoteError(400, "The transcript is empty. Dictate or type a fictional case first.");
  }
  if (transcript.length > MAX_TRANSCRIPT_CHARS) {
    throw new NoteError(413, `The transcript is too long (max ${MAX_TRANSCRIPT_CHARS.toLocaleString()} characters).`);
  }

  // ── 2. Build the prompt ──
  const prompt = {
    system: buildSystemPrompt(role, noteType),
    user: buildUserMessage(transcript.trim()),
    schema: NOTE_SCHEMA,
  };

  // ── 3. Call the AI ──
  const raw = PROVIDER === "claude" ? await generateWithClaude(prompt) : await generateWithOllama(prompt);

  // ── 4. Verify in code ──
  const note = verifyNote(raw, transcript, getTemplateHeadings(role, noteType));

  return { note, provider: PROVIDER, model: MODEL };
}
