/**
 * api.js — The only file in the browser that talks to our server.
 *
 * Notice what is NOT here: no API key and no AI provider URL. The browser
 * only knows about our own server (/api/...). That's how the key stays secret.
 */

/** Asks the server which AI is configured and whether it's ready. */
export async function getHealth() {
  const res = await fetch("/api/health");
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
    res = await fetch("/api/generate-note", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, noteType, transcript }),
    });
  } catch {
    throw new Error("Can't reach the server. Is it still running in Terminal?");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Server error (${res.status}).`);
  }
  return data;
}
