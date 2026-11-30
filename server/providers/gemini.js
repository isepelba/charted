/**
 * providers/gemini.js — Runs the note through Google's Gemini API (free tier).
 *
 * Used by the ONLINE version of Charted (hosted on Render), so visitors can
 * get live AI drafts without anyone paying for an API. Selected with
 * AI_PROVIDER=gemini and a GEMINI_API_KEY from Google AI Studio.
 *
 * PRIVACY TRADEOFF (say this in the presentation): on the free tier, Google
 * may use submitted content to improve its products. That's acceptable for
 * fictional cases and unacceptable for real patient data, which would need
 * a paid, HIPAA-eligible service under a business associate agreement.
 *
 * The same prompt (prompts.js) and the same code checks (verify.js) are used
 * as with the local model. Only the "engine" changes.
 */

import { NoteError } from "../errors.js";

// "-latest" names are Google's aliases for the current models, so the app keeps
// working when Google releases new versions. Flash-Lite is the default because
// it answers in seconds (important for a live demo); full Flash is the backup.
// You can pin specific models with GEMINI_MODEL / GEMINI_FALLBACK_MODEL.
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-latest";
const GEMINI_URL = process.env.GEMINI_URL || "https://generativelanguage.googleapis.com/v1beta/models"; // overridable for tests

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Temporary "busy" errors worth retrying: 500 (internal), 503 (overloaded), 504 (timeout).
const RETRYABLE = new Set([500, 503, 504]);

/**
 * Free-tier reliability. Two kinds of temporary failure:
 *   • 503 "overloaded": retry the main model once after a short pause.
 *   • Too slow (timeout): don't wait again; switch to the backup model.
 * If the backup model also fails, give up with a clear message. The total
 * worst-case wait (~90 s) stays below the browser's 150 s limit.
 */
export async function generateWithGemini(prompt) {
  if (!process.env.GEMINI_API_KEY) {
    throw new NoteError(503, "AI_PROVIDER is set to gemini, but GEMINI_API_KEY is missing.");
  }
  const plan = [
    { model: GEMINI_MODEL, wait: 0, timeout: 45_000 },
    { model: GEMINI_MODEL, wait: 2_000, timeout: 45_000, onlyAfterBusy: true },
    { model: GEMINI_FALLBACK_MODEL, wait: 0, timeout: 40_000 },
  ];
  let lastFailure = null; // "busy" or "slow"
  for (const step of plan) {
    if (step.onlyAfterBusy && lastFailure !== "busy") continue; // after a timeout, go straight to the backup
    if (step.wait) await sleep(step.wait);
    try {
      return await callGemini(step.model, prompt, step.timeout);
    } catch (err) {
      if (!err.retryKind) throw err; // e.g. bad key: retrying won't help
      lastFailure = err.retryKind;
    }
  }
  // Every attempt failed. (The server log shows each status code.)
  throw new NoteError(
    503,
    lastFailure === "slow"
      ? "Google's free AI is responding too slowly right now. Please try again in a minute, or try a sample case."
      : "Google's free AI service is busy right now. Please wait a minute and click Generate again, or try a sample case."
  );
}

async function callGemini(model, { system, user, schema }, timeoutMs) {
  let response;
  try {
    response = await fetch(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY, // sent server-side only, never to the browser
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [
          {
            role: "user",
            // The schema is also spelled out in the prompt, so the reply has the
            // exact shape verify.js expects.
            parts: [{ text: `${user}\n\nReturn only JSON that matches this JSON schema:\n${JSON.stringify(schema)}` }],
          },
        ],
        generationConfig: {
          temperature: 0,                       // consistency over creativity
          responseMimeType: "application/json", // reply must be JSON
          maxOutputTokens: 4096, // a note is well under this; a lower cap keeps replies fast
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err.name === "TimeoutError") {
      console.error(`Gemini timeout after ${timeoutMs / 1000}s (model ${model})`);
      const slow = new NoteError(504, "slow");
      slow.retryKind = "slow";
      throw slow;
    }
    if (err instanceof NoteError) throw err;
    throw new NoteError(503, "Can't reach the Gemini API right now. Please try again.");
  }

  if (!response.ok) {
    // Log the status for debugging (never the request body, which contains the transcript).
    console.error(`Gemini error: HTTP ${response.status} (model ${model})`);
    if (RETRYABLE.has(response.status)) {
      const err = new NoteError(503, "busy");
      err.retryKind = "busy";
      throw err;
    }
    // Map common failures to plain-language messages (never expose raw API errors).
    if (response.status === 400 || response.status === 403) {
      throw new NoteError(500, "The AI service rejected the request. The API key may be invalid or missing permissions.");
    }
    if (response.status === 404) {
      throw new NoteError(500, `The model "${model}" wasn't found. Set GEMINI_MODEL to a current model name from Google AI Studio.`);
    }
    if (response.status === 429) {
      throw new NoteError(429, "The free AI quota is used up for now. Please try again in a few minutes, or use a sample case.");
    }
    throw new NoteError(502, `The AI service returned an error (${response.status}). Please try again.`);
  }

  const data = await response.json();

  if (data.promptFeedback?.blockReason) {
    throw new NoteError(422, "The AI service declined this request. Try rephrasing the fictional case.");
  }
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new NoteError(502, "The note was cut off because it was too long. Try a shorter transcript.");
  }
  if (candidate?.finishReason === "SAFETY") {
    throw new NoteError(422, "The AI service declined this request. Try rephrasing the fictional case.");
  }

  const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    return JSON.parse(text);
  } catch {
    throw new NoteError(502, "The AI returned output that wasn't valid JSON. Please try again.");
  }
}
