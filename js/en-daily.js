/**
 * 每日時事英文閱讀：列表、點字英英（可遞迴）、朗讀、複習字、讀後小測
 */
import { loadEnArticles } from "./sheets.js?v=sheets-en-quiz-v5";
import {
  speakEnglish,
  unlockSpeechFromGesture,
  prefetchEnglishAudio,
  prefetchChineseAudio,
  stopSpeaking,
  setSpeakingSpeed,
  getLastSpeakEngine,
  lookupEnglishGloss,
  translateEnToZh,
  isPlausibleZh,
  glossWordCandidates,
  getEnVoice,
  setEnVoice,
  getZhVoice,
  setZhVoice,
  EN_TTS_VOICES,
  ZH_TTS_VOICES,
  getEnAccent,
  getZhAccent,
  preferredTtsVoice,
} from "./english.js?v=en-speak-v44";
import { toTraditional } from "./zh-trad.js?v=zh-trad-v1";
import {
  analyzeEnglishMorph,
  mayHaveMorph,
  peekLocalMorph,
  couldBeAffixWord,
  familyMembers,
  getAffixFamily,
  wordMatchesAffix,
  refreshMorphCombo,
} from "./en-morph.js?v=en-morph-v9";
import { getSelectedChild } from "./store.js";
import { logQuizResult } from "./score-log.js?v=score-log-v2";
import { initShadow, openShadow, resetShadow } from "./en-shadow.js?v=en-shadow-v9";

/** @type {{ showView: Function, showWarn?: Function, showOk?: Function, openEnSetup?: Function } | null} */
let deps = null;

/** @type {Awaited<ReturnType<typeof loadEnArticles>>} */
let articles = [];
/** @type {'l1'|'l2'|'l3'} */
let level = /** @type {'l1'|'l2'|'l3'} */ (
  localStorage.getItem("kid-quiz-en-daily-level") || "l1"
);
/** @type {typeof articles[0] | null} */
let current = null;
/** 從複習字點進原文時，返回要回到複習字區 */
let readerFromReview = false;
/** @type {{ word: string, gloss: string, example: string, phonetic?: string }[]} */
let glossStack = [];
/** 避免連點時舊的字典查詢覆蓋新面板 */
let glossSeq = 0;
/** 字卡收合動畫 timer */
let glossCloseTimer = 0;

/** @type {{ word: string, options: string[], answer: string }[]} */
let quizQs = [];
let quizIndex = 0;
/** @type {(string|null)[]} 每題已選答案（可回頭改） */
let quizAnswers = [];
let quizCorrect = 0;
/** @type {'read'|'dialogue'|'week'|'miss'} */
let quizKind = "read";
/** 對話跟讀選的角色 */
let dlgRole = "";
/** 聽寫這題是否已點開中文 */
let dictationZhOpen = false;
/** 送出後逐題看對錯 */
let quizReviewing = false;

/** @type {{ word: string, gloss?: string }[]} */
let dictationQs = [];
let dictationIndex = 0;
let dictationCorrect = 0;
let dictationLocked = false;

/** @type {Map<string, string>} */
const dlgZhCache = new Map();

const PLAY_LANGS = ["en", "zh", "en-zh", "zh-en"];

/** @type {'en'|'zh'|'en-zh'|'zh-en'} */
let playLang = /** @type {'en'|'zh'|'en-zh'|'zh-en'} */ (
  PLAY_LANGS.includes(String(localStorage.getItem("kid-quiz-en-play-lang") || ""))
    ? localStorage.getItem("kid-quiz-en-play-lang")
    : "en"
);
/** @type {string} */
let playSourceText = "";
let playSeq = 0;
/** 全文逐句跟讀時為 true */
let playFollowSentences = false;
/** @type {string[] | null} 全文播放時的逐段文字（對話用 turns） */
let playChunks = null;
/** @type {string[] | null} 與 chunks 對齊的說話人（對話配音） */
let playSpeakers = null;
/** @type {string[] | null} 與英文句對齊的人工中文（有就不要機器翻譯） */
let playZhChunks = null;
/** @type {number | null} */
let playHighlightIndex = null;
let playHighlightOffset = 0;
/** @type {'none'|'sentence'|'all'} 這次播放能不能被反覆 */
let playLoopKind = "none";
/** 反覆時沿用原本標籤（單字／例句／單句） */
let playClipLabel = "";
/** 播放條正在朗讀（用來判斷切語言要不要重播） */
let playActive = false;
/** @type {'off'|'sentence'|'all'} */
let playRepeat = /** @type {'off'|'sentence'|'all'} */ (
  ["off", "sentence", "all"].includes(
    String(localStorage.getItem("kid-quiz-en-play-repeat") || "")
  )
    ? localStorage.getItem("kid-quiz-en-play-repeat")
    : "off"
);
function snapPlaySpeed(raw) {
  const v = Number(raw);
  if (!(v > 0)) return 1;
  if (v < 0.9) return 0.7;
  if (v > 1.12) return 1.45;
  return 1;
}

/** @type {number} 0.7 | 1 | 1.45 */
let playSpeed = snapPlaySpeed(localStorage.getItem("kid-quiz-en-play-speed") || "1");
if (String(localStorage.getItem("kid-quiz-en-play-speed") || "1") !== String(playSpeed)) {
  localStorage.setItem("kid-quiz-en-play-speed", String(playSpeed));
}
/** @type {string} 列表目前選的日期 yyyy-MM-dd */
let selectedDate = localStorage.getItem("kid-quiz-en-daily-date") || "";

const CAT_LABEL = {
  sport: "運動",
  world: "國際",
  technology: "科技",
  entertainment: "娛樂",
  gaming: "電玩",
  health: "健康",
  animals: "動物",
  space: "太空",
  food: "食物",
  school: "校園",
};

function titleZhOf(art) {
  return String(art?.titleZh || art?.dialogue?.title_zh || "").trim();
}

function escapeRegExp(s) {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function articleHasWord(art, word) {
  const w = String(word || "").trim().toLowerCase();
  if (!w || !art) return false;
  for (const v of art.vocab || []) {
    if (String(v.word || "").trim().toLowerCase() === w) return true;
  }
  const hay = [art.title, art.bodyL1, art.bodyL2, art.bodyL3, art.titleZh]
    .map((x) => String(x || "").toLowerCase())
    .join("\n");
  try {
    return new RegExp(`(?:^|[^a-z])${escapeRegExp(w)}(?:[^a-z]|$)`, "i").test(hay);
  } catch {
    return hay.includes(w);
  }
}

function findArticleForWord(word, hintId, hintDate) {
  const id = String(hintId || "").trim();
  if (id) {
    const hit = articles.find((a) => a.id === id);
    if (hit) return hit;
  }
  const w = String(word || "").trim();
  if (!w) return null;
  const date = String(hintDate || "").trim();
  const ranked = articles.filter((a) => articleHasWord(a, w));
  if (!ranked.length) return null;
  ranked.sort((a, b) => {
    const da = a.date === date ? 0 : 1;
    const db = b.date === date ? 0 : 1;
    if (da !== db) return da - db;
    return String(b.date).localeCompare(String(a.date));
  });
  return ranked[0];
}

function articleLinkLabel(art) {
  if (!art) return "";
  const zh = titleZhOf(art);
  const en = String(art.title || "").trim();
  return zh || en || "原文";
}

const $ = (sel) => document.querySelector(sel);

function syncPlayLangBtns() {
  document.querySelectorAll("[data-en-play-lang]").forEach((btn) => {
    btn.classList.toggle(
      "is-active",
      btn.getAttribute("data-en-play-lang") === playLang
    );
  });
}

function syncPlayRepeatBtns() {
  document.querySelectorAll("[data-en-play-repeat]").forEach((btn) => {
    btn.classList.toggle(
      "is-active",
      btn.getAttribute("data-en-play-repeat") === playRepeat
    );
  });
}

function syncPlaySpeedBtns() {
  document.querySelectorAll("[data-en-play-speed]").forEach((btn) => {
    const v = Number(btn.getAttribute("data-en-play-speed"));
    btn.classList.toggle("is-active", Math.abs(v - playSpeed) < 0.01);
  });
}

function syncPlayVoiceSelects() {
  const enSel = $("#en-play-en-voice");
  const zhSel = $("#en-play-zh-voice");
  if (enSel) enSel.value = getEnVoice();
  if (zhSel) zhSel.value = getZhVoice();
}

function isDialogueActive() {
  return Boolean($("#view-en-daily-dialogue")?.classList.contains("view-active"));
}

function isEnSpeakViewActive() {
  return (
    Boolean($("#view-en-daily-read")?.classList.contains("view-active")) ||
    isDialogueActive()
  );
}

function isReviewViewActive() {
  return Boolean($("#view-en-review")?.classList.contains("view-active"));
}

function isEnWritingReadActive() {
  return Boolean($("#view-en-writing-read")?.classList.contains("view-active"));
}

function shouldShowEnDock() {
  if (isEnSpeakViewActive()) return true;
  if (!isReviewViewActive() && !isEnWritingReadActive()) return false;
  const panel = $("#en-gloss-panel");
  return (
    document.body.classList.contains("en-gloss-open") ||
    Boolean(panel && !panel.hidden)
  );
}

function speakRoot() {
  if (isDialogueActive()) return $("#en-daily-dialogue-body");
  return $("#en-daily-body");
}

/** 閱讀頁內：播放列必須一直在；只在離開文章時才允許收掉 */
function syncDockVisibility() {
  const dock = $("#en-bottom-dock");
  const bar = $("#en-play-bar");
  const panel = $("#en-gloss-panel");
  const speakAll = $("#btn-en-daily-speak-all");
  if (!dock) return;

  if (speakAll) speakAll.hidden = isReviewViewActive();

  if (!shouldShowEnDock()) {
    if (bar) bar.hidden = true;
    if (panel) panel.hidden = true;
    document.body.classList.remove("en-playing");
    document.body.classList.remove("en-gloss-open");
    dock.hidden = true;
    document.documentElement.style.setProperty("--en-dock-h", "0px");
    return;
  }

  if (bar) {
    bar.hidden = false;
    document.body.classList.add("en-playing");
  }
  dock.hidden = false;
  void dock.offsetHeight;
  const h = Math.ceil(dock.getBoundingClientRect().height) || 56;
  document.documentElement.style.setProperty("--en-dock-h", `${h}px`);
}

function syncPlayBarHeight() {
  syncDockVisibility();
}

function showPlayBar(status) {
  const bar = $("#en-play-bar");
  if (!bar) return;
  bar.hidden = false;
  document.body.classList.add("en-playing");
  const st = $("#en-play-status");
  if (st && status != null) st.textContent = status;
  syncPlayLangBtns();
  syncPlaySpeedBtns();
  syncPlayRepeatBtns();
  syncPlayVoiceSelects();
  syncDockVisibility();
}

/** 閱讀頁常駐 idle 播放列（含 中文旁 🔊），離開閱讀頁才真正收掉 */
function showPlayBarIdle() {
  const st = $("#en-play-status")?.textContent || "";
  // 若正在播全文／單字，不要蓋掉狀態文字
  if (/播放中|載入/.test(st) && !/點 🔊/.test(st)) {
    showPlayBar(st);
  } else if (isReviewViewActive() || isEnWritingReadActive()) {
    showPlayBar("點 🔊 聽發音");
  } else {
    showPlayBar("點 🔊 播全文");
  }
  clearSentenceHighlight();
}

function hidePlayBar(force = false) {
  // 文章內任何時候都要看得到播放列
  if (!force && isEnSpeakViewActive()) {
    showPlayBarIdle();
    return;
  }
  const bar = $("#en-play-bar");
  if (bar) bar.hidden = true;
  document.body.classList.remove("en-playing");
  clearSentenceHighlight();
  syncDockVisibility();
}

/**
 * @param {{ dismiss?: boolean }} [opts] dismiss=true 離開閱讀頁時收掉底板
 */
function stopPlayBar(opts = {}) {
  playSeq += 1;
  playActive = false;
  playFollowSentences = false;
  playChunks = null;
  playSpeakers = null;
  playZhChunks = null;
  playHighlightIndex = null;
  playHighlightOffset = 0;
  playLoopKind = "none";
  playClipLabel = "";
  stopSpeaking();
  playSourceText = "";
  if (opts.dismiss) {
    hidePlayBar(true);
    return;
  }
  showPlayBar("點 🔊 播全文");
  clearSentenceHighlight();
}

/** 英文依句號切段（跟讀反亮用）；避開 a.m. / U.S. / 3.0 等假句點 */
export function splitEnglishSentences(text) {
  let s = String(text || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!s) return [];
  const holders = [];
  const hold = (m) => {
    holders.push(m);
    return `\u0001${holders.length - 1}\u0001`;
  };
  s = s.replace(/\d+\.\d+/g, hold);
  s = s.replace(/\b[A-Z]\.(?:[A-Z]\.)+/g, hold);
  s = s.replace(
    /\b(?:[ap]\.m\.|U\.S\.A?\.|e\.g\.|i\.e\.|Mr\.|Mrs\.|Ms\.|Dr\.|Jr\.|Sr\.|vs\.|No\.|St\.|Prof\.|Inc\.|Ltd\.|etc\.)/gi,
    hold
  );
  const parts = s.match(/[^.!?]+(?:[.!?]+|(?=$))/g);
  return (parts || [s])
    .map((p) =>
      p.replace(/\u0001(\d+)\u0001/g, (_, i) => holders[Number(i)]).trim()
    )
    .filter(Boolean);
}

function splitChineseSentences(text) {
  const s = String(text || "")
    .trim()
    .replace(/\s+/g, "");
  if (!s) return [];
  const parts = s.match(/[^。！？]+[。！？]*/g);
  return (parts || [s]).map((p) => p.trim()).filter(Boolean);
}

function bodyZhForLevel(art) {
  const z = art?.dialogue?.article_zh;
  if (!z || typeof z !== "object") return "";
  if (level === "l3") return String(z.l3 || z.l2 || z.l1 || "").trim();
  if (level === "l2") return String(z.l2 || z.l1 || z.l3 || "").trim();
  return String(z.l1 || z.l2 || z.l3 || "").trim();
}

function alignedZhChunks(enChunks) {
  const list = Array.isArray(enChunks) ? enChunks : [];
  if (!list.length || !current) return null;
  if (isDialogueActive()) {
    const d = dialogueOf(current);
    const zh = [];
    (d?.turns || []).forEach((t) => {
      if (!turnText(t)) return;
      zh.push(turnZh(t) || "");
    });
    return zh.length === list.length ? zh : null;
  }
  const zhSents = splitChineseSentences(bodyZhForLevel(current));
  return zhSents.length === list.length ? zhSents : null;
}

function clearSentenceHighlight() {
  document
    .querySelectorAll(".en-sent.is-reading")
    .forEach((el) => el.classList.remove("is-reading"));
}

function highlightSentence(index) {
  clearSentenceHighlight();
  const el = speakRoot()?.querySelector(`.en-sent[data-en-sent="${index}"]`);
  if (!el) return;
  el.classList.add("is-reading");
  scrollSentenceIntoPlayView(el);
}

function playViewScroller() {
  const view = isDialogueActive()
    ? $("#view-en-daily-dialogue")
    : $("#view-en-daily-read");
  if (view && view.scrollHeight > view.clientHeight + 4) return view;
  return document.scrollingElement || document.documentElement;
}

/** 全文跟讀時把當句捲到播放列上方，不必手滑 */
function scrollSentenceIntoPlayView(el) {
  const row = el.closest(".en-sent-row") || el;
  const scroller = playViewScroller();
  const header = (isDialogueActive()
    ? $("#view-en-daily-dialogue")
    : $("#view-en-daily-read")
  )?.querySelector(".quiz-header");
  const headerBottom = header ? header.getBoundingClientRect().bottom : 12;
  const dockH =
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--en-dock-h")
    ) || 72;
  const rect = row.getBoundingClientRect();
  const box =
    scroller === document.scrollingElement || scroller === document.documentElement
      ? { top: 0, bottom: window.innerHeight }
      : scroller.getBoundingClientRect();
  const safeTop = Math.max(box.top, headerBottom) + 10;
  const safeBottom = Math.min(box.bottom, window.innerHeight - dockH) - 12;
  const band = Math.max(64, safeBottom - safeTop);
  const targetTop = safeTop + Math.min(48, band * 0.16);
  const delta = rect.top - targetTop;
  if (Math.abs(delta) < 6) return;
  try {
    scroller.scrollBy({ top: delta, behavior: "smooth" });
  } catch (_) {
    scroller.scrollTop += delta;
  }
}

/** 依字數估最少朗讀時間，避免音檔被截短時反亮搶跑 */
function minSpeakHoldMs(text, speed = 1) {
  const s = String(text || "").trim();
  if (!s) return 0;
  const spd = Math.max(0.5, Number(speed) || 1);
  if (/[\u4e00-\u9fff]/.test(s)) {
    return Math.ceil((s.length * 140) / spd);
  }
  const words = s.split(/\s+/).filter(Boolean).length;
  return Math.ceil((Math.max(words, 1) * 280) / spd);
}

function sleepMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function playLangSides() {
  if (playLang === "zh") return ["zh"];
  if (playLang === "en-zh") return ["en", "zh"];
  if (playLang === "zh-en") return ["zh", "en"];
  return ["en"];
}

function playLangLabel() {
  if (playLang === "zh") return "中文播放中";
  if (playLang === "en-zh") return "英→中播放中";
  if (playLang === "zh-en") return "中→英播放中";
  return "英文播放中";
}

function ttsVoiceLabel(side, voiceId) {
  const list = side === "zh" ? ZH_TTS_VOICES : EN_TTS_VOICES;
  return list.find((v) => v.id === voiceId)?.label || "";
}

function selectedVoiceLabel(side) {
  return ttsVoiceLabel(side, preferredTtsVoice(side)) || (side === "zh" ? "中文神經音" : "英文神經音");
}

function playEngineTip(side, eng) {
  if (side === "zh") {
    if (eng.startsWith("edge:")) {
      return `✓${ttsVoiceLabel("zh", eng.slice(5)) || "中文神經音"}`;
    }
    if (eng.startsWith("edge")) return `✓${selectedVoiceLabel("zh")}`;
    if (eng.startsWith("script")) return "伺服器語音";
    if (eng === "zhiyu") return "舊女聲(備援)";
    if (eng === "zh-google" || eng === "zh-online" || eng === "fallback") {
      return "線上備援";
    }
    if (eng === "synth") return "⚠備援機械音";
    return "";
  }
  if (eng.startsWith("edge:")) {
    return `✓${ttsVoiceLabel("en", eng.slice(5)) || "英文神經音"}`;
  }
  if (eng.startsWith("edge")) return `✓${selectedVoiceLabel("en")}`;
  if (eng.startsWith("script:")) {
    return /google/i.test(eng) ? "線上備援" : "伺服器語音";
  }
  if (eng.startsWith("script")) return "伺服器語音";
  if (eng === "en-google" || eng === "en-youdao" || eng === "en-online") {
    return "線上備援";
  }
  if (eng === "en-synth" || eng === "synth") return "⚠備援機械音";
  return "";
}

/** 查字卡／複習字：單字對應的短中文（給播放列中文模式唸） */
function lemmaFromGloss(def) {
  const s = String(def || "");
  const m = s.match(
    /(?:simple past|past tense|past participle|present participle|gerund|plural)(?: and past participle)? of ([a-z]+)/i
  );
  return m ? m[1] : "";
}

function firstZhClause(s) {
  const t = String(s || "").trim();
  if (!hasCjkText(t)) return "";
  const short = shortZh(t);
  if (short) return short;
  return t.split(/[。；;\n]/)[0].trim().slice(0, 24);
}

function glossWordZhNow(word) {
  const key = String(word || "")
    .trim()
    .toLowerCase();
  if (!key) return "";
  const top = glossStack[glossStack.length - 1];
  if (top && String(top.word || "").toLowerCase() === key && top.kind !== "family") {
    const own =
      firstZhClause(top.contextZh) ||
      firstZhClause(top.zh) ||
      firstZhClause(top.zhGloss);
    if (own) return own;
    const senseZh = Array.isArray(top.senses)
      ? firstZhClause(top.senses.find((x) => hasCjkText(x.zh))?.zh)
      : "";
    if (senseZh) return senseZh;
  }
  const fromReview = loadReview().find(
    (r) => String(r.word || "").toLowerCase() === key
  );
  if (fromReview) {
    const s = firstZhClause(fromReview.zh) || firstZhClause(fromReview.zhGloss);
    if (s) return s;
  }
  return "";
}

