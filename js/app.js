import {
  groupLessonsForBooks,
  formatLessonCurrent,
  formatLessonTitle,
} from "./lesson-books.js?v=lessons-v48.20";
import {
  groupLessonsForEnExams,
  formatEnExamCurrent,
  formatEnExamTitle,
  dedupeEnExamLessons,
} from "./exam-books.js";
import { CONFIG } from "./config.site.js?v=config-v48.24";
import {
  loadZhItems,
  loadEnItems,
  uniqueLessons,
  pickRandomQuestions,
} from "./sheets.js";
import { resolveEnVocabImage } from "./en-vocab-images.js?v=46.88";
import {
  isEnSpeechInputSupported,
  startEnSpeechInput,
} from "./en-speech-input.js?v=46.92";
import {
  englishAnswersMatch,
  speakEnglish,
  primeSpeech,
  unlockSpeechFromGesture,
  prefetchEnglishAudio,
  stopSpeaking,
} from "./english.js?v=en-speak-v44";
import { createHandwritingCanvas } from "./canvas-handwriting.js";
import {
  buildHomophoneChoices,
  classifyZhAnswer,
} from "./homophones.js";
import { recognizeZhHandwriting } from "./zh-recognize.js";
import { ensureHanziStrokeReady } from "./hanzi-stroke.js";
import { ensurePaddleOcr } from "./paddle-ocr.js";
import {
  showStrokeOrderForWord,
  hideStrokeOrderPanel,
} from "./stroke-order.js";
import {
  getSelectedChild,
  setSelectedChild,
  addPending,
  loadPending,
  removePending,
  saveQuizDraft,
  loadQuizDraft,
  clearQuizDraft,
} from "./store.js";
import { fillSentenceContext } from "./sentence.js";
import {
  getChildName,
  getChildNames,
  getChildren,
  nextChildId,
  setChildren,
} from "./children.js";
import {
  logQuizResult,
  loadLocalScores,
  formatScoreLine,
  formatScoreSummary,
  scoresForChild,
} from "./score-log.js?v=score-log-v2";
import { logSiteVisit } from "./visit-log.js?v=visit-v4";
import {
  initFlipZh,
  renderFlipHomePlayers,
} from "./flip-zh.js";
import { initFlipIdiom } from "./flip-idiom.js?v=idiom-flip-v5";
import { initIdiomQuiz } from "./idiom-quiz.js?v=idiom-quiz-v3";
import { initWriting } from "./writing.js?v=writing-v8";
import { initEnWriting } from "./en-writing.js?v=en-writing-v19";
import { initLifeObserve } from "./life-observe.js?v=life-observe-v19";
import {
  initZhPractice,
  openZhHub,
  applyZhSetupKind,
  getZhSetupKind,
  startZhChoice,
} from "./zh-practice.js?v=zh-practice-v5";
import { bindLookupClicks, hideLookupCard, dictationSpeakText, prepareDictationCues } from "./zh-lookup.js?v=zh-lookup-v9";
import {
  initFlipMul,
  renderMulFlipHomePlayers,
} from "./flip-mul.js?v=mul-flip-v9";
import {
  initFlipMath,
  renderMathHomePlayers,
} from "./flip-math-deck30.js";
import { initGomoku, renderGomokuHomePlayers } from "./gomoku.js?v=gomoku-v44";
import { initXiangqi, renderXiangqiHomePlayers } from "./xiangqi.js?v=xiangqi-v15";
import { initChess, renderChessHomePlayers } from "./chess.js?v=chess-v8";
import { initGo, renderGoHomePlayers } from "./go.js?v=go-v10";
import { initAnqi, onAnqiFirstShown, renderAnqiHomePlayers } from "./anqi.js?v=anqi-v20";
import { initOnlineDuo } from "./online-duo.js";
import { initSkyOnline, openSkyDuoMenu } from "./sky-online.js?v=sky-duo-v43";
import "./flip-zh-online.js";
import "./flip-math-online.js";
import "./gomoku-online.js?v=gomoku-v43";
import "./xiangqi-online.js?v=xiangqi-v14";
import "./chess-online.js?v=chess-v7";
import "./go-online.js?v=go-v2";
import "./anqi-online.js?v=anqi-v20";
import {
  initRaceDuo,
  openZhRaceDuoMode,
  openEnRaceDuoMode,
  openMulRaceDuoMode,
} from "./quiz-race-online.js?v=quiz-race-en-choice-v1";
import { initTimesTable, openMulHome } from "./times-table.js?v=mul-pair-v11";
import { initMathPractice, openMathHub } from "./math-practice.js?v=math-hub-v7";
import { initNumMemory, openNumMemory } from "./num-memory.js?v=num-mem-v1";
import { initVision, openVision } from "./vision.js?v=vision-v30";
import { initSudoku, openSudokuHome } from "./sudoku.js?v=sudoku-v12";
import { initClaw, onClawViewChange } from "./claw/claw.js?v=claw-v85";
import { initGifted } from "./gifted.js?v=gifted-v21";
import { initEnDaily, openEnHub, onEnViewChange } from "./en-daily.js?v=en-daily-v103";
import { initFlipEn } from "./flip-en.js?v=en-flip-v9";
import {
  addMistake,
  removeMistake,
  clearMistakes,
  countMistakes,
  listMistakes,
  recordMistakesFromQuiz,
  questionsFromMistakeBook,
  formatMistakeLine,
} from "./mistake-book.js";

const $ = (sel) => document.querySelector(sel);

let zhBank = [];
let enBank = [];
let zhLessonFilter = "全部";
let enLessonFilter = "全部";
/** @type {"全部"|"單字"|"句子"} */
let enTypeFilter = "全部";
let enMode = "meaning";
/** 句子題：中文提示是否已展開 */
let enZhHintRevealed = false;
let quiz = null;
let handwriting = null;
/** @type {{ recognized: string, imageDataUrl: string | null } | null} */
let pendingReview = null;
let homeHistoryShowAll = false;
/** @type {{ subject: string, child: string, questions: object[], mode?: string } | null} */
let lastWrongRound = null;
const KEY_QUIZ_COUNT = "kid-quiz-count";

function getQuizCountSetting() {
  const raw = localStorage.getItem(KEY_QUIZ_COUNT);
  if (raw === "all") return 0;
  if (raw) {
    const n = parseInt(raw, 10);
    if (n > 0) return n;
  }
  return CONFIG.QUIZ_COUNT_DEFAULT || 10;
}

function setQuizCountSetting(value) {
  localStorage.setItem(KEY_QUIZ_COUNT, String(value));
}

function syncQuizCountChips() {
  const current =
    localStorage.getItem(KEY_QUIZ_COUNT) || String(CONFIG.QUIZ_COUNT_DEFAULT || 10);
  document.querySelectorAll(".quiz-count-chips .chip[data-quiz-count]").forEach((btn) => {
    const val = btn.dataset.quizCount;
    const active = val === "all" ? current === "all" : val === current;
    btn.classList.toggle("chip-active", active);
  });
  updateQuizCountHints();
}

function initQuizCountPicker() {
  document.querySelectorAll(".quiz-count-chips .chip[data-quiz-count]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.quizCount;
      setQuizCountSetting(val === "all" ? "all" : val);
      syncQuizCountChips();
    });
  });

  syncQuizCountChips();
}

function updateQuizCountHints() {
  const setting = getQuizCountSetting();
  const text = !setting
    ? "「全部」：目前範圍有幾題就考幾題，隨機一輪、不重複"
    : `最多 ${setting} 題；題庫較少時會考完全部（不重複）`;
  document.querySelectorAll(".quiz-count-hint").forEach((hint) => {
    hint.textContent = text;
  });
}

const views = {
  home: $("#view-home"),
  zhHub: $("#view-zh-hub"),
  mathHub: $("#view-math-hub"),
  mathGradeQuiz: $("#view-math-grade-quiz"),
  mathGradeResult: $("#view-math-grade-result"),
  numMem: $("#view-num-mem"),
  vision: $("#view-vision"),
  zhChoice: $("#view-zh-choice"),
  zhCards: $("#view-zh-cards"),
  setupZh: $("#view-setup-zh"),
  setupEn: $("#view-setup-en"),
  enHub: $("#view-en-hub"),
  enWritingHub: $("#view-en-writing-hub"),
  enWritingRead: $("#view-en-writing-read"),
  lifeHub: $("#view-life-hub"),
  lifeRead: $("#view-life-read"),
  enDailyList: $("#view-en-daily-list"),
  enDailyRead: $("#view-en-daily-read"),
  enDailyDialogue: $("#view-en-daily-dialogue"),
  enReview: $("#view-en-review"),
  enFlipSetup: $("#view-en-flip-setup"),
  enFlipFirst: $("#view-en-flip-first"),
  enFlipPlay: $("#view-en-flip-play"),
  enFlipResult: $("#view-en-flip-result"),
  enDailyDictation: $("#view-en-daily-dictation"),
  enDailyQuiz: $("#view-en-daily-quiz"),
  quizZh: $("#view-quiz-zh"),
  quizEn: $("#view-quiz-en"),
  flipFirst: $("#view-flip-first"),
  flipPlay: $("#view-flip-play"),
  flipResult: $("#view-flip-result"),
  idiomFlipTeach: $("#view-idiom-flip-teach"),
  idiomFlipFirst: $("#view-idiom-flip-first"),
  idiomFlipPlay: $("#view-idiom-flip-play"),
  idiomFlipResult: $("#view-idiom-flip-result"),
  idiomList: $("#view-idiom-list"),
  idiomQuiz: $("#view-idiom-quiz"),
  idiomQuizResult: $("#view-idiom-quiz-result"),
  writingHub: $("#view-writing-hub"),
  writingRead: $("#view-writing-read"),
  mathSetup: $("#view-math-setup"),
  mathFirst: $("#view-math-first"),
  mathPlay: $("#view-math-play"),
  mathResult: $("#view-math-result"),
  mulPick: $("#view-mul-pick"),
  mulLearn: $("#view-mul-learn"),
  mulQuiz: $("#view-mul-quiz"),
  mulResult: $("#view-mul-result"),
  mulFlipFirst: $("#view-mul-flip-first"),
  mulFlipPlay: $("#view-mul-flip-play"),
  mulFlipResult: $("#view-mul-flip-result"),
  giftedIntro: $("#view-gifted-intro"),
  giftedQuiz: $("#view-gifted-quiz"),
  giftedSpd: $("#view-gifted-spd"),
  giftedDone: $("#view-gifted-done"),
  giftedParent: $("#view-gifted-parent"),
  sudokuHome: $("#view-sudoku-home"),
  sudokuTutorial: $("#view-sudoku-tutorial"),
  sudokuDiff: $("#view-sudoku-diff"),
  sudokuPlay: $("#view-sudoku-play"),
  duoMode: $("#view-duo-mode"),
  onlineFirebaseSetup: $("#view-online-firebase-setup"),
  onlineRoomEntry: $("#view-online-room-entry"),
  onlineLobby: $("#view-online-lobby"),
  gomokuFirst: $("#view-gomoku-first"),
  gomokuPlay: $("#view-gomoku-play"),
  gomokuResult: $("#view-gomoku-result"),
  gomokuOnlinePlay: $("#view-gomoku-online-play"),
  gomokuOnlineResult: $("#view-gomoku-online-result"),
  xiangqiFirst: $("#view-xiangqi-first"),
  xiangqiPlay: $("#view-xiangqi-play"),
  xiangqiOnlinePlay: $("#view-xiangqi-online-play"),
  xiangqiVariant: $("#view-xiangqi-variant"),
  chessFirst: $("#view-chess-first"),
  chessPlay: $("#view-chess-play"),
  chessOnlinePlay: $("#view-chess-online-play"),
  goHub: $("#view-go-hub"),
  goFirst: $("#view-go-first"),
  goPlay: $("#view-go-play"),
  goLesson: $("#view-go-lesson"),
  goLessonList: $("#view-go-lesson-list"),
  goDrill: $("#view-go-drill"),
  goDrillPlay: $("#view-go-drill-play"),
  goOnlinePlay: $("#view-go-online-play"),
  anqiFirst: $("#view-anqi-first"),
  anqiPlay: $("#view-anqi-play"),
  anqiOnlinePlay: $("#view-anqi-online-play"),
  clawSeries: $("#view-claw-series"),
  clawPick: $("#view-claw-pick"),
  clawMenu: $("#view-claw-menu"),
  clawShop: $("#view-claw-shop"),
  clawPlay: $("#view-claw-play"),
  clawResult: $("#view-claw-result"),
  skyDuoMenu: $("#view-sky-duo-menu"),
  skyOnlinePlay: $("#view-sky-online-play"),
  skyOnlineResult: $("#view-sky-online-result"),
  racePlay: $("#view-race-play"),
  raceResult: $("#view-race-result"),
  result: $("#view-result"),
  parent: $("#view-parent"),
};

