/**
 * 英文語音作答（Web Speech API）。不支援時 isSupported() 為 false。
 */

function getRecognitionCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isEnSpeechInputSupported() {
  return Boolean(getRecognitionCtor());
}

function clean(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

/** Android Chrome 連續模式每段結果常含前面全文，接起來會重複 */
function joinPieces(pieces) {
  const out = [];
  for (const raw of pieces) {
    const piece = clean(raw);
    if (!piece) continue;
    const prev = out.at(-1);
    const lower = piece.toLowerCase();
    if (prev && lower.startsWith(prev.toLowerCase())) {
      out[out.length - 1] = piece;
    } else if (prev && prev.toLowerCase().startsWith(lower)) {
      continue;
    } else {
      out.push(piece);
    }
  }
  return out.join(" ");
}

/**
 * @param {{
 *   lang?: string,
 *   continuous?: boolean,
 *   onStart?: () => void,
 *   onPartial?: (text: string) => void,
 *   onEnd?: (result: { text: string, error: string }) => void,
 * }} [opts]
 * @returns {{ stop: () => Promise<{ text: string, error: string }>, abort: () => void } | null}
 */
export function startEnSpeechInput(opts = {}) {
  const Ctor = getRecognitionCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = opts.lang || "en-US";
  recognition.interimResults = true;
  recognition.continuous = opts.continuous ?? true;
  recognition.maxAlternatives = 1;

  let finals = "";
  let latest = "";
  let error = "";
  let settled = false;
  let resolveDone = /** @type {(v: { text: string, error: string }) => void} */ (() => {});
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });

  const finish = () => {
    if (settled) return;
    settled = true;
    const result = { text: clean(finals || latest), error: finals || latest ? "" : error };
    resolveDone(result);
    opts.onEnd?.(result);
  };

  recognition.onresult = (event) => {
    const finalPieces = [];
    let interim = "";
    for (let i = 0; i < event.results.length; i++) {
      const piece = event.results[i][0]?.transcript || "";
      if (event.results[i].isFinal) finalPieces.push(piece);
      else interim += piece;
    }
    finals = joinPieces(finalPieces);
    latest = joinPieces([finals, interim]);
    opts.onPartial?.(latest);
  };

  recognition.onerror = (event) => {
    error = event?.error || "error";
  };

  recognition.onstart = () => opts.onStart?.();
  recognition.onend = finish;

  try {
    recognition.start();
  } catch {
    return null;
  }

  return {
    stop: async () => {
      try {
        recognition.stop();
      } catch (_) {}
      const timeout = new Promise((resolve) => {
        setTimeout(() => {
          try {
            recognition.abort();
          } catch (_) {}
          finish();
        }, 1800);
      });
      await Promise.race([done, timeout]);
      return done;
    },
    abort: () => {
      settled = true;
      try {
        recognition.abort();
      } catch (_) {}
    },
  };
}
