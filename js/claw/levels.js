/** 3D 夾娃娃：單人闖關 1～4 關 */

export const CLAW_LEVELS = [
  {
    id: 1,
    name: "第一次夾",
    goal: "夾起 1 隻大熊",
    hint: "對準身體再合爪。只勾到耳朵或邊邊會滑掉；夾穩才能送到洞口。",
    tries: 6,
    need: 1,
    strength: 1,
    speed: 0.72,
    chuteWide: 1.15,
    camHint: "iso",
    prizes: [
      { kind: "bear", color: 0xc9844a, x: -0.15, z: 0.05, s: 1.18, target: true },
      { kind: "bear", color: 0xd9a066, x: 0.55, z: -0.35, s: 1.05, target: true },
      { kind: "bear", color: 0xb56d3e, x: 0.42, z: 0.48, s: 1.1, target: true },
    ],
  },
  {
    id: 2,
    name: "左右對準",
    goal: "夾起藍色兔子",
    hint: "只要藍色兔子。紅色兔子夾到不算過關。",
    tries: 6,
    need: 1,
    strength: 0.95,
    speed: 0.78,
    chuteWide: 1.05,
    camHint: "iso",
    targetKind: "rabbit",
    targetColor: 0x5b8def,
    prizes: [
      { kind: "rabbit", color: 0xe85d6a, x: -0.48, z: -0.28, s: 1, target: false },
      { kind: "rabbit", color: 0x5b8def, x: 0.12, z: -0.22, s: 1, target: true },
      { kind: "rabbit", color: 0xe85d6a, x: 0.58, z: 0.38, s: 1, target: false },
      { kind: "rabbit", color: 0xf0a0a8, x: -0.2, z: 0.52, s: 0.95, target: false },
    ],
  },
  {
    id: 3,
    name: "前後深度",
    goal: "夾起後排小狗",
    hint: "切到側面，看爪子前後有沒有對準後排。",
    tries: 7,
    need: 1,
    strength: 0.92,
    speed: 0.8,
    chuteWide: 1,
    camHint: "side",
    prizes: [
      { kind: "dog", color: 0xe8c9a0, x: -0.12, z: 0.52, s: 1, target: false },
      { kind: "dog", color: 0xd7b48a, x: 0.28, z: 0.5, s: 1, target: false },
      { kind: "dog", color: 0xc9a06e, x: 0.62, z: 0.42, s: 0.98, target: false },
      { kind: "dog", color: 0xf0d2a8, x: -0.18, z: -0.48, s: 1.05, target: true },
      { kind: "dog", color: 0xdeb887, x: 0.42, z: -0.42, s: 1.02, target: true },
    ],
  },
  {
    id: 4,
    name: "疊疊樂",
    goal: "從堆上夾走 2 隻小豬",
    hint: "先夾上面的小豬，比較不容易滑掉。",
    tries: 8,
    need: 2,
    strength: 0.9,
    speed: 0.76,
    chuteWide: 1,
    camHint: "iso",
    prizes: [
      { kind: "pig", color: 0xf4a7b9, x: -0.08, z: 0.02, s: 1.05, y: 0.02, target: true },
      { kind: "pig", color: 0xf7c0cc, x: 0.22, z: 0.18, s: 1, y: 0.02, target: true },
      { kind: "pig", color: 0xef95aa, x: 0.08, z: -0.18, s: 1.02, y: 0.02, target: true },
      { kind: "pig", color: 0xf4a7b9, x: 0.06, z: 0.02, s: 1.12, y: 0.46, target: true },
      { kind: "pig", color: 0xffd0da, x: -0.42, z: -0.38, s: 0.95, target: true },
    ],
  },
];

export function clawLevelById(id) {
  return CLAW_LEVELS.find((lv) => lv.id === id) || CLAW_LEVELS[0];
}
