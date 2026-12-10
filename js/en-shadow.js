/**
 * 每日時事逐句跟讀：聽標準音 → 錄音 → 聽自己／對照 → Azure 發音評分（經 Apps Script）
 * Apps Script 未設定 Azure 金鑰時只錄音回放，不評分。
 */
import { CONFIG } from "./config.site.js?v=config-v46.0";
import { speakEnglish, stopSpeaking, transcribeAtHome } from "./english.js?v=en-speak-v43";
import { isEnSpeechInputSupported, startEnSpeechInput } from "./en-speech-input.js?v=46.91";

/** Azure 單次評分上限 30 秒 */
const MAX_REC_MS = 25000;

/** @type {{ en: string, zh: string }[]} */
let sentences = [];
let index = 0;
/** @type {Map<number, { blob: Blob, url: string, result?: any }>} */
const takes = new Map();
/** 瀏覽器語音辨識評分結果（免開通）；手機上不能和錄音同時開麥克風 */
const says = new Map();
/** @type {{ stop: () => Promise<any>, abort: () => void } | null} */
let saySession = null;
let sayWatchdog = 0;
/** Apps Script 沒設定 Azure 時不再送錄音 */
let azureOff = false;
/** @type {{ getSentences: () => { en: string, zh: string }[], beforeAudio?: () => void } | null} */
let deps = null;

/** @type {MediaStream | null} */
let stream = null;
/** @type {MediaRecorder | null} */
let recorder = null;
let recTimer = 0;
/** @type {HTMLAudioElement | null} */
let mineAudio = null;
let busy = false;

const $ = (sel) => document.querySelector(sel);

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function setStatus(text) {
  const el = $("#en-shadow-status");
  if (el) el.textContent = text || "";
}

function isRecording() {
  return recorder?.state === "recording";
}

function releaseMic() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

function stopMine() {
  try {
    mineAudio?.pause();
  } catch (_) {}
}

function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const list = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];
  return list.find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
}

function micErrorText(err) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "麥克風沒有允許。請到網址左邊的設定允許麥克風；Line／FB 內建瀏覽器請改用 Chrome 或 Safari";
  }
  if (name === "NotFoundError") return "找不到麥克風";
  if (name === "NotReadableError") return "麥克風被其他 App 占用，關掉後再試";
  return "麥克風打不開，請重新整理後再試";
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    setStatus("這個瀏覽器不能錄音，請用 Chrome 或 Safari 開");
    return;
  }
  deps?.beforeAudio?.();
  stopSay();
  stopSpeaking();
  stopMine();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
  } catch (err) {
    setStatus(micErrorText(err));
    return;
  }
  const mime = pickMime();
  const chunks = [];
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  recorder = rec;
  const at = index;
  rec.ondataavailable = (e) => {
    if (e.data?.size) chunks.push(e.data);
  };
  rec.onstop = () => {
    clearTimeout(recTimer);
    releaseMic();
    recorder = null;
    syncRecButton();
    const blob = new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" });
    if (blob.size < 1200) {
      setStatus("沒錄到聲音，再錄一次");
      return;
    }
    const old = takes.get(at);
    if (old) URL.revokeObjectURL(old.url);
    takes.set(at, { blob, url: URL.createObjectURL(blob) });
    if (at === index) {
      syncTakeButtons();
      void scoreTake(at);
    }
  };
  rec.start();
  recTimer = window.setTimeout(() => stopRecording(), MAX_REC_MS);
  syncRecButton();
  setStatus("錄音中…念完按「停止」");
}

function stopRecording() {
  clearTimeout(recTimer);
  if (isRecording()) recorder.stop();
  else releaseMic();
}

function syncRecButton() {
  const btn = $("#btn-en-shadow-rec");
  if (!btn) return;
  const on = isRecording();
  btn.classList.toggle("is-recording", on);
  btn.textContent = on ? "⏹ 停止" : takes.has(index) ? "⏺ 重錄" : "⏺ 錄音";
}