function showView(name) {
  if (name !== "quizEn" && enKeyboardLiftCleanup) {
    enKeyboardLiftCleanup();
    enKeyboardLiftCleanup = null;
  }

  Object.entries(views).forEach(([key, el]) => {
    if (!el) return;
    const on = key === name;
    el.classList.toggle("view-active", on);
    el.classList.toggle("view-hidden", !on);
  });
  if (name === "quizZh") {
    requestAnimationFrame(() => handwriting?.resize());
  }
  if (name === "anqiFirst") {
    onAnqiFirstShown();
  }
  if (name === "home") {
    renderHomeScoreHistory();
    renderResumeBanner();
    renderMistakeBookHome();
    renderMathHomePlayers();
    renderGomokuHomePlayers();
    renderXiangqiHomePlayers();
    renderChessHomePlayers();
    renderGoHomePlayers();
    renderAnqiHomePlayers();
  }
  if (name === "setupZh") {
    renderFlipHomePlayers();
  }
  if (name === "zhHub") {
    renderMistakeBookHome();
  }
  if (name === "mulPick") {
    renderMulFlipHomePlayers();
  }
  if (name === "quizEn") setupEnQuizKeyboardLift();
  onEnViewChange(name);
  onClawViewChange(name);
}

function showBootError(msg) {
  const el = $("#boot-error");
  if (!el) return;
  el.hidden = false;
  el.textContent = msg;
}

function setSheetStatus(msg, isError = false) {
  const el = $("#sheet-status");
  el.textContent = msg;
  el.style.color = isError ? "var(--err)" : "var(--muted)";
}

async function refreshBank() {
  setSheetStatus("正在載入題庫…");
  try {
    const [zh, en] = await Promise.all([loadZhItems(), loadEnItems()]);
    zhBank = zh;
    enBank = en;
    const src = CONFIG.SPREADSHEET_ID || CONFIG.SHEETS_JSON_URL ? "試算表" : "示範題庫";
    const enNote =
      enBank.length === 12 && CONFIG.SPREADSHEET_ID
        ? "（若應有更多題，請重新載入或檢查試算表）"
        : "";
    setSheetStatus(
      `國語 ${zhBank.length} 題 · 英語 ${enBank.length} 題（${src}）${enNote}`
    );
    if (CONFIG.HANZI_STROKE_ENABLED !== false) {
      ensureHanziStrokeReady().catch(() => {});
    }
  } catch (e) {
    console.error(e);
    setSheetStatus(`載入失敗：${e.message}`, true);
  }
}

function updateLessonPickedRows(container, name, formatters = { formatTitle: formatLessonTitle }) {
  container.querySelectorAll(".lesson-book").forEach((article) => {
    const pickedRow = article.querySelector(".lesson-book-picked");
    const titleEl = article.querySelector(".lesson-book-picked-title");
    if (!pickedRow || !titleEl) return;
    const bookLessons = [...article.querySelectorAll("[data-lesson]")].map(
      (c) => c.dataset.lesson
    );
    if (name === "全部" || !bookLessons.includes(name)) {
      pickedRow.hidden = true;
      titleEl.textContent = "";
      return;
    }
    pickedRow.hidden = false;
    titleEl.textContent = formatters.formatTitle(name);
  });
}

function selectLessonFilter(name, container, filterState, formatters) {
  filterState.set(name);
  const current = filterState.get();
  container.querySelectorAll("[data-lesson]").forEach((c) => {
    c.classList.toggle("chip-active", c.dataset.lesson === name);
  });
  container.querySelectorAll(".lesson-book-current").forEach((el) => {
    el.textContent =
      name === "全部"
        ? formatters.formatCurrent(name)
        : formatters.formatTitle(name);
  });
  updateLessonPickedRows(container, current, formatters);
  container.querySelectorAll(".lesson-book-panel").forEach((p) => {
    p.hidden = true;
  });
  container.querySelectorAll(".lesson-book-head").forEach((h) => {
    h.setAttribute("aria-expanded", "false");
  });
  if (name !== "全部") {
    container.querySelectorAll(".lesson-book").forEach((article) => {
      const bookLessons = [...article.querySelectorAll("[data-lesson]")].map(
        (c) => c.dataset.lesson
      );
      if (!bookLessons.includes(name)) return;
      const panel = article.querySelector(".lesson-book-panel");
      const head = article.querySelector(".lesson-book-head");
      if (panel) panel.hidden = false;
      if (head) head.setAttribute("aria-expanded", "true");
    });
  }
  updateQuizCountHints();
}

function buildLessonPicker(bank, container, options = {}) {
  if (!container) return;

  const {
    filterState,
    groupFn = groupLessonsForBooks,
    formatters = {
      formatCurrent: formatLessonCurrent,
      formatTitle: formatLessonTitle,
    },
    showAllChip = true,
    emptyMessage = "題庫尚無課次",
    pickedLabel = "課次名稱",
    lessonsOverride = null,
  } = options;

  const lessons = lessonsOverride || uniqueLessons(bank || zhBank);
  container.innerHTML = "";

  if (lessons.length <= 1) {
    filterState.set("全部");
    if (lessons.length === 1) {
      const msg = document.createElement("p");
      msg.className = "setup-empty-hint";
      msg.textContent = emptyMessage;
      container.appendChild(msg);
    }
    return;
  }

  if (!lessons.includes(filterState.get())) {
    filterState.set("全部");
  }

  const { books, ungrouped } = groupFn(lessons);

  function addChip(parent, name, label) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "chip chip-lesson" + (name === filterState.get() ? " chip-active" : "");
    btn.textContent = label;
    btn.dataset.lesson = name;
    btn.title = name;
    btn.addEventListener("click", () => {
      selectLessonFilter(name, container, filterState, formatters);
    });
    parent.appendChild(btn);
  }

  function buildBookCard(book, { collapsible = true } = {}) {
    const article = document.createElement("article");
    article.className = "lesson-book";
    article.dataset.book = book.id;

    const head = document.createElement("button");
    head.type = "button";
    head.className = "lesson-book-head";
    head.setAttribute("aria-expanded", collapsible ? "false" : "true");
    const current = filterState.get();
    head.innerHTML = `
      <span class="lesson-book-head-main">
        <span class="lesson-book-title">${book.label}</span>
        <span class="lesson-book-hint">${book.hint || ""}</span>
      </span>
      <span class="lesson-book-current">${
        current === "全部"
          ? "全部課次"
          : formatters.formatTitle(current)
      }</span>
      <span class="lesson-book-chevron" aria-hidden="true"></span>
    `;

    const panel = document.createElement("div");
    panel.className = "lesson-book-panel";
    if (collapsible) panel.hidden = true;

    const chips = document.createElement("div");
    chips.className = "lesson-chips lesson-chips-compact";
    if (showAllChip) addChip(chips, "全部", "全部");
    book.lessons.forEach((name) => {
      addChip(chips, name, book.chipLabel ? book.chipLabel(name) : name);
    });
    panel.appendChild(chips);

    const picked = document.createElement("p");
    picked.className = "lesson-book-picked";
    picked.hidden = true;
    picked.innerHTML = `
      <span class="lesson-book-picked-label">${pickedLabel}</span>
      <span class="lesson-book-picked-title"></span>
    `;
    panel.appendChild(picked);

    if (collapsible) {
      head.addEventListener("click", () => {
        const open = panel.hidden;
        container.querySelectorAll(".lesson-book-panel").forEach((p) => {
          p.hidden = true;
        });
        container.querySelectorAll(".lesson-book-head").forEach((h) => {
          h.setAttribute("aria-expanded", "false");
        });
        if (open) {
          panel.hidden = false;
          head.setAttribute("aria-expanded", "true");
        }
      });
    }

    article.appendChild(head);
    article.appendChild(panel);
    container.appendChild(article);
  }

  books.forEach((book) => buildBookCard(book));

  if (ungrouped.length) {
    buildBookCard(
      {
        id: "other",
        label: "其他範圍",
        hint: ungrouped.length > 1 ? `${ungrouped.length} 項` : "",
        lessons: ungrouped,
        chipLabel: null,
      },
      { collapsible: true }
    );
  }

  if (!books.length && !ungrouped.length) {
    const chips = document.createElement("div");
    chips.className = "lesson-chips";
    lessons.forEach((name) => addChip(chips, name, name));
    container.appendChild(chips);
  }

  updateLessonPickedRows(container, filterState.get(), formatters);

  const specific = lessons.filter((l) => l !== "全部");
  if (!showAllChip && specific.length === 1) {
    selectLessonFilter(specific[0], container, filterState, formatters);
  }
}

const zhFilterState = {
  get: () => zhLessonFilter,
  set: (v) => {
    zhLessonFilter = v;
  },
};

const enFilterState = {
  get: () => enLessonFilter,
  set: (v) => {
    enLessonFilter = v;
  },
};

function openZhSetup(kind = "write") {
  zhLessonFilter = "全部";
  buildLessonPicker(zhBank, $("#setup-zh-lesson-books"), {
    filterState: zhFilterState,
    emptyMessage: "尚無國語課次，請檢查試算表",
  });
  syncQuizCountChips();
  renderFlipHomePlayers();
  applyZhSetupKind(kind);
  showView("setupZh");
}

function openEnSetup() {
  enLessonFilter = "全部";
  buildLessonPicker(enBank, $("#setup-en-exam-books"), {
    filterState: enFilterState,
    lessonsOverride: dedupeEnExamLessons(uniqueLessons(enBank)),
    groupFn: groupLessonsForEnExams,
    formatters: {
      formatCurrent: formatEnExamCurrent,
      formatTitle: formatEnExamTitle,
    },
    showAllChip: false,
    pickedLabel: "考試名稱",
    emptyMessage: "尚無英語考試範圍，請在試算表「課次」欄新增（例：TJ3 Unit21考試）",
  });
  syncQuizCountChips();
  showView("setupEn");
}

