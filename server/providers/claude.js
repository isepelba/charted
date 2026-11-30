/**
 * providers/claude.js — OPTIONAL: runs the note through Claude (Anthropic API).
 *
 * Only used when .env has AI_PROVIDER=claude and an ANTHROPIC_API_KEY.
 * The API is paid per use, so the free default is the local Ollama provider.
 * Claude is included so the app can be switched to a more capable model,
 * and so the two can be compared, without changing any other code.
 *
 * PRIVACY: with this provider the transcript IS sent to Anthropic's servers.
 * Real patient data would require a HIPAA-eligible setup with a signed
 * business associate agreement (BAA).
 */

import Anthropic from "@anthropic-ai/sdk";
import { NoteError } from "../errors.js";

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

// Created lazily so the app still starts when no key is configured.
let client = null;

// These models support server-side "fallbacks": if the model declines a
// request on safety grounds, the API automatically retries on another model.
const SUPPORTS_FALLBACKS = /^claude-(opus-5|sonnet-5-5|fable-5)/;

export async function generateWithClaude({ system, user, schema }) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new NoteError(503, "AI_PROVIDER is set to claude, but ANTHROPIC_API_KEY is missing from .env.");
  }
  client ??= new Anthropic(); // reads ANTHROPIC_API_KEY from the environment

  const request = {
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    system,
    messages: [{ role: "user", content: user }],
    output_config: {
      effort: "medium",                            // how much the model "thinks" before answering
      format: { type: "json_schema", schema },     // structured outputs: reply must match the schema
    },
  };
  if (SUPPORTS_FALLBACKS.test(CLAUDE_MODEL)) {
    request.betas = ["server-side-fallback-2026-07-01"];
    request.fallbacks = "default";
  }

  let response;
  try {
    response = await client.beta.messages.create(request);
  } catch (err) {
    // Most specific error types first. Messages are safe to show users.
    if (err instanceof Anthropic.AuthenticationError) throw new NoteError(500, "The Anthropic API key is invalid. Check ANTHROPIC_API_KEY in .env.");
    if (err instanceof Anthropic.RateLimitError) throw new NoteError(429, "Too many requests to Claude. Wait a moment and try again.");
    if (err instanceof Anthropic.BadRequestError) throw new NoteError(400, "Claude rejected the request (bad request). Check the model name in .env.");
    if (err instanceof Anthropic.APIConnectionError) throw new NoteError(503, "Can't reach the Anthropic API. Check your internet connection.");
    if (err instanceof Anthropic.APIError) throw new NoteError(502, `Anthropic API error (${err.status}).`);
    throw err;
  }

  if (response.stop_reason === "refusal") {
    throw new NoteError(422, "The model declined this request. Try rephrasing the fictional case.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new NoteError(502, "The note was cut off because it was too long. Try a shorter transcript.");
  }

  const text = response.content.find((b) => b.type === "text")?.text;
  try {
    return JSON.parse(text);
  } catch {
    throw new NoteError(502, "Claude returned output that wasn't valid JSON. Please try again.");
  }
}
