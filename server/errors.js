/**
 * errors.js — One error type for everything that can go wrong while generating a note.
 *
 * `status` is the HTTP status code sent to the browser, and `message` is
 * a plain-language explanation that is safe to show the user. Internal
 * details (stack traces, raw API errors) are never sent to the browser.
 */
export class NoteError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
