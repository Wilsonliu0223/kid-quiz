/** 夾娃娃系列：簡化絨毛造型，方便夾取 */
import * as THREE from "three";

function fur(color) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.94,
    metalness: 0.02,
  });
}

function dark(color) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.55,
    metalness: 0.04,
  });
}

function addEye(parent, x, y, z, s = 1, pupil = 0x2a2118) {
  const white = new THREE.Mesh(new THREE.SphereGeometry(0.045 * s, 12, 10), fur(0xfffaf4));
  white.position.set(x, y, z);
  parent.add(white);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026 * s, 10, 8), dark(pupil));
  eye.position.set(x, y, z + 0.028 * s);
  parent.add(eye);
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.01 * s, 8, 6), fur(0xffffff));
  shine.position.set(x + 0.01 * s, y + 0.012 * s, z + 0.04 * s);
  parent.add(shine);
}

function addBlush(parent, x, y, z) {
  const blush = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xff8aa0, roughness: 1, transparent: true, opacity: 0.7 }),
  );
  blush.scale.set(1.15, 0.55, 0.4);
  blush.position.set(x, y, z);
  parent.add(blush);
}

function ball(parent, mat, x, y, z, r, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function baseBody(g, bodyMat, headMat) {
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), bodyMat);
  body.name = "body";
  body.scale.set(1.05, 0.95, 0.95);
  body.position.y = 0.2;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), headMat || bodyMat);
  head.name = "head";
  head.position.set(0, 0.42, 0.02);
  g.add(head);
  ball(g, bodyMat, -0.2, 0.2, 0.02, 0.1, 0.7, 1.05, 0.7);
  ball(g, bodyMat, 0.2, 0.2, 0.02, 0.1, 0.7, 1.05, 0.7);
  ball(g, bodyMat, -0.1, 0.06, 0.08, 0.1, 0.85, 0.55, 1.05);
  ball(g, bodyMat, 0.1, 0.06, 0.08, 0.1, 0.85, 0.55, 1.05);
}

function glasses(g) {
  const frame = dark(0x1d2430);
  for (const sx of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.008, 8, 16), frame);
    rim.position.set(sx * 0.06, 0.455, 0.175);
    g.add(rim);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.008), frame);
  bridge.position.set(0, 0.455, 0.178);
  g.add(bridge);
}

function bow(g, color, y, z) {
  const mat = fur(color);
  ball(g, mat, -0.035, y, z, 0.028, 1.2, 0.7, 0.5);
  ball(g, mat, 0.035, y, z, 0.028, 1.2, 0.7, 0.5);
  ball(g, mat, 0, y, z + 0.01, 0.016);
}

function buildDetective(g, kind, color) {
  const skin = fur(0xffe0c2);
  const cloth = fur(color);
  baseBody(g, cloth, skin);
  addEye(g, -0.055, 0.45, 0.15, 0.92);
  addEye(g, 0.055, 0.45, 0.15, 0.92);
  if (kind === "bear") {
    ball(g, dark(0x2a2118), 0, 0.56, -0.01, 0.12, 1.15, 0.45, 1);
    glasses(g);
    bow(g, 0xd23b3b, 0.3, 0.18);
  } else if (kind === "rabbit") {
    ball(g, dark(0x5a3424), -0.12, 0.4, -0.02, 0.08, 0.7, 1.5, 0.7);
    ball(g, dark(0x5a3424), 0.12, 0.4, -0.02, 0.08, 0.7, 1.5, 0.7);
    ball(g, fur(0xff7aa2), 0, 0.56, 0.02, 0.05, 1.4, 0.45, 0.8);
    addBlush(g, -0.1, 0.38, 0.14);
    addBlush(g, 0.1, 0.38, 0.14);
  } else if (kind === "dog") {
    const cap = ball(g, fur(0x3f8f4a), 0, 0.56, 0.01, 0.13, 1.15, 0.45, 1.05);
    cap.rotation.x = -0.15;
    ball(g, fur(0x2f6d38), 0, 0.52, 0.12, 0.08, 1.3, 0.25, 0.7);
  } else {
    ball(g, fur(0xf7f4ee), 0, 0.58, 0, 0.12, 1.05, 0.7, 1.05);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 16), fur(0xf7f4ee));
    brim.position.set(0, 0.52, 0.01);
    g.add(brim);
    ball(g, fur(0x3d6fd8), 0.02, 0.3, 0.18, 0.03, 1.6, 0.4, 0.4);
  }
}