async function zhForGlossWord(word) {
  const now = glossWordZhNow(word);
  if (now) return now;
  const w = String(word || "").trim();
  if (!w) return "";
  const top = glossStack[glossStack.length - 1];
  const same =
    top &&
    String(top.word || "").toLowerCase() === w.toLowerCase() &&
    top.kind !== "family";
  const def = same
    ? String(top.senses?.[0]?.definition || top.gloss || "").trim()
    : "";
  const lemma = lemmaFromGloss(def);
  let src = "";
  if (/^[a-zA-Z][a-zA-Z'-]*$/.test(w)) src = w;
  else src = lemma;
  if (!src && def && !/^Looking up/i.test(def) && !/^Sorry,/i.test(def) && def.length <= 40) {
    src = def;
  }
  if (!src) return "";
  const raw = (await translateEnToZh(src)) || "";
  const zh = firstZhClause(raw);
  if (same && zh) {
    if (!top.zh) top.zh = zh;
    if (!hasCjkText(top.zhGloss)) top.zhGloss = hasCjkText(raw) ? raw : zh;
  }
  return zh;
}

/** 單字 🔊：跟隨播放列英文／中文／英→中／中→英；中文模式要唸意思，不要用中文聲音唸英文 */
async function playGlossWord(word) {
  const w = String(word || "").trim();
  if (!w) return;
  const needZh = playLangSides().includes("zh");
  let zh = "";
  if (needZh) {
    showPlayBar("載入中文意思…");
    zh = await zhForGlossWord(w);
    if (!hasCjkText(zh)) {
      if (playLang === "zh") {
        showPlayBar("找不到中文意思");
        setTimeout(() => {
          if (isEnSpeakViewActive() || isReviewViewActive()) showPlayBarIdle();
        }, 1600);
        return;
      }
      zh = "";
    }
  }
  await playWithBar(w, {
    label: "單字播放中",
    zhChunks: hasCjkText(zh) ? [zh] : undefined,
  });
}

async function playGlossExample(text) {
  const ex = String(text || "").trim();
  if (!ex) return;
  const needZh = playLangSides().includes("zh");
  let zh = "";
  if (needZh) {
    showPlayBar("載入中文…");
    zh = (await translateEnToZh(ex)) || "";
    if (zh && !hasCjkText(zh)) zh = "";
  }
  await playWithBar(ex, {
    label: "例句播放中",
    zhChunks: zh ? [zh] : undefined,
  });
}

/** 切播放列語言後，只重播「正在播的這段」，不要沿用上一頁殘留的稿、也不要沒播卻突然開播 */
async function replayAfterPlayLangChange() {
  if (!playActive) return;
  const glossOpen = document.body.classList.contains("en-gloss-open");
  const glossWord = $("#en-gloss-word")?.textContent?.trim() || "";
  const glossEx = $("#en-gloss-example")?.textContent?.trim() || "";
  if (glossOpen && glossEx && playSourceText === glossEx) {
    await playGlossExample(glossEx);
    return;
  }
  if (glossOpen && glossWord && (playSourceText === glossWord || playLoopKind === "none")) {
    await playGlossWord(glossWord);
    return;
  }
  if (!isEnSpeakViewActive()) return;
  if (playLoopKind === "sentence" && playSourceText) {
    await playWithBar(playSourceText, {
      label: "單句播放中",
      highlightIndex: playHighlightIndex,
      speakers: playSpeakers || undefined,
      zhChunks: playZhChunks || undefined,
    });
    return;
  }
  if (playLoopKind === "all") {
    await playFullCurrent();
    return;
  }
  if (playSourceText) {
    await playWithBar(playSourceText, {
      label: playLangLabel(),
      speakers: playSpeakers || undefined,
      zhChunks: playZhChunks || undefined,
    });
  }
}

/**
 * 帶播放條的朗讀（英文／中文／逐句英中對照）
 * @param {string} text
 * @param {{ label?: string, followSentences?: boolean, chunks?: string[], speakers?: string[], highlightIndex?: number, highlightOffset?: number, zhChunks?: string[] }} [opts]
 */
async function playWithBar(text, opts = {}) {
  const raw = String(text || "").trim();
  if (!raw && !(opts.chunks && opts.chunks.length)) return;
  playSourceText = raw || (opts.chunks || []).join(" ");
  playChunks = Array.isArray(opts.chunks) && opts.chunks.length ? opts.chunks : null;
  playSpeakers =
    Array.isArray(opts.speakers) && opts.speakers.length ? opts.speakers : null;
  playZhChunks =
    Array.isArray(opts.zhChunks) && opts.zhChunks.some(Boolean)
      ? opts.zhChunks
      : null;
  playFollowSentences = Boolean(opts.followSentences);
  playHighlightIndex =
    opts.highlightIndex != null ? Number(opts.highlightIndex) : null;
  playHighlightOffset = Number(opts.highlightOffset) || 0;
  if (
    opts.label === "單句播放中" ||
    opts.label === "單字播放中" ||
    opts.label === "例句播放中"
  ) {
    playLoopKind = "sentence";
  } else if (opts.label === "全文播放中") playLoopKind = "all";
  else if (playFollowSentences || (playChunks && playChunks.length > 1)) {
    playLoopKind = "all";
  } else if (
    opts.label === "英文播放中" ||
    opts.label === "中文播放中" ||
    opts.label === "英→中播放中" ||
    opts.label === "中→英播放中"
  ) {
    // 語言切換沿用上次 loop kind
  } else {
    playLoopKind = "none";
  }
  if (opts.label) playClipLabel = opts.label;
  playActive = true;
  const seq = ++playSeq;
  stopSpeaking();
  unlockSpeechFromGesture();
  setSpeakingSpeed(playSpeed);

  const sentences = playChunks
    ? playChunks
    : playFollowSentences
      ? splitEnglishSentences(playSourceText)
      : [playSourceText];
  if (!playZhChunks || playZhChunks.length !== sentences.length) {
    playZhChunks = alignedZhChunks(sentences);
  }
  const sides = playLangSides();
  const labelBase = opts.label || playLangLabel();
  const firstSide = sides[0];

  showPlayBar(
    firstSide === "zh" ? `載入${selectedVoiceLabel("zh")}…` : "準備播放…"
  );

  let anyOk = false;
  for (let i = 0; i < sentences.length; i++) {
    if (seq !== playSeq) return;
    const rawHi =
      opts.highlightIndex != null
        ? opts.highlightIndex
        : playFollowSentences
          ? i
          : -1;
    const hi = rawHi >= 0 ? rawHi - playHighlightOffset : rawHi;
    if (hi >= 0) highlightSentence(hi);
    const speaker =
      playSpeakers && playSpeakers.length
        ? playSpeakers[Math.min(i, playSpeakers.length - 1)]
        : "";
    const lineEn = sentences[i];
    const alignedZh = playZhChunks && playZhChunks[i] ? playZhChunks[i] : "";

    for (let s = 0; s < sides.length; s++) {
      if (seq !== playSeq) return;
      const side = sides[s];
      const sideTag = side === "zh" ? "中" : "英";
      const status =
        sentences.length > 1
          ? `${labelBase} ${i + 1}/${sentences.length} · ${sideTag}`
          : `${labelBase} · ${sideTag}`;
      showPlayBar(
        side === "zh" ? `${status} · 載入${selectedVoiceLabel("zh")}…` : status
      );
      const t0 = Date.now();
      let zhLine = side === "zh" ? alignedZh : "";
      if (side === "zh" && !hasCjkText(zhLine)) {
        const raw = (await translateEnToZh(lineEn)) || "";
        zhLine = hasCjkText(raw) ? raw : "";
      }
      if (side === "zh" && !hasCjkText(zhLine)) {
        showPlayBar(`${status} · 沒有中文`);
        continue;
      }
      const spoken = side === "zh" ? zhLine : lineEn;
      const ok = await speakEnglish(spoken, {
        fast: true,
        lang: side,
        alreadyZh: side === "zh",
        speed: playSpeed,
        voice: speaker
          ? voiceForDialogueSpeaker(speaker, side)
          : preferredTtsVoice(side),
      });
      if (seq !== playSeq) return;
      if (playFollowSentences && ok) {
        const holdSrc = spoken;
        const hold = minSpeakHoldMs(holdSrc, playSpeed);
        const elapsed = Date.now() - t0;
        if (elapsed < hold * 0.4) {
          const wait = hold * 0.5 - elapsed;
          if (wait > 100) await sleepMs(wait);
        }
        if (seq !== playSeq) return;
      }
      if (ok) {
        anyOk = true;
        const tip = playEngineTip(side, getLastSpeakEngine() || "");
        showPlayBar(tip ? `${status} · ${tip}` : status);
      }
      if (sides.length > 1 && s === 0) await sleepMs(220);
    }
  }

  if (seq !== playSeq) return;
  if (!anyOk) {
    playActive = false;
    clearSentenceHighlight();
    showPlayBar("播放失敗，再點 🔊");
    setTimeout(() => {
      if (seq === playSeq) showPlayBarIdle();
    }, 1600);
    return;
  }
  const shouldLoop =
    (isEnSpeakViewActive() || isReviewViewActive()) &&
    ((playRepeat === "sentence" && playLoopKind === "sentence") ||
      (playRepeat === "all" && playLoopKind === "all"));
  if (shouldLoop) {
    await sleepMs(450);
    if (seq !== playSeq) return;
    await playWithBar(playSourceText, {
      label:
        playLoopKind === "all"
          ? "全文播放中"
          : playClipLabel === "單字播放中" || playClipLabel === "例句播放中"
            ? playClipLabel
            : "單句播放中",
      followSentences: playFollowSentences,
      chunks: playChunks || undefined,
      speakers: playSpeakers || undefined,
      zhChunks: playZhChunks || undefined,
      highlightIndex:
        playHighlightIndex != null ? playHighlightIndex : undefined,
      highlightOffset: playHighlightOffset || undefined,
    });
    return;
  }
  playActive = false;
  clearSentenceHighlight();
  showPlayBarIdle();
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysIso(iso, n) {
  const d = new Date(`${iso || todayIso()}T12:00:00`);
  d.setDate(d.getDate() + n);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function reviewKey() {
  return `kid-quiz-en-review-${getSelectedChild() || "A"}`;
}

function progressKey() {
  return `kid-quiz-en-progress-${getSelectedChild() || "A"}`;
}

function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(progressKey()) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function articleProgress(id) {
  const row = loadProgress()[String(id || "")] || {};
  return {
    read: !!row.read,
    quiz: !!row.quiz,
    dialogue: !!row.dialogue,
  };
}

function markArticleProgress(id, field) {
  const key = String(id || "");
  if (!key || !field) return;
  const map = loadProgress();
  const row = map[key] && typeof map[key] === "object" ? map[key] : {};
  row[field] = todayIso();
  map[key] = row;
  localStorage.setItem(progressKey(), JSON.stringify(map));
}

function quizMissKey() {
  return `kid-quiz-en-quiz-miss-${getSelectedChild() || "A"}`;
}

function loadQuizMisses() {
  try {
    const raw = JSON.parse(localStorage.getItem(quizMissKey()) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveQuizMisses(list) {
  localStorage.setItem(quizMissKey(), JSON.stringify(list.slice(-80)));
}

function quizMissId(articleId, kind, q) {
  return `${articleId}|${kind}|${String(q || "").trim()}`;
}

function dueQuizMisses() {
  const today = todayIso();
  return loadQuizMisses().filter((m) => m && m.dueDate && m.dueDate <= today && m.q && m.answer);
}

function rememberQuizMisses() {
  if (quizKind !== "read" && quizKind !== "dialogue") return;
  if (!current) return;
  const list = loadQuizMisses();
  const tomorrow = addDaysIso(todayIso(), 1);
  for (let i = 0; i < quizQs.length; i++) {
    const q = quizQs[i];
    if (!q || q.type === "vocab") continue;
    const id = quizMissId(current.id, quizKind, q.q);
    const at = list.findIndex((m) => m.id === id);
    if (quizItemCorrect(i)) {
      if (at >= 0) list.splice(at, 1);
      continue;
    }
    const row = {
      id,
      articleId: current.id,
      kind: quizKind,
      dueDate: tomorrow,
      type: "comp",
      q: q.q,
      options: [...(q.options || [])],
      answer: q.answer,
    };
    if (at >= 0) list[at] = row;
    else list.push(row);
  }
  saveQuizMisses(list);
}

function applyMissQuizResults() {
  if (quizKind !== "miss") return;
  const list = loadQuizMisses();
  const tomorrow = addDaysIso(todayIso(), 1);
  for (let i = 0; i < quizQs.length; i++) {
    const q = quizQs[i];
    if (!q?.missId) continue;
    const at = list.findIndex((m) => m.id === q.missId);
    if (at < 0) continue;
    if (quizItemCorrect(i)) list.splice(at, 1);
    else list[at].dueDate = tomorrow;
  }
  saveQuizMisses(list);
}

function loadReview() {
  try {
    const raw = localStorage.getItem(reviewKey());
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveReview(list) {
  localStorage.setItem(reviewKey(), JSON.stringify(list.slice(0, 200)));
}

export function listEnReviewItems() {
  const list = loadReview();
  return Array.isArray(list) ? list : [];
}

export function patchEnReviewZh(word, zh) {
  const key = String(word || "")
    .trim()
    .toLowerCase();
  const text = String(zh || "").trim();
  if (!key || !text) return;
  const list = loadReview();
  let found = false;
  const next = list.map((item) => {
    if (String(item.word || "").toLowerCase() !== key) return item;
    found = true;
    return { ...item, zh: text };
  });
  if (!found) {
    next.unshift({
      word: String(word).trim(),
      gloss: "",
      zh: text,
      example: "",
      source: "flip",
      addedAt: new Date().toISOString(),
    });
  }
  saveReview(next);
}

function hasCjkText(s) {
  return /[\u3400-\u9fff]/.test(String(s || ""));
}

/** 翻牌用短中文：有漢字才算，長句取第一段 */
function shortZh(s) {
  const t = String(s || "")
    .trim()
    .replace(/^翻譯中…$/, "");
  if (!hasCjkText(t)) return "";
  const trad = toTraditional(t);
  if (trad.length <= 20) return trad;
  const first = trad.split(/[。；;\n]/)[0].trim();
  if (first.length <= 24) return first;
  return first.slice(0, 24);
}

function reviewZhOk(word, zh) {
  const t = shortZh(zh);
  if (!t) return "";
  return isPlausibleZh(word, t) ? t : "";
}

async function zhForReviewEntry(entry) {
  const w = String(entry?.word || "").trim();
  const hints = [
    entry?.contextZh,
    entry?.zh,
    entry?.zhGloss,
  ];
  for (const h of hints) {
    const s = reviewZhOk(w, h);
    if (s) return s;
  }
  if (!w) return "";
  const raw = (await translateEnToZh(w)) || "";
  return reviewZhOk(w, raw);
}

/** 幫還沒中文的複習字補上翻譯（加入翻牌、複習字區都會用） */
export async function ensureReviewChinese() {
  const list = loadReview();
  if (!Array.isArray(list) || !list.length) return list;
  let changed = false;
  for (const item of list) {
    const have = reviewZhOk(item.word, item.zh) || reviewZhOk(item.word, item.gloss);
    if (have) {
      if (item.zh !== have) {
        item.zh = have;
        changed = true;
      }
      continue;
    }
    if (shortZh(item.zh) && !reviewZhOk(item.word, item.zh)) {
      item.zh = "";
      changed = true;
    }
    const zh = await zhForReviewEntry(item);
    if (zh) {
      item.zh = zh;
      changed = true;
    }
  }
  if (changed) saveReview(list);
  return list;
}

function bodyForLevel(art) {
  if (level === "l2") return art.bodyL2 || art.bodyL1;
  if (level === "l3") return art.bodyL3 || art.bodyL2 || art.bodyL1;
  return art.bodyL1;
}

function vocabMap(art, extraWords = []) {
  /** @type {Map<string, { word: string, gloss: string, example: string, phonetic?: string }>} */
  const map = new Map();
  for (const v of art?.vocab || []) {
    const w = String(v.word || "")
      .trim()
      .toLowerCase();
    if (!w) continue;
    map.set(w, {
      word: String(v.word).trim(),
      gloss: String(v.gloss || "").trim(),
      example: String(v.example || "").trim(),
      phonetic: String(v.phonetic || "").trim(),
      zh: String(v.zh || v.zhGloss || v.gloss_zh || "").trim(),
    });
  }
  for (const raw of extraWords || []) {
    const word = String(raw || "").trim();
    const w = word.toLowerCase();
    if (!w || map.has(w)) continue;
    map.set(w, { word, gloss: "", example: "", phonetic: "" });
  }
  return map;
}

function fallbackGloss(word) {
  return `Sorry, no simple English meaning found for “${word}”. Try a key (orange) word, or another word nearby.`;
}

function highlightTargetWord(text, word) {
  const raw = String(text || "");
  if (!raw) return "";
  const forms = glossWordCandidates(word).filter(Boolean);
  if (!forms.length) return escapeHtml(raw);
  const re = new RegExp(`\\b(${forms.map(escapeRegExp).join("|")})\\b`, "gi");
  let out = "";
  let last = 0;
  raw.replace(re, (m, _g, offset) => {
    out += escapeHtml(raw.slice(last, offset));
    out += `<mark class="en-ex-word">${escapeHtml(m)}</mark>`;
    last = offset + m.length;
    return m;
  });
  out += escapeHtml(raw.slice(last));
  return out;
}

function relatedWordsHtml(label, words) {
  const list = Array.isArray(words) ? words.filter(Boolean) : [];
  if (!list.length) return "";
  const chips = list
    .map(
      (w) =>
        `<button type="button" class="en-related-chip" data-en-word="${escapeHtml(w)}">${escapeHtml(w)}</button>`
    )
    .join("");
  return `<p class="en-related-row"><span class="en-related-label">${escapeHtml(label)}</span>${chips}</p>`;
}

function bindRelatedClicks(root, reset) {
  if (!root) return;
  root.querySelectorAll("[data-en-word]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      unlockSpeechFromGesture();
      const w = btn.getAttribute("data-en-word") || "";
      if (w) openGloss(w, reset);
    });
  });
  bindMorphClicks(root);
}

function morphChipLabel(part) {
  if (!part) return "";
  return part.zh ? `${part.label}（${part.zh}）` : part.label;
}

function morphHtml(morph) {
  if (!morph?.combo) return "";
  const rows = [`<p class="en-morph-combo">${escapeHtml(morph.combo)}</p>`];
  if (morph.prefix) {
    rows.push(
      `<p class="en-related-row"><span class="en-related-label">字首</span>` +
        `<button type="button" class="en-related-chip" data-en-morph="prefix:${escapeHtml(morph.prefix.form)}">${escapeHtml(morphChipLabel(morph.prefix))}</button></p>`
    );
  }
  if (morph.root) {
    rows.push(
      `<p class="en-related-row"><span class="en-related-label">字根</span>` +
        `<button type="button" class="en-related-chip" data-en-morph="root:${escapeHtml(morph.root.form)}">${escapeHtml(morphChipLabel(morph.root))}</button></p>`
    );
  }
  if (morph.suffix) {
    rows.push(
      `<p class="en-related-row"><span class="en-related-label">字尾</span>` +
        `<button type="button" class="en-related-chip" data-en-morph="suffix:${escapeHtml(morph.suffix.form)}">${escapeHtml(morphChipLabel(morph.suffix))}</button></p>`
    );
  }
  return rows.join("");
}

function bindMorphClicks(root) {
  if (!root) return;
  root.querySelectorAll("[data-en-morph]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const spec = String(btn.getAttribute("data-en-morph") || "");
      const [kind, form] = spec.split(":");
      if ((kind === "prefix" || kind === "root" || kind === "suffix") && form) openMorphFamily(kind, form);
    });
  });
}

function openMorphFamily(kind, form) {
  const aff = getAffixFamily(kind, form);
  glossSeq += 1;
  const currentWord = String(glossStack[glossStack.length - 1]?.word || "");
  const extra = loadReview()
    .map((x) => x.word)
    .filter((w) => wordMatchesAffix(w, kind, form));
  const members = familyMembers(kind, form, extra, currentWord);
  const kindZh = kind === "prefix" ? "字首" : kind === "suffix" ? "字尾" : "字根";
  const label =
    kind === "prefix" ? `${form}-` : kind === "suffix" ? `-${form}` : form;
  const entry = {
    kind: "family",
    word: label,
    gloss: aff?.zh ? `${kindZh}：${aff.zh}` : kindZh,
    phonetic: "",
    example: "",
    familyKind: kind,
    familyForm: form,
    members,
  };
  glossStack.push(entry);
  showGloss(entry, { speak: false });
}

function renderMorphBox(morph) {
  const el = $("#en-gloss-morph");
  if (!el) return;
  const html = morphHtml(morph);
  el.innerHTML = html;
  el.hidden = !html;
  bindMorphClicks(el);
}

async function fillMissingMorphZh(morph) {
  if (!morph) return;
  const jobs = [];
  for (const key of ["prefix", "root", "suffix"]) {
    const part = morph[key];
    if (!part) continue;
    if (!part.zh) {
      const known = getAffixFamily(key, part.form);
      if (known?.zh) {
        part.zh = known.zh;
        continue;
      }
    }
    if (part.zh) continue;
    if (key !== "root" && part.form.length <= 4) continue;
    jobs.push(
      (async () => {
        const raw = (await translateEnToZh(part.form)) || "";
        const zh = shortZh(raw);
        if (zh) part.zh = zh;
      })()
    );
  }
  if (jobs.length) await Promise.all(jobs);
  refreshMorphCombo(morph);
}

async function fillMorphology(entry, seq) {
  if (!entry?.word || entry.kind === "family") return;
  let morph = entry.morph?.combo ? entry.morph : null;
  if (!morph) {
    if (!mayHaveMorph(entry.word)) {
      renderMorphBox(null);
      return;
    }
    renderMorphBox({ combo: "查字首／字根…" });
    morph = await analyzeEnglishMorph(entry.word);
    if (seq !== glossSeq) return;
  }
  if (!morph) {
    renderMorphBox(null);
    return;
  }
  await fillMissingMorphZh(morph);
  if (seq !== glossSeq) return;
  entry.morph = morph;
  if (glossStack.length) {
    const top = glossStack[glossStack.length - 1];
    if (String(top.word || "").toLowerCase() === String(entry.word).toLowerCase()) {
      glossStack[glossStack.length - 1] = { ...top, morph };
    }
  }
  renderMorphBox(morph);
  requestAnimationFrame(() => syncDockVisibility());
  const list = loadReview();
  const key = String(entry.word || "").toLowerCase();
  let changed = false;
  const next = list.map((item) => {
    if (String(item.word || "").toLowerCase() !== key) return item;
    if (item.morph?.combo && item.morph?.root?.zh) return item;
    changed = true;
    return { ...item, morph };
  });
  if (changed) {
    saveReview(next);
    renderReviewStrip();
    if ($("#view-en-review")?.classList.contains("view-active")) renderReviewList();
  }
}

/**
 * @param {{ showView: Function, showWarn?: Function, showOk?: Function }} d
 */
export function initEnDaily(d) {
  deps = d;
  bindUi();
  initShadow({
    getSentences: (ui) => {
      if (!current) return [];
      if (ui === "dlg") return dialogueShadowSentences();
      const en = splitEnglishSentences(bodyForLevel(current));
      const zh = alignedZhChunks(en) || [];
      return en.map((s, i) => ({ en: s, zh: zh[i] || "" }));
    },
    beforeAudio: () => stopPlayBar(),
  });
  $("#btn-en-shadow-open")?.addEventListener("click", () => openShadow(0, "read"));
  $("#btn-en-dlg-shadow-open")?.addEventListener("click", () => openDialogueShadow());
}

export function openEnHub() {
  stopPlayBar({ dismiss: true });
  hideGloss();
  deps?.showView("enHub");
  void ensureArticles().then(() => syncHubMeta());
}

/** 離開閱讀／對話頁時收掉播放列，避免擋住英語翻牌等畫面 */
export function onEnViewChange(name) {
  if (name !== "enDailyRead" && name !== "enDailyDialogue") resetShadow();
  if (name === "enDailyRead" || name === "enDailyDialogue") return;
  if (name === "enWritingRead") {
    stopPlayBar({ dismiss: true });
    return;
  }
  stopPlayBar({ dismiss: true });
  hideGloss();
}

/** 寫作短文等頁面：點英文單字，用同一套英英／中文查詢卡。 */
export function openEnWordGloss(word) {
  const w = String(word || "").trim();
  if (!w) return;
  unlockSpeechFromGesture();
  void openGloss(w, true);
}

async function ensureArticles(force = false) {
  const today = todayIso();
  const hasToday = articles.some((a) => a.date === today);
  if (!force && articles.length && hasToday) return articles;
  articles = await loadEnArticles({
    includeDraft: true,
    cacheBust: `${today}-${Date.now()}`,
  });
  return articles;
}

function syncHubMeta() {
  const meta = $("#en-hub-daily-meta");
  if (!meta) return;
  const n = articles.filter((a) => a.date === todayIso()).length;
  const rev = loadReview();
  const due = rev.filter((x) => isReviewDue(x)).length;
  const missDue = dueQuizMisses().length;
  meta.textContent =
    (n ? `今日 ${n} 篇` : "今日尚無文章") +
    (due ? ` · 聽寫 ${due} 個還不會` : "") +
    (rev.length ? ` · 生字 ${rev.length}` : "") +
    (missDue ? ` · 小測錯題 ${missDue}` : "");
  const missBtn = $("#btn-en-hub-quiz-miss");
  if (missBtn) {
    missBtn.hidden = !missDue;
    missBtn.textContent = missDue ? `小測錯題（${missDue}）` : "小測錯題";
  }
}

function bindUi() {
  $("#btn-en-hub-back")?.addEventListener("click", () => deps?.showView("home"));
  $("#btn-en-hub-quiz")?.addEventListener("click", () => {
    deps?.openEnSetup?.();
  });
  $("#btn-en-hub-daily")?.addEventListener("click", () => openDailyList());
  $("#btn-en-hub-dictation")?.addEventListener("click", () => {
    void openDictation();
  });
  $("#btn-en-hub-quiz-miss")?.addEventListener("click", () => {
    startQuizMiss();
  });
  $("#btn-en-hub-review")?.addEventListener("click", () => {
    void openReview();
  });
  $("#btn-en-hub-week")?.addEventListener("click", () => {
    void openWeekVocab();
  });

  $("#btn-en-daily-list-back")?.addEventListener("click", () => openEnHub());
  $("#btn-en-daily-reload")?.addEventListener("click", async () => {
    await ensureArticles(true);
    await openDailyList();
  });

  $("#btn-en-daily-date-prev")?.addEventListener("click", () => shiftSelectedDate(-1));
  $("#btn-en-daily-date-next")?.addEventListener("click", () => shiftSelectedDate(1));

  document.querySelectorAll("[data-en-daily-level]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lv = btn.getAttribute("data-en-daily-level");
      if (lv === "l1" || lv === "l2" || lv === "l3") {
        level = lv;
        localStorage.setItem("kid-quiz-en-daily-level", level);
        syncLevelChips();
        if (isDialogueActive()) {
          resetShadow();
          renderDialogue();
        }
        else if (
          current &&
          $("#view-en-daily-read")?.classList.contains("view-active")
        ) {
          renderReader();
        }
      }
    });
  });

  $("#btn-en-daily-read-back")?.addEventListener("click", () => {
    stopPlayBar({ dismiss: true });
    hideGloss();
    if (readerFromReview) {
      readerFromReview = false;
      void openReview();
      return;
    }
    openDailyList();
  });
  $("#btn-en-daily-speak-all")?.addEventListener("click", async () => {
    await playFullCurrent();
  });
  $("#btn-en-daily-done")?.addEventListener("click", () => {
    stopPlayBar({ dismiss: true });
    hideGloss();
    startMiniQuiz();
  });
  $("#btn-en-daily-dialogue")?.addEventListener("click", () => {
    openDialogue();
  });
  $("#btn-en-daily-dialogue-back")?.addEventListener("click", () => {
    hideGloss();
    stopPlayBar();
    if (current) {
      deps?.showView("enDailyRead");
      renderReader();
    } else {
      openDailyList();
    }
  });
  $("#btn-en-daily-dialogue-quiz")?.addEventListener("click", () => {
    stopPlayBar({ dismiss: true });
    hideGloss();
    startDialogueQuiz();
  });
  $("#btn-en-daily-next")?.addEventListener("click", () => {
    stopPlayBar({ dismiss: true });
    hideGloss();
    openNextArticle();
  });

  $("#btn-en-gloss-close")?.addEventListener("click", () => hideGloss());
  $("#btn-en-gloss-back")?.addEventListener("click", () => popGloss());
  $("#btn-en-gloss-speak")?.addEventListener("click", async () => {
    const w = $("#en-gloss-word")?.textContent;
    if (w) await playGlossWord(w);
  });
  $("#btn-en-gloss-example-speak")?.addEventListener("click", async () => {
    const ex = $("#en-gloss-example")?.textContent;
    if (ex) await playGlossExample(ex);
  });
  $("#btn-en-gloss-zh-speak")?.addEventListener("click", async () => {
    const zh = $("#en-gloss-zh")?.textContent?.trim();
    if (!zh || zh === "翻譯中…") return;
    unlockSpeechFromGesture();
    showPlayBar("中文說明播放中");
    const ok = await speakEnglish(zh, {
      fast: true,
      lang: "zh",
      alreadyZh: true,
      speed: playSpeed,
    });
    if (isEnSpeakViewActive()) {
      showPlayBar(ok ? "點 🔊 播全文" : "中文說明播放失敗");
    }
  });
  $("#btn-en-gloss-zh-toggle")?.addEventListener("click", () => {
    toggleGlossZhExpanded();
  });
  $("#btn-en-gloss-more")?.addEventListener("click", () => {
    const panel = $("#en-gloss-panel");
    setGlossMoreOpen(!glossMoreOpen, panel?.classList.contains("has-context"));
    requestAnimationFrame(() => syncDockVisibility());
  });
  $("#btn-en-gloss-add")?.addEventListener("click", () => {
    void addCurrentGlossToReview();
  });
  window.addEventListener("resize", () => syncDockVisibility());

  $("#btn-en-play-stop")?.addEventListener("click", () => stopPlayBar());
  document.querySelectorAll("[data-en-play-lang]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const lang = btn.getAttribute("data-en-play-lang");
      if (!PLAY_LANGS.includes(lang || "")) return;
      playLang = /** @type {'en'|'zh'|'en-zh'|'zh-en'} */ (lang);
      localStorage.setItem("kid-quiz-en-play-lang", playLang);
      syncPlayLangBtns();
      unlockSpeechFromGesture();
      await replayAfterPlayLangChange();
    });
  });
  document.querySelectorAll("[data-en-play-repeat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = btn.getAttribute("data-en-play-repeat");
      if (v !== "off" && v !== "sentence" && v !== "all") return;
      playRepeat = v;
      localStorage.setItem("kid-quiz-en-play-repeat", playRepeat);
      syncPlayRepeatBtns();
    });
  });
  document.querySelectorAll("[data-en-play-speed]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = Number(btn.getAttribute("data-en-play-speed"));
      if (!(v > 0)) return;
      playSpeed = v;
      localStorage.setItem("kid-quiz-en-play-speed", String(playSpeed));
      setSpeakingSpeed(playSpeed);
      syncPlaySpeedBtns();
    });
  });
  $("#en-play-en-voice")?.addEventListener("change", (e) => {
    setEnVoice(e.target.value);
    syncPlayVoiceSelects();
    unlockSpeechFromGesture();
    void replayAfterPlayLangChange();
  });
  $("#en-play-zh-voice")?.addEventListener("change", (e) => {
    setZhVoice(e.target.value);
    syncPlayVoiceSelects();
    unlockSpeechFromGesture();
    void replayAfterPlayLangChange();
  });

  $("#btn-en-review-back")?.addEventListener("click", () => openEnHub());
  $("#btn-en-review-dictation")?.addEventListener("click", () => {
    void openDictation({ reviewOnly: true });
  });
  $("#btn-en-review-clear")?.addEventListener("click", () => {
    if (confirm("手點加入的複習字會清掉。今天時事那 8 個聽寫字會留著。")) {
      clearManualReview();
      renderReviewList();
      syncHubMeta();
    }
  });

  $("#btn-en-daily-dictation-back")?.addEventListener("click", () => {
    if (confirm("離開聽寫？進度不會儲存。")) openEnHub();
  });
  $("#btn-en-daily-dictation-speak")?.addEventListener("click", () => {
    void speakDictationWord();
  });
  $("#btn-en-daily-dictation-zh")?.addEventListener("click", () => {
    dictationZhOpen = true;
    paintDictationHint(dictationQs[dictationIndex]);
  });
  $("#btn-en-daily-dictation-next")?.addEventListener("click", () => {
    void onDictationNext();
  });
  $("#en-daily-dictation-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void onDictationNext();
    }
  });

  $("#btn-en-daily-quiz-back")?.addEventListener("click", () => {
    if (quizReviewing) {
      leaveQuizReview();
      return;
    }
    if (confirm("離開小測？進度不會儲存。")) {
      if (quizKind === "week" || quizKind === "miss") {
        openEnHub();
      } else if (quizKind === "dialogue") {
        deps?.showView("enDailyDialogue");
        renderDialogue();
      } else {
        deps?.showView("enDailyRead");
        if (current) renderReader();
      }
    }
  });
  $("#btn-en-daily-quiz-prev")?.addEventListener("click", () => {
    if (quizIndex <= 0) return;
    quizIndex -= 1;
    renderQuizQ();
  });
  $("#btn-en-daily-quiz-next")?.addEventListener("click", () => {
    const atLast = quizIndex >= quizQs.length - 1;
    if (quizReviewing) {
      if (atLast) leaveQuizReview();
      else {
        quizIndex += 1;
        renderQuizQ();
      }
      return;
    }
    if (atLast) {
      void submitMiniQuiz();
      return;
    }
    quizIndex += 1;
    renderQuizQ();
  });
}

