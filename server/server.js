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

// Render (and most hosts) sit behind a proxy; this lets req.ip be the visitor's real IP.
app.set("trust proxy", 1);

app.use(express.json({ limit: "100kb" })); // parse JSON bodies; reject anything huge

// ── CORS: let the GitHub Pages copy of the site call this server ──
// Only origins listed in ALLOWED_ORIGINS may call the API from a browser.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean);
app.use("/api", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ── Rate limiting: protects the free AI quota on a public site ──
// Simple in-memory counters (reset when the server restarts). No personal
// data is stored; IP addresses are only used as counter keys for one hour.
const PER_IP_PER_HOUR = Number(process.env.RATE_LIMIT_PER_HOUR || 15);
const TOTAL_PER_DAY = Number(process.env.RATE_LIMIT_PER_DAY || 300);
const ipHits = new Map();
let dayCount = 0;
let dayStart = Date.now();
function rateLimit(req, res, next) {
  const now = Date.now();
  if (now - dayStart > 24 * 3600_000) { dayStart = now; dayCount = 0; }
  const entry = ipHits.get(req.ip);
  const recent = (entry ?? []).filter((t) => now - t < 3600_000);
  if (recent.length >= PER_IP_PER_HOUR) {
    return res.status(429).json({ error: "You've reached the hourly limit for live AI drafts. Please try again later, or use a sample case." });
  }
  if (dayCount >= TOTAL_PER_DAY) {
    return res.status(429).json({ error: "The live AI has reached today's usage limit. Please try again tomorrow, or use a sample case." });
  }
  recent.push(now);
  ipHits.set(req.ip, recent);
  dayCount += 1;
  next();
}
app.use(express.static(publicDir));        // serve index.html, styles.css, js/*

// ── Health check: lets the UI show "AI ready" or a setup hint ──
app.get("/api/health", async (_req, res) => {
  let status;
  if (PROVIDER === "claude" || PROVIDER === "gemini") {
    const keyName = PROVIDER === "claude" ? "ANTHROPIC_API_KEY" : "GEMINI_API_KEY";
    status = process.env[keyName] ? { ready: true } : { ready: false, message: `${keyName} is missing.` };
  } else {
    status = await checkOllama();
  }
  res.json({ provider: PROVIDER, model: MODEL, ...status });
});

// ── Generate a draft note ──
app.post("/api/generate-note", rateLimit, async (req, res) => {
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