function buildLongEar(g, color, accent) {
  const white = fur(0xfffdf8);
  baseBody(g, white, white);
  addEye(g, -0.055, 0.45, 0.15, 1, 0x3d7ec9);
  addEye(g, 0.055, 0.45, 0.15, 1, 0x3d7ec9);
  addBlush(g, -0.11, 0.38, 0.13);
  addBlush(g, 0.11, 0.38, 0.13);
  ball(g, fur(0xffb7c2), 0, 0.39, 0.175, 0.02);
  for (const sx of [-1, 1]) {
    const ear = ball(g, white, sx * 0.16, 0.34, -0.02, 0.07, 0.55, 2.4, 0.38);
    ear.rotation.z = sx * 0.85;
    const inn = ball(g, fur(0xffd0d8), sx * 0.17, 0.33, 0.01, 0.035, 0.45, 1.8, 0.3);
    inn.rotation.z = sx * 0.85;
  }
  const tail = ball(g, white, 0.02, 0.16, -0.2, 0.07, 1.1, 0.7, 0.7);
  tail.rotation.z = 0.6;
  if (accent) bow(g, color, 0.52, 0.12);
}

function buildPony(g, kind, color) {
  const bodyMat = fur(color);
  baseBody(g, bodyMat, bodyMat);
  addEye(g, -0.05, 0.46, 0.16, 1.15, kind === "rabbit" ? 0xc43b6a : 0x3a2a55);
  addEye(g, 0.05, 0.46, 0.16, 1.15, kind === "rabbit" ? 0xc43b6a : 0x3a2a55);
  ball(g, bodyMat, 0, 0.38, 0.16, 0.07, 0.9, 0.7, 1.1);
  for (const sx of [-1, 1]) {
    const ear = ball(g, bodyMat, sx * 0.08, 0.58, 0, 0.045, 0.7, 1.3, 0.45);
    ear.rotation.z = sx * -0.3;
  }
  const maneColors =
    kind === "rabbit"
      ? [0xe23b4a, 0xf0a03a, 0xf2d24a, 0x4caf62, 0x3d7ad6, 0x7a4ad6]
      : kind === "dog"
        ? [0xff8ec8, 0xffb0d8, 0xff7ab8]
        : kind === "pig"
          ? [0xf2d48a, 0xe8c06a]
          : [0x3a2a78, 0x6a4ad0, 0xe070c8];
  maneColors.forEach((c, i) => {
    ball(g, fur(c), -0.02 + (i % 2) * 0.05, 0.56 - i * 0.015, -0.08 - i * 0.012, 0.055, 0.8, 1.1, 0.7);
  });
  ball(g, fur(maneColors[0]), 0.12, 0.22, -0.16, 0.06, 0.7, 1.3, 0.7);
  if (kind === "bear") ball(g, fur(0xf2d48a), 0, 0.28, 0.18, 0.025);
}

function buildCritter(g, kind, color) {
  const bodyMat = fur(kind === "rabbit" ? 0xf6e27a : kind === "dog" ? 0xf4f7fb : kind === "pig" ? 0xf3d56a : 0xfff8f2);
  baseBody(g, bodyMat, bodyMat);
  addEye(g, -0.05, 0.45, 0.155, 1.05);
  addEye(g, 0.05, 0.45, 0.155, 1.05);
  ball(g, dark(0x3a2a22), 0, 0.4, 0.175, 0.012);
  addBlush(g, -0.1, 0.385, 0.14);
  addBlush(g, 0.1, 0.385, 0.14);
  if (kind === "rabbit") {
    for (const sx of [-1, 1]) {
      ball(g, bodyMat, sx * 0.07, 0.66, -0.01, 0.05, 0.65, 2.1, 0.5);
    }
  } else if (kind === "dog") {
    ball(g, fur(0x5d7ea8), -0.08, 0.52, 0.08, 0.07, 1.1, 0.7, 0.4);
    for (const sx of [-1, 1]) ball(g, bodyMat, sx * 0.12, 0.56, 0, 0.055, 1, 1.15, 0.45);
  } else if (kind === "pig") {
    ball(g, fur(color), 0, 0.2, 0.16, 0.05, 1.4, 0.8, 0.4);
  } else {
    ball(g, bodyMat, 0, 0.56, 0, 0.04, 1.4, 0.5, 0.6);
  }
}