function syncTakeButtons() {
  const has = takes.has(index);
  for (const id of ["#btn-en-shadow-mine", "#btn-en-shadow-both"]) {
    const btn = $(id);
    if (btn) btn.disabled = !has;
  }
  syncRecButton();
}

/** 錄音檔解碼後轉 16kHz 單聲道 16-bit WAV（Azure 短語音格式） */
async function toWav16k(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Ctx();
  const buf = await blob.arrayBuffer();
  const decoded = await new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(buf, resolve, reject);
    if (p?.then) p.then(resolve, reject);
  });
  ctx.close?.();
  const rate = 16000;
  const off = new Offline(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start(0);
  const rendered = await new Promise((resolve, reject) => {
    off.oncomplete = (e) => resolve(e.renderedBuffer);
    const p = off.startRendering();
    if (p?.then) p.then(resolve, reject);
  });
  const pcm = rendered.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  out.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  str(36, "data");
  out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const v = Math.max(-1, Math.min(1, pcm[i]));
    out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([out], { type: "audio/wav" });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

function parseJsonLoose(text) {
  const s = String(text || "");
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  return a >= 0 && b > a ? JSON.parse(s.slice(a, b + 1)) : null;
}

async function requestScore(text, wav) {
  const url = String(CONFIG.SCORE_LOG_URL || "").trim();
  if (!url) return { ok: false, error: "not_configured" };
  const audioBase64 = await blobToBase64(wav);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "assessPronunciation", text, audioBase64 }),
      redirect: "follow",
      signal: ctrl.signal,
    });
    return parseJsonLoose(await res.text()) || { ok: false, error: "bad_response" };
  } finally {
    clearTimeout(timer);
  }
}

async function scoreTake(at) {
  const take = takes.get(at);
  const sent = sentences[at];
  if (!take || !sent) return;
  const doneText = "已錄好，可以按「聽我的」或「對照」";
  setStatus("評分中…");
  const home = await transcribeAtHome(take.blob);
  if (home.ok) {
    if (at !== index) return;
    if (!home.text) {
      setStatus("聽不太到這句，靠近手機大聲一點再錄");
      return;
    }
    says.set(at, matchSpoken(sent.en, home.text));
    setStatus("");
    renderScore();
    return;
  }
  if (azureOff) {
    setStatus(doneText);
    return;
  }
  setStatus("處理中…");
  let result;
  try {
    const wav = await toWav16k(take.blob);
    result = await requestScore(sent.en, wav);
  } catch (err) {
    result = { ok: false, error: err?.name === "AbortError" ? "timeout" : "network" };
  }
  if (result.error === "not_configured" || result.error === "unknown action") azureOff = true;
  take.result = result;
  if (at !== index) return;
  renderScore();
  if (!result.ok) {
    setStatus(result.error === "no_speech" ? "聽不太到這句，靠近手機大聲一點再錄" : doneText);
  }
}

function stopSay() {
  clearTimeout(sayWatchdog);
  const s = saySession;
  saySession = null;
  s?.abort();
  syncSayButton();
}

function syncSayButton() {
  const btn = $("#btn-en-shadow-say");
  if (!btn) return;
  btn.hidden = !isEnSpeechInputSupported();
  btn.classList.toggle("is-recording", Boolean(saySession));
  btn.textContent = saySession ? "⏹ 念完了" : "🎤 念念看（評分）";
}

/** LINE／FB 等 App 內建瀏覽器有辨識物件，但收不到聲音 */
function inAppBrowser() {
  const ua = navigator.userAgent || "";
  if (/\bLine\//i.test(ua)) return "line";
  if (/FBAN|FBAV|Instagram|; wv\)/i.test(ua)) return "other";
  return "";
}

