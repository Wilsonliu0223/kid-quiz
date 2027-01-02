/** 每次新抽的特別題（不改原題庫）。非正式測驗。 */

function pick(rnd, arr) {
  return arr[Math.floor(rnd() * arr.length)];
}

function shuffle(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pack(correct, wrongs, rnd) {
  const uniq = [String(correct)];
  for (const w of wrongs) {
    const s = String(w);
    if (!uniq.includes(s) && uniq.length < 4) uniq.push(s);
  }
  let n = 0;
  while (uniq.length < 4) uniq.push(`其他${++n}`);
  const options = shuffle(uniq, rnd);
  return { options, answer: options.indexOf(String(correct)) };
}

function item(cat, grade, id, q, packed, explain, extra = {}) {
  return {
    id,
    cat,
    grade,
    q,
    options: packed.options,
    answer: packed.answer,
    explain,
    special: true,
    ...extra,
  };
}

const ANALOG = [
  ["鳥", "天空", "魚", "水裡", "住的地方"],
  ["筆", "寫", "剪刀", "剪", "工具用途"],
  ["眼睛", "看", "鼻子", "聞", "器官功能"],
  ["手套", "手", "襪子", "腳", "穿在哪"],
  ["老師", "學校", "廚師", "廚房", "工作場所"],
  ["白天", "太陽", "晚上", "月亮", "時段"],
  ["書", "讀", "歌", "唱", "怎麼用"],
  ["雨", "傘", "太陽", "帽子", "用來擋"],
];

const ODD = [
  { same: ["貓", "狗", "兔"], odd: "桌子", why: "前三是動物" },
  { same: ["紅", "藍", "綠"], odd: "圓", why: "前三是顏色" },
  { same: ["跑", "跳", "走"], odd: "椅子", why: "前三是動作" },
  { same: ["蘋果", "香蕉", "葡萄"], odd: "雨鞋", why: "前三是水果" },
  { same: ["星期一", "星期二", "星期三"], odd: "春天", why: "前三是星期" },
  { same: ["鉛筆", "橡皮", "尺"], odd: "下雨", why: "前三是文具" },
  { same: ["火車", "公車", "捷運"], odd: "枕頭", why: "前三是交通工具" },
  { same: ["春", "夏", "秋"], odd: "門", why: "前三是季節" },
];

const COMMON = [
  ["蘋果", "香蕉", "都是水果", ["都是動物", "都是車子", "都是數字"]],
  ["貓", "狗", "都是動物", ["都是水果", "都是衣服", "都是天氣"]],
  ["襯衫", "外套", "都是衣服", ["都是餐具", "都是樂器", "都是方向"]],
  ["筷子", "湯匙", "都用來吃飯", ["都是鞋子", "都是雲", "都是字母"]],
];

const COLORS = ["紅", "黃", "藍", "綠", "紫", "橘"];
const ANIMALS = ["貓", "狗", "鳥", "魚", "熊", "兔", "馬", "羊"];
const SHAPES = ["c", "q", "t"];

function langItems(grade, rnd, n) {
  const out = [];
  let i = 0;
  const add = (q, packed, explain, extra) => {
    out.push(item("lang", grade, `u-lang-${i}`, q, packed, explain, extra));
    i += 1;
  };
  while (out.length < n) {
    const kind = out.length % 5;
    if (kind === 0) {
      const g = pick(rnd, ODD);
      const opts = shuffle([...g.same, g.odd], rnd);
      add(
        "哪一個跟其他三個不同類？",
        { options: opts, answer: opts.indexOf(g.odd) },
        g.why
      );
    } else if (kind === 1) {
      const a = pick(rnd, ANALOG);
      add(
        `${a[0]}：${a[1]}＝${a[2]}：？`,
        pack(a[3], ["樹上", "路上", "雲上", "桌子", "睡覺"].filter((x) => x !== a[3]), rnd),
        a[4]
      );
    } else if (kind === 2) {
      const c = pick(rnd, COMMON);
      add(
        `${c[0]}和${c[1]}，最像哪一句？`,
        pack(c[2], c[3], rnd),
        "找兩個詞的共同點。"
      );
    } else if (kind === 3) {
      const names = shuffle(["小華", "小美", "阿明", "小玉"], rnd);
      add(
        `短文：${names[0]}把書交給${names[1]}，請他明天還。文中的「他」是誰？`,
        pack(names[1], [names[0], "老師", "書"], rnd),
        "請後面那個人還書。"
      );
    } else {
      const pair = pick(rnd, [
        ["先洗手再吃飯", "先吃飯再洗手才對", "吃飯前先洗手。"],
        ["先穿襪子再穿鞋子", "先穿鞋子再穿襪子", "襪子在鞋子裡面。"],
        ["先打開書包再拿書", "先拿書再打開書包才對", "書在書包裡。"],
      ]);
      add(
        "哪一個順序最合理？",
        pack(pair[0], [pair[1], "兩件事同一秒", "先睡覺再起床"], rnd),
        pair[2]
      );
    }
  }
  return out;
}

function figItems(grade, rnd, n) {
  const other = (s) => SHAPES.filter((x) => x !== s)[0];
  const makers = [
    () => {
      const s = pick(rnd, SHAPES);
      return {
        q: "哪一個跟其他三個不一樣？",
        explain: "三個塗滿，一個空心。",
        vis: {
          kind: "pick",
          choices: [{ s, fill: 1 }, { s, fill: 1 }, { s, fill: 1 }, { s, fill: 0 }],
        },
        packed: { options: ["", "", "", ""], answer: 3 },
      };
    },
    () => {
      const s = pick(rnd, ["t", "d"]);
      return {
        q: "哪一個跟其他三個不一樣？",
        explain: "三個尖朝同一個方向，一個轉過了。",
        vis: {
          kind: "pick",
          choices: [
            { s, fill: 1, rot: 0 },
            { s, fill: 1, rot: 0 },
            { s, fill: 1, rot: 180 },
            { s, fill: 1, rot: 0 },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 2 },
      };
    },
    () => {
      const s = pick(rnd, SHAPES);
      const o = other(s);
      return {
        q: "哪一個跟其他三個不同類？",
        explain: "三個形狀相同，一個不是。",
        vis: {
          kind: "pick",
          choices: [{ s, fill: 1 }, { s, fill: 0 }, { s, fill: 1, size: "s" }, { s: o, fill: 1 }],
        },
        packed: { options: ["", "", "", ""], answer: 3 },
      };
    },
    () => {
      const start = 1 + Math.floor(rnd() * 2);
      return {
        q: "點的數量每次多 1。問號該選哪一個？",
        explain: "每次多一顆。",
        vis: {
          kind: "row",
          cells: [
            { s: "dot", n: start },
            { s: "dot", n: start + 1 },
            { s: "dot", n: start + 2 },
            null,
          ],
          choices: [
            { s: "dot", n: start + 3 },
            { s: "dot", n: start },
            { s: "dot", n: start + 4 },
            { s: pick(rnd, SHAPES), fill: 1 },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
    () => ({
      q: "點的數量每次少 1。問號該選哪一個？",
      explain: "4、3、2 之後是 1。",
      vis: {
        kind: "row",
        cells: [{ s: "dot", n: 4 }, { s: "dot", n: 3 }, { s: "dot", n: 2 }, null],
        choices: [
          { s: "dot", n: 1 },
          { s: "dot", n: 3 },
          { s: "dot", n: 5 },
          { s: "c", fill: 1 },
        ],
      },
      packed: { options: ["", "", "", ""], answer: 0 },
    }),
    () => {
      const s = pick(rnd, SHAPES);
      const o = other(s);
      return {
        q: "兩種圖形輪流出現。問號該選哪一個？",
        explain: "兩種輪流。",
        vis: {
          kind: "row",
          cells: [{ s, fill: 1 }, { s: o, fill: 1 }, { s, fill: 1 }, null],
          choices: [{ s, fill: 1 }, { s: o, fill: 1 }, { s, fill: 0 }, { s: "d", fill: 1 }],
        },
        packed: { options: ["", "", "", ""], answer: 1 },
      };
    },
    () => {
      const trio = shuffle(["c", "q", "t"], rnd);
      return {
        q: "三種圖形照順序循環。問號該選哪一個？",
        explain: "三個一輪，回到第一種。",
        vis: {
          kind: "row",
          cells: [
            { s: trio[0], fill: 1 },
            { s: trio[1], fill: 1 },
            { s: trio[2], fill: 1 },
            null,
          ],
          choices: [
            { s: trio[0], fill: 1 },
            { s: trio[1], fill: 1 },
            { s: trio[2], fill: 0 },
            { s: "d", fill: 1 },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
    () => ({
      q: "每次順時針轉 90 度。問號該選哪一個？",
      explain: "再轉一次，尖朝左。",
      vis: {
        kind: "row",
        cells: [
          { s: "t", fill: 1, rot: 0 },
          { s: "t", fill: 1, rot: 90 },
          { s: "t", fill: 1, rot: 180 },
          null,
        ],
        choices: [
          { s: "t", fill: 1, rot: 270 },
          { s: "t", fill: 1, rot: 0 },
          { s: "t", fill: 0, rot: 180 },
          { s: "q", fill: 1 },
        ],
      },
      packed: { options: ["", "", "", ""], answer: 0 },
    }),
    () => ({
      q: "每次轉 180 度。問號該選哪一個？",
      explain: "上下顛倒一次再顛倒，回到朝上。",
      vis: {
        kind: "row",
        cells: [
          { s: "t", fill: 1, rot: 0 },
          { s: "t", fill: 1, rot: 180 },
          { s: "t", fill: 1, rot: 0 },
          null,
        ],
        choices: [
          { s: "t", fill: 1, rot: 180 },
          { s: "t", fill: 1, rot: 90 },
          { s: "t", fill: 1, rot: 0 },
          { s: "c", fill: 1 },
        ],
      },
      packed: { options: ["", "", "", ""], answer: 0 },
    }),
    () => ({
      q: "左右翻轉。問號該選哪一個？",
      explain: "像照鏡子，尖從朝右變成朝左。",
      vis: {
        kind: "row",
        cells: [{ s: "t", fill: 1, rot: 90 }, null],
        choices: [
          { s: "t", fill: 1, rot: 270 },
          { s: "t", fill: 1, rot: 90 },
          { s: "t", fill: 1, rot: 0 },
          { s: "t", fill: 0, rot: 90 },
        ],
      },
      packed: { options: ["", "", "", ""], answer: 0 },
    }),
    () => {
      const s = pick(rnd, SHAPES);
      const o = other(s);
      return {
        q: "左上對右上的變化，套到左下，右下該選哪一個？",
        explain: "實心變空心，形狀不變。",
        vis: {
          kind: "grid2",
          cells: [{ s, fill: 1 }, { s, fill: 0 }, { s: o, fill: 1 }, null],
          choices: [
            { s: o, fill: 0 },
            { s: o, fill: 1 },
            { s, fill: 0 },
            { s: "t", fill: 0 },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
    () => {
      const s = pick(rnd, SHAPES);
      const o = other(s);
      return {
        q: "左上變右上只變大小。右下該選哪一個？",
        explain: "變大，形狀不變。",
        vis: {
          kind: "grid2",
          cells: [
            { s, fill: 1, size: "s" },
            { s, fill: 1, size: "l" },
            { s: o, fill: 1, size: "s" },
            null,
          ],
          choices: [
            { s: o, fill: 1, size: "l" },
            { s: o, fill: 1, size: "s" },
            { s, fill: 1, size: "l" },
            { s: "d", fill: 1, size: "l" },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
    () => {
      const s = pick(rnd, SHAPES);
      const o = other(s);
      return {
        q: "外框和裡面的圖形對調。右下該選哪一個？",
        explain: "外面跟裡面互換。",
        vis: {
          kind: "grid2",
          cells: [
            { s: "q", fill: 0, inner: { s, fill: 1 } },
            { s, fill: 0, inner: { s: "q", fill: 1 } },
            { s: "q", fill: 0, inner: { s: o, fill: 1 } },
            null,
          ],
          choices: [
            { s: o, fill: 0, inner: { s: "q", fill: 1 } },
            { s: "q", fill: 0, inner: { s: o, fill: 1 } },
            { s, fill: 0, inner: { s: o, fill: 1 } },
            { s: o, fill: 1 },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
    () => {
      const s = pick(rnd, SHAPES);
      return {
        q: "同一列多 1 顆，同一行改成空心。右下該選哪一個？",
        explain: "往右多一顆，往下變空心。",
        vis: {
          kind: "grid2",
          cells: [
            { s, fill: 1, n: 1 },
            { s, fill: 1, n: 2 },
            { s, fill: 0, n: 1 },
            null,
          ],
          choices: [
            { s, fill: 0, n: 2 },
            { s, fill: 1, n: 2 },
            { s, fill: 0, n: 1 },
            { s: other(s), fill: 0, n: 2 },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
    () => {
      const s = pick(rnd, SHAPES);
      return {
        q: "個數每次多 1，而且實心、空心輪流。問號該選哪一個？",
        explain: "顆數加 1，塗滿和空心輪流。",
        vis: {
          kind: "row",
          cells: [
            { s, fill: 1, n: 1 },
            { s, fill: 0, n: 2 },
            { s, fill: 1, n: 3 },
            null,
          ],
          choices: [
            { s, fill: 0, n: 4 },
            { s, fill: 1, n: 4 },
            { s, fill: 0, n: 3 },
            { s: other(s), fill: 0, n: 4 },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
    () => ({
      q: "上面是三角、下面是方。整組右轉 90 度後，三角在方的？",
      explain: "順時針後，上面的跑到右邊。",
      vis: {
        kind: "stack",
        cells: [{ s: "t", fill: 1 }, { s: "q", fill: 1 }],
      },
      packed: pack("右邊", ["左邊", "上面", "下面"], rnd),
    }),
    () => {
      const s = pick(rnd, ["t", "d"]);
      return {
        q: "哪一個不能由左邊這個圖旋轉得到？",
        explain: "旋轉不會變成別的形狀。",
        vis: {
          kind: "one",
          cell: { s, fill: 1, rot: 0 },
          choices: [
            { s: "q", fill: 1 },
            { s, fill: 1, rot: 90 },
            { s, fill: 1, rot: 180 },
            { s, fill: 1, rot: 270 },
          ],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
    () => {
      const a = { s: pick(rnd, SHAPES), fill: 1 };
      const b = { s: other(a.s), fill: 1 };
      return {
        q: "左右對調以後，右邊會變成哪一個？",
        explain: "左邊跑到右邊。",
        vis: {
          kind: "pair",
          cells: [a, b],
          choices: [a, b, { s: "d", fill: 1 }, { s: a.s, fill: 0 }],
        },
        packed: { options: ["", "", "", ""], answer: 0 },
      };
    },
  ];

  if (grade >= 34) {
    makers.push(() => ({
      q: "同一列轉 90 度，同一行多一顆。右下該選哪一個？",
      explain: "往右轉，往下多一顆。",
      vis: {
        kind: "grid2",
        cells: [
          { s: "t", fill: 1, n: 1, rot: 0 },
          { s: "t", fill: 1, n: 1, rot: 90 },
          { s: "t", fill: 1, n: 2, rot: 0 },
          null,
        ],
        choices: [
          { s: "t", fill: 1, n: 2, rot: 90 },
          { s: "t", fill: 1, n: 2, rot: 0 },
          { s: "t", fill: 1, n: 1, rot: 90 },
          { s: "t", fill: 1, n: 3, rot: 90 },
        ],
      },
      packed: { options: ["", "", "", ""], answer: 0 },
    }));
  }

  const out = [];
  const order = shuffle(makers, rnd);
  for (let i = 0; i < n; i++) {
    const made = order[i % order.length]();
    out.push(
      item("fig", grade, `u-fig-${i}`, made.q, made.packed, made.explain, {
        vis: made.vis,
      })
    );
  }
  return out;
}

function mathItems(grade, rnd, n) {
  const out = [];
  let i = 0;
  const add = (q, packed, explain) => {
    out.push(item("math", grade, `u-math-${i}`, q, packed, explain));
    i += 1;
  };
  while (out.length < n) {
    const kind = out.length % 6;
    if (kind === 0) {
      const a = 1 + Math.floor(rnd() * 6);
      const d = 1 + Math.floor(rnd() * (grade >= 23 ? 4 : 3));
      const seq = [a, a + d, a + 2 * d, a + 3 * d];
      const ans = a + 4 * d;
      add(
        `找規律：${seq.join("、")}、？`,
        pack(ans, [ans + 1, ans - d, a * 2, ans + d + 1], rnd),
        `每次加 ${d}。`
      );
    } else if (kind === 1) {
      const a = 2 + Math.floor(rnd() * 4);
      const seq = [a, a * 2, a * 4];
      add(
        `找規律：${seq.join("、")}、？`,
        pack(a * 8, [a * 5, a * 6, a + 8], rnd),
        "每次乘 2。"
      );
    } else if (kind === 2) {
      const a = 2 + Math.floor(rnd() * 5);
      const seq = [a, a + 2, a + 5, a + 9];
      add(
        `找規律：${seq.join("、")}、？`,
        pack(a + 14, [a + 13, a + 12, a + 16, seq[3] + 4], rnd),
        "每次多加 1：加 2、加 3、加 4，再加 5。"
      );
    } else if (kind === 3) {
      const even = 2 + Math.floor(rnd() * 4) * 2;
      add(
        `哪一個數跟其他三個不同？ ${even}、${even + 2}、${even + 4}、${even + 5}`,
        pack(even + 5, [even, even + 2, even + 4], rnd),
        "前三個是雙數。"
      );
    } else if (kind === 4) {
      const mid = 4 + Math.floor(rnd() * 6);
      add(
        `三個連續數的中間是 ${mid}，這三個數的和是？`,
        pack(mid * 3, [mid * 3 + 1, mid * 2, mid + 3], rnd),
        `${mid - 1}+${mid}+${mid + 1}＝${mid * 3}。`
      );
    } else {
      const b = 3 + Math.floor(rnd() * 6);
      const gap = 2 + Math.floor(rnd() * 4);
      add(
        `甲比乙大 ${gap}，乙是 ${b}。甲是？`,
        pack(b + gap, [b - gap, b, gap], rnd),
        `${b}+${gap}＝${b + gap}。`
      );
    }
  }
  return out;
}

function memLen(grade) {
  if (grade >= 56) return 6;
  if (grade >= 34) return 5;
  if (grade >= 23) return 4;
  return 3;
}

function memItems(grade, rnd, n) {
  const out = [];
  let i = 0;
  const add = (q, packed, explain, extra) => {
    out.push(item("mem", grade, `u-mem-${i}`, q, packed, explain, extra));
    i += 1;
  };
  const len = memLen(grade);
  while (out.length < n) {
    const kind = out.length % 5;
    if (kind === 0) {
      const digits = [];
      while (digits.length < len) {
        const d = String(Math.floor(rnd() * 10));
        if (digits[digits.length - 1] !== d) digits.push(d);
      }
      const idx = 1 + Math.floor(rnd() * len);
      const seq = digits.join("、");
      add(
        `記住：${seq}。從左邊數來第 ${idx} 個是？`,
        pack(digits[idx - 1], digits.filter((d) => d !== digits[idx - 1]).concat(["7"]), rnd),
        `左起第 ${idx} 個是 ${digits[idx - 1]}。`,
        { memSeq: seq, memAsk: `從左邊數來第 ${idx} 個是？` }
      );
    } else if (kind === 1) {
      const digits = [];
      while (digits.length < Math.min(len, grade >= 34 ? 5 : 3)) {
        const d = String(1 + Math.floor(rnd() * 9));
        if (digits[digits.length - 1] !== d) digits.push(d);
      }
      const seq = digits.join("、");
      const rev = digits.slice().reverse().join("、");
      const distract = [
        digits.join("、"),
        digits.slice().reverse().slice(0, -1).concat(digits[0]).join("、"),
        digits.slice(1).join("、") + "、0",
      ];
      add(
        `記住：${seq}。從最後一個往回唸，順序是？`,
        pack(rev, distract, rnd),
        "倒過來唸。",
        { memSeq: seq, memAsk: "從最後一個往回唸，順序是？" }
      );
    } else if (kind === 2) {
      const cols = shuffle(COLORS, rnd).slice(0, len);
      const seq = cols.join("、");
      add(
        `記住顏色順序：${seq}。最後一個是？`,
        pack(cols[cols.length - 1], cols.slice(0, -1).concat(["黑"]), rnd),
        `最後是${cols[cols.length - 1]}。`,
        { memSeq: seq, memAsk: "最後一個是？" }
      );
    } else if (kind === 3) {
      const a = { s: pick(rnd, SHAPES), fill: 1 };
      const b = { s: pick(rnd, SHAPES.filter((s) => s !== a.s)), fill: 1 };
      const c = { s: pick(rnd, ["c", "q", "t", "d"]), fill: 0 };
      const which = pick(rnd, ["左", "中", "右"]);
      const map = { 左: a, 中: b, 右: c };
      add(
        "記住這些圖。剛才最" + (which === "中" ? "中間" : which + "邊") + "是哪一個？",
        { options: ["", "", "", ""], answer: 0 },
        `剛才${which === "中" ? "中間" : which + "邊"}是那張。`,
        {
          visMem: { kind: "row", cells: [a, b, c] },
          memAsk: `剛才最${which === "中" ? "中間" : which + "邊"}是哪一個？`,
          vis: {
            kind: "pick",
            choices: [map[which], { s: "c", fill: 1, n: 2 }, { s: "q", fill: 0 }, { s: "t", fill: 1, rot: 90 }],
          },
        }
      );
    } else {
      const cells = [
        { s: "t", fill: 1 },
        { s: "c", fill: 0 },
        { s: "q", fill: 1 },
        { s: "d", fill: 1 },
      ];
      const spots = [
        ["左上", 0],
        ["右上", 1],
        ["左下", 2],
        ["右下", 3],
      ];
      const [name, idx] = pick(rnd, spots);
      const answer = cells[idx];
      const choices = [answer, ...cells.filter((_, i) => i !== idx)];
      add(
        "記住格子裡的圖。",
        { options: ["", "", "", ""], answer: 0 },
        `剛才${name}是那張。`,
        {
          visMem: { kind: "grid2", cells },
          memAsk: `剛才${name}是哪一個？`,
          vis: { kind: "pick", choices },
        }
      );
    }
  }
  return out;
}

export function makeSpecials(cat, grade, rnd, n) {
  const need = Math.max(4, n);
  if (cat === "lang") return langItems(grade, rnd, need);
  if (cat === "fig") return figItems(grade, rnd, need);
  if (cat === "math") return mathItems(grade, rnd, need);
  if (cat === "mem") return memItems(grade, rnd, need);
  return [];
}