export async function openDailyList() {
  readerFromReview = false;
  syncLevelChips();
  const list = $("#en-daily-list");
  if (list) list.innerHTML = "<p class=\"en-daily-loading\">載入中…</p>";
  deps?.showView("enDailyList");

  await ensureArticles();
  syncHubMeta();
  ensureSelectedDate();
  renderDateChips();
  renderArticleList();
}

function availableDates() {
  const set = new Set(articles.map((a) => a.date).filter(Boolean));
  return [...set].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

function ensureSelectedDate() {
  const dates = availableDates();
  const today = todayIso();
  if (dates.includes(today)) {
    selectedDate = today;
    localStorage.setItem("kid-quiz-en-daily-date", selectedDate);
    return;
  }
  if (selectedDate && dates.includes(selectedDate)) return;
  selectedDate = dates[0] || today;
  localStorage.setItem("kid-quiz-en-daily-date", selectedDate);
}

function shiftSelectedDate(stepTowardOlder) {
  const dates = availableDates();
  if (!dates.length) return;
  ensureSelectedDate();
  const i = dates.indexOf(selectedDate);
  const next = dates[i + stepTowardOlder];
  if (!next) return;
  selectedDate = next;
  localStorage.setItem("kid-quiz-en-daily-date", selectedDate);
  renderDateChips();
  renderArticleList();
}

function renderDateChips() {
  const box = $("#en-daily-date-chips");
  const hint = $("#en-daily-date-hint");
  if (!box) return;
  const dates = availableDates();
  box.innerHTML = "";
  if (!dates.length) {
    if (hint) hint.textContent = "尚無歷史日期（產文後會出現在這裡）";
    return;
  }
  if (hint) {
    const today = todayIso();
    hint.textContent =
      selectedDate === today
        ? "今天 · 可左右切換看過去幾天"
        : `共 ${dates.length} 天有文章 · 點日期或用 ‹ › 切換`;
  }

  for (const d of dates) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip" + (d === selectedDate ? " chip-active" : "");
    btn.textContent = formatDateChip(d);
    btn.title = d;
    btn.addEventListener("click", () => {
      selectedDate = d;
      localStorage.setItem("kid-quiz-en-daily-date", selectedDate);
      renderDateChips();
      renderArticleList();
    });
    box.appendChild(btn);
  }

  // 讓目前日期晶片滾到可見
  const active = box.querySelector(".chip-active");
  active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });

  const prev = $("#btn-en-daily-date-prev");
  const next = $("#btn-en-daily-date-next");
  const i = dates.indexOf(selectedDate);
  if (prev) prev.disabled = i <= 0;
  if (next) next.disabled = i < 0 || i >= dates.length - 1;
}

function formatDateChip(iso) {
  const today = todayIso();
  if (iso === today) return "今天";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${Number(m[2])}/${Number(m[3])}`;
}

function renderArticleList() {
  const list = $("#en-daily-list");
  const empty = $("#en-daily-empty");
  if (!list) return;
  list.innerHTML = "";

  const dayArts = articles
    .filter((a) => a.date === selectedDate)
    .sort((a, b) => a.seq - b.seq);

  if (!dayArts.length) {
    if (empty) empty.hidden = false;
    list.appendChild(
      Object.assign(document.createElement("p"), {
        className: "en-daily-empty-hint",
        textContent: selectedDate
          ? `${selectedDate} 尚無文章。可切換其他日期，或產文後按重新載入。`
          : "尚無文章。請先在試算表「英文文章」產文。",
      })
    );
    return;
  }
  if (empty) empty.hidden = true;

  for (const art of dayArts) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "en-daily-card";
    const cat = CAT_LABEL[art.category] || art.category;
    const zh = titleZhOf(art);
    const prog = articleProgress(art.id);
    const tags = [
      prog.read ? "讀過" : "",
      prog.quiz ? "小測完成" : "",
      prog.dialogue ? "對話完成" : "",
    ].filter(Boolean);
    btn.innerHTML = `<span class="en-daily-card-cat">${escapeHtml(cat)}</span>
      <span class="en-daily-card-title">${escapeHtml(art.title)}</span>
      ${zh ? `<span class="en-daily-card-title-zh">${escapeHtml(zh)}</span>` : ""}
      <span class="en-daily-card-meta">${art.status === "draft" ? "草稿" : "已發布"} · ${escapeHtml(art.date)} · Level 可切換</span>
      ${tags.length ? `<span class="en-daily-card-done">${tags.map((t) => `<span>${escapeHtml(t)}</span>`).join("")}</span>` : ""}`;
    btn.addEventListener("click", () => openReader(art.id));
    list.appendChild(btn);
  }
}

function syncLevelChips() {
  document.querySelectorAll("[data-en-daily-level]").forEach((btn) => {
    btn.classList.toggle(
      "chip-active",
      btn.getAttribute("data-en-daily-level") === level
    );
  });
}

function openReader(id) {
  stopPlayBar({ dismiss: true });
  current = articles.find((a) => a.id === id) || null;
  if (!current) {
    deps?.showWarn?.("找不到文章", "請重新載入列表。");
    return;
  }
  glossStack = [];
  hideGloss();
  dlgZhCache.clear();
  dlgRole = "";
  markArticleProgress(current.id, "read");
  deps?.showView("enDailyRead");
  renderReader();
}

function openNextArticle() {
  if (!current) {
    openDailyList();
    return;
  }
  const sameDay = articles.filter((a) => a.date === current.date);
  const i = sameDay.findIndex((a) => a.id === current.id);
  const next = sameDay[i + 1] || sameDay[0];
  if (next) openReader(next.id);
}

function renderReader() {
  if (!current) return;
  resetShadow();
  const cat = CAT_LABEL[current.category] || current.category;
  const sub = $("#en-daily-read-sub");
  if (sub) sub.textContent = `${level.toUpperCase()} · ${cat}`;
  const titleEl = $("#en-daily-title");
  const titleZhEl = $("#en-daily-title-zh");
  const bodyEl = $("#en-daily-body");
  if (titleEl) titleEl.innerHTML = renderClickableText(current.title, current, null, true);
  if (titleZhEl) {
    const zh = titleZhOf(current);
    titleZhEl.textContent = zh;
    titleZhEl.hidden = !zh;
  }
  if (bodyEl) {
    bodyEl.innerHTML = renderClickableBody(bodyForLevel(current), current);
  }
  bindWordClicks(titleEl);
  bindWordClicks(bodyEl);
  bindSentencePlay(bodyEl);
  void markArticleMorph([titleEl, bodyEl]);
  renderReviewStrip();
  const body = bodyForLevel(current);
  renderClozeCard("en-daily-cloze", body, current);
  prefetchEnglishAudio(current.title);
  prefetchEnglishAudio(body);
  // 預熱前兩句中文神經音，手機較不易落到機械備援
  const sents = splitEnglishSentences(body);
  const zhSents = splitChineseSentences(bodyZhForLevel(current));
  const warm = zhSents.length === sents.length ? zhSents : sents;
  for (const s of warm.slice(0, 2)) prefetchChineseAudio(s);
  for (const v of current.vocab || []) {
    if (v.word) prefetchEnglishAudio(v.word);
  }
  // 閱讀頁常駐底部播放列，🔊 在「中文」右邊可點全文
  showPlayBarIdle();
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderClickableBody(text, art, extraWords) {
  const sentences = splitEnglishSentences(text);
  if (!sentences.length) return renderClickableText(text, art, extraWords, true);
  return sentences
    .map(
      (sent, i) =>
        `<span class="en-sent-row"><button type="button" class="en-sent-play" data-en-sent-play="${i}" aria-label="播放這句">▶</button><span class="en-sent" data-en-sent="${i}">${renderClickableText(sent, art, extraWords, true)}</span></span>`
    )
    .join("");
}

function renderClickableText(text, art, extraWords, markMorph) {
  const map = vocabMap(art, extraWords);
  return String(text || "").replace(/([A-Za-z][A-Za-z'-]*)/g, (word) => {
    const key = word.toLowerCase();
    const isKey = map.has(key);
    const parts = ["en-word"];
    if (isKey) parts.push("en-word-key");
    if (markMorph && peekLocalMorph(word)) parts.push("en-word-morph");
    return `<button type="button" class="${parts.join(" ")}" data-en-word="${escapeHtml(word)}">${escapeHtml(word)}</button>`;
  });
}

let morphMarkSeq = 0;

function paintMorphClass(roots, word) {
  const key = String(word || "").toLowerCase();
  if (!key) return;
  for (const root of roots || []) {
    root?.querySelectorAll("[data-en-word]").forEach((btn) => {
      if (String(btn.getAttribute("data-en-word") || "").toLowerCase() === key) {
        btn.classList.add("en-word-morph");
      }
    });
  }
}

async function markArticleMorph(roots) {
  const seq = ++morphMarkSeq;
  const list = (roots || []).filter(Boolean);
  if (!list.length) return;
  const pending = [];
  const seen = new Set();
  for (const root of list) {
    root.querySelectorAll("[data-en-word]").forEach((btn) => {
      const w = btn.getAttribute("data-en-word") || "";
      const key = w.toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      if (btn.classList.contains("en-word-morph")) return;
      if (!couldBeAffixWord(w)) return;
      pending.push(w);
    });
  }
  pending.sort((a, b) => b.length - a.length);
  const jobs = pending.slice(0, 40);
  let i = 0;
  const worker = async () => {
    while (i < jobs.length) {
      if (seq !== morphMarkSeq) return;
      const w = jobs[i++];
      const morph = await analyzeEnglishMorph(w);
      if (seq !== morphMarkSeq) return;
      if (morph?.combo) paintMorphClass(list, w);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, () => worker()));
}

function bindSentencePlay(root) {
  if (!root) return;
  root.querySelectorAll("[data-en-sent-play]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const i = Number(btn.getAttribute("data-en-sent-play"));
      const sentEl = root.querySelector(`.en-sent[data-en-sent="${i}"]`);
      const text = String(sentEl?.innerText || "").trim();
      if (!text) return;
      const speaker = btn.getAttribute("data-en-speaker") || "";
      let zhOne = "";
      if (isDialogueActive()) {
        zhOne = turnZh(dialogueOf(current)?.turns?.[i]);
      } else {
        const enSents = splitEnglishSentences(bodyForLevel(current));
        const zhSents = splitChineseSentences(bodyZhForLevel(current));
        if (enSents.length === zhSents.length) zhOne = zhSents[i] || "";
      }
      await playWithBar(text, {
        label: "單句播放中",
        highlightIndex: i,
        speakers: speaker ? [speaker] : undefined,
        zhChunks: zhOne ? [zhOne] : undefined,
      });
    });
  });
}

function dialogueOf(art) {
  const d = art?.dialogue;
  if (!d || typeof d !== "object") return null;
  const turns = Array.isArray(d.turns) ? d.turns.filter(Boolean) : [];
  if (!turns.length) return null;
  return d;
}

function dialogueFocusWords(d) {
  const out = [];
  for (const t of d?.turns || []) {
    for (const w of t.focus || t.focus_words || []) {
      if (w) out.push(String(w));
    }
  }
  return out;
}

function turnText(turn) {
  if (!turn) return "";
  if (level === "l3") return String(turn.l3 || turn.l2 || turn.l1 || "").trim();
  if (level === "l2") return String(turn.l2 || turn.l1 || turn.l3 || "").trim();
  return String(turn.l1 || turn.l2 || turn.l3 || "").trim();
}

function turnZh(turn) {
  if (!turn) return "";
  if (level === "l3") {
    return String(turn.zh_l3 || turn.zh_l2 || turn.zh_l1 || turn.zh || "").trim();
  }
  if (level === "l2") {
    return String(turn.zh_l2 || turn.zh_l1 || turn.zh_l3 || turn.zh || "").trim();
  }
  return String(turn.zh_l1 || turn.zh_l2 || turn.zh || "").trim();
}

function dialogueSpeakerNames(d) {
  const names = [];
  const add = (n) => {
    const s = String(n || "").trim();
    if (s && !names.includes(s)) names.push(s);
  };
  for (const n of d?.roles || []) add(n);
  for (const t of d?.turns || []) add(t.speaker);
  return names;
}

const EN_DLG_VOICES_US = [
  "en-US-GuyNeural",
  "en-US-JennyNeural",
  "en-US-AriaNeural",
];
const EN_DLG_VOICES_GB = [
  "en-GB-RyanNeural",
  "en-GB-SoniaNeural",
  "en-GB-LibbyNeural",
];
const ZH_DLG_VOICES_CN = [
  "zh-CN-YunxiNeural",
  "zh-CN-XiaoxiaoNeural",
  "zh-CN-YunyangNeural",
];
const ZH_DLG_VOICES_TW = [
  "zh-TW-YunJheNeural",
  "zh-TW-HsiaoChenNeural",
  "zh-TW-HsiaoYuNeural",
];

function voiceForDialogueSpeaker(name, lang) {
  const d = current ? dialogueOf(current) : null;
  const names = dialogueSpeakerNames(d);
  let i = names.indexOf(String(name || "").trim());
  if (i < 0) i = 0;
  const rest =
    lang === "zh"
      ? getZhAccent() === "tw"
        ? ZH_DLG_VOICES_TW
        : ZH_DLG_VOICES_CN
      : getEnAccent() === "gb"
        ? EN_DLG_VOICES_GB
        : EN_DLG_VOICES_US;
  const pool = [...new Set([preferredTtsVoice(lang), ...rest])];
  return pool[i % pool.length];
}

function dialogueTurnTexts(d) {
  return (d?.turns || []).map((t) => turnText(t)).filter(Boolean);
}

function dialogueTurnPlayList(d) {
  const chunks = [];
  const speakers = [];
  (d?.turns || []).forEach((t, i) => {
    const text = turnText(t);
    if (!text) return;
    chunks.push(text);
    speakers.push(String(t.speaker || `A${i + 1}`).trim());
  });
  return { chunks, speakers };
}

async function playFullCurrent() {
  if (!current) return;
  if (isDialogueActive()) {
    const d = dialogueOf(current);
    const { chunks, speakers } = dialogueTurnPlayList(d);
    if (!chunks.length) return;
    await playWithBar(chunks.join(" "), {
      label: "全文播放中",
      followSentences: true,
      chunks,
      speakers,
      zhChunks: alignedZhChunks(chunks) || undefined,
    });
    return;
  }
  const body = bodyForLevel(current);
  const enSents = splitEnglishSentences(body);
  const title = String(current.title || "").trim();
  const chunks = [title, ...enSents].filter(Boolean);
  const zhBody = alignedZhChunks(enSents);
  const zhChunks =
    zhBody && zhBody.length === enSents.length
      ? [titleZhOf(current), ...zhBody]
      : [titleZhOf(current), ...enSents.map(() => "")];
  await playWithBar(chunks.join(" "), {
    label: "全文播放中",
    followSentences: true,
    chunks,
    zhChunks,
    highlightOffset: 1,
  });
}

function dialogueShadowSentences() {
  const d = current ? dialogueOf(current) : null;
  if (!d || !dlgRole) return [];
  return (d.turns || [])
    .filter((t) => String(t.speaker || "").trim() === dlgRole)
    .map((t) => ({ en: turnText(t), zh: turnZh(t) }))
    .filter((s) => s.en);
}

function openDialogueShadow() {
  if (!dlgRole) {
    deps?.showWarn?.("先選角色", "先選你要演的角色，再跟讀自己的台詞。");
    return;
  }
  if (!dialogueShadowSentences().length) {
    deps?.showWarn?.("這個角色沒有台詞", "換一個角色再跟讀。");
    return;
  }
  openShadow(0, "dlg");
}

function renderDialogueRoles(d) {
  const box = $("#en-dlg-role-chips");
  if (!box) return;
  const names = dialogueSpeakerNames(d);
  if (dlgRole && !names.includes(dlgRole)) dlgRole = "";
  box.innerHTML = "";
  for (const name of names) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip" + (name === dlgRole ? " chip-active" : "");
    btn.textContent = name;
    btn.addEventListener("click", () => {
      dlgRole = name;
      resetShadow();
      renderDialogue();
    });
    box.appendChild(btn);
  }
}

function openDialogue() {
  if (!current) return;
  if (!dialogueOf(current)) {
    deps?.showWarn?.("尚無情境對話", "這篇還沒有對話資料。請先更新試算表後重新載入。");
    return;
  }
  hideGloss();
  stopPlayBar();
  resetShadow();
  deps?.showView("enDailyDialogue");
  renderDialogue();
}

function renderDialogue() {
  if (!current) return;
  const d = dialogueOf(current);
  if (!d) return;
  const cat = CAT_LABEL[current.category] || current.category;
  const sub = $("#en-daily-dialogue-sub");
  if (sub) sub.textContent = `${level.toUpperCase()} · 情境對話`;
  const scene = $("#en-daily-dialogue-scene");
  const roles = $("#en-daily-dialogue-roles");
  const bodyEl = $("#en-daily-dialogue-body");
  if (scene) scene.textContent = String(d.scene || current.title || "");
  if (roles) {
    const list = Array.isArray(d.roles) ? d.roles.filter(Boolean) : [];
    roles.textContent = list.length ? `角色：${list.join(" / ")}` : "";
    roles.hidden = !list.length;
  }
  renderDialogueRoles(d);
  const extra = dialogueFocusWords(d);
  if (bodyEl) {
    bodyEl.innerHTML = (d.turns || [])
      .map((t, i) => {
        const text = turnText(t);
        const speaker = String(t.speaker || `A${i + 1}`);
        const name = escapeHtml(speaker);
        const mine = dlgRole && speaker.trim() === dlgRole ? " is-my-role" : "";
        return `<div class="en-dlg-turn${mine}"><span class="en-dlg-speaker">${name}</span><span class="en-sent-row"><button type="button" class="en-sent-play" data-en-sent-play="${i}" data-en-speaker="${name}" aria-label="播放這句">▶</button><span class="en-sent" data-en-sent="${i}">${renderClickableText(text, current, extra, true)}</span></span><button type="button" class="en-dlg-zh-toggle" data-en-dlg-zh="${i}">中文 ▼</button><p class="en-dlg-zh" data-en-dlg-zh-text="${i}" hidden></p></div>`;
      })
      .join("");
    bindWordClicks(bodyEl);
    bindSentencePlay(bodyEl);
    bindDialogueZhToggles(bodyEl, d);
    void markArticleMorph([bodyEl]);
  }
  const playList = dialogueTurnPlayList(d);
  prefetchEnglishAudio(playList.chunks.join(" "));
  const zhList = alignedZhChunks(playList.chunks) || [];
  playList.chunks.slice(0, 2).forEach((s, i) => {
    prefetchChineseAudio(zhList[i] || s, voiceForDialogueSpeaker(playList.speakers[i], "zh"));
  });
  renderClozeCard("en-dlg-cloze", playList.chunks.join(" "), current, extra);
  showPlayBarIdle();
}

function bindDialogueZhToggles(root, d) {
  if (!root) return;
  root.querySelectorAll("[data-en-dlg-zh]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const i = Number(btn.getAttribute("data-en-dlg-zh"));
      const p = root.querySelector(`[data-en-dlg-zh-text="${i}"]`);
      if (!p) return;
      if (!p.hidden && p.textContent && p.textContent !== "翻譯中…") {
        p.hidden = true;
        btn.textContent = "中文 ▼";
        return;
      }
      const cacheKey = `${current?.id || ""}|${level}|${i}`;
      let zh = dlgZhCache.get(cacheKey) || "";
      p.hidden = false;
      btn.textContent = "中文 ▲";
      if (!zh) {
        const turn = d?.turns?.[i];
        zh = turnZh(turn);
        if (!zh) {
          p.textContent = "翻譯中…";
          const src = turnText(turn);
          zh =
            (await translateEnToZh(src)) ||
            "（暫無中文）";
        }
        dlgZhCache.set(cacheKey, zh);
      }
      p.textContent = zh;
    });
  });
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildClozeItem(text, art, extraWords) {
  const map = vocabMap(art, extraWords);
  const sentences = splitEnglishSentences(text);
  const hits = [];
  for (const sent of sentences) {
    const words = sent.match(/[A-Za-z][A-Za-z'-]*/g) || [];
    for (const w of words) {
      if (w.length < 4) continue;
      const entry = map.get(w.toLowerCase());
      if (!entry?.word) continue;
      hits.push({ sent, surface: w, answer: entry.word });
    }
  }
  if (!hits.length) return null;
  const pick = hits[Math.floor(Math.random() * hits.length)];
  const sentence = pick.sent.replace(
    new RegExp(`\\b${escapeRegex(pick.surface)}\\b`),
    "______"
  );
  const pool = [...map.values()]
    .map((v) => v.word)
    .filter((w) => w.toLowerCase() !== pick.answer.toLowerCase());
  const options = shuffle([pick.answer, ...shuffle(pool).slice(0, 3)]).slice(
    0,
    4
  );
  if (options.length < 2) return null;
  if (!options.some((o) => o.toLowerCase() === pick.answer.toLowerCase())) {
    options[0] = pick.answer;
  }
  return {
    sentence,
    answer: pick.answer,
    options: shuffle(options),
  };
}

function renderClozeCard(idPrefix, text, art, extraWords) {
  const card = $(`#${idPrefix}`);
  const prompt = $(`#${idPrefix}-prompt`);
  const opts = $(`#${idPrefix}-options`);
  if (!card || !prompt || !opts) return;
  const item = buildClozeItem(text, art, extraWords);
  if (!item) {
    card.hidden = true;
    opts.innerHTML = "";
    prompt.textContent = "";
    const fb0 = $(`#${idPrefix}-feedback`);
    if (fb0) {
      fb0.hidden = true;
      fb0.textContent = "";
    }
    return;
  }
  card.hidden = false;
  prompt.textContent = item.sentence;
  const fb = $(`#${idPrefix}-feedback`);
  if (fb) {
    fb.hidden = true;
    fb.textContent = "";
    fb.classList.remove("is-ok", "is-no");
  }
  opts.innerHTML = "";
  let locked = false;
  for (const opt of item.options) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-secondary btn-block";
    btn.textContent = opt;
    btn.addEventListener("click", () => {
      if (locked) return;
      locked = true;
      opts.querySelectorAll("button").forEach((b) => {
        b.disabled = true;
      });
      const ok =
        String(opt).toLowerCase() === String(item.answer).toLowerCase();
      btn.classList.add(ok ? "en-cloze-ok" : "en-cloze-no");
      if (!ok) {
        opts.querySelectorAll("button").forEach((b) => {
          if (
            String(b.textContent).toLowerCase() ===
            String(item.answer).toLowerCase()
          ) {
            b.classList.add("en-cloze-ok");
          }
        });
      }
      if (fb) {
        fb.hidden = false;
        fb.classList.toggle("is-ok", ok);
        fb.classList.toggle("is-no", !ok);
        fb.textContent = ok
          ? `正確！答案是 ${item.answer}`
          : `不對，答案是 ${item.answer}`;
      }
      if (ok) {
        deps?.showOk?.("正確！", `空格是 ${item.answer}`);
      } else {
        deps?.showWarn?.("不對", `答案是 ${item.answer}`);
      }
    });
    opts.appendChild(btn);
  }
}

