/**
 * server.js — A minimal Express web server.
 *
 * It does two jobs:
 *   1. Serves the frontend (everything in /public).
 *   2. Provides two API routes:
 *        GET  /api/health         → which AI is configured, and whether it's ready
 *        POST /api/generate-note  → transcript in, draft note out
 *
 * WHY A BACKEND AT ALL? Secrets and AI calls belong on a server, not in
 * the browser. Anything in browser JavaScript can be read by anyone who
 * opens DevTools. With Claude, the API key lives only in .env on this
 * server. With Ollama, the server is the bridge to the local model.
 *
 * PRIVACY: no database, no file writes, and request bodies are never logged.
 */

import "dotenv/config"; // loads .env into process.env. Must be the first import.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateNote, PROVIDER, MODEL } from "./generateNote.js";
import { checkOllama } from "./providers/ollama.js";
import { NoteError } from "./errors.js";

const app = express();
const PORT = process.env.PORT || 3000;
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

app.use(express.json({ limit: "100kb" })); // parse JSON bodies; reject anything huge
app.use(express.static(publicDir));        // serve index.html, styles.css, js/*

// ── Health check: lets the UI show "AI ready" or a setup hint ──
app.get("/api/health", async (_req, res) => {
  let status;
  if (PROVIDER === "claude") {
    status = process.env.ANTHROPIC_API_KEY
      ? { ready: true }
      : { ready: false, message: "ANTHROPIC_API_KEY is missing from .env." };
  } else {
    status = await checkOllama();
  }
  res.json({ provider: PROVIDER, model: MODEL, ...status });
});

// ── Generate a draft note ──
app.post("/api/generate-note", async (req, res) => {
  try {
    const { role, noteType, transcript } = req.body ?? {};
    const result = await generateNote({ role, noteType, transcript });
    res.json(result);
  } catch (err) {
    if (err instanceof NoteError) {
      res.status(err.status).json({ error: err.message });
    } else {
      // Unexpected bug: log the error type only (never the request body, which could contain patient data).
      console.error("Unexpected error:", err.name, err.message);
      res.status(500).json({ error: "Something went wrong on the server." });
    }
  }
});

app.listen(PORT, () => {
  // Chrome, Edge and Firefox treat any "*.localhost" name as this computer,
  // so http://charted.localhost works with no extra setup.
  const portPart = String(PORT) === "80" ? "" : `:${PORT}`;
  console.log(`Charted is running at http://charted.localhost${portPart}`);
  console.log(`AI provider: ${PROVIDER} (model: ${MODEL})`);
});
