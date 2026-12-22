/**
 * 上傳前內容查核：篇數、字數、中英文句數、生字中文、閱讀小測、對話小測、重複字。
 * 近 14 天題材疑似重複只列警告，不擋上傳。
 *
 *   node tools/check-en-article-content.mjs articles.json
 *   node tools/check-en-article-content.mjs --no-history articles.json
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const SHEET_CSV =
  "https://docs.google.com/spreadsheets/d/1CIkz0vH-Dp3xj9K3OUvXO_mfaFwq2-qzEJbQcIyWvPg/gviz/tq?tqx=out:csv&sheet=" +
  encodeURIComponent("英文文章");

const CATEGORIES = [
  "sport",
  "world",
  "technology",
  "entertainment",
  "gaming",
  "health",
  "animals",
  "space",
  "food",
  "school",
];

const WORD_LIMITS = {
  body_l1: [80, 100],
  body_l2: [120, 150],
  body_l3: [180, 220],
};

const NUMBER_WORDS = new Set([
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "hundred",
  "thousand",
]);

const ALLOWED_REPEATS = new Set(["gan gan", "party party", "jia jia", "kai kai", "le le"]);

const TOPIC_PHRASES = [
  ["洗手", /\bhand[- ]?wash|\bhandwashing\b|洗手/i],
  ["喝水", /\bdrink(?:ing)? water\b|喝水/i],
  ["睡眠時間", /\bsleep schedule\b|\bbedtime\b|睡眠時間|固定睡眠/i],
  ["均衡餐盤", /\bbalanced (?:plate|meal)\b|myplate|均衡/i],
  ["冬季閱讀", /\bwinter reading\b|冬季閱讀/i],
  ["壁畫", /\bmurals?\b|壁畫/i],
  ["聖誕頌歌", /\bcarols?\b|聖誕頌歌|聖誕歌/i],
  ["聖誕市集", /\bchristmas market\b|聖誕市集/i],
  ["學生找小行星", /\basteroids?\b|小行星/i],
  ["驛傳", /\bekiden\b|驛傳/i],
  ["食物募集", /\bfood drive\b|募集糧食|收集食物/i],
  ["新校舍", /\bnew (?:school )?building\b|new elementary school|新校舍|全新小學/i],
  ["操場", /\bplayground\b|操場/i],
  ["冬天寵物照護", /\bpets?\b.*\bwinter\b|\bwinter\b.*\bpets?\b|冬天.*寵物|寵物.*冬天/i],
  ["護眼", /\beye[- ]care\b|\bmyopia\b|\beyes\b|護眼|眼睛/i],
  ["身體活動", /\bkeep kids moving\b|\bkids moving\b|動起來/i],
];

function wordCount(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

function englishSentenceCount(text) {
  let s = String(text || "").trim().replace(/\s+/g, " ");
  if (!s) return 0;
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
  return (s.match(/[.!?]+(?:["'”’)\]]*)(?=\s|$)/g) || []).length || 1;
}

function chineseSentenceCount(text) {
  return String(text || "")
    .split(/[。！？]/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

function parseJsonField(value, fallback) {
  if (value == null || value === "") return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function labelOf(row, index) {
  return `${row.date || ""} #${row.seq || index + 1} ${row.category || ""}`.trim();
}

function checkQuizItems(items, where, expected, issues, { dialogue }) {
  if (!Array.isArray(items) || items.length !== expected) {
    issues.push(`${where} 應有 ${expected} 題，目前 ${Array.isArray(items) ? items.length : 0} 題`);
    return;
  }
  const seen = new Set();
  items.forEach((q, i) => {
    const at = `${where} 第 ${i + 1} 題`;
    const text = String(q?.q || q?.prompt || "").trim();
    const answer = String(q?.answer || q?.word || "").trim();
    const options = Array.isArray(q?.options) ? q.options.map((o) => String(o || "").trim()).filter(Boolean) : [];
    if (!text) issues.push(`${at} 沒有題目`);
    if (!answer) issues.push(`${at} 沒有答案`);
    const key = text.toLowerCase();
    if (key && seen.has(key)) issues.push(`${at} 與同一組的其他題目重複：${text}`);
    seen.add(key);
    if (options.length !== 4) issues.push(`${at} 應有 4 個選項，目前 ${options.length} 個`);
    if (answer && !options.includes(answer)) issues.push(`${at} 的答案不在選項裡：${answer}`);
    if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
      issues.push(`${at} 有重複的選項`);
    }
    if (options.some((o) => /something else in this story|a different part|another person in this story/i.test(o))) {
      issues.push(`${at} 有空泛的選項`);
    }
    if (dialogue) {
      if (String(q?.type || "").toLowerCase() === "vocab") {
        issues.push(`${at} 是單字解釋題，對話小測要問內容：${text}`);
      }
      if (/where are they talking/i.test(text)) issues.push(`${at} 問了 Where are they talking?`);
      if (/^what does (?:the word )?\S+ mean\??$/i.test(text) || /^what (?:is|are) (?:a|an) \S+\??$/i.test(text)) {
        issues.push(`${at} 是問單字意思的題目：${text}`);
      }
      if (/who talks with|who is .* talking with|who is talking to/i.test(text)) {
        issues.push(`${at} 問了誰在說話：${text}`);
      }
    }
  });
}

function repeatedWords(text) {
  const hits = [];
  const s = String(text || "");
  for (const m of s.matchAll(/\b([A-Za-z]+(?:-[A-Za-z]+)*)[ \t]+\1\b/gi)) {
    const phrase = m[0].toLowerCase();
    const word = m[1];
    if (ALLOWED_REPEATS.has(phrase)) continue;
    if (NUMBER_WORDS.has(word.toLowerCase())) continue;
    if (/^[A-Z]/.test(word)) continue;
    hits.push(m[0]);
  }
  for (const m of s.matchAll(/\b([A-Za-z]+)-([A-Za-z]+)[ \t]+\2\b/gi)) {
    hits.push(m[0]);
  }
  for (const m of s.matchAll(/\bbest\b(?:\s+[A-Za-z'’]+){0,3}\s+best\b/gi)) {
    hits.push(m[0]);
  }
  return [...new Set(hits)];
}

function visibleStrings(row) {
  const out = [];
  const add = (where, text) => {
    if (typeof text === "string" && text.trim()) out.push({ where, text });
  };
  add("title", row.title);
  add("title_zh", row.title_zh);
  for (const k of ["body_l1", "body_l2", "body_l3"]) add(k, row[k]);
  for (const [i, v] of (Array.isArray(row.vocab) ? row.vocab : []).entries()) {
    add(`vocab${i + 1}.example`, v.example);
    add(`vocab${i + 1}.gloss`, v.gloss);
  }
  const quiz = parseJsonField(row.quiz ?? row.quiz_json, []);
  (Array.isArray(quiz) ? quiz : []).forEach((q, i) => {
    add(`quiz${i + 1}`, q.q);
    (q.options || []).forEach((o, j) => add(`quiz${i + 1}.option${j + 1}`, o));
  });
  const d = parseJsonField(row.dialogue ?? row.dialogue_json, {}) || {};
  add("dialogue.scene", d.scene);
  for (const k of ["l1", "l2", "l3"]) add(`article_zh.${k}`, d.article_zh?.[k]);
  (Array.isArray(d.turns) ? d.turns : []).forEach((t, i) => {
    for (const k of ["l1", "l2", "l3", "zh_l1", "zh_l2", "zh_l3"]) add(`turn${i + 1}.${k}`, t[k]);
  });
  (Array.isArray(d.quiz) ? d.quiz : []).forEach((q, i) => {
    add(`dialogue.quiz${i + 1}`, q.q);
    (q.options || []).forEach((o, j) => add(`dialogue.quiz${i + 1}.option${j + 1}`, o));
  });
  return out;
}

export function checkContentRows(rows, { requireTen = true } = {}) {
  const issues = [];
  if (!Array.isArray(rows)) return ["JSON 需含 rows 陣列"];
  if (requireTen && rows.length !== 10) issues.push(`一天應有 10 篇，目前 ${rows.length} 篇`);
  if (requireTen) {
    const cats = rows.map((r) => String(r.category || r["類別"] || "").trim());
    for (const c of CATEGORIES) {
      const n = cats.filter((x) => x === c).length;
      if (n !== 1) issues.push(`類別 ${c} 應有 1 篇，目前 ${n} 篇`);
    }
  }

  rows.forEach((row, index) => {
    const label = labelOf(row, index);
    const add = (msg) => issues.push(`${label}: ${msg}`);
    if (!String(row.title || "").trim()) add("缺少英文標題");
    if (!String(row.title_zh || row.titleZh || "").trim()) add("缺少中文標題 title_zh");
    if (!String(row.source_url || "").trim()) add("缺少 source_url");

    for (const [field, [min, max]] of Object.entries(WORD_LIMITS)) {
      const n = wordCount(row[field]);
      if (n < min || n > max) add(`${field} 字數 ${n}，應在 ${min}–${max}`);
    }

    const dialogue = parseJsonField(row.dialogue ?? row.dialogue_json, {}) || {};
    const zh = dialogue.article_zh;
    if (!zh || typeof zh !== "object") {
      add("缺少 dialogue.article_zh 中文正文");
    } else {
      for (const level of ["l1", "l2", "l3"]) {
        const en = englishSentenceCount(row[`body_${level}`]);
        const cn = chineseSentenceCount(zh[level]);
        if (en !== cn) add(`${level} 英文 ${en} 句、中文 ${cn} 句，句數不一致`);
      }
    }

    const vocab = parseJsonField(row.vocab ?? row.vocab_json, []);
    if (!Array.isArray(vocab) || !vocab.length) add("缺少 vocab");
    for (const v of Array.isArray(vocab) ? vocab : []) {
      const meaning = String(v?.zh || v?.zhGloss || v?.gloss_zh || "").trim();
      if (!meaning) add(`生字 ${v?.word || ""} 沒有中文 zh`);
      else if (/[；;]/.test(meaning)) add(`生字 ${v?.word || ""} 的中文列了多個意思：${meaning}`);
    }

    checkQuizItems(parseJsonField(row.quiz ?? row.quiz_json, []), `${label} 閱讀小測`, 5, issues, {
      dialogue: false,
    });
    if (!dialogue || !Array.isArray(dialogue.turns) || !dialogue.turns.length) add("缺少對話台詞");
    checkQuizItems(dialogue?.quiz, `${label} 對話小測`, 3, issues, { dialogue: true });

    for (const turn of Array.isArray(dialogue?.turns) ? dialogue.turns : []) {
      const t = String(turn?.l1 || "").trim();
      if (/^what is (?:a|an) \w+\??$/i.test(t) || /^what does (?:the word )?\w+ mean\??$/i.test(t)) {
        add(`L1 對話台詞在問單字意思：${t}`);
      }
    }

    for (const field of visibleStrings({ ...row, vocab, quiz: parseJsonField(row.quiz ?? row.quiz_json, []), dialogue })) {
      for (const hit of repeatedWords(field.text)) add(`${field.where} 有重複的字：${hit}`);
      if (/桿麵|桿平/.test(field.text)) add(`${field.where} 的「桿麵／桿平」應寫成「擀」`);
      if (
        /Yesterday's (?:sport|article)|Today the unused subtype|this slot|Was yesterday|昨天的文章|昨天的運動|子類型|What is this story about|這篇在說什麼|Yes\. Today there is/i.test(
          field.text
        )
      ) {
        add(`${field.where} 出現選題說明或空泛句子`);
      }
      if (/\bcan still\b|仍然能/.test(field.text)) add(`${field.where} 出現規則禁止的 can still／仍然能`);
    }
  });
  return issues;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

async function loadHistory() {
  const res = await fetch(SHEET_CSV);
  if (!res.ok) throw new Error(`讀取試算表失敗 (${res.status})`);
  const table = parseCsv((await res.text()).replace(/^\uFEFF/, ""));
  const header = table[0] || [];
  const idx = Object.fromEntries(header.map((h, i) => [h, i]));
  if (idx["日期"] == null || idx["標題"] == null) throw new Error("試算表欄位不是英文文章");
  return table.slice(1).map((r) => ({
    date: r[idx["日期"]],
    seq: r[idx["序號"]],
    category: r[idx["類別"]],
    topic_key: r[idx["主題關鍵字"]],
    title: r[idx["標題"]],
    title_zh: r[idx["title_zh"]],
    note: r[idx["產文備註"]],
    source_url: r[idx["source_url"]],
  }));
}

function dayDiff(later, earlier) {
  const a = Date.parse(`${later}T00:00:00Z`);
  const b = Date.parse(`${earlier}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((a - b) / 86400000);
}

function subtypeOf(note) {
  const first = String(note || "").split(/[、，,；;]/)[0].trim();
  return first.split("+")[0].trim();
}

function topicText(row) {
  return [row.title, row.title_zh, String(row.topic_key || "").replace(/-/g, " ")].map((x) => String(x || "")).join(" ");
}

export function findTopicWarnings(rows, history) {
  const warnings = [];
  const dates = [...new Set(rows.map((r) => String(r.date || "")).filter(Boolean))];
  for (const row of rows) {
    const date = String(row.date || dates[0] || "");
    if (!date) continue;
    const prior = history.filter((h) => {
      const diff = dayDiff(date, h.date);
      return diff != null && diff > 0 && diff <= 14;
    });
    const url = String(row.source_url || "").trim();
    if (url) {
      for (const h of prior) {
        if (String(h.source_url || "").trim() === url) {
          warnings.push(`${labelOf(row)} 與 ${h.date} #${h.seq} 使用同一個來源：${h.title}`);
        }
      }
    }
    const text = topicText(row);
    for (const [name, re] of TOPIC_PHRASES) {
      if (!re.test(text)) continue;
      for (const h of prior) {
        if (re.test(topicText(h))) {
          warnings.push(`${labelOf(row)}「${row.title}」疑似和 ${h.date} #${h.seq}「${h.title}」同屬「${name}」`);
        }
      }
    }
    const subtype = subtypeOf(row.note);
    if (subtype) {
      for (const h of prior) {
        const diff = dayDiff(date, h.date);
        if (diff > 6) continue;
        if (h.category !== row.category) continue;
        if (subtypeOf(h.note) === subtype) {
          warnings.push(
            `${labelOf(row)} 的子類型「${subtype}」在 7 天內已用於 ${h.date} #${h.seq}「${h.title}」`
          );
        }
      }
    }
  }

  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (a.source_url && a.source_url === b.source_url) {
        warnings.push(`${labelOf(a)} 與 ${labelOf(b)} 使用同一個來源`);
      }
    }
  }
  return [...new Set(warnings)];
}

async function main() {
  const argv = process.argv.slice(2);
  const file = argv.find((a) => !a.startsWith("-"));
  if (!file) {
    console.error("用法:\n  node tools/check-en-article-content.mjs articles.json\n  node tools/check-en-article-content.mjs --no-history articles.json");
    process.exit(1);
  }
  const abs = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  const raw = JSON.parse(fs.readFileSync(abs, "utf8").replace(/^\uFEFF/, ""));
  const rows = raw.rows || raw;
  const issues = checkContentRows(rows);
  let warnings = [];
  if (!argv.includes("--no-history") && Array.isArray(rows)) {
    try {
      const history = await loadHistory();
      const dated = rows.map((r) => ({ ...r, date: r.date || raw.date || "" }));
      warnings = findTopicWarnings(dated, history);
    } catch (err) {
      warnings.push(`無法比對近 14 天題材：${err.message || err}`);
    }
  }
  for (const w of warnings) console.warn(`topic warning: ${w}`);
  if (!issues.length) {
    console.log(`content: ok (${Array.isArray(rows) ? rows.length : 0} rows)${warnings.length ? `, ${warnings.length} topic warning(s)` : ""}`);
    return;
  }
  console.error(`content: ${issues.length} issue(s)`);
  for (const issue of issues) console.error(`  ${issue}`);
  process.exit(1);
}

const thisFile = fileURLToPath(import.meta.url);
const invoked = process.argv[1] && path.resolve(process.argv[1]) === thisFile;
if (invoked) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
