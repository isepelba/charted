# Charted

**Dictate. Draft. Review.** Charted is a student project for IAI 105 (Introduction to AI). It helps EMTs, nurses and physicians turn a dictated or typed description of a (fictional) case into a structured draft chart. An AI writes the draft; the clinician must review and approve it before it can be exported.

> ⚠️ **Demo only.** Use fictional data. Never enter real patient information. Not a medical device.

- **Online demo (demo mode, no live AI):** https://isepelba.github.io/clinical-dictation-assistant/
- **Live version:** runs on your own computer with a free local AI model (instructions below).

## What it does

1. Pick a role (EMT/Paramedic, Nurse, Physician) and a note type (EMS agency narrative, CHART, SOAP, SBAR, DAR).
2. Dictate with the browser's speech recognition, or type/paste.
3. The server sends the transcript to an AI model with role-specific instructions (`server/prompts.js`).
4. Code checks the AI's draft (`server/verify.js`), for example flagging any number not found in the transcript.
5. The clinician reviews: every flag must be ticked and every `[REVIEW]` / `[CONFIRM]` marker resolved before "I have reviewed this note" can be ticked. Only that unlocks **Copy** and **Download .txt**.

Nothing is stored: no database, no logs of transcripts, no browser storage. Refreshing the page erases everything.

## Project structure

```
public/            Frontend (plain HTML, CSS, JavaScript; no framework)
  index.html       Page layout, safety banner, ethics panel
  styles.css       Styling (accessible: contrast, 48px tap targets, focus rings)
  js/app.js        Main controller and state
  js/templates.js  Roles and note types shown in the UI
  js/dictation.js  Web Speech API wrapper
  js/api.js        Calls our server (no keys in the browser)
  js/review.js     Editable draft, highlights, approval gate
  js/export.js     Copy / download
  js/demo.js       Demo mode
  js/demo-data.js  Generated fictional demo cases
server/
  server.js        Express server: serves /public and the API
  generateNote.js  Pipeline: validate → prompt → AI → verify
  prompts.js       All AI instructions (layered prompt design)
  verify.js        Code-based checks of the AI output
  providers/       ollama.js (free, local, default) and claude.js (optional, paid)
scripts/
  build-demo.mjs   Rebuilds demo-data.js from the demo cases
```

## Run it on your computer

You need **Node.js 20+** (https://nodejs.org) and **Ollama** (https://ollama.com).

1. Download the free model (one time, about 8 GB):
   ```bash
   ollama pull gemma3:12b
   ```
2. In the project folder, install and configure:
   ```bash
   npm install
   cp .env.example .env
   ```
3. Start it:
   ```bash
   npm start
   ```
4. Open **http://charted.localhost:3000** (or http://localhost:3000) in Chrome.

Keep the Ollama app running in the menu bar. If the AI isn't available, switch on **Demo mode**.

### Settings (`.env`)

| Setting | Meaning |
|---|---|
| `AI_PROVIDER` | `ollama` (free, local, default) or `claude` (Anthropic API, paid) |
| `OLLAMA_MODEL` | Local model, e.g. `gemma3:12b` or the faster `gemma3:4b` |
| `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` | Only needed when `AI_PROVIDER=claude` |
| `PORT` | Web server port (default 3000) |

## Online demo (GitHub Pages)

The `gh-pages` branch holds a copy of `public/`. With no AI server behind it, the page switches to demo mode automatically. To update it after changing `public/`:

```bash
git subtree push --prefix public origin gh-pages
```

## Limits and ethics

See the **How Charted works and its limits** section on the page: speech-recognition errors, accent bias, audio leaving the device, AI hallucination, template boilerplate, HIPAA/BAA, recording consent, and local vs. cloud AI.

## AI assistance

This project was built with help from Claude (Anthropic) as a coding assistant. Design decisions, the EMS narrative template, and testing were done by the student.
