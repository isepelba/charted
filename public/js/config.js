/**
 * config.js — Where the browser finds the AI server.
 *
 * On your laptop (charted.localhost / localhost), the page and the server
 * are the same, so API_BASE is "" (same address).
 *
 * The GitHub Pages copy has no server of its own, so it calls the free
 * Render server instead. Paste your Render address below once it exists,
 * e.g. "https://charted-abcd.onrender.com" (no slash at the end).
 * If LIVE_API_URL is empty, the GitHub Pages copy runs in demo mode.
 */
export const LIVE_API_URL = "https://charted-2ebp.onrender.com";

const isGitHubPages = location.hostname.endsWith("github.io");
export const API_BASE = isGitHubPages ? LIVE_API_URL : "";

/** True when this copy of the page has no AI server it could reach. */
export const NO_SERVER_CONFIGURED = isGitHubPages && !LIVE_API_URL;