function validateZhLessonFilter() {
  if (!zhBank.length) {
    alert("題庫尚未載入，請稍候或檢查網路後再試。");
    return false;
  }
  return true;
}

function validateEnLessonFilter() {
  const lessons = dedupeEnExamLessons(uniqueLessons(enBank)).filter((l) => l !== "全部");
  if (!lessons.length) {
    alert("英語題庫是空的，請檢查試算表。");
    return false;
  }
  if (lessons.length === 1) {
    enLessonFilter = lessons[0];
    return true;
  }
  if (enLessonFilter === "全部") {
    alert("請選擇考試範圍（例如 TJ3 Unit21考試 或 TJ4 期末考）");
    return false;
  }
  return true;
}

function getActiveLessonFilter(subject) {
  return subject === "en" ? enLessonFilter : zhLessonFilter;
}

function renderChildChips() {
  const container = $("#child-btns");
  if (!container) return;

  const children = getChildren();
  let selected = getSelectedChild();
  if (!children.some((c) => c.id === selected)) {
    selected = children[0]?.id || "A";
    setSelectedChild(selected);
  }

  container.innerHTML = "";
  children.forEach((child) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    if (child.id === selected) btn.classList.add("chip-active");
    btn.dataset.child = child.id;
    btn.textContent = child.name;
    container.appendChild(btn);
  });

  renderFlipHomePlayers();
  renderMathHomePlayers();
  renderGomokuHomePlayers();
}

function initChildPicker() {
  renderChildChips();
  const container = $("#child-btns");
  container?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-child]");
    if (!btn) return;
    setSelectedChild(btn.dataset.child);
    renderChildChips();
    renderHomeScoreHistory();
    renderMistakeBookHome();
  });
}

function renderParentNameList() {
  const list = $("#parent-name-list");
  if (!list) return;

  const children = getChildren();
  list.innerHTML = "";

  children.forEach((child, index) => {
    const row = document.createElement("div");
    row.className = "parent-name-row";

    const order = document.createElement("div");
    order.className = "parent-name-order";

    const upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "btn-icon parent-name-move";
    upBtn.textContent = "↑";
    upBtn.dataset.move = "up";
    upBtn.dataset.index = String(index);
    upBtn.disabled = index === 0;

    const downBtn = document.createElement("button");
    downBtn.type = "button";
    downBtn.className = "btn-icon parent-name-move";
    downBtn.textContent = "↓";
    downBtn.dataset.move = "down";
    downBtn.dataset.index = String(index);
    downBtn.disabled = index === children.length - 1;

    order.append(upBtn, downBtn);

    const input = document.createElement("input");
    input.type = "text";
    input.className = "parent-name-input";
    input.dataset.childId = child.id;
    input.value = child.name;
    input.maxLength = 8;
    input.autocomplete = "off";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-text parent-name-delete";
    delBtn.textContent = "刪除";
    delBtn.dataset.index = String(index);
    delBtn.disabled = children.length <= 1;

    row.append(order, input, delBtn);
    list.appendChild(row);
  });
}

function moveParentChild(index, direction) {
  const children = [...getChildren()];
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= children.length) return;
  [children[index], children[target]] = [children[target], children[index]];
  setChildren(children);
  renderParentNameList();
}

function deleteParentChild(index) {
  const children = getChildren();
  if (children.length <= 1) return;
  children.splice(index, 1);
  setChildren(children);
  renderParentNameList();
}

function addParentChildRow() {
  const children = getChildren();
  const ids = new Set(children.map((c) => c.id));
  children.push({ id: nextChildId(ids), name: `使用者 ${children.length + 1}` });
  setChildren(children);
  renderParentNameList();
  const inputs = $("#parent-name-list")?.querySelectorAll(".parent-name-input");
  inputs?.[inputs.length - 1]?.focus();
}

function fillParentNameInputs() {
  renderParentNameList();
}

function saveParentNames() {
  const inputs = $("#parent-name-list")?.querySelectorAll(".parent-name-input");
  if (!inputs?.length) return;

  const children = [...inputs].map((input) => ({
    id: input.dataset.childId,
    name: input.value,
  }));
  const saved = setChildren(children);
  renderChildChips();

  const msg = $("#name-save-msg");
  if (msg) {
    msg.hidden = false;
    msg.textContent = `已儲存 ${saved.length} 位：${saved.map((c) => c.name).join("、")}`;
    setTimeout(() => {
      msg.hidden = true;
    }, 2500);
  }
}

function initParentNameList() {
  const list = $("#parent-name-list");
  if (!list) return;

  list.addEventListener("click", (e) => {
    const moveBtn = e.target.closest(".parent-name-move");
    if (moveBtn) {
      moveParentChild(Number(moveBtn.dataset.index), moveBtn.dataset.move);
      return;
    }
    const delBtn = e.target.closest(".parent-name-delete");
    if (delBtn && !delBtn.disabled) {
      deleteParentChild(Number(delBtn.dataset.index));
    }
  });

  $("#btn-add-child-name")?.addEventListener("click", addParentChildRow);
}

function persistQuizDraft() {
  if (!quiz) return false;
  return saveQuizDraft({
    subject: quiz.subject,
    mode: quiz.mode,
    child: quiz.child,
    lessonFilter: getActiveLessonFilter(quiz.subject),
    enMode,
    questions: quiz.questions,
    index: quiz.index,
    autoCorrect: quiz.autoCorrect,
    pending: quiz.pending,
    wrong: quiz.wrong,
    startedAt: quiz.startedAt,
  });
}

function renderResumeBanner() {
  const banner = $("#resume-quiz-banner");
  const text = $("#resume-quiz-text");
  if (!banner) return;

  const draft = loadQuizDraft();
  if (!draft?.questions?.length) {
    banner.hidden = true;
    return;
  }

  const subj = draft.subject === "en" ? "英語" : "國語";
  const at = draft.index + 1;
  const total = draft.questions.length;
  text.textContent = `${subj} 測驗進行中：第 ${at} / ${total} 題（已暫存）`;
  banner.hidden = false;
}

function resumeQuiz() {
  const draft = loadQuizDraft();
  if (!draft?.questions?.length) return;

  if (draft.subject === "en") {
    enLessonFilter = draft.lessonFilter || "全部";
    enMode = draft.mode || draft.enMode || "meaning";
  } else {
    zhLessonFilter = draft.lessonFilter || "全部";
  }

  quiz = {
    subject: draft.subject,
    mode: draft.mode,
    child: draft.child || getSelectedChild(),
    questions: draft.questions,
    index: draft.index,
    autoCorrect: draft.autoCorrect,
    pending: draft.pending,
    wrong: draft.wrong || [],
    startedAt: draft.startedAt,
  };

  if (draft.subject === "en") {
    document.querySelectorAll(".en-mode-picker .chip").forEach((btn) => {
      btn.classList.toggle("chip-active", btn.dataset.enMode === (quiz.mode || enMode));
    });
    showView("quizEn");
    renderEnQuestion();
    return;
  }

  showView("quizZh");
  const canvas = $("#hand-canvas");
  const wrap = canvas.parentElement;
  if (!handwriting) {
    handwriting = createHandwritingCanvas(canvas, wrap);
  } else {
    handwriting.resize();
  }
  renderQuestion();
}

function leaveQuizToHome() {
  if (!quiz) {
    showView("home");
    return;
  }
  const at = quiz.index + 1;
  const total = quiz.questions.length;
  const ok = confirm(
    `離開測驗？\n\n目前第 ${at} / ${total} 題。\n進度會暫存，回首頁可點「繼續上次測驗」。`
  );
  if (!ok) return;
  hideStrokeOrderPanel();
  persistQuizDraft();
  showView(quiz.subject === "zh" ? "zhHub" : "home");
}

function setupQuizAutoSave() {
  const saveIfInQuiz = () => {
    const active = document.querySelector(".view-active");
    if (
      quiz &&
      active &&
      (active.id === "view-quiz-zh" || active.id === "view-quiz-en")
    ) {
      persistQuizDraft();
    }
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveIfInQuiz();
  });
  window.addEventListener("pagehide", saveIfInQuiz);
}

let enKeyboardLiftCleanup = null;

function setupEnQuizKeyboardLift() {
  enKeyboardLiftCleanup?.();
  enKeyboardLiftCleanup = null;

  const footer = $("#quiz-footer-en");
  if (!footer || !window.visualViewport) return;

  const onResize = () => {
    const gap = Math.max(0, window.innerHeight - window.visualViewport.height);
    footer.style.paddingBottom =
      gap > 0 ? `${gap + 8 + parseInt(getComputedStyle(document.documentElement).getPropertyValue("--safe-bottom") || "0", 10)}px` : "";
  };

  window.visualViewport.addEventListener("resize", onResize);
  window.visualViewport.addEventListener("scroll", onResize);
  onResize();

  enKeyboardLiftCleanup = () => {
    window.visualViewport.removeEventListener("resize", onResize);
    window.visualViewport.removeEventListener("scroll", onResize);
    footer.style.paddingBottom = "";
  };
}

function blockIfShouldResumeInstead() {
  const existing = loadQuizDraft();
  if (!existing?.questions?.length) return false;

  const subj = existing.subject === "en" ? "英語" : "國語";
  const at = existing.index + 1;
  const total = existing.questions.length;
  const restart = confirm(
    `你有未完成的${subj}測驗（第 ${at}/${total} 題）。\n\n按「確定」= 放棄暫存、重新測驗\n按「取消」= 回首頁點「繼續上次測驗」`
  );
  if (!restart) {
    showView("home");
    renderResumeBanner();
    return true;
  }
  clearQuizDraft();
  return false;
}

function clearMistakeOnCorrect(q) {
  if (!quiz || !q) return;
  const expected = quiz.subject === "en" ? q.english : q.word;
  removeMistake(quiz.child, quiz.subject, expected);
  renderMistakeBookHome();
}

function renderMistakeBookHome() {
  const section = $("#mistake-book-home");
  if (!section) return;

  const child = getSelectedChild();
  const zhN = countMistakes(child, "zh");
  const enN = countMistakes(child, "en");
  const name = getChildName(child);

  section.hidden = zhN + enN === 0;
  const meta = $("#mistake-book-meta");
  if (meta) {
    meta.textContent =
      zhN + enN === 0 ? "" : `${name}：國語 ${zhN} · 英語 ${enN}`;
  }

  const btnZh = $("#btn-review-zh-mistakes");
  const btnEn = $("#btn-review-en-mistakes");
  const btnHub = $("#btn-zh-hub-mistakes");
  if (btnZh) {
    btnZh.hidden = zhN === 0;
    btnZh.textContent = `複習國語錯題（${zhN}）`;
  }
  if (btnHub) {
    btnHub.hidden = zhN === 0;
    btnHub.textContent = `複習國語錯題（${zhN}）`;
  }
  if (btnEn) {
    btnEn.hidden = enN === 0;
    btnEn.textContent = `複習英語錯題（${enN}）`;
  }
}