function bindWordClicks(root) {
  if (!root) return;
  root.querySelectorAll("[data-en-word]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      unlockSpeechFromGesture();
      const w = btn.getAttribute("data-en-word") || "";
      const inGloss = Boolean(
        btn.closest("#en-gloss-text, #en-gloss-senses, #en-gloss-related")
      );
      const next = btn.nextElementSibling?.getAttribute("data-en-word") || "";
      openGloss(w, !inGloss, phraseZhFor(w, next));
    });
  });
}

function lookupLocalGloss(word) {
  const key = word.toLowerCase();
  const fromArt = current ? vocabMap(current).get(key) : null;
  if (fromArt?.gloss) {
    return {
      ...fromArt,
      contextGloss: fromArt.gloss,
      contextZh: fromArt.zh,
    };
  }
  const fromReview = loadReview().find((r) => r.word.toLowerCase() === key);
  if (fromReview?.gloss) {
    return {
      word: fromReview.word,
      gloss: fromReview.gloss,
      example: fromReview.example || "",
      phonetic: fromReview.phonetic || "",
      synonyms: Array.isArray(fromReview.synonyms) ? fromReview.synonyms : [],
      antonyms: Array.isArray(fromReview.antonyms) ? fromReview.antonyms : [],
      morph: fromReview.morph || null,
    };
  }
  return null;
}

function phraseZhFor(word, next) {
  const w = String(word || "").toLowerCase();
  const n = String(next || "").toLowerCase();
  if (w === "fair" && n === "touch") return "公平的";
  return "";
}

function applyPhraseZh(entry, phraseZh) {
  if (!entry || !phraseZh) return entry;
  entry.zh = phraseZh;
  entry.contextZh = phraseZh;
  for (const sense of entry.senses || []) {
    if (sense.pos !== "adj.") continue;
    if (/^just\b/i.test(String(sense.definition || ""))) sense.zh = "公平的";
    else if (/市集|集市/.test(String(sense.zh || ""))) sense.zh = "";
  }
  return entry;
}

async function openGloss(word, reset, phraseZh = "") {
  const seq = ++glossSeq;
  const local = lookupLocalGloss(word);
  if (local) {
    if (reset) glossStack = [local];
    else glossStack.push(local);
    applyPhraseZh(local, phraseZh);
    showGloss(local);
    const online = await lookupEnglishGloss(word);
    if (seq !== glossSeq || !online?.senses?.length) return;
    const upgraded = applyPhraseZh(
      {
        ...online,
        contextGloss: local.gloss,
        contextZh: phraseZh || (hasCjkText(local.contextZh) ? local.contextZh : local.zh),
        zh: phraseZh || local.zh || online.zh,
      },
      phraseZh
    );
    glossStack[glossStack.length - 1] = upgraded;
    showGloss(upgraded);
    return;
  }

  const loading = {
    word,
    gloss: "Looking up meaning…",
    example: "",
    phonetic: "",
  };
  if (reset) glossStack = [loading];
  else glossStack.push(loading);
  showGloss(loading, { speak: false });

  const online = await lookupEnglishGloss(word);
  if (seq !== glossSeq) return;
  const entry = applyPhraseZh(
    online || {
      word,
      gloss: fallbackGloss(word),
      example: "",
      phonetic: "",
    },
    phraseZh
  );
  glossStack[glossStack.length - 1] = entry;
  showGloss(entry);
}

function popGloss() {
  if (glossStack.length <= 1) {
    hideGloss();
    return;
  }
  glossStack.pop();
  showGloss(glossStack[glossStack.length - 1]);
}

/** 中文說明句是否展開（預設收合，點 ▼ 才顯示） */
let glossZhExpanded = false;
let glossMoreOpen = false;

function setGlossMoreOpen(open, hasContext = false) {
  glossMoreOpen = Boolean(open);
  const panel = $("#en-gloss-panel");
  if (panel) {
    panel.classList.toggle("en-gloss-compact", !glossMoreOpen);
    panel.classList.toggle("has-context", Boolean(hasContext));
  }
  const btn = $("#btn-en-gloss-more");
  if (btn) {
    btn.hidden = false;
    btn.textContent = glossMoreOpen ? "收合意思 ▲" : "更多意思";
    btn.setAttribute("aria-expanded", glossMoreOpen ? "true" : "false");
  }
}

function setGlossZhExpanded(open) {
  glossZhExpanded = Boolean(open);
  const zhEl = $("#en-gloss-zh");
  const toggle = $("#btn-en-gloss-zh-toggle");
  const text = zhEl?.textContent?.trim() || "";
  const canShow = Boolean(text) && text !== "翻譯中…";
  if (zhEl) zhEl.hidden = !(glossZhExpanded && canShow);
  if (toggle) {
    toggle.textContent = glossZhExpanded ? "▲" : "▼";
    toggle.setAttribute("aria-expanded", glossZhExpanded ? "true" : "false");
    toggle.disabled = !canShow;
  }
}

function toggleGlossZhExpanded() {
  setGlossZhExpanded(!glossZhExpanded);
  requestAnimationFrame(() => syncDockVisibility());
}

function renderGlossHead(entry) {
  const contextGloss = String(entry.contextGloss || "").trim();
  const en = contextGloss || String(entry.gloss || "").trim();
  const zh = String(
    entry.contextZh || (!contextGloss ? entry.zhGloss : "") || ""
  ).trim();
  const label = contextGloss
    ? `<span class="en-gloss-context-label">本篇詞義：</span>`
    : "";
  const zhHtml = hasCjkText(zh)
    ? `<p class="en-gloss-context-zh">${escapeHtml(zh)}</p>`
    : contextGloss
      ? `<p class="en-gloss-context-zh">翻譯中…</p>`
      : "";
  return `${label}${renderClickableText(en, current)}${zhHtml}`;
}

function renderGlossSenses(senses, word) {
  if (!Array.isArray(senses) || !senses.length) return "";
  return senses
    .map((sense) => {
      const pos = escapeHtml(sense?.pos || "");
      const definition = renderClickableText(
        String(sense?.definition || ""),
        current
      );
      const zh = String(sense?.zh || "").trim();
      const example = String(sense?.example || "").trim();
      return `<div class="en-gloss-sense">
        <span class="en-gloss-pos">${pos}</span>
        <div class="en-gloss-sense-body">
          <p class="en-gloss-sense-en">${definition}</p>
          ${zh ? `<p class="en-gloss-sense-zh">${escapeHtml(zh)}${sense?.zhSource === "machine" ? " <small>（自動翻譯）</small>" : ""}</p>` : ""}
          ${example ? `<p class="en-gloss-sense-example">${highlightTargetWord(example, word)}</p>` : ""}
        </div>
      </div>`;
    })
    .join("");
}

function glossHeadZhText(entry) {
  if (!entry || entry.kind === "family") return "";
  const senseZh = Array.isArray(entry.senses)
    ? entry.senses.find((s) => hasCjkText(s.zh))?.zh
    : "";
  return (
    reviewZhOk(entry.word, entry.contextZh) ||
    shortZh(entry.zh) ||
    firstZhClause(entry.zh) ||
    firstZhClause(senseZh) ||
    firstZhClause(entry.zhGloss) ||
    ""
  );
}

function setGlossWordZh(text, loading = false) {
  const el = $("#en-gloss-word-zh");
  if (!el) return;
  const t = toTraditional(String(text || "").trim());
  el.textContent = t;
  el.hidden = !t;
  el.classList.toggle("is-loading", Boolean(loading));
}

