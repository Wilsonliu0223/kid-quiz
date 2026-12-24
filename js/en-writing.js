/**
 * 英語寫作：L1／L2／L3 定式與短文。
 */
import { speakEnglish } from "./english.js?v=en-speak-v44";
import { openEnWordGloss } from "./en-daily.js?v=en-daily-v103";
import {
  ESSAYS,
  LEVELS,
  ROLE_GROUP,
  essaysForLevel,
  josekiById,
  josekiForLevel,
  levelById,
} from "./en-writing-bank.js?v=en-writing-bank-v8";

const KEY_TAB = "kid-quiz-en-writing-tab";
const KEY_LEVEL = "kid-quiz-en-writing-level";

/** @type {{ showView: (name: string) => void } | null} */
let deps = null;
let tab = "joseki";
let levelId = "elem";
let currentKind = "";
let currentId = "";

const $ = (sel) => document.querySelector(sel);

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadTab() {
  const t = localStorage.getItem(KEY_TAB);
  return t === "essay" ? "essay" : "joseki";
}

function setTab(t) {
  tab = t === "essay" ? "essay" : "joseki";
  localStorage.setItem(KEY_TAB, tab);
}

function loadLevel() {
  const id = localStorage.getItem(KEY_LEVEL);
  return LEVELS.some((x) => x.id === id) ? id : "elem";
}

function setLevel(id) {
  levelId = LEVELS.some((x) => x.id === id) ? id : "elem";
  localStorage.setItem(KEY_LEVEL, levelId);
}

function syncTabs() {
  document.querySelectorAll("[data-en-writing-tab]").forEach((btn) => {
    btn.classList.toggle("chip-active", btn.dataset.enWritingTab === tab);
  });
}

function syncLevels() {
  document.querySelectorAll("[data-en-writing-level]").forEach((btn) => {
    btn.classList.toggle("chip-active", btn.dataset.enWritingLevel === levelId);
  });
}

function renderSources(lv) {
  const box = $("#en-writing-sources");
  if (!box) return;
  box.innerHTML =
    `<p class="en-writing-source-lead">寫作 ${escapeHtml(lv.lane)}＝${escapeHtml(lv.gept)}（CEFR ${escapeHtml(lv.cefr)}）。這和每日時事閱讀的 L1／L2／L3 不是同一把尺。</p>` +
    `<ul class="writing-teach-list">` +
    lv.sources
      .map(
        (s) =>
          `<li><a class="en-writing-source-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a>：${escapeHtml(s.quote)}</li>`,
      )
      .join("") +
    `</ul>`;
}

function renderList() {
  const box = $("#en-writing-list");
  const hint = $("#en-writing-hub-hint");
  const lv = levelById(levelId);
  if (!box) return;
  if (hint) {
    hint.textContent =
      `${lv.lane} · ${lv.gept}（CEFR ${lv.cefr}）。${lv.canDo} 寫作量：${lv.wordHint}。` +
      (tab === "joseki"
        ? " 先看最上面的「段落／篇章骨架」，那是一段怎麼站、一篇怎麼走。起手式和連接詞是填進格子的零件。"
        : " 每篇短文上方有篇章地圖；每一段標明它在骨架的哪一格。英文可點查。");
  }
  renderSources(lv);
  box.innerHTML = "";
  if (tab === "joseki") {
    let lastGroup = "";
    josekiForLevel(levelId).forEach((j) => {
      const group = ROLE_GROUP[j.role] || j.role;
      if (group !== lastGroup) {
        lastGroup = group;
        const head = document.createElement("p");
        head.className = "en-writing-group";
        head.textContent = group;
        box.appendChild(head);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "writing-list-item";
      btn.innerHTML =
        `<span class="writing-list-title">${escapeHtml(String(j.n).padStart(2, "0"))}　${escapeHtml(j.name)}</span>` +
        `<span class="writing-list-meta">${escapeHtml(j.frame.split("\n")[0])}</span>`;
      btn.addEventListener("click", () => openJoseki(j.id));
      box.appendChild(btn);
    });
    return;
  }
  essaysForLevel(levelId).forEach((e) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "writing-list-item";
    btn.innerHTML =
      `<span class="writing-list-title">${escapeHtml(e.title)}</span>` +
      `<span class="writing-list-meta">${escapeHtml(e.zhTitle)} · ${escapeHtml(e.kind)} · ${e.words} 詞` +
      (e.map ? ` · ${escapeHtml(e.map)}` : `（${escapeHtml(lv.wordHint)}）`) +
      `</span>`;
    btn.addEventListener("click", () => openEssay(e.id));
    box.appendChild(btn);
  });
}