function renderParentMistakeList() {
  const listEl = $("#parent-mistake-list");
  const countEl = $("#parent-mistake-count");
  if (!listEl) return;

  const child = getSelectedChild();
  const all = [
    ...listMistakes(child, "zh").map((m) => ({ ...m, subject: "zh" })),
    ...listMistakes(child, "en").map((m) => ({ ...m, subject: "en" })),
  ].sort((a, b) => new Date(b.lastWrongAt) - new Date(a.lastWrongAt));

  if (countEl) countEl.textContent = String(all.length);
  listEl.innerHTML = "";

  if (!all.length) {
    listEl.innerHTML =
      "<li class=\"parent-note\" style=\"border:none\">目前沒有錯題（或請先選對小孩 A/B）</li>";
    return;
  }

  all.forEach((m) => {
    const li = document.createElement("li");
    const label = document.createElement("span");
    const subj = m.subject === "en" ? "英" : "國";
    label.textContent = `${subj} · ${formatMistakeLine(m)}`;

    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn-text btn-text-sm";
    del.textContent = "刪除";
    del.addEventListener("click", () => {
      removeMistake(child, m.subject, m.expected);
      renderParentMistakeList();
      renderMistakeBookHome();
    });

    li.append(label, del);
    listEl.appendChild(li);
  });
}

function questionsFromQuizWrong(quiz) {
  const out = [];
  const seen = new Set();
  for (const w of quiz.wrong) {
    if (w.skipped) continue;
    const q = quiz.questions.find((item) =>
      quiz.subject === "en"
        ? item.english === w.expected
        : item.word === w.expected
    );
    if (!q) continue;
    const key =
      quiz.subject === "en"
        ? String(q.english).toLowerCase()
        : String(q.word);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
  }
  return out;
}

async function startZhQuiz(options = {}) {
  if (CONFIG.OCR_ENABLED) {
    ensurePaddleOcr().catch(() => {});
  }
  if (!options.mistakeReview && blockIfShouldResumeInstead()) return;
  if (!options.mistakeReview && !validateZhLessonFilter()) return;
  if (CONFIG.HANZI_STROKE_ENABLED !== false) {
    ensureHanziStrokeReady().catch(() => {});
  }
  clearQuizDraft();
  const countSetting = getQuizCountSetting();
  const child = getSelectedChild();
  const questions = options.mistakeReview
    ? questionsFromMistakeBook(zhBank, child, "zh", countSetting)
    : pickRandomQuestions(zhBank, countSetting, zhLessonFilter);

  if (!questions.length) {
    alert(
      options.mistakeReview
        ? "錯題本裡沒有國語題目（或題庫已刪除該字）。"
        : "沒有題目！請檢查試算表或課次篩選。"
    );
    return;
  }

  const mode = options.mode || "write";
  if (mode === "listen") {
    const startBtn = $("#btn-setup-zh-start");
    const prev = startBtn?.textContent;
    if (startBtn) {
      startBtn.disabled = true;
      startBtn.textContent = "正在準備詞語…";
    }
    try {
      await prepareDictationCues(questions, zhBank);
    } finally {
      if (startBtn) {
        startBtn.disabled = false;
        startBtn.textContent = prev || "開始聽寫";
      }
    }
  }

  quiz = {
    subject: "zh",
    mode,
    child,
    questions,
    index: 0,
    autoCorrect: 0,
    pending: 0,
    wrong: [],
    startedAt: Date.now(),
    fromMistakeBook: Boolean(options.mistakeReview),
  };

  showView("quizZh");
  const canvas = $("#hand-canvas");
  const wrap = canvas.parentElement;
  if (!handwriting) {
    handwriting = createHandwritingCanvas(canvas, wrap);
  } else {
    handwriting.resize();
  }
  renderQuestion();
  persistQuizDraft();
}

async function playZhAudio() {
  const q = quiz?.questions[quiz.index];
  if (!q?.word) return;
  const btn = $("#btn-speak-zh");
  unlockSpeechFromGesture();
  if (btn) {
    btn.disabled = true;
    btn.textContent = "播放中…";
  }
  let ok = false;
  try {
    if (!q.dictationCue) {
      const bank = (zhBank || []).filter((it) => !q.lesson || it.lesson === q.lesson);
      q.dictationCue = await dictationSpeakText(q.word, bank, q.sentence, zhBank);
    }
    ok = await speakEnglish(q.dictationCue, {
      lang: "zh",
      alreadyZh: true,
      fast: true,
      speed: 0.8,
    });
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🔊 再聽一次";
    }
  }
  if (!ok) {
    const hint = $("#quiz-hint");
    if (hint) hint.textContent = "無法播音：請確認有網路並調大音量";
  }
}

function renderQuestion() {
  hideStrokeOrderPanel();
  hideLookupCard();
  const q = quiz.questions[quiz.index];
  $("#quiz-progress").textContent = `第 ${quiz.index + 1} / ${quiz.questions.length} 題`;
  const subjEl = $("#view-quiz-zh .quiz-subject");
  if (subjEl) subjEl.textContent = quiz.mode === "listen" ? "聽寫" : "國語";

  const zhuyinEl = $("#zhuyin-display");
  const sentenceEl = $("#sentence-context");
  const speakBtn = $("#btn-speak-zh");
  const listen = quiz.mode === "listen";
  const hasSentence = !listen
    ? fillSentenceContext(sentenceEl, q.sentence, q.word, q.zhuyin, { tappable: true })
    : false;

  const viewZh = $("#view-quiz-zh");
  if (viewZh) {
    viewZh.classList.toggle("has-sentence", hasSentence);
    viewZh.classList.toggle("is-listen", listen);
  }

  if (speakBtn) speakBtn.hidden = !listen;

  if (listen) {
    zhuyinEl.hidden = true;
    sentenceEl.hidden = true;
    $("#quiz-hint").textContent = "聽「喜歡的喜」這種提示，寫出那個國字。沒聽到就再按一次。";
    void playZhAudio();
  } else if (hasSentence) {
    zhuyinEl.hidden = false;
    zhuyinEl.classList.add("is-compact");
    zhuyinEl.textContent = q.zhuyin;
    $("#quiz-hint").textContent =
      "看例句寫國字；看不懂的字可點一下。字寫大一點、寫在格子中間";
  } else {
    zhuyinEl.hidden = false;
    zhuyinEl.classList.remove("is-compact");
    zhuyinEl.textContent = q.zhuyin;
    sentenceEl.hidden = true;
    $("#quiz-hint").textContent =
      "請寫出國字或詞；字寫大一點、寫在格子中間，辨識較準";
  }

  $("#ocr-status").hidden = true;
  handwriting.clear();
  requestAnimationFrame(() => handwriting?.resize());
}

function setEnMode(mode) {
  enMode = mode;
  if (quiz?.subject === "en") quiz.mode = mode;
  document.querySelectorAll(".en-mode-picker .chip").forEach((btn) => {
    btn.classList.toggle("chip-active", btn.dataset.enMode === mode);
  });
  if (quiz?.subject === "en") {
    renderEnQuestion();
    if (mode === "listen") void playEnglishAudio();
  }
}

function isEnSentenceItem(q) {
  return String(q?.type || "").trim() === "句子";
}

function enSpeakText(q) {
  if (!q) return "";
  if (isEnSentenceItem(q)) return String(q.hint || "").trim();
  return String(q.english || "").trim();
}

async function playEnglishAudio() {
  const q = quiz?.questions[quiz.index];
  const text = enSpeakText(q);
  if (!text) return;

  const btn = $("#btn-speak-en");
  const hint = $("#en-quiz-hint");
  const sentence = isEnSentenceItem(q);
  // 必須在點擊同步路徑解鎖，否則手機 await 後無法播音
  unlockSpeechFromGesture();

  if (btn) {
    btn.disabled = true;
    btn.textContent = "播放中…";
  }

  const ok = await speakEnglish(text, { fast: true, speed: 1 });

  if (btn) {
    btn.disabled = false;
    btn.textContent = sentence ? "🔊 播放問題" : "🔊 播放發音";
  }
  if (!ok && hint) {
    hint.textContent = sentence
      ? "無法播音：請確認有網路並調大音量"
      : "無法播音：請確認有網路並調大音量，或改「看中拼英」";
  } else if (hint && quiz?.mode === "listen") {
    hint.textContent = sentence
      ? "聽完問題後打字或點一下說話回答（沒聽到就再按一次）"
      : "聽清楚後輸入英文（沒聽到就再按一次）";
  }
}

function startEnQuiz(options = {}) {
  if (!options.mistakeReview && blockIfShouldResumeInstead()) return;
  if (!options.mistakeReview && !validateEnLessonFilter()) return;
  clearQuizDraft();
  const countSetting = getQuizCountSetting();
  const child = getSelectedChild();
  const enPool =
    enTypeFilter === "全部"
      ? enBank
      : enBank.filter((it) => String(it.type || "").trim() === enTypeFilter);
  const questions = options.mistakeReview
    ? questionsFromMistakeBook(enPool, child, "en", countSetting)
    : pickRandomQuestions(enPool, countSetting, enLessonFilter);

  if (!questions.length) {
    const typeLabel = enTypeFilter === "全部" ? "單字／句子" : enTypeFilter;
    const hint = options.mistakeReview
      ? "錯題本裡沒有英語題目。"
      : enLessonFilter !== "全部"
        ? `目前範圍「${enLessonFilter}」沒有「${typeLabel}」題目，請改選題型或其他考試範圍。`
        : `目前沒有「${typeLabel}」題目，請確認試算表類型欄，或改選題型。`;
    alert(`沒有英語題目！${hint}`);
    return;
  }

  quiz = {
    subject: "en",
    mode: enMode,
    child,
    questions,
    index: 0,
    autoCorrect: 0,
    pending: 0,
    wrong: [],
    startedAt: Date.now(),
    fromMistakeBook: Boolean(options.mistakeReview),
  };

  showView("quizEn");
  renderEnQuestion();
  persistQuizDraft();
}

function renderEnVocabImage(q) {
  const wrap = $("#en-vocab-image-wrap");
  const img = $("#en-vocab-image");
  if (!wrap || !img) return;
  const src = resolveEnVocabImage(q);
  if (!src) {
    wrap.hidden = true;
    img.removeAttribute("src");
    img.alt = "";
    return;
  }
  wrap.hidden = false;
  img.alt = q?.chinese ? `${q.chinese} 的圖` : "單字圖";
  if (img.getAttribute("src") !== src) img.src = src;
}

function syncEnSpeechButton(q) {
  const btn = $("#btn-en-speech");
  if (!btn) return;
  enSpeechSession?.abort();
  enSpeechSession = null;
  const show = isEnSentenceItem(q) && isEnSpeechInputSupported();
  btn.hidden = !show;
  btn.classList.remove("is-listening");
  btn.textContent = "🎤 點一下說話回答";
  btn.disabled = false;
}

function syncEnZhHintButton(q) {
  const btn = $("#btn-en-zh-hint");
  const chineseEl = $("#en-chinese-display");
  const tipEl = $("#en-sentence-zh-tip");
  if (!btn) return;
  const sentence = isEnSentenceItem(q);
  if (!sentence) {
    btn.hidden = true;
    if (tipEl) tipEl.hidden = true;
    return;
  }
  btn.hidden = false;
  // 中文提示另開一列，不覆蓋上方英文出題
  let tip = tipEl;
  if (!tip) {
    tip = document.createElement("p");
    tip.id = "en-sentence-zh-tip";
    tip.className = "en-sentence-zh-tip";
    tip.hidden = true;
    btn.before(tip);
  }
  tip.textContent = q.chinese || "";
  if (enZhHintRevealed) {
    tip.hidden = false;
    btn.textContent = "💡 隱藏中文提示";
  } else {
    tip.hidden = true;
    btn.textContent = "💡 看提示（中文）";
  }
  // 大字區維持英文問題，不要被中文蓋掉
  if (chineseEl) {
    chineseEl.classList.remove("is-sentence-tip");
    chineseEl.hidden = false;
    chineseEl.textContent = String(q.hint || "").trim() || "（缺提示欄英文問題）";
  }
}

