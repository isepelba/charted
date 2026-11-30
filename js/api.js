/**
 * api.js — The only file in the browser that talks to our server.
 *
 * Notice what is NOT here: no API key and no AI provider URL. The browser
 * only knows about our own server (/api/...). That's how the key stays secret.
 */

import { API_BASE, NO_SERVER_CONFIGURED } from "./config.js";

/** Asks the server which AI is configured and whether it's ready. */
export async function getHealth() {
  if (NO_SERVER_CONFIGURED) throw new Error("No server configured");
  // The free online server "sleeps" when unused and can take up to a minute to wake up.
  const res = await fetch(`${API_BASE}/api/health`, { signal: AbortSignal.timeout(75_000) });
  if (!res.ok) throw new Error("Server not reachable");
  return res.json(); // { provider, model, ready, message? }
}

/**
 * Sends the transcript to the server and returns { note, provider, model }.
 * Throws an Error with a user-friendly message if anything fails.
 */
export async function generateNote({ role, noteType, transcript }) {
  let res;
  try {
    res = await fetch(`${API_BASE}/api/generate-note`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, noteType, transcript }),
      signal: AbortSignal.timeout(150_000), // cold start (up to ~1 min) + AI drafting time
    });
  } catch {
    throw new Error(
      API_BASE
        ? "Can't reach the live AI server. The free server may still be waking up (this can take up to a minute). Please wait a moment and click Generate again."
        : "Can't reach the server. Is it still running in Terminal?"
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Server error (${res.status}).`);
  }
  return data;
}