function setGlossZhUi(zhText) {
  const row = $("#en-gloss-zh-row");
  const zhEl = $("#en-gloss-zh");
  const speakBtn = $("#btn-en-gloss-zh-speak");
  const raw = toTraditional(String(zhText || "").trim());
  const loading = raw === "翻譯中…";
  const has = Boolean(raw);
  if (zhEl) zhEl.textContent = has ? raw : "";
  if (row) row.hidden = !has;
  if (speakBtn) speakBtn.disabled = !has || loading;
  setGlossZhExpanded(Boolean(raw) && !loading);
}

/** 英英解釋／義項都補上中文，給畫面顯示也給中文朗讀用 */
async function fillGlossChinese(entry, seq) {
  if (!entry || entry.kind === "family") return;
  if (/^Looking up/i.test(String(entry.gloss || ""))) return;
  const senses = Array.isArray(entry.senses) ? entry.senses : [];
  if (hasCjkText(entry.zh)) entry.zh = toTraditional(entry.zh);
  if (hasCjkText(entry.zhGloss)) entry.zhGloss = toTraditional(entry.zhGloss);
  for (const sense of senses) {
    if (hasCjkText(sense.zh)) sense.zh = toTraditional(sense.zh);
  }
  const wordZhJob = (async () => {
    if (reviewZhOk(entry.word, entry.contextZh)) {
      entry.zh = shortZh(entry.contextZh);
      return;
    }
    if (senses.some((s) => hasCjkText(s.zh) || s.definition)) return;
    if (reviewZhOk(entry.word, entry.zh)) return;
    const src = String(entry.word || "").trim();
    if (!src || !/^[a-zA-Z]/.test(src)) return;
    const raw = (await translateEnToZh(src)) || "";
    const zh = firstZhClause(raw);
    if (zh && isPlausibleZh(src, zh)) entry.zh = zh;
  })();
  await Promise.all([
    wordZhJob,
    ...senses.map(async (sense) => {
      if (hasCjkText(sense.zh)) return;
      const lemma = lemmaFromGloss(sense.definition);
      const def = String(sense.definition || "").trim();
      const word = String(entry.word || "").trim();
      const src =
        (def && /^just\b/i.test(def) && word
          ? `${word}, meaning ${def.replace(/\.$/, "")}`
          : "") ||
        lemma ||
        (def.length <= 80 ? def : "") ||
        word;
      if (!src) return;
      const raw = (await translateEnToZh(src)) || "";
      if (hasCjkText(raw) && isPlausibleZh(src, raw)) {
        let zh = firstZhClause(raw) || raw;
        if (/meaning /i.test(src)) zh = zh.split(/[，,]/)[0].trim() || zh;
        sense.zh = zh;
        sense.zhSource = "machine";
      }
    }),
  ]);
  const contextEn = String(entry.contextGloss || "").trim();
  if (contextEn && !hasCjkText(entry.contextZh)) {
    const raw = (await translateEnToZh(contextEn)) || "";
    if (hasCjkText(raw) && isPlausibleZh(contextEn, raw)) entry.contextZh = raw;
  }
  const justSense = senses.find(
    (s) =>
      s.pos === "adj." &&
      /^(just|equitable|impartial|unbiased|honest|lawful|legal)\b/i.test(
        String(s.definition || "").trim()
      ) &&
      hasCjkText(s.zh)
  );
  if (justSense) entry.zh = firstZhClause(justSense.zh);
  if (reviewZhOk(entry.word, entry.contextZh)) {
    entry.zh = shortZh(entry.contextZh);
  }
  if (!hasCjkText(entry.zhGloss)) {
    const fromContext = hasCjkText(entry.contextZh) ? entry.contextZh : "";
    const fromSense = senses.find((s) => hasCjkText(s.zh))?.zh || "";
    if (fromContext) {
      entry.zhGloss = fromContext;
    } else if (hasCjkText(fromSense)) {
      entry.zhGloss = fromSense;
    } else {
      const gloss = String(entry.gloss || "").trim();
      const lemma = lemmaFromGloss(gloss);
      const src = lemma || gloss;
      if (src && !/^Looking up/i.test(src) && !/^Sorry,/i.test(src)) {
        const raw = (await translateEnToZh(src)) || "";
        if (hasCjkText(raw)) entry.zhGloss = raw;
      }
    }
  }
  if (!firstZhClause(entry.zh) || !reviewZhOk(entry.word, entry.zh)) {
    const fallback =
      reviewZhOk(entry.word, entry.contextZh) ||
      firstZhClause(entry.contextZh) ||
      firstZhClause(entry.zhGloss);
    if (reviewZhOk(entry.word, fallback)) entry.zh = fallback;
  }
  if (seq !== glossSeq) return;
  if (glossStack.length) {
    const top = glossStack[glossStack.length - 1];
    if (String(top.word || "").toLowerCase() === String(entry.word || "").toLowerCase()) {
      glossStack[glossStack.length - 1] = { ...top, ...entry };
    }
  }
  const g = $("#en-gloss-text");
  if (g) {
    g.innerHTML = renderGlossHead(entry);
    g.hidden = !String(entry.contextGloss || "").trim() && senses.length > 0;
    if (!g.hidden) bindWordClicks(g);
  }
  const sensesEl = $("#en-gloss-senses");
  if (sensesEl && senses.length) {
    sensesEl.innerHTML = renderGlossSenses(senses, entry.word);
    sensesEl.hidden = false;
    bindWordClicks(sensesEl);
  }
  const headHasZh = hasCjkText(entry.contextZh) || hasCjkText(entry.zhGloss);
  const sensesHaveZh = senses.some((s) => hasCjkText(s.zh));
  if (headHasZh || sensesHaveZh) setGlossZhUi("");
  else setGlossZhUi(entry.zhGloss || "");
  setGlossWordZh(glossHeadZhText(entry));
  requestAnimationFrame(() => syncDockVisibility());
}

function showGloss(entry, opts = {}) {
  const panel = $("#en-gloss-panel");
  if (!panel) return;
  const willSpeak = opts.speak !== false;
  const seq = glossSeq;

  if (glossCloseTimer) {
    clearTimeout(glossCloseTimer);
    glossCloseTimer = 0;
  }

  panel.hidden = false;
  void panel.offsetHeight;
  document.body.classList.add("en-gloss-open");
  const closeBtn = $("#btn-en-gloss-close");
  if (closeBtn) closeBtn.hidden = false;

  // 查字時也一定先保證播放列在（紅框那條），不可只剩字卡
  const bar = $("#en-play-bar");
  if (!bar || bar.hidden) showPlayBarIdle();
  else syncDockVisibility();

  if (willSpeak) {
    showPlayBar("單字播放中");
  }

  panel.scrollTop = 0;
  const w = $("#en-gloss-word");
  const ph = $("#en-gloss-phonetic");
  const g = $("#en-gloss-text");
  const sensesEl = $("#en-gloss-senses");
  const ex = $("#en-gloss-example");
  const exLabel = document.querySelector(".en-gloss-example-label");
  const sourceEl = $("#en-gloss-source");
  const back = $("#btn-en-gloss-back");
  if (w) w.textContent = entry.word;
  if (ph) {
    ph.textContent = entry.phonetic ? `/${entry.phonetic}/` : "";
    ph.hidden = !entry.phonetic;
  }
  const addBtn = $("#btn-en-gloss-add");
  if (addBtn) addBtn.hidden = entry.kind === "family";
  const moreBtn = $("#btn-en-gloss-more");

  if (entry.kind === "family") {
    if (moreBtn) moreBtn.hidden = true;
    panel.classList.remove("en-gloss-compact", "has-context");
    if (sensesEl) {
      sensesEl.innerHTML = "";
      sensesEl.hidden = true;
    }
    if (g) {
      const chips = (entry.members || [])
        .map(
          (m) =>
            `<button type="button" class="en-related-chip" data-en-word="${escapeHtml(m)}">${escapeHtml(m)}</button>`
        )
        .join("");
      g.innerHTML = `<p class="en-morph-family-zh">${escapeHtml(entry.gloss || "")}</p><div class="en-morph-family">${chips}</div>`;
      g.hidden = false;
      bindRelatedClicks(g, false);
    }
    setGlossZhUi("");
    setGlossWordZh("");
    if (ex) {
      ex.innerHTML = "";
      ex.hidden = true;
    }
    if (exLabel) exLabel.hidden = true;
    const familyExSpeak = $("#btn-en-gloss-example-speak");
    if (familyExSpeak) familyExSpeak.hidden = true;
    const familyRelated = $("#en-gloss-related");
    if (familyRelated) {
      familyRelated.innerHTML = "";
      familyRelated.hidden = true;
    }
    renderMorphBox(null);
    if (sourceEl) {
      sourceEl.textContent = "常見字族，點字可查意思";
      sourceEl.hidden = false;
    }
    if (back) back.hidden = glossStack.length <= 1;
    requestAnimationFrame(() => syncDockVisibility());
    return;
  }
  if (moreBtn) moreBtn.hidden = false;
  setGlossMoreOpen(false, Boolean(String(entry.contextGloss || "").trim()));

  const hasSenses = Array.isArray(entry.senses) && entry.senses.length > 0;
  if (sensesEl) {
    sensesEl.innerHTML = hasSenses ? renderGlossSenses(entry.senses, entry.word) : "";
    sensesEl.hidden = !hasSenses;
    if (hasSenses) bindWordClicks(sensesEl);
  }
  if (g) {
    g.innerHTML = renderGlossHead(entry);
    g.hidden =
      hasSenses && !String(entry.contextGloss || "").trim();
    bindWordClicks(g);
  }
  if (hasSenses) {
    setGlossZhUi(entry.senses.some((s) => hasCjkText(s.zh)) ? "" : "翻譯中…");
  } else {
    setGlossZhUi(entry.zhGloss || "翻譯中…");
  }
  const readyZh = glossHeadZhText(entry);
  setGlossWordZh(readyZh || "翻譯中…", !readyZh);
  void fillGlossChinese(entry, seq);

  const hasEx = Boolean(entry.example) && !hasSenses;
  if (ex) {
    ex.innerHTML = hasEx ? highlightTargetWord(entry.example, entry.word) : "";
    ex.hidden = !hasEx;
  }
  if (exLabel) exLabel.hidden = !hasEx;
  const exSpeak = $("#btn-en-gloss-example-speak");
  if (exSpeak) exSpeak.hidden = !hasEx;
  const relatedEl = $("#en-gloss-related");
  if (relatedEl) {
    const relatedHtml =
      relatedWordsHtml("同義", entry.synonyms) +
      relatedWordsHtml("反義", entry.antonyms);
    relatedEl.innerHTML = relatedHtml;
    relatedEl.hidden = !relatedHtml;
    bindRelatedClicks(relatedEl, false);
  }
  renderMorphBox(entry.morph || null);
  void fillMorphology(entry, seq);
  if (sourceEl) {
    const source = String(entry.source || "").trim();
    sourceEl.innerHTML = source
      ? `資料：<a href="https://freedictionaryapi.com/" target="_blank" rel="noopener noreferrer">FreeDictionaryAPI</a>（<a href="https://en.wiktionary.org/" target="_blank" rel="noopener noreferrer">${escapeHtml(source)}</a>）`
      : "";
    sourceEl.hidden = !source;
  }
  if (back) back.hidden = glossStack.length <= 1;

  requestAnimationFrame(() => syncDockVisibility());

  if (willSpeak) {
    void playGlossWord(entry.word);
  }
}

function hideGloss() {
  const panel = $("#en-gloss-panel");
  const closeBtn = $("#btn-en-gloss-close");
  if (closeBtn) closeBtn.hidden = true;
  document.body.classList.remove("en-gloss-open");
  glossStack = [];
  if (glossCloseTimer) clearTimeout(glossCloseTimer);
  // 先往下收合，動畫結束再 hidden
  glossCloseTimer = window.setTimeout(() => {
    glossCloseTimer = 0;
    if (document.body.classList.contains("en-gloss-open")) return;
    if (panel) panel.hidden = true;
    if (isEnSpeakViewActive()) showPlayBarIdle();
    else syncDockVisibility();
  }, 280);
  if (isEnSpeakViewActive()) {
    const bar = $("#en-play-bar");
    if (!bar || bar.hidden) showPlayBarIdle();
    else syncDockVisibility();
  } else {
    syncDockVisibility();
  }
}

async function addCurrentGlossToReview() {
  if (!glossStack.length) return;
  const entry = glossStack[glossStack.length - 1];
  if (entry.kind === "family") return;
  const key = String(entry.word || "")
    .trim()
    .toLowerCase();
  if (!key) return;
  const addBtn = $("#btn-en-gloss-add");
  const prevLabel = addBtn?.textContent;
  if (addBtn) {
    addBtn.disabled = true;
    addBtn.textContent = "翻譯中…";
  }
  let zh = "";
  try {
    zh = await zhForReviewEntry(entry);
  } finally {
    if (addBtn) {
      addBtn.disabled = false;
      addBtn.textContent = prevLabel || "☆ 加入複習字";
    }
  }
  const list = loadReview();
  const existing = list.find((x) => String(x.word || "").toLowerCase() === key);
  if (existing) {
    let changed = false;
    if (zh && !shortZh(existing.zh)) {
      existing.zh = zh;
      changed = true;
    }
    if (!existing.synonyms?.length && entry.synonyms?.length) {
      existing.synonyms = entry.synonyms;
      changed = true;
    }
    if (!existing.antonyms?.length && entry.antonyms?.length) {
      existing.antonyms = entry.antonyms;
      changed = true;
    }
    if (!existing.morph?.combo && entry.morph?.combo) {
      existing.morph = entry.morph;
      changed = true;
    }
    if (changed) saveReview(list);
    deps?.showOk?.("已在複習字區", zh ? `${entry.word}　${zh}` : entry.word);
    renderReviewStrip();
    syncHubMeta();
    return;
  }
  list.unshift({
    word: entry.word,
    gloss: entry.gloss,
    zh,
    example: entry.example || "",
    phonetic: entry.phonetic || "",
    synonyms: Array.isArray(entry.synonyms) ? entry.synonyms : [],
    antonyms: Array.isArray(entry.antonyms) ? entry.antonyms : [],
    morph: entry.morph || null,
    articleId: current?.id || "",
    date: current?.date || todayIso(),
    addedAt: new Date().toISOString(),
    source: "manual",
  });
  saveReview(list);
  deps?.showOk?.(
    "已加入複習字",
    zh ? `${entry.word}　${zh}` : `${entry.word}（中文稍後再補）`
  );
  renderReviewStrip();
  syncHubMeta();
}