function ensureEnQuestionDisplay() {
  let el = $("#en-question-display");
  if (el) return el;
  const meaningBlock = $("#en-prompt-meaning");
  const chineseEl = $("#en-chinese-display");
  if (!meaningBlock || !chineseEl) return null;
  el = document.createElement("p");
  el.id = "en-question-display";
  el.className = "en-question-display";
  el.hidden = true;
  meaningBlock.insertBefore(el, chineseEl);
  return el;
}

function renderEnQuestion() {
  const q = quiz.questions[quiz.index];
  const mode = quiz.mode || enMode;
  const sentence = isEnSentenceItem(q);
  enZhHintRevealed = false;
  $("#quiz-progress-en").textContent = `第 ${quiz.index + 1} / ${quiz.questions.length} 題`;

  const meaningBlock = $("#en-prompt-meaning");
  const hintEl = $("#en-hint-display");
  const speakBtn = $("#btn-speak-en");
  const input = $("#en-answer-input");
  const chineseEl = $("#en-chinese-display");
  const questionEl = ensureEnQuestionDisplay();
  const questionText = String(q.hint || "").trim();

  renderEnVocabImage(q);
  syncEnSpeechButton(q);

  let listenPrompt = $("#en-listen-prompt");
  if (sentence) {
    // 句子：提示欄＝出題英文（畫面上一定顯示）；中文欄＝可點開提示；英文欄＝答案
    if (listenPrompt) listenPrompt.hidden = true;
    meaningBlock.hidden = false;
    if (hintEl) hintEl.hidden = true;
    if (questionEl) {
      questionEl.hidden = false;
      questionEl.textContent = questionText || "（缺提示欄英文問題）";
    }
    // 大字區也放英文問題，避免只靠小標被忽略
    if (chineseEl) {
      chineseEl.classList.remove("is-sentence-tip");
      chineseEl.hidden = false;
      chineseEl.textContent = questionText || "（缺提示欄英文問題）";
    }
    speakBtn.hidden = false;
    speakBtn.textContent = "🔊 播放問題";
    $("#en-quiz-hint").textContent =
      "請依上方英文問題回答；看不懂再點「看提示（中文）」";
    if (input) input.placeholder = "輸入英文回答句";
  } else if (mode === "listen") {
    if (questionEl) {
      questionEl.hidden = true;
      questionEl.textContent = "";
    }
    meaningBlock.hidden = true;
    speakBtn.hidden = false;
    speakBtn.textContent = "🔊 播放發音";
    if (!listenPrompt) {
      listenPrompt = document.createElement("p");
      listenPrompt.id = "en-listen-prompt";
      listenPrompt.className = "en-listen-prompt";
      speakBtn.before(listenPrompt);
    }
    listenPrompt.hidden = false;
    listenPrompt.textContent = "請按下方「播放發音」";
    $("#en-quiz-hint").textContent =
      "看圖、聽清楚後輸入英文（沒聽到就再按一次）";
    if (input) input.placeholder = "輸入英文";
  } else {
    if (listenPrompt) listenPrompt.hidden = true;
    if (questionEl) {
      questionEl.hidden = true;
      questionEl.textContent = "";
    }
    meaningBlock.hidden = false;
    speakBtn.hidden = true;
    if (chineseEl) {
      chineseEl.classList.remove("is-sentence-tip");
      chineseEl.hidden = false;
      chineseEl.textContent = q.chinese;
    }
    if (q.hint) {
      hintEl.hidden = false;
      hintEl.textContent = `提示：${q.hint}`;
      $("#en-quiz-hint").textContent = "看中文、圖片與提示，輸入英文單字";
      if (input) input.placeholder = "輸入英文";
    } else {
      hintEl.hidden = true;
      $("#en-quiz-hint").textContent = "看中文、圖片與提示，輸入英文單字";
      if (input) input.placeholder = "輸入英文";
    }
  }

  syncEnZhHintButton(q);

  if (input) {
    input.value = "";
    input.focus();
  }
  const prefetch = enSpeakText(q);
  if ((mode === "listen" || sentence) && prefetch) prefetchEnglishAudio(prefetch);
}

function showFeedback(type, text, actions = [], options = {}) {
  const overlay = $("#feedback-overlay");
  const card = $("#feedback-card");
  overlay.hidden = false;
  overlay.classList.add("is-open");
  overlay.setAttribute("aria-hidden", "false");
  overlay.classList.remove("feedback-ok", "feedback-warn", "feedback-simple");
  card.classList.toggle("feedback-simple", !!options.simple);

  if (type === "ok") overlay.classList.add("feedback-ok");
  if (type === "warn") overlay.classList.add("feedback-warn");

  $("#feedback-text").textContent = text;
  const sub = $("#feedback-sub");
  if (options.sub) {
    sub.hidden = false;
    sub.textContent = options.sub;
  } else {
    sub.hidden = true;
  }

  const parentBlock = $("#feedback-parent");
  const homophoneBlock = $("#feedback-homophone");
  const choicesEl = $("#homophone-choices");

  if (options.homophonePicker && options.choices?.length) {
    homophoneBlock.hidden = false;
    parentBlock.hidden = true;
    $("#feedback-homophone-zhuyin").textContent = options.zhuyin || "";
    choicesEl.innerHTML = "";
    options.choices.forEach((word) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "homophone-choice";
      btn.textContent = word;
      btn.addEventListener("click", () => {
        closeFeedbackOverlay();
        onHomophonePick(word);
      });
      choicesEl.appendChild(btn);
    });
  } else {
    homophoneBlock.hidden = true;
    if (choicesEl) choicesEl.innerHTML = "";
  }

  if (options.parentReview) {
    parentBlock.hidden = false;
  } else if (!options.homophonePicker) {
    parentBlock.hidden = true;
  }

  const actionsEl = $("#feedback-actions");
  actionsEl.innerHTML = "";
  actions.forEach(({ label, primary, onClick }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = primary ? "btn btn-primary" : "btn btn-secondary";
    btn.textContent = label;
    btn.addEventListener("click", () => {
      closeFeedbackOverlay();
      onClick?.();
    });
    actionsEl.appendChild(btn);
  });

  if (!actions.length) {
    setTimeout(closeFeedbackOverlay, 900);
  }
}

function closeFeedbackOverlay() {
  const overlay = $("#feedback-overlay");
  if (!overlay) return;
  overlay.hidden = true;
  overlay.classList.remove("is-open");
  overlay.setAttribute("aria-hidden", "true");
  const homophoneBlock = $("#feedback-homophone");
  if (homophoneBlock) homophoneBlock.hidden = true;
  const choicesEl = $("#homophone-choices");
  if (choicesEl) choicesEl.innerHTML = "";
  pendingReview = null;
}

function getQuestionExpected(q) {
  if (!q) return "";
  return quiz?.subject === "en" ? q.english : q.word;
}

function undoWrongForQuestion(q) {
  if (!quiz || !q) return;
  const expected = getQuestionExpected(q);
  quiz.wrong = quiz.wrong.filter((w) => w.expected !== expected);
  removeMistake(quiz.child, quiz.subject, expected);
  renderMistakeBookHome();
}

/** 家長確認：孩子其實寫對了（辨識誤判／拼字爭議） */
function showParentConfirmWrittenCorrect(q, recognized, imageDataUrl) {
  pendingReview = { recognized, imageDataUrl, writtenCorrectClaim: true };
  const expected = getQuestionExpected(q);
  if (quiz.subject === "en") {
    $("#feedback-ocr-line").textContent = recognized
      ? `孩子輸入：「${recognized}」　｜　標準：${expected}`
      : `標準答案：${expected}`;
  } else {
    $("#feedback-ocr-line").textContent = recognized
      ? `辨識結果：「${recognized}」　｜　標準：${expected}`
      : `標準答案：${expected}`;
  }

  showFeedback(
    "warn",
    "家長確認：其實寫對了？",
    [
      {
        label: "取消",
        primary: false,
        onClick: () => {
          pendingReview = null;
          closeFeedbackOverlay();
        },
      },
    ],
    {
      parentReview: true,
      sub: "按「算對」會取消本題錯題紀錄。",
    }
  );
}

/** 記本輪錯題並立刻寫入錯題本（同題只記一次，國語／英語） */
function recordWrongAnswer(q, recognized) {
  if (!quiz || !q) return;
  const expected = getQuestionExpected(q);
  const exists = quiz.wrong.some((w) => w.expected === expected);
  if (exists) return;

  if (quiz.subject === "en") {
    quiz.wrong.push({
      chinese: q.chinese,
      expected: q.english,
      recognized: recognized || "—",
      pending: false,
      skipped: false,
      mistakeBookSaved: true,
    });
  } else {
    quiz.wrong.push({
      zhuyin: q.zhuyin,
      expected: q.word,
      recognized: recognized || "—",
      pending: false,
      skipped: false,
      mistakeBookSaved: true,
    });
  }
  addMistake(quiz.child, quiz.subject, q, recognized || "—");
}

function recordZhWrong(q, recognized) {
  recordWrongAnswer(q, recognized);
}

/** 答錯後：畫布底層播筆畫動畫，上層手寫描紅（參考 stroke-order-animation） */
function promptStrokeOrderRewrite(q) {
  const wrap = document.getElementById("canvas-wrap");
  if (wrap) wrap.classList.add("stroke-order-active");
  handwriting?.clear();
  requestAnimationFrame(() => {
    handwriting?.resize();
    void showStrokeOrderForWord(q.word);
  });
  const hint = $("#quiz-hint");
  if (hint) hint.textContent = "格子裡有淡色筆畫示範，照著描一次再按送出";
  if (quiz?.mode === "listen") {
    const zhuyinEl = $("#zhuyin-display");
    if (zhuyinEl) {
      zhuyinEl.hidden = false;
      zhuyinEl.textContent = q.zhuyin;
    }
  }
}

function onHomophonePick(picked) {
  if (!quiz || quiz.subject !== "zh") return;

  const q = quiz.questions[quiz.index];
  if (picked === q.word) {
    quiz.autoCorrect += 1;
    undoWrongForQuestion(q);
    showFeedback("ok", "答對了！", [], { simple: true });
    setTimeout(goNextQuestion, 900);
    return;
  }

  showFeedback(
    "warn",
    `你選了「${picked}」`,
    [
      {
        label: "再寫一次",
        primary: true,
        onClick: () => promptStrokeOrderRewrite(q),
      },
      {
        label: "下一題",
        primary: false,
        onClick: () => goNextQuestion(),
      },
    ],
    { sub: `正確答案是「${q.word}」（${q.zhuyin}）` }
  );
}

/** 答錯後按「下一題」→ 四選一，選對可得分 */
function showHomophoneRecovery(q, recognized, imageDataUrl) {
  const choices = buildHomophoneChoices(q.word, q.zhuyin, zhBank, 4);
  if (choices.length < 2 || CONFIG.HOMOPHONE_PICKER === false) {
    goNextQuestion();
    return;
  }

  pendingReview = { recognized, imageDataUrl };

  const note =
    recognized && recognized !== q.word
      ? `你寫的像「${recognized}」· `
      : "";
  showFeedback(
    "warn",
    "請選出正確的字",
    [],
    {
      homophonePicker: true,
      choices,
      zhuyin: q.zhuyin,
      sub: `${note}看注音點選 · 選對可以得分`,
    }
  );
}

