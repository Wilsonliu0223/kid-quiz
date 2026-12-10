/**
 * 每日時事逐句跟讀：聽標準音 → 錄音 → 聽自己／對照 → Azure 發音評分（經 Apps Script）
 * Apps Script 未設定 Azure 金鑰時只錄音回放，不評分。
 */
import { CONFIG } from "./config.site.js?v=config-v46.0";
import { speakEnglish, stopSpeaking } from "./english.js?v=en-speak-v42";

/** Azure 單次評分上限 30 秒 */
const MAX_REC_MS = 25000;

/** @type {{ en: string, zh: string }[]} */
let sentences = [];
let index = 0;
/** @type {Map<number, { blob: Blob, url: string, result?: any }>} */
const takes = new Map();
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
  setStatus("評分中…");
  let result;
  try {
    const wav = await toWav16k(take.blob);
    result = await requestScore(sent.en, wav);
  } catch (err) {
    result = { ok: false, error: err?.name === "AbortError" ? "timeout" : "network" };
  }
  take.result = result;
  if (at === index) renderScore();
}

function scoreClass(n) {
  if (n >= 80) return "is-good";
  if (n >= 60) return "is-ok";
  return "is-bad";
}

function renderScore() {
  const box = $("#en-shadow-score");
  if (!box) return;
  const result = takes.get(index)?.result;
  if (!result) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  if (!result.ok) {
    box.hidden = true;
    const noSetup = result.error === "not_configured" || result.error === "unknown action";
    setStatus(
      noSetup
        ? "已錄好，可以聽自己或對照（自動評分尚未開通）"
        : result.error === "no_speech"
          ? "聽不太到這句，靠近手機大聲一點再錄"
          : "評分失敗，可以先聽自己的錄音，或再錄一次"
    );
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
  setStatus(takes.has(index) ? "" : "先聽標準音，再按錄音跟著念");
  syncTakeButtons();
  renderScore();
}

function go(step) {
  if (isRecording()) stopRecording();
  stopMine();
  index = Math.max(0, Math.min(sentences.length - 1, index + step));
  renderSentence();
}

/** 換文章或換 Level 時清掉錄音 */
export function resetShadow() {
  if (isRecording()) stopRecording();
  releaseMic();
  stopMine();
  for (const t of takes.values()) URL.revokeObjectURL(t.url);
  takes.clear();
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
  $("#btn-en-shadow-mine")?.addEventListener("click", () => void playMine());
  $("#btn-en-shadow-both")?.addEventListener("click", () => void playBoth());
  $("#btn-en-shadow-prev")?.addEventListener("click", () => go(-1));
  $("#btn-en-shadow-next")?.addEventListener("click", () => go(1));
  $("#btn-en-shadow-close")?.addEventListener("click", () => {
    if (isRecording()) stopRecording();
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