function buildCorner(g, kind, color) {
  if (kind === "rabbit") {
    const navy = fur(0x2c3d55);
    const white = fur(0xfffdf8);
    baseBody(g, navy, white);
    addEye(g, -0.05, 0.45, 0.15);
    addEye(g, 0.05, 0.45, 0.15);
    ball(g, fur(0xf0b429), 0, 0.4, 0.17, 0.028, 1.3, 0.6, 0.8);
    ball(g, white, 0, 0.2, 0.16, 0.1, 1.1, 1.2, 0.35);
    return;
  }
  if (kind === "pig") {
    const coat = fur(0xe7b15a);
    baseBody(g, coat, coat);
    addEye(g, -0.045, 0.44, 0.15, 0.85);
    addEye(g, 0.045, 0.44, 0.15, 0.85);
    ball(g, fur(0xf6d7a2), 0.08, 0.16, 0.12, 0.04);
    return;
  }
  const bodyMat = fur(kind === "dog" ? 0xf4f1ea : color || 0xfffdf8);
  baseBody(g, bodyMat, bodyMat);
  addEye(g, -0.05, 0.45, 0.15);
  addEye(g, 0.05, 0.45, 0.15);
  addBlush(g, -0.1, 0.38, 0.13);
  addBlush(g, 0.1, 0.38, 0.13);
  if (kind === "dog") {
    for (const sx of [-1, 1]) ball(g, bodyMat, sx * 0.12, 0.56, 0, 0.055, 1, 1.2, 0.45);
    ball(g, fur(0xf0a0b0), 0, 0.39, 0.17, 0.018);
  } else {
    for (const sx of [-1, 1]) ball(g, bodyMat, sx * 0.12, 0.56, 0, 0.06);
  }
}

export const CLAW_SERIES = [
  {
    id: "conan",
    name: "柯南系列",
    blurb: "眼鏡偵探、長髮、綠帽、白禮帽",
    swatch: "#3d6fd8",
    dolls: {
      bear: { name: "柯南", ear: "round", build: "detective" },
      rabbit: { name: "小蘭", ear: "round", build: "detective" },
      dog: { name: "平次", ear: "round", build: "detective" },
      pig: { name: "基德", ear: "round", build: "detective" },
    },
  },
  {
    id: "cinnamon",
    name: "大耳狗",
    blurb: "長耳朵、藍眼睛、捲尾巴",
    swatch: "#8ec8f0",
    dolls: {
      bear: { name: "大耳狗", ear: "long", build: "longEar", accent: false },
      rabbit: { name: "藍緞帶大耳狗", ear: "long", build: "longEar", accent: true },
      dog: { name: "粉緞帶大耳狗", ear: "long", build: "longEar", accent: true },
      pig: { name: "小耳狗", ear: "long", build: "longEar", accent: true },
    },
  },
  {
    id: "pony",
    name: "彩虹小馬",
    blurb: "鬃毛、尾巴、大眼睛",
    swatch: "#c9a0e8",
    dolls: {
      bear: { name: "紫悅", ear: "pony", build: "pony" },
      rabbit: { name: "雲寶", ear: "pony", build: "pony" },
      dog: { name: "碧琪", ear: "pony", build: "pony" },
      pig: { name: "蘋果嘉兒", ear: "pony", build: "pony" },
    },
  },
  {
    id: "chiikawa",
    name: "吉伊卡哇",
    blurb: "圓滾滾的小可愛",
    swatch: "#f3d56a",
    dolls: {
      bear: { name: "吉伊", ear: "round", build: "critter" },
      rabbit: { name: "烏薩奇", ear: "tall", build: "critter" },
      dog: { name: "小八", ear: "round", build: "critter" },
      pig: { name: "小可愛", ear: "round", build: "critter" },
    },
  },
  {
    id: "sumikko",
    name: "角落小夥伴",
    blurb: "白熊、企鵝、貓、炸豬排",
    swatch: "#f0d2a8",
    dolls: {
      bear: { name: "白熊", ear: "round", build: "corner" },
      rabbit: { name: "企鵝", ear: "round", build: "corner" },
      dog: { name: "貓", ear: "round", build: "corner" },
      pig: { name: "炸豬排", ear: "round", build: "corner" },
    },
  },
];

export function seriesById(id) {
  return CLAW_SERIES.find((s) => s.id === id) || CLAW_SERIES[0];
}

export function dollOf(seriesId, kind) {
  const series = seriesById(seriesId);
  return series.dolls[kind] || series.dolls.bear;
}

/**
 * @param {"bear"|"rabbit"|"dog"|"pig"} kind
 * @param {number} color
 * @param {number} scale
 * @param {string} seriesId
 */
export function createPlush(kind, color, scale = 1, seriesId = "conan") {
  const g = new THREE.Group();
  const doll = dollOf(seriesId, kind);
  if (doll.build === "detective") buildDetective(g, kind, color);
  else if (doll.build === "longEar") buildLongEar(g, color, doll.accent);
  else if (doll.build === "pony") buildPony(g, kind, color);
  else if (doll.build === "critter") buildCritter(g, kind, color);
  else buildCorner(g, kind, color);
  g.scale.setScalar(scale);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

export function plushRadius(scale = 1) {
  return 0.2 * scale;
}