/** 答錯：先記錯題本，按「下一題」才四選一 */
function showZhWrongAnswer(q, recognized, imageDataUrl) {
  const rec = recognized && recognized !== "—" ? `你寫的像「${recognized}」` : "辨識結果不像這個字";

  recordZhWrong(q, recognized);

  showFeedback(
    "warn",
    "答錯了",
    [
      {
        label: "再寫一次",
        primary: true,
        onClick: () => promptStrokeOrderRewrite(q),
      },
      {
        label: "下一題",
        primary: false,
        onClick: () => showHomophoneRecovery(q, recognized, imageDataUrl),
      },
      {
        label: "我寫對了（家長確認）",
        primary: false,
        onClick: () => showParentConfirmWrittenCorrect(q, recognized, imageDataUrl),
      },
    ],
    {
      sub: `${rec} · 正確：${q.word}（${q.zhuyin}）· 已記入錯題本`,
    }
  );
}

function showParentReviewOverlay(recognized, imageDataUrl = null) {
  const q = quiz.questions[quiz.index];
  pendingReview = { recognized, imageDataUrl };

  const rec = recognized ? `「${recognized}」` : "（無／辨識不出）";
  if (quiz.subject === "en") {
    $("#feedback-ocr-line").textContent =
      `孩子答案：${rec}　｜　標準：${q.english}`;
  } else {
    $("#feedback-ocr-line").textContent =
      `辨識結果：${rec}　｜　標準答案：${q.word}`;
  }

  const retryLabel = quiz.subject === "en" ? "再答一次" : "再寫一次";

  showFeedback(
    "warn",
    "電腦無法確認，請家長判定",
    [
      {
        label: retryLabel,
        primary: false,
        onClick: () => {
          pendingReview = null;
          if (quiz.subject === "en") {
            $("#en-answer-input").value = "";
            $("#en-answer-input").focus();
          } else {
            handwriting.clear();
          }
        },
      },
      {
        label: "先跳過（不算分）",
        primary: true,
        onClick: () => {
          pushWrongSkipped(q, recognized);
          pendingReview = null;
          goNextQuestion();
        },
      },
    ],
    {
      parentReview: true,
      sub: "孩子不能自行給分；請按算對或算錯。",
    }
  );
}

function pushWrongSkipped(q, recognized) {
  if (quiz.subject === "en") {
    quiz.wrong.push({
      chinese: q.chinese,
      expected: q.english,
      recognized: recognized || "—",
      pending: false,
      skipped: true,
    });
  } else {
    quiz.wrong.push({
      zhuyin: q.zhuyin,
      expected: q.word,
      recognized: recognized || "—",
      pending: false,
      skipped: true,
    });
  }
}

function resolveParentReview(isCorrect) {
  if (!quiz || !pendingReview) return;

  const q = quiz.questions[quiz.index];
  const { recognized, imageDataUrl } = pendingReview;

  if (isCorrect) {
    if (pendingReview.writtenCorrectClaim) {
      undoWrongForQuestion(q);
    }
    quiz.autoCorrect += 1;
    clearMistakeOnCorrect(q);
    closeFeedbackOverlay();
    const msg = pendingReview.writtenCorrectClaim
      ? "家長確認：寫對了！"
      : "家長確認：答對！";
    showFeedback("ok", msg, [], { simple: true });
    setTimeout(goNextQuestion, 800);
    return;
  }

  if (quiz.subject === "en") {
    if (!quiz.wrong.some((w) => w.expected === q.english)) {
      recordWrongAnswer(q, recognized || "—");
    }
    addPending({
      subject: "en",
      child: quiz.child,
      lesson: q.lesson,
      chinese: q.chinese,
      expected: q.english,
      recognized: recognized || "",
      imageDataUrl: imageDataUrl || "",
      at: new Date().toISOString(),
      questionIndex: quiz.index + 1,
    });
    const row = quiz.wrong.find((w) => w.expected === q.english);
    if (row) row.pending = true;
  } else {
    addPending({
      subject: "zh",
      child: quiz.child,
      lesson: q.lesson,
      zhuyin: q.zhuyin,
      expected: q.word,
      recognized: recognized || "(無法辨識)",
      imageDataUrl,
      at: new Date().toISOString(),
      questionIndex: quiz.index + 1,
    });
    quiz.wrong.push({
      zhuyin: q.zhuyin,
      expected: q.word,
      recognized: recognized || "—",
      pending: true,
    });
  }
  quiz.pending += 1;

  closeFeedbackOverlay();
  goNextQuestion();
}

function showEnWrongAnswer(q, recognized) {
  recordWrongAnswer(q, recognized);

  showFeedback(
    "warn",
    "答錯了",
    [
      {
        label: "再答一次",
        primary: true,
        onClick: () => {
          $("#en-answer-input").value = "";
          $("#en-answer-input").focus();
        },
      },
      {
        label: "下一題",
        primary: false,
        onClick: () => goNextQuestion(),
      },
      {
        label: "請家長幫忙",
        primary: false,
        onClick: () => showParentReviewOverlay(recognized, null),
      },
      {
        label: "其實拼對了（家長確認）",
        primary: false,
        onClick: () => showParentConfirmWrittenCorrect(q, recognized, null),
      },
    ],
    {
      sub: `你輸入：「${recognized}」· 正確：${q.english}（${q.chinese}）· 已記入錯題本`,
    }
  );
}

function submitEnAnswer() {
  if (!quiz || quiz.subject !== "en") return;

  const q = quiz.questions[quiz.index];
  const typed = $("#en-answer-input").value;

  if (!typed.trim()) {
    showFeedback("warn", isEnSentenceItem(q) ? "請先回答（打字或說話）" : "請先輸入英文", [
      { label: "好的", primary: true, onClick: () => {} },
    ]);
    return;
  }

  if (englishAnswersMatch(typed, q.english)) {
    quiz.autoCorrect += 1;
    clearMistakeOnCorrect(q);
    showFeedback("ok", "答對了！", [], { simple: true });
    setTimeout(goNextQuestion, 900);
    return;
  }

  showEnWrongAnswer(q, typed.trim());
}

/** @type {{ stop: () => Promise<{ text: string, error: string }>, abort: () => void } | null} */
let enSpeechSession = null;

const EN_SPEECH_ERROR_TEXT = {
  "not-allowed": "麥克風沒有允許。請到網址左邊的設定允許麥克風，或改打字",
  "service-not-allowed": "這個瀏覽器不能用語音，請用 Chrome 或 Safari 開，或改打字",
  "audio-capture": "找不到麥克風，或被其他 App 占用，請改打字",
  network: "語音辨識要連網路，網路不穩，請再試一次或改打字",
  "no-speech": "沒聽到聲音。點一下後馬上說，靠近手機大聲一點",
};

function applyEnSpeechResult({ text, error }) {
  resetEnSpeechButtonUi();
  const input = $("#en-answer-input");
  if (text && input) {
    // 講完只填入輸入欄，讓孩子確認／改字後再按送出
    input.value = text;
    input.focus();
    try {
      input.setSelectionRange(input.value.length, input.value.length);
    } catch (_) {}
    const hint = $("#en-quiz-hint");
    if (hint) hint.textContent = "聽到的字已填入，對了按送出，不對可以改字或再說一次";
    return;
  }
  const msg = EN_SPEECH_ERROR_TEXT[error] || "沒聽清楚。點一下後說完整句，說完停一下會自動填入";
  showFeedback("warn", msg, [{ label: "好的", primary: true, onClick: () => {} }]);
}

function resetEnSpeechButtonUi() {
  const btn = $("#btn-en-speech");
  if (!btn) return;
  btn.classList.remove("is-listening");
  btn.textContent = "🎤 點一下說話回答";
  btn.disabled = false;
}

async function endEnSpeechCapture() {
  const btn = $("#btn-en-speech");
  const session = enSpeechSession;
  enSpeechSession = null;
  if (!session) {
    resetEnSpeechButtonUi();
    return;
  }
  // 先恢復按鈕，避免 stop() 卡住時一直「聆聽中」
  if (btn) {
    btn.classList.remove("is-listening");
    btn.textContent = "辨識中…";
    btn.disabled = true;
  }
  let result = { text: "", error: "" };
  try {
    result = await session.stop();
  } catch (_) {
    try {
      session.abort();
    } catch (__) {}
  }
  applyEnSpeechResult(result);
}

function bindEnSpeechButton() {
  const btn = $("#btn-en-speech");
  if (!btn || btn.dataset.bound === "1") return;
  btn.dataset.bound = "1";

  // 手機改「點一下開始／再點結束」，避免按住說話 pointer 事件卡住
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    if (!quiz || quiz.subject !== "en") return;
    const q = quiz.questions[quiz.index];
    if (!isEnSentenceItem(q) || !isEnSpeechInputSupported()) return;

    if (enSpeechSession) {
      void endEnSpeechCapture();
      return;
    }

    // 題目語音還在播會跟麥克風搶聲音
    stopSpeaking();
    const input = $("#en-answer-input");
    if (input) input.value = "";
    const session = startEnSpeechInput({
      lang: "en-US",
      onPartial: (t) => {
        if (input) input.value = t;
      },
      onEnd: (result) => {
        // 停頓後瀏覽器自己結束；使用者按停止時由 endEnSpeechCapture 處理
        if (enSpeechSession !== session) return;
        enSpeechSession = null;
        applyEnSpeechResult(result);
      },
    });
    enSpeechSession = session;
    if (!enSpeechSession) {
      showFeedback("warn", "這個瀏覽器不支援語音作答，請改打字", [
        { label: "好的", primary: true, onClick: () => {} },
      ]);
      return;
    }
    btn.classList.add("is-listening");
    btn.textContent = "🎙 正在聽，說完停一下會自動填入";
  });
}

async function submitAnswer() {
  if (!quiz || !handwriting) return;

  const q = quiz.questions[quiz.index];
  const submitBtn = $("#btn-submit-answer");
  submitBtn.disabled = true;

  if (handwriting.isBlank()) {
    showFeedback("warn", "請先寫字再送出", [
      { label: "好的", primary: true, onClick: () => {} },
    ]);
    submitBtn.disabled = false;
    return;
  }

  const statusEl = $("#ocr-status");
  statusEl.hidden = false;
  statusEl.textContent = CONFIG.OCR_ENABLED
    ? "載入／辨識中…（首次載入引擎較久）"
    : "辨識中…";

  if (CONFIG.OCR_ENABLED) {
    await ensureOcrReady();
    statusEl.textContent = "辨識中…";
  }

  const canvas = $("#hand-canvas");
  const imageDataUrl = handwriting.toDataURL();
  const strokes = handwriting.getStrokes ? handwriting.getStrokes() : [];

  const result = await recognizeZhHandwriting({
    canvas,
    strokes,
    imageDataUrl,
    expected: q.word,
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
  });

  statusEl.hidden = true;
  submitBtn.disabled = false;

  if (result.matched) {
    quiz.autoCorrect += 1;
    clearMistakeOnCorrect(q);
    showFeedback("ok", "答對了！", [], { simple: true });
    setTimeout(goNextQuestion, 950);
    return;
  }

  const recognized = result.text || "";
  const verdict = classifyZhAnswer(q.word, q.zhuyin, zhBank, {
    recognized,
    strokeMatches: result.strokeMatches,
  });

  if (verdict.type === "correct") {
    quiz.autoCorrect += 1;
    clearMistakeOnCorrect(q);
    showFeedback("ok", "答對了！", [], { simple: true });
    setTimeout(goNextQuestion, 950);
    return;
  }

  showZhWrongAnswer(q, verdict.recognized || recognized, imageDataUrl);
}