function usedLabel(used) {
  return used
    .map((id) => {
      const j = josekiById(id);
      return j ? j.name : id;
    })
    .join(" · ");
}

function setGrammar(text) {
  const wrap = $("#en-writing-grammar-wrap");
  const el = $("#en-writing-grammar");
  if (!wrap || !el) return;
  if (!text) {
    wrap.hidden = true;
    el.textContent = "";
    return;
  }
  wrap.hidden = false;
  el.textContent = text;
}

function keySet(vocab) {
  return new Set((vocab || []).map((v) => String(v.word || "").toLowerCase()));
}

function renderClickable(text, vocab) {
  const keys = keySet(vocab);
  return String(text || "")
    .replace(/\n/g, " ")
    .replace(/([A-Za-z][A-Za-z'-]*)/g, (word) => {
      const cls = keys.has(word.toLowerCase()) ? "en-word en-word-key" : "en-word";
      return `<button type="button" class="${cls}" data-en-word="${escapeHtml(word)}">${escapeHtml(word)}</button>`;
    });
}

function renderParas(text, vocab) {
  return String(text || "")
    .split(/\n\n+/)
    .filter(Boolean)
    .map((p) => `<p class="writing-essay-p en-writing-essay-p">${renderClickable(p, vocab)}</p>`)
    .join("");
}

function renderMap(map) {
  if (!map) return "";
  return `<p class="en-writing-map"><strong>篇章地圖</strong> ${escapeHtml(map)}</p>`;
}

/** 由長到短，避免 and 搶走 because / in conclusion。 */
const SENT_MARKERS = [
  "for these reasons",
  "on the other hand",
  "in conclusion",
  "in addition",
  "as a result",
  "even though",
  "that is why",
  "for example",
  "in my view",
  "some people",
  "one advantage",
  "a disadvantage",
  "another reason",
  "one reason",
  "let me tell you",
  "i will never forget",
  "there are",
  "there is",
  "not only",
  "so that",
  "even if",
  "after that",
  "after",
  "nowadays",
  "although",
  "however",
  "despite",
  "therefore",
  "because",
  "whereas",
  "finally",
  "i think",
  "i hope",
  "i like",
  "i can't",
  "i can",
  "which",
  "whose",
  "who",
  "when",
  "first",
  "then",
  "but",
  "and",
  "if",
  "so",
];

function splitEssaySentences(text) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s) return [];
  return (s.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [s]).map((p) => p.trim()).filter(Boolean);
}

function markersIn(text) {
  const low = ` ${String(text || "").toLowerCase().replace(/[^a-z']+/g, " ")} `;
  return SENT_MARKERS.filter((m) => low.includes(` ${m} `));
}

