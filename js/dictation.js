/**
 * dictation.js — A small wrapper around the browser's Web Speech API.
 *
 * How browser speech recognition works:
 *   - Chrome/Edge expose it as `webkitSpeechRecognition`; Safari supports it too.
 *     Firefox does not support it at all (we fall back to typing).
 *   - The browser streams microphone audio to a recognition engine and fires
 *     `result` events. Each result is either:
 *        • INTERIM: a quick guess that may still change ("pain in the chess...")
 *        • FINAL:   the engine's settled answer ("pain in the chest")
 *     We show interim text greyed out and only commit final text.
 *
 * PRIVACY TRADEOFF (important for the ethics section):
 *   In many browsers recognition is NOT done on your device. Chrome, for
 *   example, sends the audio to Google's servers. Our app never receives
 *   or stores the audio, but the browser vendor might. That is why the UI
 *   warns users and why real deployments need a HIPAA-compliant
 *   speech service under a business associate agreement (BAA).
 *
 * This module knows nothing about the rest of the page. It just reports
 * events through callbacks, which keeps it easy to test and explain.
 */

// Use the standard name if it exists, otherwise Chrome/Safari's prefixed one.
const SpeechRecognitionImpl = window.SpeechRecognition || window.webkitSpeechRecognition;

/** True if this browser can do speech recognition at all. */
export const isSpeechSupported = Boolean(SpeechRecognitionImpl);

/** Plain-language explanations for the error codes the API can produce. */
const ERROR_MESSAGES = {
  "not-allowed": "Microphone permission was denied. Allow microphone access in your browser's site settings, or type instead.",
  "service-not-allowed": "Speech recognition is blocked in this browser. Please type or paste instead.",
  "no-speech": "No speech was detected. Check your microphone and try again.",
  "audio-capture": "No microphone was found. Please connect one or type instead.",
  network: "Speech recognition needs an internet connection (the browser sends audio to an online service). Please type instead.",
  "language-not-supported": "That language/accent setting isn't supported here. Try another one.",
};

/**
 * Creates a dictation controller.
 *
 * @param {object} callbacks
 * @param {(text: string) => void} callbacks.onFinal    finalized text chunk
 * @param {(text: string) => void} callbacks.onInterim  current in-progress guess ("" to clear)
 * @param {(listening: boolean) => void} callbacks.onListeningChange
 * @param {(message: string) => void} callbacks.onError
 */
export function createDictation({ onFinal, onInterim, onListeningChange, onError }) {
  if (!isSpeechSupported) {
    return null; // caller shows the typing-only fallback
  }

  const recognition = new SpeechRecognitionImpl();
  recognition.continuous = true;      // keep listening through pauses
  recognition.interimResults = true;  // give us live, in-progress text
  recognition.lang = "en-US";

  // `wantListening` is what the USER asked for. The browser sometimes stops on
  // its own after a few seconds of silence; if the user didn't press Stop,
  // we quietly restart so dictation feels continuous.
  let wantListening = false;

  recognition.onresult = (event) => {
    let interim = "";
    // event.resultIndex = first result that changed in this event.
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result[0].transcript; // [0] = the engine's best guess
      if (result.isFinal) {
        onFinal(text.trim());
      } else {
        interim += text;
      }
    }
    onInterim(interim);
  };

  recognition.onerror = (event) => {
    // "aborted" happens when we call stop() ourselves; not a real error.
    if (event.error === "aborted") return;
    // For permission/hardware problems, retrying won't help, so stop for real.
    if (event.error !== "no-speech") wantListening = false;
    onError(ERROR_MESSAGES[event.error] || `Speech recognition error: ${event.error}`);
  };

  recognition.onend = () => {
    onInterim(""); // clear any half-finished grey text
    if (wantListening) {
      try {
        recognition.start(); // auto-restart after the browser's silence timeout
        return;
      } catch {
        wantListening = false;
      }
    }
    onListeningChange(false);
  };

  return {
    start(lang) {
      if (lang) recognition.lang = lang;
      wantListening = true;
      try {
        recognition.start();
        onListeningChange(true);
      } catch {
        // start() throws if it's already running; safe to ignore.
      }
    },
    stop() {
      wantListening = false;
      recognition.stop(); // onend fires afterward and updates the UI
    },
  };
}