function goNextQuestion() {
  quiz.index += 1;
  if (quiz.index >= quiz.questions.length) {
    showResult();
    return;
  }
  persistQuizDraft();
  if (quiz.subject === "en") renderEnQuestion();
  else renderQuestion();
}

function retryWrongRound() {
  if (!lastWrongRound?.questions?.length) return;
  const { subject, child, questions, mode } = lastWrongRound;
  clearQuizDraft();
  quiz = {
    subject,
    child,
    questions: [...questions],
    index: 0,
    autoCorrect: 0,
    pending: 0,
    wrong: [],
    startedAt: Date.now(),
    mode,
    fromMistakeBook: true,
  };

  if (subject === "en") {
    enMode = mode || enMode;
    setEnMode(enMode);
    showView("quizEn");
    renderEnQuestion();
  } else {
    if (CONFIG.OCR_ENABLED) ensurePaddleOcr().catch(() => {});
    showView("quizZh");
    const canvas = $("#hand-canvas");
    const wrap = canvas.parentElement;
    if (!handwriting) {
      handwriting = createHandwritingCanvas(canvas, wrap);
    } else {
      handwriting.resize();
    }
    renderQuestion();
  }
  persistQuizDraft();
}

function showResult() {
  clearQuizDraft();
  recordMistakesFromQuiz(quiz);

  const retryQs = questionsFromQuizWrong(quiz);
  lastWrongRound = retryQs.length
    ? {
        subject: quiz.subject,
        child: quiz.child,
        questions: retryQs,
        mode: quiz.mode || enMode,
      }
    : null;

  const retryBtn = $("#btn-retry-wrong");
  if (retryBtn) retryBtn.hidden = !lastWrongRound;

  showView("result");
  const total = quiz.questions.length;
  const scored = quiz.autoCorrect;
  const subj = quiz.subject === "en" ? "英語" : "國語";
  const bookTag = quiz.fromMistakeBook ? " · 錯題複習" : "";
  $("#result-title").textContent = `${getChildName(quiz.child)} 完成 · ${subj}${bookTag}`;
  $("#score-big").textContent = `${scored} / ${total}`;

  const pendingEl = $("#score-pending");
  if (quiz.pending > 0) {
    pendingEl.hidden = false;
    pendingEl.textContent = `另有 ${quiz.pending} 題待確認（長按首頁標題可處理）`;
  } else {
    pendingEl.hidden = true;
  }

  const saveStatus = $("#score-save-status");
  saveStatus.hidden = false;
  saveStatus.textContent = "正在記錄成績…";
  void logQuizResult(quiz, getActiveLessonFilter(quiz.subject)).then((r) => {
    saveStatus.textContent = r.message;
    renderHomeScoreHistory();
  });

  const list = $("#mistake-list");
  list.innerHTML = "";
  if (!quiz.wrong.length && scored === total) {
    const li = document.createElement("li");
    li.className = "ok-item";
    li.textContent = "全部自動答對，太棒了！";
    list.appendChild(li);
  } else {
    quiz.wrong.forEach((w) => {
      const li = document.createElement("li");
      if (w.chinese !== undefined) {
        li.textContent = w.pending
          ? `${w.chinese} → 孩子「${w.recognized}」（標準：${w.expected}）待確認`
          : `${w.chinese} → 標準：${w.expected}`;
      } else {
        li.textContent = w.pending
          ? `注音 ${w.zhuyin} → 辨識「${w.recognized}」（標準：${w.expected}）待確認`
          : `注音 ${w.zhuyin} → 標準答案：${w.expected}`;
      }
      list.appendChild(li);
    });
  }

  renderMistakeBookHome();
}

function openUserSettings() {
  showView("parent");
  fillParentNameInputs();
  renderPendingList();
  renderScoreHistory();
  renderParentMistakeList();
}

function renderHomeScoreHistory() {
  const listEl = $("#home-history-list");
  const emptyEl = $("#home-history-empty");
  const toggleBtn = $("#btn-home-history-toggle");
  if (!listEl) return;

  const all = loadLocalScores();
  const childId = getSelectedChild();
  const childName = getChildName(childId);
  const scores = homeHistoryShowAll
    ? all
    : scoresForChild(all, childId, childName);
  const shown = scores.slice(0, 8);

  listEl.innerHTML = "";
  if (emptyEl) emptyEl.hidden = shown.length > 0;

  if (!shown.length) {
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.textContent = homeHistoryShowAll
        ? "尚無紀錄，完成測驗後會顯示"
        : `${childName} 尚無紀錄`;
    }
  } else {
    shown.forEach((s) => {
      const { score, meta } = formatScoreSummary(s);
      const li = document.createElement("li");
      const scoreSpan = document.createElement("span");
      scoreSpan.className = "home-history-score";
      scoreSpan.textContent = score;
      if (s.subject === "英語") scoreSpan.style.color = "var(--en)";
      const metaSpan = document.createElement("span");
      metaSpan.className = "home-history-meta";
      const who =
        homeHistoryShowAll && s.child && s.child !== childName
          ? `${s.child} · `
          : "";
      metaSpan.textContent = who + meta;
      li.append(scoreSpan, metaSpan);
      listEl.appendChild(li);
    });
  }

  if (toggleBtn) {
    toggleBtn.textContent = homeHistoryShowAll ? "只看此人" : "看全部";
  }

  const cloudEl = $("#home-history-cloud");
  if (cloudEl) {
    const hasUrl = Boolean((CONFIG.SCORE_LOG_URL || "").trim());
    cloudEl.hidden = hasUrl;
    if (!hasUrl) {
      cloudEl.textContent =
        "目前成績只存在此手機。要寫入 Google 雲端試算表，請完成 Apps Script 設定（見 docs/成績寫入試算表.md）。";
    }
  }
}

function renderScoreHistory() {
  const listEl = $("#score-history-list");
  const hintEl = $("#score-history-hint");
  if (!listEl) return;

  const scores = loadLocalScores();
  listEl.innerHTML = "";

  if (!scores.length) {
    const li = document.createElement("li");
    li.textContent = "尚無紀錄（完成一次測驗後會出現）";
    listEl.appendChild(li);
  } else {
    scores.slice(0, 15).forEach((s) => {
      const li = document.createElement("li");
      li.textContent = formatScoreLine(s);
      listEl.appendChild(li);
    });
  }

  if (hintEl) {
    const hasUrl = Boolean((CONFIG.SCORE_LOG_URL || "").trim());
    hintEl.textContent = hasUrl
      ? "本機保留最近紀錄；完整歷史請看試算表「成績」工作表。"
      : "若要寫入 Google 試算表，請部署 Apps Script 並在 config.site.js 設定 SCORE_LOG_URL。";
  }
}

function renderPendingList() {
  const list = loadPending();
  $("#pending-count").textContent = String(list.length);
  const container = $("#pending-list");
  container.innerHTML = "";

  if (!list.length) {
    container.innerHTML = "<p class=\"parent-note\">目前沒有待確認題目。</p>";
    return;
  }

  list.forEach((p) => {
    const card = document.createElement("div");
    card.className = "pending-card";
    const isEn = p.subject === "en" || p.chinese;
    if (isEn) {
      card.innerHTML = `
      <div><strong>${getChildName(p.childId || p.child)}</strong> · 英語 · 第 ${p.questionIndex} 題</div>
      <div class="pending-meta">${p.chinese || ""} → 標準：${p.expected}</div>
      <div class="pending-meta">孩子答案：${p.recognized}</div>
    `;
    } else {
      card.innerHTML = `
      <div><strong>${getChildName(p.childId || p.child)}</strong> · 國語 · 第 ${p.questionIndex} 題 · ${p.lesson || ""}</div>
      <div class="pending-meta">注音：${p.zhuyin || ""}</div>
      <div class="pending-meta">辨識：${p.recognized} → 標準：${p.expected}</div>
    `;
      if (p.imageDataUrl) {
        const img = document.createElement("img");
        img.src = p.imageDataUrl;
        img.alt = "手寫內容";
        card.appendChild(img);
      }
    }

    const actions = document.createElement("div");
    actions.className = "pending-actions";

    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "btn btn-ok";
    okBtn.textContent = "算對";
    okBtn.addEventListener("click", () => {
      removePending(p.id);
      renderPendingList();
    });

    const noBtn = document.createElement("button");
    noBtn.type = "button";
    noBtn.className = "btn btn-no";
    noBtn.textContent = "算錯";
    noBtn.addEventListener("click", () => {
      const childId = p.childId || p.child;
      if (p.subject === "en" || p.chinese) {
        addMistake(
          childId,
          "en",
          {
            lesson: p.lesson,
            chinese: p.chinese,
            english: p.expected,
            hint: p.hint || "",
          },
          p.recognized
        );
      } else {
        addMistake(
          childId,
          "zh",
          {
            lesson: p.lesson,
            word: p.expected,
            zhuyin: p.zhuyin,
            sentence: p.sentence || "",
          },
          p.recognized
        );
      }
      removePending(p.id);
      renderPendingList();
      renderParentMistakeList();
      renderMistakeBookHome();
    });

    actions.append(okBtn, noBtn);
    card.appendChild(actions);
    container.appendChild(card);
  });
}

let homeTitlePressTimer = null;

