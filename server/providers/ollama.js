/**
 * providers/ollama.js — Runs the note through a FREE local model with Ollama.
 *
 * Ollama (https://ollama.com) is a free app that runs open-weight AI models
 * on your own computer and exposes a small web API at http://localhost:11434.
 *
 * PRIVACY: with this provider the transcript never leaves your machine.
 * Our server talks to Ollama over localhost, and nothing is sent to a cloud AI company.
 *
 * We call Ollama's /api/chat endpoint with plain fetch() so every step is visible.
 */

import { NoteError } from "../errors.js";

const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
export const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "gemma3:12b";

/**
 * @param {object} args
 * @param {string} args.system  system prompt from prompts.js
 * @param {string} args.user    user message (wrapped transcript)
 * @param {object} args.schema  JSON schema the reply must match
 * @returns {Promise<object>}   parsed JSON note
 */
export async function generateWithOllama({ system, user, schema }) {
  let response;
  try {
    response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        stream: false,
        // `format` with a JSON schema = "structured outputs": Ollama constrains
        // the model so its reply is valid JSON in exactly this shape.
        format: schema,
        options: {
          // temperature 0 = always pick the most likely next word. For
          // documentation we want consistency, not creativity, and lower
          // temperature reduces random "creative" additions.
          temperature: 0,
          num_ctx: 8192, // room for the long system prompt + transcript + note
        },
      }),
      // Local models can be slow, especially the first request (model loading).
      signal: AbortSignal.timeout(180_000),
    });
  } catch (err) {
    if (err.name === "TimeoutError") {
      throw new NoteError(504, "The local model took too long (over 3 minutes). Try a shorter transcript or a smaller model.");
    }
    throw new NoteError(503, "Can't reach Ollama. Make sure the Ollama app is running, then try again.");
  }

  if (!response.ok) {
    const detail = await response.text();
    if (response.status === 404 && detail.includes("not found")) {
      throw new NoteError(503, `The model "${OLLAMA_MODEL}" isn't downloaded yet. In Terminal run: ollama pull ${OLLAMA_MODEL}`);
    }
    throw new NoteError(502, `Ollama returned an error (${response.status}).`);
  }

  const data = await response.json();
  try {
    return JSON.parse(data.message.content);
  } catch {
    throw new NoteError(502, "The local model returned output that wasn't valid JSON. Please try again.");
  }
}

/** Reports whether Ollama is running and the model is downloaded (used by /api/health). */
export async function checkOllama() {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(3000) });
    const { models = [] } = await res.json();
    const installed = models.some((m) => m.name === OLLAMA_MODEL || m.name === `${OLLAMA_MODEL}:latest`);
    return installed
      ? { ready: true }
      : { ready: false, message: `Ollama is running, but the model isn't downloaded. Run: ollama pull ${OLLAMA_MODEL}` };
  } catch {
    return { ready: false, message: "Ollama isn't running. Open the Ollama app (or run: ollama serve)." };
  }
}