function showInAppHint(kind) {
  const el = $("#en-shadow-status");
  if (!el) return;
  if (kind !== "line") {
    setStatus("App 內建瀏覽器不能語音評分。請按右上角「⋯」選「用瀏覽器開啟」，改用 Chrome 或 Safari");
    return;
  }
  const url = new URL(location.href);
  url.searchParams.set("openExternalBrowser", "1");
  el.innerHTML = `LINE 內建瀏覽器收不到聲音，請改用 Chrome：<a href="${escapeHtml(url.href)}">👉 用 Chrome 開啟</a>`;
}

function startSay() {
  const sent = sentences[index];
  if (!sent) return;
  const inApp = inAppBrowser();
  if (inApp) {
    showInAppHint(inApp);
    return;
  }
  if (isRecording()) stopRecording();
  deps?.beforeAudio?.();
  stopSpeaking();
  stopMine();
  const at = index;
  let heardAny = false;
  let started = false;
  const session = startEnSpeechInput({
    lang: "en-US",
    continuous: false,
    onStart: () => {
      started = true;
    },
    onPartial: (t) => {
      heardAny = true;
      clearTimeout(sayWatchdog);
      if (at === index) setStatus(`聽到：${t}`);
    },
    onEnd: ({ text, error }) => {
      if (saySession !== session) return;
      saySession = null;
      clearTimeout(sayWatchdog);
      syncSayButton();
      if (at !== index) return;
      if (!text) {
        setStatus(
          error === "not-allowed"
            ? "麥克風沒有允許。請到網址左邊的設定允許麥克風"
            : error === "network"
              ? "語音辨識要連網路，網路不穩，再試一次"
              : error === "service-not-allowed" || error === "language-not-supported"
                ? `這支手機不能用「念念看」（${error}）。請改按「⏺ 錄音」，錄完會自動評分`
                : `沒聽到字（${error || (started ? "無結果" : "沒啟動")}）。按下去後馬上念，靠近手機大聲一點`
        );
        return;
      }
      says.set(at, matchSpoken(sent.en, text));
      setStatus("");
      renderScore();
    },
  });
  if (!session) {
    setStatus("這個瀏覽器不能用語音評分，請用 Chrome 或 Safari 開");
    return;
  }
  saySession = session;
  syncSayButton();
  setStatus("請念這一句，念完停一下會自動評分");
  // iPhone 播過聲音後辨識偶爾卡住，不回結果也不結束
  sayWatchdog = window.setTimeout(() => {
    if (saySession !== session || heardAny) return;
    stopSay();
    setStatus(
      started
        ? "辨識有開但沒聽到字。Android 請確認 Google App 已啟用；iPhone 請重新整理後再試"
        : "語音辨識沒啟動。請重新整理頁面再試；Android 請確認 Google App 已啟用"
    );
  }, 9000);
}

async function finishSay() {
  const s = saySession;
  if (!s) return;
  clearTimeout(sayWatchdog);
  await s.stop();
}

function scoreClass(n) {
  if (n >= 80) return "is-good";
  if (n >= 60) return "is-ok";
  return "is-bad";
}

const SMALL = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function numberWords(n) {
  if (n < 20) return [SMALL[n]];
  if (n < 100) return n % 10 ? [TENS[Math.floor(n / 10)], SMALL[n % 10]] : [TENS[n / 10]];
  if (n < 1000) {
    const rest = n % 100 ? ["and", ...numberWords(n % 100)] : [];
    return [SMALL[Math.floor(n / 100)], "hundred", ...rest];
  }
  return [String(n)];
}

function ordinalWord(w) {
  const special = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };
  if (special[w]) return special[w];
  if (w.endsWith("ty")) return `${w.slice(0, -2)}tieth`;
  return `${w}th`;
}

/** thirteenth → thirteen：辨識常把序數寫成 13 */
const ORDINAL_TO_CARDINAL = new Map(
  [...SMALL.slice(1), ...TENS.slice(2)].map((w) => [ordinalWord(w), w])
);