function bindEvents() {
  const bindStart = (btn, fn) => {
    if (!btn) return;
    const go = (e) => {
      e.preventDefault();
      fn();
    };
    btn.addEventListener("click", go);
  };

  bindStart($("#btn-start-zh"), () => openZhHub());
  bindStart($("#btn-start-en"), () => {
    primeSpeech();
    enMode =
      document.querySelector(".en-mode-picker .chip-active")?.dataset.enMode ||
      "meaning";
    openEnHub();
  });

  $("#btn-setup-zh-back")?.addEventListener("click", () => openZhHub());
  $("#btn-setup-en-back")?.addEventListener("click", () => openEnHub());
  $("#btn-setup-zh-start")?.addEventListener("click", () => {
    const kind = getZhSetupKind();
    if (kind === "listen") void startZhQuiz({ mode: "listen" });
    else if (kind === "pick") startZhChoice("pick");
    else if (kind === "phrase") void startZhChoice("phrase");
    else startZhQuiz();
  });
  $("#btn-setup-zh-race")?.addEventListener("click", (e) => {
    e.preventDefault();
    openZhRaceDuoMode();
  });
  $("#btn-setup-en-start")?.addEventListener("click", () => {
    primeSpeech();
    enMode =
      document.querySelector(".en-mode-picker .chip-active")?.dataset.enMode ||
      "meaning";
    startEnQuiz();
  });
  $("#btn-setup-en-race")?.addEventListener("click", (e) => {
    e.preventDefault();
    primeSpeech();
    enMode =
      document.querySelector(".en-mode-picker .chip-active")?.dataset.enMode ||
      "meaning";
    openEnRaceDuoMode();
  });

  $("#btn-review-zh-mistakes")?.addEventListener("click", () => {
    startZhQuiz({ mistakeReview: true });
  });
  $("#btn-review-en-mistakes")?.addEventListener("click", () => {
    primeSpeech();
    startEnQuiz({ mistakeReview: true });
  });
  $("#btn-retry-wrong")?.addEventListener("click", retryWrongRound);
  $("#btn-clear-zh-mistakes")?.addEventListener("click", () => {
    if (confirm("確定清空目前小孩的國語錯題本？")) {
      clearMistakes(getSelectedChild(), "zh");
      renderParentMistakeList();
      renderMistakeBookHome();
    }
  });
  $("#btn-clear-en-mistakes")?.addEventListener("click", () => {
    if (confirm("確定清空目前小孩的英語錯題本？")) {
      clearMistakes(getSelectedChild(), "en");
      renderParentMistakeList();
      renderMistakeBookHome();
    }
  });

  document.querySelectorAll(".en-mode-picker .chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      unlockSpeechFromGesture();
      setEnMode(btn.dataset.enMode);
    });
  });

  $("#btn-quiz-back").addEventListener("click", leaveQuizToHome);
  $("#btn-quiz-back-en").addEventListener("click", leaveQuizToHome);

  $("#btn-resume-quiz")?.addEventListener("click", resumeQuiz);
  $("#btn-discard-draft")?.addEventListener("click", () => {
    if (confirm("確定放棄暫存的測驗進度嗎？")) {
      clearQuizDraft();
      renderResumeBanner();
    }
  });
  $("#btn-clear-canvas").addEventListener("click", () => handwriting?.clear());
  $("#btn-stroke-order-replay")?.addEventListener("click", () => {
    if (!quiz || quiz.subject !== "zh") return;
    const q = quiz.questions[quiz.index];
    if (q?.word) void showStrokeOrderForWord(q.word);
  });
  $("#btn-submit-answer").addEventListener("click", submitAnswer);
  $("#btn-clear-en").addEventListener("click", () => {
    $("#en-answer-input").value = "";
    $("#en-answer-input").focus();
  });
  $("#btn-submit-en").addEventListener("click", submitEnAnswer);
  $("#btn-speak-en").addEventListener("click", (e) => {
    e.preventDefault();
    unlockSpeechFromGesture();
    void playEnglishAudio();
  });
  bindEnSpeechButton();
  $("#btn-en-zh-hint")?.addEventListener("click", () => {
    if (!quiz || quiz.subject !== "en") return;
    const q = quiz.questions[quiz.index];
    if (!isEnSentenceItem(q)) return;
    enZhHintRevealed = !enZhHintRevealed;
    syncEnZhHintButton(q);
  });
  document.querySelectorAll("#en-type-chips .chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.dataset.enType || "全部";
      enTypeFilter = t === "單字" || t === "句子" ? t : "全部";
      document.querySelectorAll("#en-type-chips .chip").forEach((c) => {
        c.classList.toggle("chip-active", c.dataset.enType === enTypeFilter);
      });
    });
  });
  $("#btn-speak-zh")?.addEventListener("click", (e) => {
    e.preventDefault();
    unlockSpeechFromGesture();
    void playZhAudio();
  });
  bindLookupClicks($("#sentence-context"), (btn) => {
    const wrap = btn.closest("[data-lookup-text]");
    return wrap?.dataset.lookupText || "";
  });
  $("#en-answer-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitEnAnswer();
  });

  $("#btn-retry").addEventListener("click", () => {
    if (quiz?.subject === "en") startEnQuiz();
    else void startZhQuiz({ mode: quiz?.mode === "listen" ? "listen" : "write" });
  });
  $("#btn-home").addEventListener("click", () => showView("home"));

  $("#btn-home-history-toggle")?.addEventListener("click", () => {
    homeHistoryShowAll = !homeHistoryShowAll;
    renderHomeScoreHistory();
  });
  $("#btn-parent-back").addEventListener("click", () => showView("home"));
  $("#btn-reload-sheet").addEventListener("click", async () => {
    await refreshBank();
    renderPendingList();
  });

  $("#btn-save-names").addEventListener("click", saveParentNames);

  $("#feedback-mark-correct").addEventListener("click", () => resolveParentReview(true));
  $("#feedback-mark-wrong").addEventListener("click", () => resolveParentReview(false));

  const title = $("#home-title");
  title?.addEventListener("touchstart", (e) => {
    homeTitlePressTimer = setTimeout(() => {
      e.preventDefault();
      openUserSettings();
    }, 800);
  });
  title?.addEventListener("touchend", () => clearTimeout(homeTitlePressTimer));
  title?.addEventListener("touchmove", () => clearTimeout(homeTitlePressTimer));
  title?.addEventListener("mousedown", () => {
    homeTitlePressTimer = setTimeout(openUserSettings, 800);
  });
  title?.addEventListener("mouseup", () => clearTimeout(homeTitlePressTimer));
  title?.addEventListener("mouseleave", () => clearTimeout(homeTitlePressTimer));
}

async function init() {
  if (!$("#view-home") || !$("#btn-start-zh")) {
    showBootError("頁面載入不完整，請重新整理或清除快取後再試。");
    return;
  }

  const verEl = $("#app-version");
  if (verEl && CONFIG.APP_VERSION) {
    verEl.textContent = `v${CONFIG.APP_VERSION}`;
  }

  bindEvents();
  void logSiteVisit();
  window.__kidQuizReady = true;
  setupQuizAutoSave();
  initChildPicker();
  initParentNameList();
  initQuizCountPicker();
  initFlipZh({
    showView,
    getZhBank: () => zhBank,
    getLessonFilter: () => zhLessonFilter,
    getChildNames,
    showWarn: (title, sub) => {
      showFeedback("warn", title, [{ label: "好的", primary: true, onClick: () => {} }], {
        sub: sub || "",
      });
    },
  });
  initFlipIdiom({
    showView,
    getChildNames,
    showWarn: (title, sub) => {
      showFeedback("warn", title, [{ label: "好的", primary: true, onClick: () => {} }], {
        sub: sub || "",
      });
    },
  });
  initIdiomQuiz({ showView });
  initWriting({ showView });
  initEnWriting({ showView });
  initLifeObserve({ showView });
  initZhPractice({
    showView,
    getZhBank: () => zhBank,
    getLessonFilter: () => zhLessonFilter,
    getQuizCountSetting,
    openLessonSetup: (kind) => openZhSetup(kind),
    startWrite: () => startZhQuiz(),
    startListen: () => void startZhQuiz({ mode: "listen" }),
    startMistake: () => startZhQuiz({ mistakeReview: true }),
    showOk: (title, sub, onClose) => {
      showFeedback(
        "ok",
        title,
        [{ label: "好耶", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
  });
  initFlipMath({
    showView,
    getChildNames,
    showWarn: (title, sub, onClose) => {
      showFeedback(
        "warn",
        title,
        [{ label: "好的", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
    showOk: (title, sub, onClose) => {
      showFeedback(
        "ok",
        title,
        [{ label: "好耶", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
  });
  initGomoku({
    showView,
    getChildNames,
  });
  initXiangqi({
    showView,
    getChildNames,
  });
  initChess({
    showView,
    getChildNames,
  });
  initGo({
    showView,
    getChildNames,
  });
  initAnqi({
    showView,
    getChildNames,
  });
  initOnlineDuo({
    showView,
    getSelectedChild,
    getZhBank: () => zhBank,
    getLessonFilter: () => zhLessonFilter,
    showWarn: (title, sub) => {
      showFeedback(
        "warn",
        title,
        [{ label: "好的", primary: true }],
        { sub: sub || "" }
      );
    },
  });
  initSkyOnline();
  initRaceDuo({
    getZhBank: () => zhBank,
    getEnBank: () => enBank,
    getLessonFilter: () => zhLessonFilter,
    getEnLessonFilter: () => enLessonFilter,
    getEnMode: () => enMode,
    getQuizCountSetting,
  });
  initFlipMul({
    showView,
    getChildNames: () => {
      const names = getChildNames();
      return { A: names.A, B: names.B };
    },
    showWarn: (title, sub) => {
      showFeedback("warn", title, [{ label: "好的", primary: true }], { sub: sub || "" });
    },
  });
  initTimesTable({
    showView,
    getSelectedChild,
    showWarn: (title, sub, onClose) => {
      showFeedback(
        "warn",
        title,
        [{ label: "好的", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
    showOk: (title, sub, onClose) => {
      showFeedback(
        "ok",
        title,
        [{ label: "好耶", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
  });
  initSudoku({
    showView,
    showWarn: (title, sub, onClose) => {
      showFeedback(
        "warn",
        title,
        [{ label: "好的", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
    showOk: (title, sub, onClose) => {
      showFeedback(
        "ok",
        title,
        [{ label: "好耶", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
  });
  initClaw({
    showView,
    showWarn: (title, sub) => {
      showFeedback("warn", title, [{ label: "好的", primary: true, onClick: () => {} }], {
        sub: sub || "",
      });
    },
  });
  initGifted({
    showView,
    showWarn: (title, sub, onClose) => {
      showFeedback(
        "warn",
        title,
        [{ label: "好的", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
    confirm: (title, sub, onYes) => {
      showFeedback(
        "warn",
        title,
        [
          { label: "先不要", onClick: () => {} },
          { label: "重來", primary: true, onClick: () => onYes?.() },
        ],
        { sub: sub || "" }
      );
    },
  });
  initEnDaily({
    showView,
    openEnSetup,
    showWarn: (title, sub, onClose) => {
      showFeedback(
        "warn",
        title,
        [{ label: "好的", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
    showOk: (title, sub, onClose, actions) => {
      showFeedback(
        "ok",
        title,
        actions?.length
          ? actions
          : [{ label: "好耶", primary: true, onClick: () => onClose?.() }],
        { sub: sub || "" }
      );
    },
  });
  initFlipEn({
    showView,
    getEnBank: () => enBank,
    getChildNames,
    showWarn: (title, sub) => {
      showFeedback("warn", title, [{ label: "好的", primary: true, onClick: () => {} }], {
        sub: sub || "",
      });
    },
  });
  initNumMemory({ showView });
  initVision({ showView });
  initMathPractice({
    showView,
    openMulHome,
    openNumMemory,
  });
  $("#btn-start-math")?.addEventListener("click", (e) => {
    e.preventDefault();
    openMathHub();
  });
  $("#btn-start-sudoku")?.addEventListener("click", (e) => {
    e.preventDefault();
    openSudokuHome();
  });
  $("#btn-start-vision")?.addEventListener("click", (e) => {
    e.preventDefault();
    openVision();
  });
  $("#btn-start-sky-shooter")?.addEventListener("click", (e) => {
    e.preventDefault();
    openSkyDuoMenu();
  });
  $("#btn-mul-race-duo")?.addEventListener("click", (e) => {
    e.preventDefault();
    openMulRaceDuoMode();
  });
  await refreshBank();
  renderHomeScoreHistory();
  renderResumeBanner();
  renderMistakeBookHome();
}

window.startZhQuiz = startZhQuiz;
window.startEnQuiz = startEnQuiz;

init().catch((e) => {
  console.error(e);
  showBootError(`程式錯誤：${e.message}。請關閉分頁重開；若仍無效請清除瀏覽器快取。`);
});

async function ensureOcrReady() {
  if (!CONFIG.OCR_ENABLED) return false;
  try {
    await ensurePaddleOcr();
    return true;
  } catch (e) {
    console.warn(e);
    return false;
  }
}