function renderReviewStrip() {
  const el = $("#en-daily-review-strip");
  if (!el) return;
  const list = loadReview().slice(0, 8);
  if (!list.length) {
    el.textContent = "";
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.textContent = "複習字：" + list.map((x) => x.word).join(" · ");
}

async function openReview() {
  await ensureArticles();
  seedTodayPinIntoReview();
  await ensureReviewChinese();
  attachArticleIdsToReview();
  renderReviewList();
  syncHubMeta();
  deps?.showView("enReview");
}

function attachArticleIdsToReview() {
  const list = loadReview();
  let changed = false;
  for (const item of list) {
    if (String(item.articleId || "").trim()) continue;
    const art = findArticleForWord(item.word, "", item.date);
    if (!art) continue;
    item.articleId = art.id;
    changed = true;
  }
  if (changed) saveReview(list);
}

function renderReviewList() {
  const box = $("#en-review-list");
  if (!box) return;
  const list = loadReview();
  box.innerHTML = "";
  const drillBtn = $("#btn-en-review-dictation");
  if (drillBtn) drillBtn.disabled = !list.length;
  if (!list.length) {
    box.innerHTML = "<p class=\"en-daily-empty-hint\">還沒有生字。今天時事載入後會自動放進聽寫；也可在閱讀時按「加入複習字」。</p>";
    return;
  }
  for (const item of list) {
    const row = document.createElement("div");
    row.className = "en-review-item";
    const ex = String(item.example || "").trim();
    const gloss = String(item.gloss || "").trim();
    const zh = String(item.zh || "").trim();
    const art = findArticleForWord(item.word, item.articleId, item.date);
    const artLabel = articleLinkLabel(art);
    const relatedHtml =
      relatedWordsHtml("同義", item.synonyms) +
      relatedWordsHtml("反義", item.antonyms);
    const combo = String(item.morph?.combo || "").trim();
    row.innerHTML = `<div class="en-review-head">
      <button type="button" class="btn-text en-review-word">${escapeHtml(item.word)}</button>
      <button type="button" class="btn-text en-review-speak" aria-label="朗讀 ${escapeHtml(item.word)}">🔊</button>
      ${item.source === "today" ? '<span class="en-review-tag">今日</span>' : ""}
      ${reviewStatusTag(item)}
      <button type="button" class="btn-text en-review-remove">移除</button>
    </div>
      ${zh ? `<p>${escapeHtml(zh)}</p>` : ""}
      ${gloss && gloss !== zh ? `<p>${escapeHtml(gloss)}</p>` : ""}
      ${ex ? `<p class="en-review-ex">${highlightTargetWord(ex, item.word)}</p>` : ""}
      ${combo ? `<p class="en-morph-combo">${escapeHtml(combo)}</p>` : ""}
      ${relatedHtml}
      ${
        art
          ? `<button type="button" class="btn-text en-review-article">原文：${escapeHtml(artLabel)}</button>`
          : ""
      }`;
    row.querySelector(".en-review-word")?.addEventListener("click", () => {
      unlockSpeechFromGesture();
      void openGloss(item.word, true);
    });
    row.querySelector(".en-review-speak")?.addEventListener("click", async () => {
      await playGlossWord(item.word);
    });
    row.querySelector(".en-review-remove")?.addEventListener("click", () => {
      saveReview(loadReview().filter((x) => x.word.toLowerCase() !== item.word.toLowerCase()));
      renderReviewList();
      syncHubMeta();
    });
    row.querySelector(".en-review-article")?.addEventListener("click", () => {
      readerFromReview = true;
      openReader(art.id);
    });
    bindRelatedClicks(row, true);
    box.appendChild(row);
  }
}

const DICTATION_N = 8;
const DICTATION_SEEN_DAYS = 14;
const REVIEW_REST_DAYS = 3;

function isReviewResting(item) {
  const streak = Number(item?.correctStreak || 0);
  const due = String(item?.dueDate || "").trim();
  return streak >= 2 && due && due > todayIso();
}

function isReviewDue(item) {
  if (!item) return false;
  if (isReviewResting(item)) return false;
  const due = String(item?.dueDate || "").trim();
  if (!due) return true;
  return due <= todayIso();
}

function reviewStatusTag(item) {
  if (isReviewResting(item)) return '<span class="en-review-tag en-review-tag-rest">會了</span>';
  if (item?.lastResult === "no") return '<span class="en-review-tag en-review-tag-due">還要練</span>';
  if (isReviewDue(item)) return '<span class="en-review-tag en-review-tag-due">要聽寫</span>';
  return "";
}

function recordDictationResult(word, ok) {
  const key = String(word || "")
    .trim()
    .toLowerCase();
  if (!key) return;
  const list = loadReview();
  const item = list.find((x) => String(x.word || "").toLowerCase() === key);
  if (!item) return;
  if (ok) {
    item.correctStreak = Number(item.correctStreak || 0) + 1;
    item.lastResult = "ok";
    item.dueDate =
      item.correctStreak >= 2
        ? addDaysIso(todayIso(), REVIEW_REST_DAYS)
        : addDaysIso(todayIso(), 1);
  } else {
    item.correctStreak = 0;
    item.lastResult = "no";
    item.dueDate = todayIso();
  }
  saveReview(list);
}

function dictationSeenKey() {
  return `kid-quiz-en-dictation-seen-${getSelectedChild() || "A"}`;
}

function loadDictationSeen() {
  try {
    const raw = localStorage.getItem(dictationSeenKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

function saveDictationSeen(map) {
  const cutoff = Date.now() - DICTATION_SEEN_DAYS * 864e5;
  const out = {};
  for (const [k, iso] of Object.entries(map || {})) {
    const t = Date.parse(iso);
    if (!Number.isNaN(t) && t >= cutoff) out[k] = iso;
  }
  localStorage.setItem(dictationSeenKey(), JSON.stringify(out));
}

function markDictationSeen(words) {
  const map = loadDictationSeen();
  const today = todayIso();
  for (const item of words || []) {
    const k = String(item.word || "")
      .trim()
      .toLowerCase();
    if (k) map[k] = today;
  }
  saveDictationSeen(map);
}

function dictationSeenAgeDays(seenMap, word) {
  const iso = seenMap[String(word || "").toLowerCase()];
  if (!iso) return Infinity;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return Infinity;
  return (Date.now() - t) / 864e5;
}

function uniqWordEntries(items, source) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    const w = String(item.word || "").trim();
    if (!w || w.length < 2) continue;
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      word: w,
      gloss: String(item.gloss || "").trim(),
      zh: String(item.zh || item.zhGloss || item.contextZh || "").trim(),
      source,
      articleId: String(item.articleId || "").trim(),
    });
  }
  return out;
}

function collectTodayVocab() {
  const today = todayIso();
  const items = [];
  for (const art of articles.filter((a) => a.date === today)) {
    for (const v of art.vocab || []) {
      items.push({ ...v, articleId: art.id });
    }
  }
  return uniqWordEntries(items, "today");
}

function collectReviewWords() {
  return uniqWordEntries(loadReview(), "review");
}

function pickLeastRecent(pool, n, seenMap) {
  if (n <= 0 || !pool.length) return [];
  const ranked = shuffle(pool).sort(
    (a, b) =>
      dictationSeenAgeDays(seenMap, b.word) -
      dictationSeenAgeDays(seenMap, a.word)
  );
  return ranked.slice(0, Math.min(n, ranked.length));
}

function mergePlayedIntoReview(entries) {
  const list = loadReview();
  let added = 0;
  for (const entry of entries || []) {
    const key = String(entry.word || "")
      .trim()
      .toLowerCase();
    if (!key) continue;
    if (list.some((x) => String(x.word || "").toLowerCase() === key)) continue;
    list.unshift({
      word: entry.word,
      gloss: entry.gloss || "",
      example: "",
      phonetic: "",
      articleId: String(entry.articleId || "").trim(),
      date: todayIso(),
      addedAt: new Date().toISOString(),
      source: entry.source === "today" ? "today" : "manual",
    });
    added += 1;
  }
  if (added) saveReview(list);
  return added;
}

function collectTodayQuizVocab() {
  const todayVocab = collectTodayVocab();
  const byKey = new Map(todayVocab.map((x) => [x.word.toLowerCase(), x]));
  const items = [];
  for (const art of articles.filter((a) => a.date === todayIso())) {
    for (const q of art.quiz || []) {
      if (String(q.type || "").toLowerCase() !== "vocab") continue;
      const answer = String(q.answer || q.word || "").trim();
      const hit = byKey.get(answer.toLowerCase());
      if (hit) items.push(hit);
    }
  }
  return uniqWordEntries(items, "today-quiz");
}

function todayPinKey() {
  return `kid-quiz-en-today-pin-${getSelectedChild() || "A"}`;
}

function loadTodayPin() {
  try {
    const raw = localStorage.getItem(todayPinKey());
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || parsed.date !== todayIso() || !Array.isArray(parsed.words)) {
      return [];
    }
    return parsed.words
      .map((w) => ({
        word: String(w?.word || "").trim(),
        gloss: String(w?.gloss || "").trim(),
        articleId: String(w?.articleId || "").trim(),
        source: "today",
      }))
      .filter((w) => w.word.length >= 2);
  } catch {
    return [];
  }
}

function saveTodayPin(words) {
  localStorage.setItem(
    todayPinKey(),
    JSON.stringify({
      date: todayIso(),
      words: (words || []).map((w) => ({
        word: w.word,
        gloss: w.gloss || "",
        articleId: w.articleId || "",
      })),
    })
  );
}

function pickTodayDictationPool() {
  const seenMap = loadDictationSeen();
  const quizVocab = collectTodayQuizVocab();
  const quizKeys = new Set(quizVocab.map((x) => x.word.toLowerCase()));
  const rest = collectTodayVocab().filter(
    (x) => !quizKeys.has(x.word.toLowerCase())
  );
  const nQuiz = Math.min(DICTATION_N, quizVocab.length);
  const nRest = Math.min(DICTATION_N - nQuiz, rest.length);
  return shuffle([
    ...pickLeastRecent(quizVocab, nQuiz, seenMap),
    ...pickLeastRecent(rest, nRest, seenMap),
  ]).map((w) => ({ ...w, source: "today" }));
}

function ensureTodayPin() {
  const existing = loadTodayPin();
  if (existing.length) return existing;
  const picked = pickTodayDictationPool();
  if (picked.length) saveTodayPin(picked);
  return picked;
}

function seedTodayPinIntoReview() {
  mergePlayedIntoReview(ensureTodayPin());
  void ensureReviewChinese();
}

function clearManualReview() {
  const pinKeys = new Set(
    ensureTodayPin().map((w) => w.word.toLowerCase())
  );
  const kept = loadReview().filter((x) =>
    pinKeys.has(String(x.word || "").toLowerCase())
  );
  saveReview(kept);
  seedTodayPinIntoReview();
}

/** 聽寫：優先還不會的複習字，再用今日時事字補滿。reviewOnly 只抽生字本。 */
function pickDictationWords({ reviewOnly = false } = {}) {
  seedTodayPinIntoReview();
  const review = loadReview();
  const due = review.filter((x) => isReviewDue(x));
  const wrong = due.filter((x) => x.lastResult === "no");
  const restDue = due.filter((x) => x.lastResult !== "no");
  if (reviewOnly) {
    const pool = [...wrong, ...restDue];
    const take = pool.length ? pool : review;
    return shuffle(uniqWordEntries(take, "review")).slice(
      0,
      Math.min(DICTATION_N, take.length)
    );
  }
  const today = ensureTodayPin().filter((w) => {
    const key = String(w.word || "").toLowerCase();
    const item = review.find((x) => String(x.word || "").toLowerCase() === key);
    return !isReviewResting(item);
  });
  const ranked = [...wrong, ...restDue, ...today];
  return uniqWordEntries(ranked, "mix").slice(0, DICTATION_N);
}

function dictationLetterCount(word) {
  return String(word || "").replace(/[^A-Za-z]/g, "").length;
}

function dictationZhHint(q) {
  const word = String(q?.word || "").trim();
  const fromQ =
    reviewZhOk(word, q?.zh) ||
    reviewZhOk(word, q?.gloss) ||
    reviewZhOk(word, q?.zhGloss);
  if (fromQ) return fromQ;
  const review = loadReview().find(
    (x) => String(x.word || "").toLowerCase() === word.toLowerCase()
  );
  if (review) {
    const z =
      reviewZhOk(word, review.zh) ||
      reviewZhOk(word, review.gloss) ||
      reviewZhOk(word, review.contextZh);
    if (z) return z;
  }
  const art = findArticleForWord(word, q?.articleId, q?.date);
  const v = (art?.vocab || []).find(
    (x) => String(x.word || "").toLowerCase() === word.toLowerCase()
  );
  if (v) {
    return (
      reviewZhOk(word, v.zh) ||
      reviewZhOk(word, v.zhGloss) ||
      reviewZhOk(word, v.gloss_zh) ||
      ""
    );
  }
  return "";
}

function paintDictationHint(q) {
  const el = $("#en-daily-dictation-hint");
  const zhBtn = $("#btn-en-daily-dictation-zh");
  const zhEl = $("#en-daily-dictation-zh");
  if (!el) return;
  const letters = dictationLetterCount(q?.word);
  const zh = dictationZhHint(q);
  el.textContent = letters ? `這個字有 ${letters} 個字母` : "";
  el.hidden = !el.textContent;
  if (zhEl) {
    zhEl.textContent = zh ? `中文：${zh}` : "";
    zhEl.hidden = !zh || !dictationZhOpen;
  }
  if (zhBtn) zhBtn.hidden = !zh || dictationZhOpen;
}

async function openDictation(opts = {}) {
  await ensureArticles();
  await ensureReviewChinese();
  const reviewOnly = !!opts.reviewOnly;
  const pool = pickDictationWords({ reviewOnly });
  if (!pool.length) {
    deps?.showWarn?.(
      reviewOnly ? "還沒有複習字" : "還沒有可聽寫的字",
      reviewOnly
        ? "閱讀時點生字，按「加入複習字」，或先聽寫讓單字自動進來。"
        : "今天還沒有時事單字，生字本也沒有到期的字。"
    );
    return;
  }
  dictationQs = pool;
  dictationIndex = 0;
  dictationCorrect = 0;
  dictationLocked = false;
  mergePlayedIntoReview(pool);
  markDictationSeen(pool);
  syncHubMeta();
  deps?.showView("enDailyDictation");
  renderDictationQ();
  void speakDictationWord();
}

function renderDictationQ() {
  const q = dictationQs[dictationIndex];
  const progress = $("#en-daily-dictation-progress");
  const input = $("#en-daily-dictation-input");
  const fb = $("#en-daily-dictation-feedback");
  const nextBtn = $("#btn-en-daily-dictation-next");
  if (progress) {
    progress.textContent = `第 ${dictationIndex + 1} / ${dictationQs.length} 題`;
  }
  if (fb) {
    fb.hidden = true;
    fb.textContent = "";
    fb.classList.remove("is-ok", "is-no");
  }
  if (input) {
    input.value = "";
    input.disabled = false;
    input.focus();
  }
  if (nextBtn) {
    nextBtn.disabled = false;
    nextBtn.textContent =
      dictationIndex >= dictationQs.length - 1 ? "送出" : "送出";
  }
  dictationLocked = false;
  dictationZhOpen = false;
  paintDictationHint(q);
  if (q?.word) prefetchEnglishAudio(q.word);
  if (q && !dictationZhHint(q)) {
    const idx = dictationIndex;
    void zhForReviewEntry(q).then((zh) => {
      if (!zh || idx !== dictationIndex) return;
      q.zh = zh;
      paintDictationHint(q);
    });
  }
}

async function speakDictationWord() {
  const q = dictationQs[dictationIndex];
  if (!q?.word) return;
  unlockSpeechFromGesture();
  await speakEnglish(q.word, { fast: true, lang: "en", speed: playSpeed });
}