/** 辨識常把 thirteenth 寫成 13th、ninety-six 寫成 96，統一成小寫英文基數字 */
function wordParts(word) {
  const w = String(word).toLowerCase().replace(/[’']/g, "");
  const num = w.match(/^(\d+)(st|nd|rd|th)?$/);
  const parts = num
    ? numberWords(Number(num[1])).filter((p) => p !== "and")
    : w.split("-").filter(Boolean);
  return parts.map((p) => ORDINAL_TO_CARDINAL.get(p) || p);
}

function tokensOf(text) {
  return String(text || "").match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || [];
}

/** 原句每個字是否有被念到（最長共同子序列對齊） */
function matchSpoken(refText, heardText) {
  const ref = tokensOf(refText).map((w) => ({ w, parts: wordParts(w) }));
  const flat = [];
  ref.forEach((r, i) => r.parts.forEach((p) => flat.push({ p, i })));
  const heard = tokensOf(heardText).flatMap(wordParts);
  const n = flat.length;
  const m = heard.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = flat[i].p === heard[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const hit = new Set();
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (flat[i].p === heard[j]) {
      hit.add(i);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const words = ref.map((r, idx) => ({
    w: r.w,
    ok: flat.every((f, k) => f.i !== idx || hit.has(k)),
  }));
  return { heard: heardText, words, matched: words.filter((w) => w.ok).length, total: words.length };
}

function renderSay(box, say) {
  const pct = say.total ? Math.round((say.matched / say.total) * 100) : 0;
  const words = say.words
    .map(
      (w) =>
        `<button type="button" class="en-shadow-word ${w.ok ? "is-good" : "is-miss"}" data-shadow-word="${escapeHtml(w.w)}">${escapeHtml(w.w)}</button>`
    )
    .join(" ");
  box.innerHTML = `<p class="en-shadow-total ${scoreClass(pct)}">念到 ${say.matched} / ${say.total} 個字</p>
<p class="en-shadow-words">${words}</p>
<p class="en-shadow-legend">聽到：${escapeHtml(say.heard || "（沒聽到）")}</p>
<p class="en-shadow-legend">綠：有念到　灰：沒聽到，點字可聽標準音再試</p>`;
  box.hidden = false;
}

function renderScore() {
  const box = $("#en-shadow-score");
  if (!box) return;
  const result = takes.get(index)?.result;
  const say = says.get(index);
  if (!result?.ok) {
    if (say) {
      renderSay(box, say);
    } else {
      box.hidden = true;
      box.innerHTML = "";
    }
    return;
  }
  const s = result.scores || {};
  const words = (result.words || [])
    .filter((w) => w.err !== "Insertion")
    .map((w) => {
      const miss = w.err === "Omission";
      const cls = miss ? "is-miss" : scoreClass(Number(w.score) || 0);
      const tip = miss ? "漏念" : `${Math.round(w.score)} 分`;
      return `<button type="button" class="en-shadow-word ${cls}" data-shadow-word="${escapeHtml(w.w)}" title="${tip}">${escapeHtml(w.w)}</button>`;
    })
    .join(" ");
  const chip = (label, n) =>
    n == null ? "" : `<span class="en-shadow-chip ${scoreClass(n)}">${label} ${Math.round(n)}</span>`;
  box.innerHTML = `<p class="en-shadow-total ${scoreClass(s.pron ?? 0)}">${Math.round(s.pron ?? 0)} 分</p>
<p class="en-shadow-chips">${chip("發音", s.accuracy)}${chip("流暢", s.fluency)}${chip("完整", s.completeness)}</p>
<p class="en-shadow-words">${words}</p>
<p class="en-shadow-legend">綠：好　橘：再清楚一點　紅：再練　灰：漏念。點字可聽標準音</p>`;
  box.hidden = false;
  setStatus("");
}

async function playModel() {
  const sent = sentences[index];
  if (!sent) return;
  if (isRecording()) stopRecording();
  stopSay();
  deps?.beforeAudio?.();
  stopMine();
  await speakEnglish(sent.en, { fast: true, lang: "en" });
}

function playMine() {
  const take = takes.get(index);
  if (!take) return Promise.resolve();
  stopSpeaking();
  stopMine();
  mineAudio = mineAudio || new Audio();
  mineAudio.src = take.url;
  return new Promise((resolve) => {
    mineAudio.onended = () => resolve();
    mineAudio.onerror = () => resolve();
    mineAudio.play().catch(() => resolve());
  });
}

async function playBoth() {
  if (busy) return;
  busy = true;
  try {
    await playModel();
    await new Promise((r) => setTimeout(r, 400));
    await playMine();
  } finally {
    busy = false;
  }
}

function renderSentence() {
  const sent = sentences[index];
  const pos = $("#en-shadow-pos");
  if (pos) pos.textContent = sentences.length ? `${index + 1} / ${sentences.length}` : "";
  const en = $("#en-shadow-sent");
  if (en) en.textContent = sent?.en || "";
  const zh = $("#en-shadow-zh");
  if (zh) {
    zh.textContent = sent?.zh || "";
    zh.hidden = !sent?.zh;
  }
  const prev = $("#btn-en-shadow-prev");
  const next = $("#btn-en-shadow-next");
  if (prev) prev.disabled = index <= 0;
  if (next) next.disabled = index >= sentences.length - 1;
  setStatus(takes.has(index) || says.has(index) ? "" : "先聽標準音，再按「⏺ 錄音」念一次，錄完會自動評分");
  syncTakeButtons();
  syncSayButton();
  renderScore();
}

function go(step) {
  if (isRecording()) stopRecording();
  stopSay();
  stopMine();
  index = Math.max(0, Math.min(sentences.length - 1, index + step));
  renderSentence();
}

/** 換文章或換 Level 時清掉錄音 */
export function resetShadow() {
  if (isRecording()) stopRecording();
  stopSay();
  releaseMic();
  stopMine();
  for (const t of takes.values()) URL.revokeObjectURL(t.url);
  takes.clear();
  says.clear();
  sentences = [];
  index = 0;
  const card = $("#en-shadow-card");
  if (card) card.hidden = true;
}

export function openShadow(startAt = 0) {
  sentences = (deps?.getSentences() || []).filter((s) => s.en);
  if (!sentences.length) return;
  index = Math.max(0, Math.min(sentences.length - 1, startAt));
  const card = $("#en-shadow-card");
  if (!card) return;
  card.hidden = false;
  renderSentence();
  card.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** @param {{ getSentences: () => { en: string, zh: string }[], beforeAudio?: () => void }} d */
export function initShadow(d) {
  deps = d;
  $("#btn-en-shadow-model")?.addEventListener("click", () => void playModel());
  $("#btn-en-shadow-rec")?.addEventListener("click", () => {
    if (isRecording()) stopRecording();
    else void startRecording();
  });
  $("#btn-en-shadow-say")?.addEventListener("click", () => {
    if (saySession) void finishSay();
    else startSay();
  });
  $("#btn-en-shadow-mine")?.addEventListener("click", () => void playMine());
  $("#btn-en-shadow-both")?.addEventListener("click", () => void playBoth());
  $("#btn-en-shadow-prev")?.addEventListener("click", () => go(-1));
  $("#btn-en-shadow-next")?.addEventListener("click", () => go(1));
  $("#btn-en-shadow-close")?.addEventListener("click", () => {
    if (isRecording()) stopRecording();
    stopSay();
    stopMine();
    const card = $("#en-shadow-card");
    if (card) card.hidden = true;
  });
  $("#en-shadow-score")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-shadow-word]");
    if (!btn) return;
    stopMine();
    void speakEnglish(btn.dataset.shadowWord, { fast: true, lang: "en" });
  });
}