function frameLiterals(j) {
  return String(j.frame || "")
    .split(/[\n/]/)
    .map((bit) =>
      bit
        .replace(/_+/g, " ")
        .replace(/[^a-z' ]+/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase()
    )
    .filter((phrase) => {
      const words = phrase.split(" ").filter((w) => w.length > 2);
      return words.length >= 2 && phrase.length >= 8;
    });
}

function scorePatterns(sentence, patterns) {
  const sentMarkers = markersIn(sentence);
  const low = ` ${String(sentence || "").toLowerCase().replace(/[^a-z']+/g, " ")} `;
  /** @type {{ name: string, grammar: string, score: number }[]} */
  const hits = [];
  for (const j of patterns) {
    const frameBag = markersIn(`${j.name}\n${j.frame}`);
    const phrases = frameLiterals(j);
    let score = 0;
    for (const m of sentMarkers) {
      if (!frameBag.includes(m)) continue;
      const blocking = phrases.some(
        (p) => p.startsWith(m) && p.length > m.length + 2 && !low.includes(` ${p} `)
      );
      if (blocking) continue;
      score = Math.max(score, m.length + 40);
    }
    for (const phrase of phrases) {
      if (low.includes(` ${phrase} `)) score = Math.max(score, phrase.length + 30);
    }
    if (score > 0) hits.push({ name: j.name, grammar: j.grammar || "", score });
  }
  hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return hits;
}

function labelSentence(sentence, patterns) {
  const specific = scorePatterns(sentence, patterns.filter((j) => j.role !== "骨"));
  const hits = specific.length ? specific : scorePatterns(sentence, patterns.filter((j) => j.role === "骨"));
  const top = hits[0];
  if (!top) return { role: "補上一句的畫面或細節", grammar: "" };
  const second = hits.find((h) => h.name !== top.name && h.score >= top.score - 8 && h.score >= 12);
  const role = second ? `${top.name} ＋ ${second.name}` : top.name;
  return { role, grammar: top.grammar };
}

function essayPatterns(e) {
  return (e.used || []).map((id) => josekiById(id)).filter(Boolean);
}

function renderSentenceParse(paragraph, patterns) {
  const items = splitEssaySentences(paragraph).map((sentence) => {
    const { role } = labelSentence(sentence, patterns);
    return (
      `<li><span class="en-writing-sent">${escapeHtml(sentence)}</span>` +
      `<span class="en-writing-sent-role">${escapeHtml(role)}</span></li>`
    );
  });
  if (!items.length) return "";
  return `<ol class="en-writing-sents">${items.join("")}</ol>`;
}

function renderPatternGrammar(patterns, paragraphs) {
  const seen = new Set();
  const blocks = [];
  for (const p of paragraphs) {
    for (const sentence of splitEssaySentences(p)) {
      const { role, grammar } = labelSentence(sentence, patterns);
      const name = role.split(" ＋ ")[0];
      if (!grammar || seen.has(name)) continue;
      seen.add(name);
      blocks.push(
        `<p class="en-writing-grammar-item"><strong>${escapeHtml(name)}</strong> ${escapeHtml(grammar)}</p>`
      );
    }
  }
  return blocks.join("");
}

function renderEssayBody(e) {
  const paras = String(e.body || "").split(/\n\n+/).filter(Boolean);
  const notes = e.notes || [];
  const slots = e.slots || [];
  const patterns = essayPatterns(e);
  return (
    renderMap(e.map) +
    paras
      .map((p, i) => {
        const slot = slots[i]
          ? `<p class="en-writing-slot">${escapeHtml(slots[i])}</p>`
          : "";
        const note = notes[i]
          ? `<p class="en-writing-para-note">${escapeHtml(notes[i])}</p>`
          : "";
        return (
          `<div class="en-writing-para">${slot}` +
          `<p class="writing-essay-p en-writing-essay-p">${renderClickable(p, e.vocab)}</p>` +
          renderSentenceParse(p, patterns) +
          `${note}</div>`
        );
      })
      .join("")
  );
}

function renderVocab(vocab) {
  const wrap = $("#en-writing-vocab-wrap");
  const box = $("#en-writing-vocab");
  if (!wrap || !box) return;
  if (!vocab?.length) {
    wrap.hidden = true;
    box.innerHTML = "";
    return;
  }
  wrap.hidden = false;
  box.innerHTML = vocab
    .map((v) => {
      const w = escapeHtml(v.word);
      return `<button type="button" class="en-word en-word-key en-writing-vocab-chip" data-en-word="${w}">${w}<span class="en-writing-vocab-zh">${escapeHtml(v.zh || "")}</span></button>`;
    })
    .join("");
}

function setTapHint(show) {
  const el = $("#en-writing-tap-hint");
  if (el) el.hidden = !show;
}

function setBasis(text, url) {
  const el = $("#en-writing-read-basis");
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.innerHTML = "";
    return;
  }
  el.hidden = false;
  const link = url
    ? ` <a class="en-writing-source-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">出處</a>`
    : "";
  el.innerHTML = `<strong>依據</strong> ${escapeHtml(text)}${link}`;
}

function resetTry(placeholder, showLabel) {
  const input = $("#en-writing-try-input");
  if (input) {
    input.value = "";
    input.placeholder = placeholder;
  }
  const model = $("#en-writing-try-model");
  if (model) {
    model.hidden = true;
    model.innerHTML = "";
  }
  const show = $("#btn-en-writing-try-show");
  if (show) show.textContent = showLabel;
  const check = $("#en-writing-try-check");
  if (check) {
    check.hidden = true;
    check.innerHTML = "";
  }
}

function countEnglishWords(text) {
  return (String(text || "").match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []).length;
}

function sentenceGoal(hint) {
  const s = String(hint || "");
  const range = s.match(/(\d+)\s*到\s*(\d+)\s*句/);
  if (range) return { min: Number(range[1]), max: Number(range[2]), label: `${range[1]} 到 ${range[2]} 句` };
  if (/四格各寫一句/.test(s)) return { min: 4, max: 0, label: "4 句" };
  if (/三步/.test(s)) return { min: 3, max: 0, label: "3 句" };
  const words = { 一: 1, 兩: 2, 二: 2, 三: 3, 四: 4, 五: 5 };
  const mentions = [...s.matchAll(/([一兩二三四五]|\d+)\s*句/g)];
  if (mentions.length) {
    const n = mentions.reduce((sum, m) => sum + (words[m[1]] || Number(m[1]) || 0), 0);
    if (n) return { min: n, max: 0, label: `${n} 句` };
  }
  return null;
}

function patternSeen(text, pattern) {
  if (!pattern) return false;
  const low = ` ${String(text || "").toLowerCase().replace(/[^a-z' ]+/g, " ")} `;
  const nameMarks = markersIn(pattern.name);
  if (nameMarks.length) return nameMarks.every((m) => low.includes(` ${m} `));
  if (scorePatterns(text, [pattern]).length) return true;
  const phrases = frameLiterals(pattern);
  if (phrases.length) return phrases.some((p) => low.includes(` ${p} `));
  return null;
}

function checkLine(ok, text) {
  return `<li class="${ok ? "is-ok" : "is-no"}">${escapeHtml(text)}</li>`;
}

function runTryCheck() {
  const input = $("#en-writing-try-input");
  const check = $("#en-writing-try-check");
  if (!input || !check) return;
  const text = String(input.value || "").trim();
  if (!text) {
    check.hidden = false;
    check.innerHTML = checkLine(false, "還沒寫。先寫一段再按檢查。");
    return;
  }
  const sentences = splitEssaySentences(text);
  const words = countEnglishWords(text);
  const lines = [];
  if (currentKind === "joseki") {
    const j = josekiById(currentId);
    if (!j) return;
    const goal = sentenceGoal(j.tryHint);
    if (goal) {
      const ok = sentences.length >= goal.min && (!goal.max || sentences.length <= goal.max);
      lines.push(
        checkLine(ok, `句數：寫了 ${sentences.length} 句，這張要 ${goal.label}。`)
      );
    } else {
      lines.push(checkLine(sentences.length >= 1, `句數：寫了 ${sentences.length} 句。`));
    }
    if (j.role === "骨") {
      const lv = levelById(j.level);
      const [lo] = lv.words || [0];
      if (lo) {
        lines.push(checkLine(words >= Math.max(20, lo - 10), `字數：寫了 ${words} 詞，這一級目標 ${lv.wordHint}。`));
      }
    } else {
      const used = patternSeen(text, j);
      if (used == null) {
        lines.push(checkLine(sentences.length >= 1, "句型：這張先看句子有沒有寫完整。"));
      } else {
        lines.push(checkLine(used, used ? `句型：有用到「${j.name}」。` : `句型：還沒看到「${j.name}」。`));
      }
    }
  } else {
    const e = ESSAYS.find((x) => x.id === currentId);
    if (!e) return;
    const lv = levelById(e.level);
    const [lo, hi] = lv.words || [0, 0];
    lines.push(checkLine(words >= lo, `字數：寫了 ${words} 詞，這一級目標 ${lo}～${hi} 詞。`));
    if (e.level === "mid") {
      lines.push(checkLine(sentences.length >= 8 && sentences.length <= 12, `句數：寫了 ${sentences.length} 句，中級目標 8 到 12 句。`));
    } else {
      lines.push(checkLine(sentences.length >= 3, `句數：寫了 ${sentences.length} 句。`));
    }
    const patterns = essayPatterns(e).filter((j) => j.role !== "骨");
    const hit = patterns.filter((j) => patternSeen(text, j) === true).map((j) => j.name);
    const missing = patterns.filter((j) => patternSeen(text, j) === false).map((j) => j.name);
    if (!patterns.length) {
      lines.push(checkLine(true, "句型：這篇沒有另外指定的定式。"));
    } else if (hit.length) {
      lines.push(
        checkLine(
          true,
          missing.length
            ? `句型：有用到 ${hit.join("、")}。這一段還沒看到 ${missing.join("、")}。`
            : "句型：這篇用到的定式都有出現。"
        )
      );
    } else {
      lines.push(checkLine(false, `句型：還沒看到 ${missing.join("、") || "這篇的定式"}。`));
    }
  }
  check.hidden = false;
  check.innerHTML = lines.join("");
}

function openJoseki(id) {
  const j = josekiById(id);
  if (!j) return;
  currentKind = "joseki";
  currentId = j.id;
  const lv = levelById(j.level);
  $("#en-writing-read-title").textContent = `${lv.label} ${String(j.n).padStart(2, "0")}　${j.name}`;
  $("#en-writing-read-meta").textContent =
    `${lv.gept} · CEFR ${lv.cefr} · ${ROLE_GROUP[j.role] || j.role}`;
  const used = $("#en-writing-read-used");
  if (used) {
    used.hidden = true;
    used.textContent = "";
  }
  setBasis(j.basis, j.basisUrl);
  setGrammar(j.grammar || "");
  setTapHint(true);
  renderVocab(null);
  $("#en-writing-read-body").innerHTML =
    (j.role === "骨" ? `<p class="en-writing-map"><strong>這張是骨架</strong> 先記住格子，再把起手式、連接詞填進去。</p>` : "") +
    `<p class="en-writing-frame">${escapeHtml(j.frame).replace(/\n/g, "<br>")}</p>` +
    renderParas(j.samples.join("\n\n"));
  $("#en-writing-read-steps").innerHTML =
    `<li>${escapeHtml(j.why)}</li>` + `<li>小心：${escapeHtml(j.trap)}</li>`;
  $("#en-writing-read-tips").innerHTML = `<li>${escapeHtml(j.tryHint)}</li>`;
  resetTry(j.tryHint, "看例句");
  deps.showView("enWritingRead");
}

function openEssay(id) {
  const e = ESSAYS.find((x) => x.id === id);
  if (!e) return;
  currentKind = "essay";
  currentId = e.id;
  const lv = levelById(e.level);
  $("#en-writing-read-title").textContent = e.title;
  $("#en-writing-read-meta").textContent =
    `${e.zhTitle} · ${lv.label} · ${e.kind} · ${e.words} 詞（目標 ${lv.wordHint}）`;
  const used = $("#en-writing-read-used");
  if (used) {
    used.hidden = false;
    used.textContent = usedLabel(e.used);
  }
  setBasis(lv.task, lv.sources[0]?.url);
  const paras = String(e.body || "").split(/\n\n+/).filter(Boolean);
  const grammarHtml = renderPatternGrammar(essayPatterns(e), paras);
  const gWrap = $("#en-writing-grammar-wrap");
  const gEl = $("#en-writing-grammar");
  if (gWrap && gEl) {
    gWrap.hidden = !grammarHtml;
    gEl.innerHTML = grammarHtml;
  }
  setTapHint(true);
  renderVocab(e.vocab);
  $("#en-writing-read-body").innerHTML = renderEssayBody(e);
  $("#en-writing-read-steps").innerHTML = e.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("");
  $("#en-writing-read-tips").innerHTML = e.tips.map((s) => `<li>${escapeHtml(s)}</li>`).join("");
  resetTry("照這一級的定式，換主題寫一段…", "看這篇英文");
  deps.showView("enWritingRead");
}

function speakCurrent() {
  let text = "";
  if (currentKind === "joseki") {
    const j = josekiById(currentId);
    if (j) text = j.samples.join(" ");
  } else {
    const e = ESSAYS.find((x) => x.id === currentId);
    if (e) text = e.body.replace(/\n+/g, " ");
  }
  if (!text) return;
  void speakEnglish(text, { fast: true, speed: 0.95 });
}

function toggleModel() {
  const model = $("#en-writing-try-model");
  const show = $("#btn-en-writing-try-show");
  if (!model) return;
  if (!model.hidden) {
    model.hidden = true;
    if (show) show.textContent = currentKind === "joseki" ? "看例句" : "看這篇英文";
    return;
  }
  if (currentKind === "joseki") {
    const j = josekiById(currentId);
    model.innerHTML = j ? renderParas(j.samples.join("\n\n")) : "";
  } else {
    const e = ESSAYS.find((x) => x.id === currentId);
    model.innerHTML = e ? renderParas(e.body, e.vocab) : "";
  }
  model.hidden = false;
  if (show) show.textContent = "收起";
}

export function openEnWritingHub() {
  tab = loadTab();
  levelId = loadLevel();
  syncTabs();
  syncLevels();
  renderList();
  deps.showView("enWritingHub");
}

function bindEvents() {
  $("#btn-en-hub-writing")?.addEventListener("click", () => openEnWritingHub());
  $("#btn-en-writing-hub-back")?.addEventListener("click", () => deps.showView("enHub"));
  $("#btn-en-writing-read-back")?.addEventListener("click", () => {
    currentId = "";
    currentKind = "";
    openEnWritingHub();
  });
  document.querySelectorAll("[data-en-writing-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTab(btn.dataset.enWritingTab);
      syncTabs();
      renderList();
    });
  });
  document.querySelectorAll("[data-en-writing-level]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setLevel(btn.dataset.enWritingLevel);
      syncLevels();
      renderList();
    });
  });
  $("#btn-en-writing-speak")?.addEventListener("click", () => speakCurrent());
  $("#btn-en-writing-try-show")?.addEventListener("click", () => toggleModel());
  $("#btn-en-writing-try-check")?.addEventListener("click", () => runTryCheck());
  $("#view-en-writing-read")?.addEventListener("click", (e) => {
    const btn = e.target instanceof Element ? e.target.closest("[data-en-word]") : null;
    if (!btn) return;
    e.preventDefault();
    openEnWordGloss(btn.getAttribute("data-en-word") || "");
  });
}

/**
 * @param {{ showView: (name: string) => void }} d
 */
export function initEnWriting(d) {
  deps = d;
  tab = loadTab();
  levelId = loadLevel();
  bindEvents();
}