async function onDictationNext() {
  const q = dictationQs[dictationIndex];
  const input = $("#en-daily-dictation-input");
  const fb = $("#en-daily-dictation-feedback");
  const nextBtn = $("#btn-en-daily-dictation-next");
  if (!q) return;
  if (dictationLocked) {
    goDictationNext();
    return;
  }
  const typed = String(input?.value || "")
    .trim()
    .replace(/[.?!,'"]/g, "");
  if (!typed) {
    deps?.showWarn?.("還沒寫", "先聽發音，再拼出這個字。");
    return;
  }
  const ok = typed.toLowerCase() === String(q.word).toLowerCase();
  dictationLocked = true;
  if (ok) dictationCorrect += 1;
  recordDictationResult(q.word, ok);
  dictationZhOpen = true;
  paintDictationHint(q);
  if (fb) {
    fb.hidden = false;
    fb.classList.toggle("is-ok", ok);
    fb.classList.toggle("is-no", !ok);
    fb.textContent = ok ? "正確！" : `答案是 ${q.word}`;
  }
  if (input) input.disabled = true;
  if (nextBtn) {
    nextBtn.textContent =
      dictationIndex >= dictationQs.length - 1 ? "完成" : "下一題";
  }
}

async function goDictationNext() {
  if (dictationIndex >= dictationQs.length - 1) {
    await finishDictation();
    return;
  }
  dictationIndex += 1;
  renderDictationQ();
  void speakDictationWord();
}

async function finishDictation() {
  const total = dictationQs.length;
  const child = getSelectedChild();
  let message = "";
  try {
    const result = await logQuizResult(
      {
        subject: "en",
        child,
        mode: "daily-dictation",
        autoCorrect: dictationCorrect,
        questions: dictationQs.map((q) => ({
          english: q.word,
          chinese: q.gloss || "",
        })),
        pending: 0,
      },
        `聽寫 ${todayIso()}`
    );
    message = result?.message || "";
  } catch (e) {
    console.warn("logQuizResult", e);
    message = "成績已記在本機（試算表稍後再試）";
  }
  deps?.showOk?.(`完成！${dictationCorrect} / ${total}`, message, () =>
    openEnHub()
  );
}

function weekOkKey() {
  return `kid-quiz-en-week-ok-${getSelectedChild() || "A"}`;
}

function loadWeekOk() {
  try {
    const raw = JSON.parse(localStorage.getItem(weekOkKey()) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function markWeekOk(word, ok) {
  const key = String(word || "").trim().toLowerCase();
  if (!key) return;
  const map = loadWeekOk();
  if (ok) map[key] = todayIso();
  else delete map[key];
  const cutoff = addDaysIso(todayIso(), -14);
  for (const [k, iso] of Object.entries(map)) {
    if (String(iso) < cutoff) delete map[k];
  }
  localStorage.setItem(weekOkKey(), JSON.stringify(map));
}

function weekVocabPool() {
  const start = addDaysIso(todayIso(), -6);
  const end = todayIso();
  const weekOk = loadWeekOk();
  const resting = new Set(
    loadReview()
      .filter((item) => isReviewResting(item))
      .map((item) => String(item.word || "").trim().toLowerCase())
  );
  const seen = new Set();
  const out = [];
  for (const art of articles) {
    const date = String(art?.date || "");
    if (!date || date < start || date > end) continue;
    if (String(art.status || "").toLowerCase() === "draft") continue;
    for (const v of art.vocab || []) {
      const word = String(v.word || "").trim();
      const gloss = String(v.gloss || "").trim();
      const key = word.toLowerCase();
      if (!word || !gloss || seen.has(key) || resting.has(key)) continue;
      if (weekOk[key] && weekOk[key] >= start) continue;
      seen.add(key);
      out.push({ word, gloss });
    }
  }
  return out;
}

function buildWeekQuiz(pool) {
  const picked = shuffle(pool).slice(0, 8);
  return picked
    .map((item) => {
      const distractors = shuffle(
        pool.filter((x) => x.word.toLowerCase() !== item.word.toLowerCase())
      )
        .slice(0, 3)
        .map((x) => x.word);
      if (distractors.length < 1) return null;
      return {
        type: "vocab",
        q: item.gloss,
        options: shuffle([item.word, ...distractors]),
        answer: item.word,
      };
    })
    .filter(Boolean);
}

const WEEK_ZH_KEY = "kid-quiz-en-week-zh";

function loadWeekZh() {
  try {
    const raw = JSON.parse(localStorage.getItem(WEEK_ZH_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function saveWeekZh(map) {
  const keys = Object.keys(map);
  if (keys.length > 400) {
    for (const key of keys.slice(0, keys.length - 300)) delete map[key];
  }
  localStorage.setItem(WEEK_ZH_KEY, JSON.stringify(map));
}

function punctuateKidZh(text) {
  let t = String(text || "")
    .replace(/[。．.\s]+$/g, "")
    .trim();
  if (!t || !hasCjkText(t)) return "";
  if (!/[，,、；]/.test(t) && t.length > 8) {
    const m = t.match(/^(.{4,8}?)(從|到|在|用|和|與|並)/);
    if (m) t = `${m[1]}，${t.slice(m[1].length)}`;
  }
  return `${t}。`;
}

async function weekPromptZh(gloss, word, cache) {
  const src = String(gloss || "").trim();
  if (cache && cache[src]) return cache[src];
  const raw = (await translateEnToZh(src)) || "";
  let zh = punctuateKidZh(firstZhClause(raw));
  if (!zh) {
    const fromReview = loadReview().find(
      (item) => String(item.word || "").toLowerCase() === String(word || "").toLowerCase()
    );
    zh = punctuateKidZh(firstZhClause(fromReview?.zh) || firstZhClause(fromReview?.zhGloss));
  }
  const prompt = zh || src;
  if (cache && zh) cache[src] = prompt;
  return prompt;
}

let weekOpening = false;

async function openWeekVocab() {
  if (weekOpening) return;
  weekOpening = true;
  const weekBtn = $("#btn-en-hub-week");
  if (weekBtn) weekBtn.textContent = "正在準備中文題目…";
  try {
  await ensureArticles();
  const pool = weekVocabPool();
  const built = buildWeekQuiz(pool);
  if (built.length < 4) {
    deps?.showWarn?.(
      "這週單字還不夠",
      "最近 7 天至少要 4 個還沒學會的單字。先讀每日時事，或等已經會的字休息結束。"
    );
    return;
  }
  const zhCache = loadWeekZh();
  const prompts = await Promise.all(built.map((item) => weekPromptZh(item.q, item.answer, zhCache)));
  saveWeekZh(zhCache);
  for (let i = 0; i < built.length; i++) built[i].q = prompts[i];
  quizKind = "week";
  quizReviewing = false;
  quizQs = built;
  quizAnswers = quizQs.map(() => null);
  quizIndex = 0;
  quizCorrect = 0;
  const subj = $("#en-daily-quiz-subject");
  if (subj) subj.textContent = "這週單字";
  const back = $("#btn-en-daily-quiz-back");
  if (back) back.textContent = "← 返回";
  renderQuizQ();
  deps?.showView("enDailyQuiz");
  } finally {
    weekOpening = false;
    if (weekBtn) weekBtn.textContent = "這週單字";
  }
}

function startMiniQuiz() {
  if (!current) return;
  const built = buildQuizQuestions(current);
  if (!built.length) {
    deps?.showWarn?.("無法出題", "這篇沒有足夠的小測資料。");
    return;
  }
  quizKind = "read";
  quizReviewing = false;
  quizQs = built.slice(0, 5);
  quizAnswers = quizQs.map(() => null);
  quizIndex = 0;
  quizCorrect = 0;
  const subj = $("#en-daily-quiz-subject");
  if (subj) subj.textContent = "閱讀小測";
  const back = $("#btn-en-daily-quiz-back");
  if (back) back.textContent = "← 返回";
  renderQuizQ();
  deps?.showView("enDailyQuiz");
}

function startQuizMiss() {
  const due = dueQuizMisses();
  if (!due.length) {
    deps?.showWarn?.("今天沒有小測錯題", "閱讀或對話小測答錯的理解題，隔天會出現在這裡。");
    syncHubMeta();
    return;
  }
  quizKind = "miss";
  quizReviewing = false;
  quizQs = due.slice(0, 8).map((m) => ({
    type: "comp",
    q: m.q,
    options: shuffle([...(m.options || [])]),
    answer: m.answer,
    missId: m.id,
  }));
  quizAnswers = quizQs.map(() => null);
  quizIndex = 0;
  quizCorrect = 0;
  const subj = $("#en-daily-quiz-subject");
  if (subj) subj.textContent = "小測錯題";
  const back = $("#btn-en-daily-quiz-back");
  if (back) back.textContent = "← 返回";
  renderQuizQ();
  deps?.showView("enDailyQuiz");
}

function startDialogueQuiz() {
  if (!current) return;
  const d = dialogueOf(current);
  const built = buildDialogueQuizQuestions(current, d);
  if (!built.length) {
    deps?.showWarn?.("無法出題", "這篇對話還沒有小測資料。");
    return;
  }
  quizKind = "dialogue";
  quizReviewing = false;
  quizQs = built.slice(0, 3);
  quizAnswers = quizQs.map(() => null);
  quizIndex = 0;
  quizCorrect = 0;
  const subj = $("#en-daily-quiz-subject");
  if (subj) subj.textContent = "對話小測";
  const back = $("#btn-en-daily-quiz-back");
  if (back) back.textContent = "← 返回";
  renderQuizQ();
  deps?.showView("enDailyQuiz");
}

function buildDialogueQuizQuestions(art, d) {
  const fromSheet = normalizeQuizItems(d?.quiz).slice(0, 3);
  if (fromSheet.length >= 3) return fromSheet;
  const used = new Set(
    fromSheet.map((q) => String(q.answer || "").toLowerCase())
  );
  const vocab = [...(art.vocab || [])].filter((v) => v.word && v.gloss);
  const extra = extractFallbackVocab(
    dialogueTurnTexts(d).join(" ") || bodyForLevel(art)
  );
  const pool = [...vocab, ...extra];
  const out = [...fromSheet];
  for (const v of shuffle(pool)) {
    if (out.length >= 3) break;
    const answer = String(v.word);
    if (used.has(answer.toLowerCase())) continue;
    used.add(answer.toLowerCase());
    const distractors = pool
      .map((x) => String(x.word))
      .filter((w) => w.toLowerCase() !== answer.toLowerCase());
    const options = shuffle([answer, ...distractors.slice(0, 3)]).slice(0, 4);
    if (options.length < 2) continue;
    out.push({
      type: "vocab",
      q: String(v.gloss || fallbackGloss(answer)),
      options: shuffle(options),
      answer,
    });
  }
  return out;
}

/**
 * 優先用文章 quiz（3 理解 + 2 單字）；不足則用 vocab 補滿至最多 5 題。
 * @param {object} art
 */
function buildQuizQuestions(art) {
  const fromSheet = normalizeQuizItems(art?.quiz).slice(0, 5);
  if (fromSheet.length >= 5) return fromSheet;

  const usedWords = new Set(
    fromSheet
      .filter((q) => q.type === "vocab")
      .map((q) => String(q.answer || "").toLowerCase())
  );
  const vocab = [...(art.vocab || [])].filter((v) => v.word && v.gloss);
  let pool = [...vocab];
  if (pool.length < 5) {
    const extra = extractFallbackVocab(bodyForLevel(art)).filter(
      (v) =>
        !pool.some(
          (p) => String(p.word).toLowerCase() === String(v.word).toLowerCase()
        )
    );
    pool = [...pool, ...extra];
  }
  if (!pool.length && !fromSheet.length) return [];
  const shuffled = shuffle([...pool]);
  const out = [...fromSheet];
  for (const v of shuffled) {
    if (out.length >= 5) break;
    const answer = String(v.word);
    if (usedWords.has(answer.toLowerCase())) continue;
    usedWords.add(answer.toLowerCase());
    const distractors = shuffled
      .map((x) => String(x.word))
      .filter((w) => w.toLowerCase() !== answer.toLowerCase());
    const options = shuffle([answer, ...distractors.slice(0, 3)]).slice(0, 4);
    while (options.length < 2) options.push(answer);
    out.push({
      type: "vocab",
      q: String(v.gloss || fallbackGloss(answer)),
      options: shuffle(options),
      answer,
    });
  }
  return out;
}

function normalizeQuizItems(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const type = String(item.type || "").toLowerCase() === "vocab" ? "vocab" : "comp";
    let q = String(item.q || item.prompt || item.gloss || "").trim();
    let answer = String(item.answer || item.word || "").trim();
    let options = Array.isArray(item.options)
      ? item.options.map((o) => String(o || "").trim()).filter(Boolean)
      : [];
    if (type === "vocab" && !q && item.gloss) q = String(item.gloss).trim();
    if (type === "vocab" && !answer && item.word) answer = String(item.word).trim();
    if (!q || !answer) continue;
    if (!options.includes(answer)) options = [answer, ...options];
    options = shuffle([...new Set(options)]).slice(0, 4);
    if (options.length < 2) continue;
    if (!options.includes(answer)) {
      options[0] = answer;
      options = shuffle(options);
    }
    out.push({ type, q, options, answer });
  }
  return out;
}

function extractFallbackVocab(text) {
  const words = String(text).match(/[A-Za-z][A-Za-z'-]{3,}/g) || [];
  const uniq = [...new Set(words.map((w) => w.toLowerCase()))].slice(0, 8);
  return uniq.map((w) => ({ word: w, gloss: fallbackGloss(w) }));
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function quizItemCorrect(i) {
  const q = quizQs[i];
  const a = quizAnswers[i];
  if (!q || a == null) return false;
  return String(a).toLowerCase() === String(q.answer).toLowerCase();
}

function enterQuizReview() {
  quizReviewing = true;
  quizIndex = 0;
  const hint = $("#en-daily-quiz-review-hint");
  if (hint) hint.hidden = false;
  const back = $("#btn-en-daily-quiz-back");
  if (back) back.textContent = quizKind === "week" || quizKind === "miss" ? "← 回英語" : "← 回列表";
  renderQuizQ();
}

function leaveQuizReview() {
  quizReviewing = false;
  const hint = $("#en-daily-quiz-review-hint");
  if (hint) hint.hidden = true;
  const back = $("#btn-en-daily-quiz-back");
  if (back) back.textContent = "← 返回";
  if (quizKind === "week" || quizKind === "miss") openEnHub();
  else openDailyList();
}

function renderQuizQ() {
  const q = quizQs[quizIndex];
  const progress = $("#en-daily-quiz-progress");
  const typeLabel = $("#en-daily-quiz-type-label");
  const prompt = $("#en-daily-quiz-prompt");
  const opts = $("#en-daily-quiz-options");
  const prevBtn = $("#btn-en-daily-quiz-prev");
  const nextBtn = $("#btn-en-daily-quiz-next");
  const hint = $("#en-daily-quiz-review-hint");
  if (hint) hint.hidden = !quizReviewing;
  if (progress) {
    progress.textContent = `第 ${quizIndex + 1} / ${quizQs.length} 題`;
  }
  if (typeLabel) {
    if (quizReviewing) {
      typeLabel.textContent = quizItemCorrect(quizIndex)
        ? "這題答對了"
        : "這題答錯了";
    } else {
      typeLabel.textContent =
        quizKind === "week"
          ? "哪個字是這個意思？"
          : quizKind === "miss"
            ? "再做一次這題"
            : q?.type === "vocab"
              ? "Which word matches this meaning?"
              : "Reading check";
    }
  }
  if (prompt) prompt.textContent = q?.q || "";
  renderQuizDots();
  if (prevBtn) prevBtn.disabled = quizIndex <= 0;
  if (nextBtn) {
    const atLast = quizIndex >= quizQs.length - 1;
    if (quizReviewing) {
      nextBtn.disabled = false;
      nextBtn.textContent = atLast ? "回列表" : "Next →";
    } else {
      nextBtn.textContent = atLast ? "Submit" : "Next →";
    }
  }
  if (!opts || !q) return;
  opts.innerHTML = "";
  const selected = quizAnswers[quizIndex];
  const answer = String(q.answer || "");
  for (const opt of q.options) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-secondary btn-block";
    const isSel = selected != null && String(selected) === String(opt);
    const isAns = String(opt).toLowerCase() === answer.toLowerCase();
    if (quizReviewing) {
      btn.disabled = true;
      if (isAns) btn.classList.add("en-daily-quiz-opt-correct");
      else if (isSel) btn.classList.add("en-daily-quiz-opt-wrong");
    } else if (isSel) {
      btn.classList.add("en-daily-quiz-opt-selected");
    }
    btn.textContent = opt;
    if (!quizReviewing) {
      btn.addEventListener("click", () => selectQuizAnswer(opt));
    }
    opts.appendChild(btn);
  }
}

function renderQuizDots() {
  const box = $("#en-daily-quiz-dots");
  if (!box) return;
  box.innerHTML = "";
  quizQs.forEach((_, i) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "en-daily-quiz-dot";
    if (quizReviewing) {
      dot.classList.add(quizItemCorrect(i) ? "is-ok" : "is-no");
    } else if (quizAnswers[i] != null) {
      dot.classList.add("is-answered");
    }
    if (i === quizIndex) dot.classList.add("is-current");
    dot.setAttribute("aria-label", `Go to question ${i + 1}`);
    dot.addEventListener("click", () => {
      quizIndex = i;
      renderQuizQ();
    });
    box.appendChild(dot);
  });
}

function selectQuizAnswer(choice) {
  quizAnswers[quizIndex] = choice;
  renderQuizQ();
}

async function submitMiniQuiz() {
  const unanswered = quizAnswers.filter((a) => a == null).length;
  if (unanswered > 0) {
    deps?.showWarn?.(
      "還沒答完",
      `還有 ${unanswered} 題沒選。請全部選完再送出；可用 Prev 或圓點回頭修改。`
    );
    const firstEmpty = quizAnswers.findIndex((a) => a == null);
    if (firstEmpty >= 0) {
      quizIndex = firstEmpty;
      renderQuizQ();
    }
    return;
  }
  const nextBtn = $("#btn-en-daily-quiz-next");
  if (nextBtn) {
    nextBtn.disabled = true;
    nextBtn.textContent = "Submitting…";
  }
  quizCorrect = 0;
  for (let i = 0; i < quizQs.length; i++) {
    const q = quizQs[i];
    const a = quizAnswers[i];
    const ok =
      q &&
      a != null &&
      String(a).toLowerCase() === String(q.answer).toLowerCase();
    if (ok) quizCorrect++;
    if (quizKind === "week" && q?.answer) {
      markWeekOk(q.answer, Boolean(ok));
      recordDictationResult(q.answer, Boolean(ok));
    }
  }
  rememberQuizMisses();
  applyMissQuizResults();
  if (quizKind === "read" && current) markArticleProgress(current.id, "quiz");
  if (quizKind === "dialogue" && current) markArticleProgress(current.id, "dialogue");
  syncHubMeta();
  try {
    await finishQuiz();
  } catch (e) {
    console.warn("finishQuiz", e);
    deps?.showOk?.(
      `完成！${quizCorrect} / ${quizQs.length}`,
      "成績已記在本機（上傳時發生錯誤）",
      null,
      [
        { label: "看每題對錯", primary: true, onClick: () => enterQuizReview() },
        { label: "回列表", onClick: () => leaveQuizReview() },
      ]
    );
  } finally {
    if (nextBtn) {
      nextBtn.disabled = false;
      nextBtn.textContent = "Submit";
    }
  }
}

async function finishQuiz() {
  const total = quizQs.length;
  const child = getSelectedChild();
  let message = "";
  try {
    const result = await logQuizResult(
      {
        subject: "en",
        child,
        mode:
          quizKind === "dialogue"
            ? "daily-dialogue"
            : quizKind === "week"
              ? "daily-week"
              : quizKind === "miss"
                ? "daily-miss"
                : "daily-read",
        autoCorrect: quizCorrect,
        questions: quizQs,
        pending: 0,
      },
      (quizKind === "week"
        ? `這週單字 ${addDaysIso(todayIso(), -6)}～${todayIso()}`
        : quizKind === "miss"
          ? `小測錯題 ${todayIso()}`
          : `${quizKind === "dialogue" ? "情境對話" : "每日閱讀"} ${current?.date || ""} ${current?.category || ""}`
      ).trim()
    );
    message = result?.message || "";
  } catch (e) {
    console.warn("logQuizResult", e);
    message = "成績已記在本機（試算表稍後再試）";
  }
  deps?.showOk?.(`完成！${quizCorrect} / ${total}`, message, null, [
    { label: "看每題對錯", primary: true, onClick: () => enterQuizReview() },
    { label: quizKind === "week" || quizKind === "miss" ? "回英語" : "回列表", onClick: () => leaveQuizReview() },
  ]);
}
