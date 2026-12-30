/**
 * 3D 夾娃娃：闖關路線、甩勾、金幣與商人強化。
 */
import * as THREE from "three";
import { getSelectedChild } from "../store.js";
import { CLAW_LEVELS, CLAW_LEVEL_COUNT, clawLevelById } from "./levels.js?v=claw-v15";
import { CLAW_SERIES, createPlush, dollOf, plushRadius, seriesById } from "./prizes.js?v=claw-v20";

const $ = (sel) => document.querySelector(sel);
const SERIES_KEY = "kid-quiz-claw-series";
let seriesId = "conan";
let pickSeriesId = "conan";

const BOUNDS = { x: 0.92, z: 0.72 };
const HOME = { x: -0.62, z: 0.42 };
const CHUTE = { x: -0.62, z: 0.42 };
const HOLE_HALF = 0.25;
const FLOOR_Y = 0.02;
const GANTRY_Y = 1.98;
const CLAW_REST = 0.08;
const CLAW_OPEN = 0.7;
const CLAW_SHUT = 0.06;
const CLAW_SCALE = 1.68;
const FINGER_R = 0.046 * CLAW_SCALE;
const FINGER_VIS_R = 0.066 * CLAW_SCALE;
const HOLD_DROP = 0.24;
const HOLD_INDENT = 0.038;
const _fingerLocal = [
  [0, -0.07, 0.03],
  [0, -0.15, 0.07],
  [0, -0.23, 0.1],
  [0, -0.31, 0.072],
  [0, -0.385, 0.028],
];
const _v = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const HUB_R = 0.12;

/** @type {null | { showView: Function, showWarn: Function }} */
let deps = null;
let renderer = null;
let scene = null;
let camera = null;
let clock = null;
let raf = 0;
let running = false;
let camMode = "iso";
let camYaw = Math.atan2(1.95, 2.25);
let camRadius = Math.hypot(1.95, 2.25);
let camHeight = 2.65;
let keys = { x: 0, z: 0 };
let joy = { x: 0, z: 0 };
let audioCtx = null;

/** @type {any} */
let play = null;
let mapPick = 0;

function saveKey() {
  return `kid-quiz-claw-${getSelectedChild() || "A"}`;
}

const SHOP_ITEMS = [
  { id: "power", name: "加力爪", desc: "夾得更緊，比較不會滑掉。", prices: [16, 32, 52] },
  { id: "steady", name: "穩繩", desc: "送到洞口時比較不容易晃掉。", prices: [14, 28, 46] },
  { id: "swing", name: "甩勾爪", desc: "甩出去擺得更遠，比較容易勾到旁邊的娃娃。", prices: [18, 36, 58] },
];

const MAP_ZONES = [
  { title: "新手巷", ids: [1, 2, 3, 4] },
  { title: "絨毛街", ids: [5, 6, 7, 8] },
  { shop: true },
  { title: "移動市集", ids: [9, 10, 11, 12, 13, 14] },
  { title: "甩勾塔", ids: [15, 16, 17, 18] },
];

function clampUp(n) {
  return Math.max(0, Math.min(3, Number(n) || 0));
}

function starsCoins(levelId, stars) {
  return 10 + levelId * 2 + stars * 5;
}

function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(saveKey()) || "{}");
    const stars = raw.stars && typeof raw.stars === "object" ? raw.stars : {};
    let coins = Number(raw.coins);
    if (!Number.isFinite(coins)) {
      coins = 0;
      for (const lv of CLAW_LEVELS) {
        const s = Number(stars[lv.id] || 0);
        if (s > 0) coins += starsCoins(lv.id, s);
      }
    }
    return {
      unlocked: Math.max(1, Number(raw.unlocked) || 1),
      stars,
      coins: Math.max(0, coins),
      ups: {
        power: clampUp(raw.ups?.power),
        steady: clampUp(raw.ups?.steady),
        swing: clampUp(raw.ups?.swing),
      },
    };
  } catch {
    return { unlocked: 1, stars: {}, coins: 0, ups: { power: 0, steady: 0, swing: 0 } };
  }
}

function saveProgress(p) {
  localStorage.setItem(saveKey(), JSON.stringify(p));
}

function beep(freq, dur = 0.08, type = "sine") {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = 0.05;
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.stop(audioCtx.currentTime + dur);
  } catch {
    /* ignore */
  }
}

function ensureRenderer() {
  const canvas = $("#claw-canvas");
  if (!canvas) return false;
  if (renderer) return true;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1430);
  scene.environment = plushEnvironment(renderer);
  camera = new THREE.PerspectiveCamera(52, 1, 0.1, 40);
  clock = new THREE.Clock();
  buildMachine();
  window.addEventListener("resize", resize);
  return true;
}

function plushEnvironment(gl) {
  const pmrem = new THREE.PMREMGenerator(gl);
  const env = new THREE.Scene();
  env.add(new THREE.HemisphereLight(0xfff6ee, 0x8a7a90, 1.1));
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(6, 6, 6),
    new THREE.MeshStandardMaterial({ color: 0x6d625c, roughness: 1, side: THREE.BackSide }),
  );
  env.add(room);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  lamp.position.set(1.6, 2.2, 1.4);
  env.add(lamp);
  const tex = pmrem.fromScene(env, 0.06).texture;
  pmrem.dispose();
  room.geometry.dispose();
  room.material.dispose();
  lamp.geometry.dispose();
  lamp.material.dispose();
  return tex;
}

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08, ...extra });
}

function makeFlatProng(material) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.006, 0.01);
  shape.bezierCurveTo(0.01, -0.055, 0.034, -0.13, 0.078, -0.205);
  shape.bezierCurveTo(0.112, -0.268, 0.086, -0.335, 0.03, -0.378);
  shape.quadraticCurveTo(0.012, -0.4, -0.004, -0.392);
  shape.bezierCurveTo(0.028, -0.342, 0.05, -0.278, 0.036, -0.21);
  shape.bezierCurveTo(0.012, -0.135, -0.008, -0.06, -0.02, 0.01);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.009,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0016,
    bevelSegments: 1,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.0045);
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.y = Math.PI / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildMachine() {
  const hemi = new THREE.HemisphereLight(0xfff1dd, 0x3a2a55, 1.05);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffffff, 1.15);
  dir.position.set(2.2, 4.2, 2.4);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  scene.add(dir);
  scene.add(new THREE.AmbientLight(0xffe6f2, 0.28));
  const fill = new THREE.DirectionalLight(0xdde7ff, 0.55);
  fill.position.set(-2.4, 2.2, -1.6);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffe6cf, 1.25);
  rim.position.set(-0.8, 2.1, -2.4);
  scene.add(rim);
  const clawLight = new THREE.PointLight(0xfff4dd, 1.15, 4.2);
  clawLight.position.set(0.2, 2.05, 0.85);
  scene.add(clawLight);
  const clawFill = new THREE.PointLight(0xd8e8ff, 0.7, 3.4);
  clawFill.position.set(-0.4, 1.7, 1.1);
  scene.add(clawFill);

  const cabMat = mat(0xe85d8a, { roughness: 0.38 });
  const cabParts = [
    [2.34, 0.08, 1.94, 0, -0.76, 0],
    [0.08, 0.68, 1.94, -1.13, -0.4, 0],
    [0.08, 0.68, 1.94, 1.13, -0.4, 0],
    [2.34, 0.68, 0.08, 0, -0.4, -0.93],
    [2.34, 0.68, 0.08, 0, -0.4, 0.93],
  ];
  for (const [w, h, d, x, y, z] of cabParts) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cabMat);
    part.position.set(x, y, z);
    part.castShadow = true;
    part.receiveShadow = true;
    scene.add(part);
  }
  const prizeDoor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.04), mat(0x2a1a22, { roughness: 0.35, metalness: 0.2 }));
  prizeDoor.position.set(CHUTE.x, -0.38, 0.98);
  scene.add(prizeDoor);
  const doorLip = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.06), mat(0xf2c14e, { metalness: 0.45, roughness: 0.3 }));
  doorLip.position.set(CHUTE.x, -0.18, 0.99);
  scene.add(doorLip);

  const hx0 = CHUTE.x - HOLE_HALF;
  const hx1 = CHUTE.x + HOLE_HALF;
  const hz0 = CHUTE.z - HOLE_HALF;
  const hz1 = CHUTE.z + HOLE_HALF;
  const floorMat = mat(0xf3c6d8, { roughness: 0.42 });
  const floorBits = [
    [1.15 - hx1, 0.08, 1.9, (hx1 + 1.15) / 2, -0.04, 0],
    [hx0 + 1.15, 0.08, 1.9, (-1.15 + hx0) / 2, -0.04, 0],
    [hx1 - hx0, 0.08, hz0 + 0.95, CHUTE.x, -0.04, (-0.95 + hz0) / 2],
    [hx1 - hx0, 0.08, 0.95 - hz1, CHUTE.x, -0.04, (hz1 + 0.95) / 2],
  ];
  for (const [w, h, d, x, y, z] of floorBits) {
    const bit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), floorMat);
    bit.position.set(x, y, z);
    bit.receiveShadow = true;
    scene.add(bit);
  }

  const deckMat = mat(0xffe8f2, { roughness: 0.48 });
  const deckBits = [
    [1.02 - hx1, 0.04, 1.62, (hx1 + 1.02) / 2, 0.0, 0],
    [hx0 + 1.02, 0.04, 1.62, (-1.02 + hx0) / 2, 0.0, 0],
    [hx1 - hx0, 0.04, hz0 + 0.81, CHUTE.x, 0.0, (-0.81 + hz0) / 2],
    [hx1 - hx0, 0.04, 0.81 - hz1, CHUTE.x, 0.0, (hz1 + 0.81) / 2],
  ];
  for (const [w, h, d, x, y, z] of deckBits) {
    const bit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), deckMat);
    bit.position.set(x, y, z);
    bit.receiveShadow = true;
    scene.add(bit);
  }

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbfe7ff,
    transparent: true,
    opacity: 0.14,
    roughness: 0.05,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const walls = [
    [2.12, 2.12, 0.04, 0, 1.06, -0.84],
    [0.04, 2.12, 1.7, -1.06, 1.06, 0],
    [0.04, 2.12, 1.7, 1.06, 1.06, 0],
    [2.12, 2.12, 0.03, 0, 1.06, 0.86],
  ];
  for (const [w, h, d, x, y, z] of walls) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
    wall.position.set(x, y, z);
    scene.add(wall);
  }

  const frame = mat(0xff7aa2);
  const posts = [
    [-1.08, 1.08, -0.86],
    [1.08, 1.08, -0.86],
    [-1.08, 1.08, 0.86],
    [1.08, 1.08, 0.86],
  ];
  for (const [x, y, z] of posts) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.16, 0.08), frame);
    p.position.set(x, y, z);
    scene.add(p);
  }
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(2.28, 0.06, 1.86),
    new THREE.MeshStandardMaterial({
      color: 0xff8fb3,
      transparent: true,
      opacity: 0.22,
      roughness: 0.15,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );
  roof.position.y = 2.18;
  scene.add(roof);

  const metal = mat(0xc5ccd6, { metalness: 0.72, roughness: 0.28 });
  const rimH = 0.035;
  const rimT = 0.045;
  const rimOuter = HOLE_HALF * 2 + rimT * 2;
  const rims = [
    [rimOuter, rimH, rimT, CHUTE.x, 0.03, CHUTE.z - HOLE_HALF - rimT / 2],
    [rimOuter, rimH, rimT, CHUTE.x, 0.03, CHUTE.z + HOLE_HALF + rimT / 2],
    [rimT, rimH, HOLE_HALF * 2, CHUTE.x - HOLE_HALF - rimT / 2, 0.03, CHUTE.z],
    [rimT, rimH, HOLE_HALF * 2, CHUTE.x + HOLE_HALF + rimT / 2, 0.03, CHUTE.z],
  ];
  for (const [w, h, d, x, y, z] of rims) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metal);
    rim.position.set(x, y, z);
    rim.castShadow = true;
    scene.add(rim);
  }
  const shaftDark = new THREE.MeshBasicMaterial({ color: 0x14100e });
  const shaftLit = new THREE.MeshBasicMaterial({ color: 0x4a3b32 });
  const shaftWalls = [
    [HOLE_HALF * 2, 0.5, 0.02, CHUTE.x, -0.22, CHUTE.z - HOLE_HALF],
    [HOLE_HALF * 2, 0.5, 0.02, CHUTE.x, -0.22, CHUTE.z + HOLE_HALF],
    [0.02, 0.5, HOLE_HALF * 2, CHUTE.x - HOLE_HALF, -0.22, CHUTE.z],
    [0.02, 0.5, HOLE_HALF * 2, CHUTE.x + HOLE_HALF, -0.22, CHUTE.z],
  ];
  shaftWalls.forEach(([w, h, d, x, y, z], i) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), i < 2 ? shaftDark : shaftLit);
    wall.position.set(x, y, z);
    scene.add(wall);
  });
  const shaftFloor = new THREE.Mesh(
    new THREE.BoxGeometry(HOLE_HALF * 2, 0.03, HOLE_HALF * 2),
    new THREE.MeshBasicMaterial({ color: 0x050403 }),
  );
  shaftFloor.position.set(CHUTE.x, -0.48, CHUTE.z);
  scene.add(shaftFloor);
  const innerLip = new THREE.MeshBasicMaterial({ color: 0x0c0908 });
  const lips = [
    [HOLE_HALF * 2, 0.05, 0.018, CHUTE.x, -0.01, CHUTE.z - HOLE_HALF + 0.01],
    [HOLE_HALF * 2, 0.05, 0.018, CHUTE.x, -0.01, CHUTE.z + HOLE_HALF - 0.01],
    [0.018, 0.05, HOLE_HALF * 2, CHUTE.x - HOLE_HALF + 0.01, -0.01, CHUTE.z],
    [0.018, 0.05, HOLE_HALF * 2, CHUTE.x + HOLE_HALF - 0.01, -0.01, CHUTE.z],
  ];
  for (const [w, h, d, x, y, z] of lips) {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), innerLip);
    lip.position.set(x, y, z);
    scene.add(lip);
  }
  const flapPivot = new THREE.Group();
  flapPivot.position.set(CHUTE.x, 0.012, CHUTE.z - HOLE_HALF);
  const flap = new THREE.Mesh(
    new THREE.BoxGeometry(HOLE_HALF * 1.78, 0.008, HOLE_HALF * 1.72),
    new THREE.MeshStandardMaterial({
      color: 0xeaf7ff,
      transparent: true,
      opacity: 0.16,
      roughness: 0.08,
      metalness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  flap.position.z = HOLE_HALF;
  flapPivot.add(flap);
  scene.add(flapPivot);
  machineChuteFlap = flapPivot;

  const railMat = mat(0xd9dee8, { metalness: 0.55, roughness: 0.28 });
  for (const x of [-0.98, 0.98]) {
    const railZ = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.72), railMat);
    railZ.position.set(x, GANTRY_Y + 0.08, 0);
    scene.add(railZ);
  }
  const railX = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.05, 0.06), railMat);
  railX.position.y = GANTRY_Y + 0.08;
  scene.add(railX);
  playRailX = railX;
  const led = new THREE.Mesh(
    new THREE.BoxGeometry(2.05, 0.03, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffd56a, emissiveIntensity: 1.4 }),
  );
  led.position.set(0, 2.1, 0.8);
  scene.add(led);

  const trolley = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.11, 0.24),
    new THREE.MeshPhongMaterial({ color: 0xc5ccd6, specular: 0xffffff, shininess: 80 }),
  );
  trolley.add(box);
  scene.add(trolley);

  const cableMat = new THREE.MeshPhongMaterial({ color: 0x1a1c20, specular: 0x3a3e46, shininess: 22 });
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 10), cableMat);
  scene.add(cable);

  const claw = new THREE.Group();
  const chrome = new THREE.MeshPhongMaterial({
    color: 0xeef3fa,
    specular: 0xffffff,
    shininess: 120,
  });
  const steel = new THREE.MeshPhongMaterial({
    color: 0xb4becb,
    specular: 0xe8eef6,
    shininess: 84,
  });
  const dark = new THREE.MeshPhongMaterial({
    color: 0x22252b,
    specular: 0x555960,
    shininess: 36,
  });
  const topCan = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.05, 24), chrome);
  topCan.position.y = 0.1;
  topCan.castShadow = true;
  claw.add(topCan);
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.11, 28), chrome);
  housing.position.y = 0.028;
  housing.castShadow = true;
  claw.add(housing);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.028, 24), dark);
  band.position.y = 0.028;
  claw.add(band);
  for (let i = 0; i < 4; i++) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.048, 0.01), dark);
    const a = (i * Math.PI) / 2 + 0.2;
    slot.position.set(Math.cos(a) * 0.06, 0.03, Math.sin(a) * 0.06);
    slot.lookAt(0, 0.03, 0);
    claw.add(slot);
  }
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.022, 24), steel);
  collar.position.y = -0.038;
  claw.add(collar);
  for (let i = 0; i < 5; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 8, 16), cableMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = 0.14 + i * 0.016;
    claw.add(coil);
  }

  const fingers = [];
  for (let i = 0; i < 3; i++) {
    const mount = new THREE.Group();
    mount.rotation.y = (i * Math.PI * 2) / 3;
    const finger = new THREE.Group();
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.046, 12), steel);
    pin.rotation.z = Math.PI / 2;
    pin.castShadow = true;
    finger.add(pin);
    const rodA = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.078, 0.008), steel);
    rodA.position.set(-0.012, -0.012, 0.028);
    rodA.rotation.x = -0.55;
    finger.add(rodA);
    const rodB = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.008), steel);
    rodB.position.set(0.012, -0.018, 0.034);
    rodB.rotation.x = -0.42;
    finger.add(rodB);
    finger.add(makeFlatProng(chrome));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), chrome);
    tip.scale.set(0.55, 0.7, 1.45);
    tip.position.set(0, -0.392, 0.02);
    tip.castShadow = true;
    finger.add(tip);
    finger.rotation.x = CLAW_OPEN;
    mount.add(finger);
    claw.add(mount);
    fingers.push(finger);
  }
  claw.scale.setScalar(CLAW_SCALE);
  scene.add(claw);

  const aim = new THREE.Mesh(
    new THREE.RingGeometry(0.12, 0.16, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  );
  aim.rotation.x = -Math.PI / 2;
  aim.position.y = 0.03;
  scene.add(aim);

  machine = { trolley, cable, claw, fingers, aim, railX };
}

/** @type {any} */
let machine = null;
/** @type {THREE.Mesh | null} */
let playRailX = null;
/** @type {THREE.Mesh | null} */
let machineChuteFlap = null;

function presetCamPose(mode, portrait) {
  if (mode === "front") return { x: 0, y: portrait ? 2.2 : 1.95, z: portrait ? 3.4 : 2.95 };
  if (mode === "side") return { x: portrait ? 3.35 : 2.9, y: portrait ? 2.1 : 1.85, z: 0.08 };
  return { x: portrait ? 2.2 : 1.95, y: portrait ? 2.95 : 2.65, z: portrait ? 2.55 : 2.25 };
}

function setCam() {
  if (!camera) return;
  const portrait = camera.aspect < 0.85;
  if (camMode !== "free") {
    const p = presetCamPose(camMode, portrait);
    camYaw = Math.atan2(p.x, p.z);
    camRadius = Math.hypot(p.x, p.z) || 3;
    camHeight = p.y;
  }
  camera.position.set(Math.sin(camYaw) * camRadius, camHeight, Math.cos(camYaw) * camRadius);
  camera.lookAt(0, 0.7, 0);
}

function resize() {
  const wrap = $("#claw-canvas-wrap");
  const canvas = $("#claw-canvas");
  if (!wrap || !canvas || !renderer || !camera) return;
  const w = Math.max(240, wrap.clientWidth);
  const h = Math.max(240, wrap.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function clearPrizes() {
  if (!play?.prizes) return;
  for (const p of play.prizes) {
    scene.remove(p.mesh);
    p.mesh.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}

function spawnLevel(level) {
  clearPrizes();
  const prizes = level.prizes.map((spec, i) => {
    const mesh = createPlush(spec.kind, spec.color, spec.s || 1, seriesId);
    const r = plushRadius(spec.s || 1);
    const y = spec.y != null ? spec.y : FLOOR_Y;
    mesh.position.set(spec.x, y, spec.z);
    mesh.rotation.y = ((i % 5) - 2) * 0.14;
    scene.add(mesh);
    return {
      id: i,
      kind: spec.kind,
      ear: dollOf(seriesId, spec.kind).ear,
      color: spec.color,
      target: !!spec.target,
      s: spec.s || 1,
      r,
      x: spec.x,
      y,
      z: spec.z,
      vx: 0,
      vy: 0,
      vz: 0,
      held: false,
      gone: false,
      fingerHits: [false, false, false],
      contactDepth: [0, 0, 0],
      partHits: { body: 0, head: 0, ear: 0 },
      squash: 1,
      press: 0,
      mesh,
      originX: spec.x,
      originZ: spec.z,
      move: spec.move || null,
      moveT: spec.move?.phase || 0,
      droppedFree: false,
    };
  });

  play = {
    level,
    prizes,
    triesLeft: level.tries,
    got: 0,
    wasted: 0,
    phase: "idle",
    t: 0,
    trolleyX: HOME.x,
    trolleyZ: HOME.z,
    clawX: HOME.x,
    clawZ: HOME.z,
    clawY: GANTRY_Y - CLAW_REST,
    hangVX: 0,
    hangVZ: 0,
    dropVy: 0,
    dropBlocked: 0,
    dropContact: 0,
    open: CLAW_OPEN,
    heldId: -1,
    grip: 0,
    holdOpen: 0.22,
    slip: 0,
    holdKind: "",
    heldDropped: false,
    ended: false,
  };
  play.ups = loadProgress().ups;
  play.lastMoveX = 0;
  play.lastMoveZ = 1;
  camMode = level.camHint || "iso";
  syncCamButtons();
  updateHud();
  $("#claw-msg").textContent = rewriteClawText(level.hint);
}

function prizeCounts(level, prize) {
  if (!prize.target) return false;
  if (level.targetKind && prize.kind !== level.targetKind) return false;
  if (level.targetColor && prize.color !== level.targetColor) return false;
  return true;
}

function updateHud() {
  if (!play) return;
  $("#claw-hud-level").textContent = play.level.practice
    ? `${seriesById(seriesId).name} · ${play.level.name}`
    : `第 ${play.level.id} 關 · ${rewriteClawText(play.level.name)}`;
  $("#claw-hud-goal").textContent = `${rewriteClawText(play.level.goal)}　${play.got}/${play.level.need}`;
  $("#claw-hud-tries").textContent = `剩餘 ${play.triesLeft} 次`;
  syncGrabButtons();
}

function syncGrabButtons() {
  const closeBtn = $("#btn-claw-close");
  if (closeBtn) closeBtn.disabled = !play || play.ended || play.phase !== "drop";
}

function syncCamButtons() {
  document.querySelectorAll("[data-claw-cam]").forEach((btn) => {
    btn.classList.toggle("claw-cam-active", btn.getAttribute("data-claw-cam") === camMode);
  });
}

function inputVec() {
  let x = keys.x + joy.x;
  let z = keys.z + joy.z;
  const m = Math.hypot(x, z);
  if (m > 1) {
    x /= m;
    z /= m;
  }
  const fx = -Math.sin(camYaw);
  const fz = -Math.cos(camYaw);
  const rx = Math.cos(camYaw);
  const rz = -Math.sin(camYaw);
  return { x: x * rx - z * fx, z: x * rz - z * fz };
}

function moveGantry(dt) {
  if (!play || play.phase !== "idle") return;
  const v = inputVec();
  const sp = play.level.speed;
  play.trolleyX = THREE.MathUtils.clamp(play.trolleyX + v.x * sp * dt, -BOUNDS.x, BOUNDS.x);
  play.trolleyZ = THREE.MathUtils.clamp(play.trolleyZ + v.z * sp * dt, -BOUNDS.z, BOUNDS.z);
  if (v.x || v.z) {
    play.lastMoveX = v.x;
    play.lastMoveZ = v.z;
  }
}

function stepHang(dt) {
  if (!play) return;
  const cable = Math.max(0.16, GANTRY_Y - play.clawY);
  const k = 16 / cable;
  const damp = play.phase === "drop" || play.phase === "close" ? 5.4 : 7.2;
  play.hangVX += (play.trolleyX - play.clawX) * k * dt;
  play.hangVZ += (play.trolleyZ - play.clawZ) * k * dt;
  play.hangVX *= Math.exp(-damp * dt);
  play.hangVZ *= Math.exp(-damp * dt);
  play.clawX = THREE.MathUtils.clamp(play.clawX + play.hangVX * dt, -BOUNDS.x, BOUNDS.x);
  play.clawZ = THREE.MathUtils.clamp(play.clawZ + play.hangVZ * dt, -BOUNDS.z, BOUNDS.z);
}

function setPhase(phase) {
  play.phase = phase;
  play.t = 0;
  if (phase === "drop") {
    play.dropVy = 0.18;
    play.dropBlocked = 0;
    play.dropContact = 0;
    const keep = 0.68 + 0.08 * (play.ups?.swing || 0);
    play.hangVX *= keep;
    play.hangVZ *= keep;
    $("#claw-msg").textContent = play.swingDrop
      ? "甩勾下降中，爪子還在晃，可按合爪。"
      : "下降中，可按合爪提早合攏。";
  }
  syncGrabButtons();
}

function tryGrab() {
  if (!play || play.ended || play.phase !== "idle") return;
  if (play.triesLeft <= 0) return;
  play.triesLeft -= 1;
  play.grip = 0;
  for (const p of play.prizes) {
    p.contactDepth = [0, 0, 0];
    p.partHits = { body: 0, head: 0, ear: 0 };
    p.press = 0;
  }
  updateHud();
  beep(420, 0.06);
  setPhase("drop");
}

function tryClose() {
  if (!play || play.ended || play.phase !== "drop") return;
  play.dropVy = 0;
  beep(360, 0.05);
  setPhase("close");
  $("#claw-msg").textContent = "爪子合攏中…";
}

function onGrabAction() {
  if (play?.phase === "drop") tryClose();
  else tryGrab();
}

function trySwingGrab() {
  if (!play || play.ended) return;
  if (play.phase === "drop") {
    tryClose();
    return;
  }
  if (play.phase !== "idle" || play.triesLeft <= 0) return;
  const boost = 1.35 + 0.22 * (play.ups?.swing || 0);
  play.hangVX += (play.lastMoveX || 0) * boost;
  play.hangVZ += (play.lastMoveZ || 1) * boost;
  play.swingDrop = true;
  tryGrab();
  play.swingDrop = false;
}

function prizeSpheres(p) {
  const s = p.s;
  const yaw = p.mesh?.rotation.y || 0;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const place = (lx, ly, lz, r, part) => ({
    x: p.x + lx * cy + lz * sy,
    y: p.y + ly,
    z: p.z - lx * sy + lz * cy,
    r,
    part,
  });
  const list = [
    place(0, 0.13 * s, 0, 0.15 * s, "body"),
    place(0, 0.41 * s, 0.02 * s, 0.23 * s, "head"),
    place(-0.15 * s, 0.14 * s, 0.03 * s, 0.055 * s, "body"),
    place(0.15 * s, 0.14 * s, 0.03 * s, 0.055 * s, "body"),
  ];
  if (p.ear === "tall") {
    list.push(place(-0.08 * s, 0.74 * s, 0, 0.09 * s, "ear"));
    list.push(place(0.08 * s, 0.74 * s, 0, 0.09 * s, "ear"));
  } else if (p.ear === "long") {
    list.push(place(-0.32 * s, 0.36 * s, 0, 0.11 * s, "ear"));
    list.push(place(0.32 * s, 0.36 * s, 0, 0.11 * s, "ear"));
  } else if (p.ear === "pony") {
    list.push(place(-0.09 * s, 0.6 * s, 0, 0.055 * s, "ear"));
    list.push(place(0.09 * s, 0.6 * s, 0, 0.055 * s, "ear"));
  } else {
    list.push(place(-0.13 * s, 0.58 * s, 0, 0.07 * s, "ear"));
    list.push(place(0.13 * s, 0.58 * s, 0, 0.07 * s, "ear"));
  }
  return list;
}

function fingerWorldPoints(radius = FINGER_R) {
  const pts = [];
  if (!machine) return pts;
  machine.claw.updateMatrixWorld(true);
  machine.fingers.forEach((finger, fi) => {
    for (const loc of _fingerLocal) {
      _v.set(loc[0], loc[1], loc[2]);
      finger.localToWorld(_v);
      pts.push({ x: _v.x, y: _v.y, z: _v.z, r: radius, finger: fi });
    }
  });
  return pts;
}

function prizeUnderClaw() {
  let best = null;
  let bestD = 0.36;
  for (const p of play.prizes) {
    if (p.gone) continue;
    const d = Math.hypot(p.x - play.clawX, p.z - play.clawZ);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

function gripOpenFor(p) {
  return THREE.MathUtils.clamp(0.12 + 0.08 * p.s, 0.18, 0.26);
}

function holdHang(p) {
  const firm = play.holdKind === "firm";
  return HOLD_DROP + (firm ? 0 : 0.03) + 0.52 * p.s;
}

function separatePrizeFromClaw(p, indent = HOLD_INDENT, held = false) {
  const samples = fingerWorldPoints(FINGER_VIS_R);
  for (let iter = 0; iter < 3; iter++) {
    let down = 0;
    const hubY = play.clawY - 0.04;
    for (const sph of prizeSpheres(p)) {
      if (sph.part === "ear") continue;
      const dx = sph.x - play.clawX;
      const dy = sph.y - hubY;
      const dz = sph.z - play.clawZ;
      const dist = Math.hypot(dx, dy, dz) || 0.0001;
      const min = sph.r + HUB_R * 0.82;
      if (dist < min) down = Math.max(down, min - dist);
    }
    for (const s of samples) {
      for (const sph of prizeSpheres(p)) {
        const dx = sph.x - s.x;
        const dy = sph.y - s.y;
        const dz = sph.z - s.z;
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        const min = sph.r + s.r - indent;
        if (dist >= min) continue;
        const push = min - dist;
        if (held) {
          down = Math.max(down, push * 0.85);
        } else {
          p.x += (dx / dist) * push * 0.62;
          p.y += (dy / dist) * push * 0.28;
          p.z += (dz / dist) * push * 0.62;
        }
      }
    }
    if (held) {
      p.x += (play.clawX - p.x) * 0.55;
      p.z += (play.clawZ - p.z) * 0.55;
    } else if (down > 0) {
      p.y -= Math.min(0.05, down);
    }
  }
}

function tipMinY() {
  const pts = fingerWorldPoints();
  let min = 9;
  for (const p of pts) min = Math.min(min, p.y);
  return min;
}

function clampClawAboveFloor() {
  if (!machine || !play) return;
  syncMachine();
  const tipY = tipMinY();
  const minTip = FLOOR_Y + FINGER_R * 0.35;
  if (tipY < minTip) play.clawY += minTip - tipY;
}

function restClawY() {
  return GANTRY_Y - CLAW_REST;
}

function restClawOnPrize(p, sph, holdClaw = true) {
  const hubY = play.clawY - 0.05;
  const dx = sph.x - play.clawX;
  const dy = sph.y - hubY;
  const dz = sph.z - play.clawZ;
  const dist = Math.hypot(dx, dy, dz) || 0.0001;
  const min = sph.r + HUB_R;
  if (dist >= min) return false;
  const overlap = min - dist;
  if (holdClaw) {
    const restHub = sph.y + sph.r + HUB_R * 0.2;
    play.clawY += Math.max(overlap, restHub - hubY);
  }
  p.press = Math.max(p.press || 0, overlap);
  p.squash = Math.max(0.72, (p.squash || 1) - overlap * 0.85);
  return true;
}

function liftClawClearOfPrizes() {
  const samples = fingerWorldPoints(FINGER_VIS_R);
  let lift = 0;
  const hubY = play.clawY - 0.05;
  for (const p of play.prizes) {
    if (p.gone || p.held) continue;
    for (const sph of prizeSpheres(p)) {
      const hubDist = Math.hypot(sph.x - play.clawX, sph.y - hubY, sph.z - play.clawZ) || 0.0001;
      const hubMin = sph.r + HUB_R;
      if (hubDist < hubMin) lift = Math.max(lift, hubMin - hubDist);
      for (const s of samples) {
        const dist = Math.hypot(sph.x - s.x, sph.y - s.y, sph.z - s.z) || 0.0001;
        const min = sph.r + s.r;
        if (dist < min) lift = Math.max(lift, min - dist);
      }
    }
  }
  if (lift > 0) {
    play.clawY = Math.min(restClawY(), play.clawY + lift);
    return true;
  }
  return false;
}

function noteFingerHit(p, finger, push, part) {
  p.fingerHits[finger] = true;
  p.contactDepth[finger] = Math.max(p.contactDepth[finger] || 0, push);
  if (!p.partHits) p.partHits = { body: 0, head: 0, ear: 0 };
  if (part) p.partHits[part] = (p.partHits[part] || 0) + 1;
  p.press = Math.max(p.press || 0, push);
  p.squash = Math.max(0.62, 1 - (p.press || 0) * 2.1);
}

function measureGrab(p) {
  const hits = p.fingerHits.filter(Boolean).length;
  const depth = (p.contactDepth[0] + p.contactDepth[1] + p.contactDepth[2]) / 3;
  const d = Math.hypot(p.x - play.clawX, p.z - play.clawZ);
  const center = THREE.MathUtils.clamp(1 - d / 0.3, 0, 1);
  const parts = p.partHits || { body: 0, head: 0, ear: 0 };
  let wrap = (hits / 3) * 0.4 + Math.min(1, depth / 0.05) * 0.2 + center * 0.16;
  if (parts.body > 0) wrap += 0.16;
  else if (parts.head > 0) wrap += 0.08;
  if (hits <= 1) wrap = Math.min(wrap, 0.28);
  if (parts.body === 0 && parts.head === 0) wrap = Math.min(wrap, 0.26);
  if (parts.body === 0) wrap *= 0.84;
  wrap *= play.level.strength * (1 + 0.07 * (play.ups?.power || 0));
  const swingSp = Math.hypot(play.hangVX, play.hangVZ);
  if (hits >= 1 && swingSp > 0.22) wrap += 0.05 + 0.025 * (play.ups?.swing || 0);
  let kind = "miss";
  if (hits >= 1 && wrap >= 0.18 && wrap < 0.32) kind = "hook";
  else if (wrap >= 0.32 && wrap < 0.48) kind = "shallow";
  else if (wrap >= 0.48 && wrap < 0.62) kind = "loose";
  else if (wrap >= 0.62 && hits >= 2) kind = "firm";
  return { wrap, hits, d, depth, kind };
}

function measureGrip(p) {
  return measureGrab(p).wrap;
}

function applyPlushShape(p) {
  const squash = p.squash || 1;
  const press = Math.max(p.press || 0, 1 - squash);
  const grip = play.grip || 0.62;
  const pinch = p.held ? 0.4 + (1 - grip) * 0.1 : Math.min(0.26, press * 0.7);
  const bulge = p.held ? 0.2 : Math.min(0.24, press * 0.62);
  const y = p.held ? 0.97 : squash;
  p.mesh.scale.set(p.s * (1 + bulge - pinch), p.s * y, p.s * (1 + bulge * 0.55 - pinch * 0.12));
  const head = p.mesh.getObjectByName("head");
  const body = p.mesh.getObjectByName("body");
  if (head) {
    const hy = p.held ? 0.96 : Math.max(0.7, 1 - press * 0.9);
    head.scale.set(1 - pinch * 0.18, hy, 1 - pinch * 0.28);
  }
  if (body) {
    const by = 0.95 * (p.held ? 0.98 : Math.max(0.74, squash));
    body.scale.set(1.05 - pinch * 0.22, by, 0.95 - pinch * 0.3);
  }
}

function collideDrop() {
  const samples = fingerWorldPoints(FINGER_VIS_R);
  let blocked = false;
  let fingerLift = 0;
  for (const p of play.prizes) {
    if (p.gone || p.held) continue;
    p.fingerHits = [false, false, false];
    p.partHits = { body: 0, head: 0, ear: 0 };
    const spheres = prizeSpheres(p);
    for (const sph of spheres) {
      if (sph.part !== "ear" && restClawOnPrize(p, sph)) blocked = true;
    }
    for (const s of samples) {
      for (const sph of spheres) {
        const dx = sph.x - s.x;
        const dy = sph.y - s.y;
        const dz = sph.z - s.z;
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        const min = sph.r + s.r;
        if (dist >= min) continue;
        const push = min - dist;
        noteFingerHit(p, s.finger, push, sph.part);
        const nx = dx / dist;
        const nz = dz / dist;
        p.x += nx * push * 0.06;
        p.z += nz * push * 0.06;
        if (sph.part !== "ear") {
          fingerLift = Math.max(fingerLift, push);
          blocked = true;
        }
      }
    }
  }
  if (fingerLift > 0) play.clawY += fingerLift;
  for (const p of play.prizes) {
    if (p.gone || p.held) continue;
    separatePrizeFromClaw(p, 0.02);
  }
  if (blocked) syncMachine();
  return blocked;
}

function collideClawPrizes() {
  const samples = fingerWorldPoints();
  if (!samples.length) return;
  const pad = 0.02 * play.level.strength;
  const hover = play.phase === "idle" || play.phase === "home" || play.phase === "reset" || play.phase === "open";
  if (hover) {
    liftClawClearOfPrizes();
    return;
  }
  for (const p of play.prizes) {
    if (p.gone) continue;
    if (p.held) {
      separatePrizeFromClaw(p, HOLD_INDENT, true);
      continue;
    }
    if (play.phase !== "close") {
      p.fingerHits = [false, false, false];
      p.contactDepth = [0, 0, 0];
      p.partHits = { body: 0, head: 0, ear: 0 };
    }
    const spheres = prizeSpheres(p);
    for (const sph of spheres) restClawOnPrize(p, sph, play.phase === "lift" || play.phase === "toChute");
    for (const s of samples) {
      for (const sph of spheres) {
        const dx = sph.x - s.x;
        const dy = sph.y - s.y;
        const dz = sph.z - s.z;
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        const min = sph.r + s.r + pad;
        if (dist >= min) continue;
        const push = min - dist;
        noteFingerHit(p, s.finger, push, sph.part);
        const nx = dx / dist;
        const nz = dz / dist;
        if (play.phase === "close") {
          p.x += nx * push * 0.22;
          p.z += nz * push * 0.22;
        } else {
          p.x += nx * push * 0.18;
          p.z += nz * push * 0.18;
          p.vx += nx * push * 0.03;
          p.vz += nz * push * 0.03;
        }
      }
    }
    const hits = p.fingerHits.filter(Boolean).length;
    if (play.phase === "close" && hits >= 2) {
      p.x += (play.clawX - p.x) * 0.02;
      p.z += (play.clawZ - p.z) * 0.02;
      p.vx *= 0.72;
      p.vz *= 0.72;
    }
    if (play.phase === "close") separatePrizeFromClaw(p, 0.018);
  }
}

function findGrabTarget() {
  let best = null;
  let bestScore = -1;
  for (const p of play.prizes) {
    if (p.gone || p.held) continue;
    const grab = measureGrab(p);
    const wrapped = play.clawY < p.y + 0.78 * p.s + 0.42;
    if (!wrapped || grab.kind === "miss") continue;
    const score = grab.wrap * 3 + grab.hits - grab.d;
    if (score > bestScore) {
      best = { prize: p, ...grab };
      bestScore = score;
    }
  }
  return best;
}

function dropHeld(msg) {
  const p = play.prizes[play.heldId];
  if (p) {
    p.held = false;
    p.droppedFree = !!p.move;
    p.vy = -0.35;
    p.vx = play.hangVX * 0.45;
    p.vz = play.hangVZ * 0.45;
  }
  play.heldId = -1;
  play.heldDropped = true;
  play.wasted += 1;
  play.holdKind = "";
  $("#claw-msg").textContent = msg;
  beep(180, 0.1, "sawtooth");
}

function releaseHeld(drop = true) {
  if (play.heldId < 0) return;
  const p = play.prizes[play.heldId];
  if (p) {
    p.held = false;
    p.droppedFree = !!p.move;
    if (drop) {
      p.vy = -0.2;
      p.vx = (Math.random() - 0.5) * 0.04;
      p.vz = (Math.random() - 0.5) * 0.04;
    }
  }
  play.heldId = -1;
}

function holeHalf() {
  return HOLE_HALF * Math.min(1.06, play.level.chuteWide) - 0.02;
}

function overHole(p) {
  const half = holeHalf();
  return Math.abs(p.x - CHUTE.x) < half && Math.abs(p.z - CHUTE.z) < half;
}

function inChute(p) {
  return overHole(p) && p.y < 0.18;
}

function bumpChuteRim(p) {
  const half = holeHalf();
  const dx = p.x - CHUTE.x;
  const dz = p.z - CHUTE.z;
  const ax = Math.abs(dx);
  const az = Math.abs(dz);
  const rim = half + p.r * 0.42;
  if (p.y < 0.16 && ax < rim && az < rim && (ax > half || az > half)) {
    if (ax > az) p.vx += Math.sign(dx || 1) * 0.16;
    else p.vz += Math.sign(dz || 1) * 0.16;
    if (machineChuteFlap) machineChuteFlap.rotation.x = 0.85;
  }
}

function settleDeliveries() {
  let gained = 0;
  for (const p of play.prizes) {
    if (p.gone) continue;
    if (inChute(p) && !p.held) {
      p.gone = true;
      p.mesh.visible = false;
      if (prizeCounts(play.level, p)) gained += 1;
      else {
        $("#claw-msg").textContent = `這隻不是目標（${dollOf(seriesId, p.kind).name}），再試試。`;
      }
    }
  }
  if (gained) {
    play.got += gained;
    beep(740, 0.12, "triangle");
    $("#claw-msg").textContent = "夾到了！娃娃掉進出貨口。";
  } else if (play.heldDropped) {
    $("#claw-msg").textContent = "娃娃沒掉進出貨口，再對準試試。";
  }
  updateHud();
  if (play.got >= play.level.need) finishLevel(true);
  else if (play.triesLeft <= 0) finishLevel(false);
}

function starsFor() {
  if (!play) return 0;
  if (play.got < play.level.need) return 0;
  if (play.wasted === 0 && play.triesLeft >= 2) return 3;
  if (play.triesLeft >= 1) return 2;
  return 1;
}

function finishLevel(won) {
  if (!play || play.ended) return;
  play.ended = true;
  const stars = won ? starsFor() : 0;
  let earned = 0;
  if (won && !play.level.practice) {
    const prog = loadProgress();
    const prev = Number(prog.stars[play.level.id] || 0);
    if (prev <= 0) earned = starsCoins(play.level.id, stars);
    else if (stars > prev) earned = (stars - prev) * 5 + 2;
    else earned = 2;
    prog.coins += earned;
    prog.stars[play.level.id] = Math.max(prev, stars);
    prog.unlocked = Math.max(prog.unlocked, Math.min(CLAW_LEVEL_COUNT, play.level.id + 1));
    saveProgress(prog);
  }
  $("#claw-result-title").textContent = won ? (play.level.practice ? "夾到了！" : "過關！") : "再試一次";
  $("#claw-result-detail").textContent = won
    ? play.level.practice
      ? `${dollOf(seriesId, play.level.targetKind).name}夾進洞口了。`
      : `${rewriteClawText(play.level.name)} · ${stars} 星 · 夾到 ${play.got} 隻 · 金幣 +${earned}`
    : `${rewriteClawText(play.level.goal)}。還差一點，調整對準再夾。`;
  const nextBtn = $("#btn-claw-next");
  if (nextBtn) nextBtn.hidden = !!(play.level.practice || !(won && play.level.id < CLAW_LEVEL_COUNT));
  stopLoop();
  deps.showView("clawResult");
}

function pinMovingPrize(p) {
  if (!p.move || p.gone || p.held || p.droppedFree) return;
  p.y = FLOOR_Y;
  p.vy = 0;
  if (p.move.axis === "z") p.x = p.originX;
  else p.z = p.originZ;
}

function stepMovingPrizes(dt) {
  for (const p of play.prizes) {
    if (!p.move || p.gone || p.held) continue;
    if (p.droppedFree) {
      if (!overHole(p) && p.y <= FLOOR_Y + 0.01) p.droppedFree = false;
      else continue;
    }
    p.moveT += dt;
    const w = Math.sin(p.moveT * p.move.speed);
    if (p.move.axis === "z") p.z = p.originZ + w * p.move.amp;
    else p.x = p.originX + w * p.move.amp;
    pinMovingPrize(p);
    p.vx = 0;
    p.vz = 0;
    p.mesh.rotation.y += dt * 0.8;
  }
}

function stepPhysics(dt) {
  const prizes = play.prizes;
  stepMovingPrizes(dt);
  for (const p of prizes) {
    if (p.gone) continue;
    if (p.held) {
      const firm = play.holdKind === "firm";
      const follow = firm ? 16 : 7;
      p.x += (play.clawX - p.x) * Math.min(1, follow * dt);
      p.z += (play.clawZ - p.z) * Math.min(1, follow * dt);
      const hang = holdHang(p);
      p.y += (play.clawY - hang - p.y) * Math.min(1, follow * dt);
      const swing = Math.hypot(play.hangVX, play.hangVZ);
      const decay =
        play.holdKind === "hook" ? 0.55 : play.holdKind === "shallow" ? 0.28 : play.holdKind === "loose" ? 0.12 : 0.035;
      play.grip -=
        dt *
        (decay + swing * (firm ? 0.18 : 0.55)) *
        (1.28 - play.level.strength) *
        (1 - 0.14 * (play.ups?.steady || 0));
      if (play.holdKind === "hook" && play.phase === "lift" && play.t > 0.22) {
        dropHeld("只勾到一點，娃娃滑掉了。");
      } else if (play.phase === "lift" && (play.holdKind === "shallow" || play.grip < 0.4)) {
        dropHeld("夾太淺，升起時滑掉了。");
      } else if (play.phase === "toChute" && (play.holdKind === "loose" || play.grip < 0.5) && (swing > 0.12 || play.grip < 0.42)) {
        dropHeld("移動時晃掉了，要夾更深才穩。");
      } else {
        separatePrizeFromClaw(p, HOLD_INDENT, true);
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.z = firm ? 0 : Math.sin(play.t * 7) * 0.08;
        applyPlushShape(p);
        continue;
      }
    }
    p.vy -= 2.6 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vx *= 0.98;
    p.vz *= 0.98;
    bumpChuteRim(p);
    const fallingIn = overHole(p) && (!p.move || p.droppedFree);
    if (fallingIn && machineChuteFlap) machineChuteFlap.rotation.x = 0.95;
    if (!fallingIn && p.y < FLOOR_Y) {
      p.y = FLOOR_Y;
      p.vy *= -0.18;
      p.vx *= 0.82;
      p.vz *= 0.82;
    }
    if (fallingIn) {
      p.mesh.rotation.x += dt * 2.4;
      p.mesh.rotation.z += dt * 1.6;
    }
    if (fallingIn && p.y < -0.38) {
      p.gone = true;
      p.mesh.visible = false;
      if (prizeCounts(play.level, p)) {
        play.got += 1;
        beep(740, 0.12, "triangle");
        $("#claw-msg").textContent = "夾到了！娃娃掉進出貨口。";
      } else {
        $("#claw-msg").textContent = `這隻不是目標（${dollOf(seriesId, p.kind).name}），再試試。`;
      }
      updateHud();
      if (play.got >= play.level.need) finishLevel(true);
      continue;
    }
    p.x = THREE.MathUtils.clamp(p.x, -BOUNDS.x + 0.05, BOUNDS.x - 0.05);
    p.z = THREE.MathUtils.clamp(p.z, -BOUNDS.z + 0.05, BOUNDS.z - 0.05);
  }
  for (let i = 0; i < prizes.length; i++) {
    for (let j = i + 1; j < prizes.length; j++) {
      const a = prizes[i];
      const b = prizes[j];
      if (a.gone || b.gone || a.held || b.held) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dy, dz) || 0.0001;
      const min = a.r + b.r;
      if (dist < min) {
        const push = (min - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        const aMove = !!a.move && !a.held;
        const bMove = !!b.move && !b.held;
        if (aMove && bMove) continue;
        if (aMove) {
          b.x += nx * push * 2;
          b.y += ny * push * 2;
          b.z += nz * push * 2;
          continue;
        }
        if (bMove) {
          a.x -= nx * push * 2;
          a.y -= ny * push * 2;
          a.z -= nz * push * 2;
          continue;
        }
        a.x -= nx * push;
        a.y -= ny * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.y += ny * push;
        b.z += nz * push;
      }
    }
  }
  if (play.phase !== "drop") {
    collideClawPrizes();
  }
  if (play.phase === "close" && play.t > 0.64) {
    const hit = findGrabTarget();
    if (hit?.prize) {
      hit.prize.held = true;
      play.heldId = hit.prize.id;
      play.grip = hit.wrap;
      play.holdKind = hit.kind;
      play.slip = hit.d;
      play.holdOpen = THREE.MathUtils.clamp(gripOpenFor(hit.prize), 0.18, 0.26);
      beep(520, 0.07);
      $("#claw-msg").textContent =
        hit.kind === "firm"
          ? "三爪夾住了，正在升起…"
          : hit.kind === "loose"
            ? "夾住了，但有點鬆…"
            : hit.kind === "shallow"
              ? "只夾到上半，可能會滑掉…"
              : "只勾到一點…";
    } else {
      play.wasted += 1;
      $("#claw-msg").textContent = "爪子沒夾到娃娃，再對準一點。";
      beep(180, 0.1, "sawtooth");
    }
    setPhase("lift");
  }
  for (const p of prizes) {
    if (p.gone) continue;
    p.x = THREE.MathUtils.clamp(p.x, -BOUNDS.x + 0.05, BOUNDS.x - 0.05);
    p.z = THREE.MathUtils.clamp(p.z, -BOUNDS.z + 0.05, BOUNDS.z - 0.05);
    if (!overHole(p) && p.y < FLOOR_Y) p.y = FLOOR_Y;
    pinMovingPrize(p);
    p.mesh.position.set(p.x, p.y, p.z);
    if (play.phase !== "drop" && play.phase !== "close") {
      p.squash += (1 - (p.squash || 1)) * Math.min(1, 7 * dt);
      p.press = Math.max(0, (p.press || 0) - dt * 0.4);
    }
    if (!p.held) p.mesh.rotation.z *= 0.86;
    applyPlushShape(p);
  }
}

function stepClaw(dt) {
  play.t += dt;
  if (play.phase === "drop") {
    play.dropVy = Math.min(1.05, (play.dropVy || 0.18) + 1.35 * dt);
    const y0 = play.clawY;
    play.clawY -= play.dropVy * dt;
    play.open = CLAW_OPEN;
    syncMachine();
    const supported = collideDrop();
    if (supported) play.dropContact += dt;
    const stalled = supported && play.clawY >= y0 - 0.001;
    play.dropBlocked = stalled ? play.dropBlocked + dt : 0;
    clampClawAboveFloor();
    const tipY = machine ? tipMinY() : play.clawY - 0.28;
    if (tipY <= FLOOR_Y + FINGER_R * 0.4 || play.dropBlocked > 0.14 || play.dropContact > 0.34 || play.t > 3.6) {
      setPhase("close");
      $("#claw-msg").textContent = "爪子合攏中…";
    }
  } else if (play.phase === "close") {
    const near = prizeUnderClaw();
    let target = CLAW_SHUT;
    if (near) target = gripOpenFor(near);
    play.open = THREE.MathUtils.lerp(play.open, target, 1 - Math.exp(-6.2 * dt));
    clampClawAboveFloor();
  } else if (play.phase === "lift") {
    play.open = THREE.MathUtils.lerp(
      play.open,
      play.heldId >= 0 ? play.holdOpen || 0.28 : CLAW_SHUT,
      1 - Math.exp(-8 * dt),
    );
    play.clawY += 0.9 * dt;
    if (play.clawY >= restClawY()) {
      play.clawY = restClawY();
      setPhase(play.heldId >= 0 ? "toChute" : "reset");
    }
  } else if (play.phase === "toChute") {
    if (play.heldId >= 0) {
      play.open = THREE.MathUtils.lerp(play.open, play.holdOpen || 0.22, 1 - Math.exp(-8 * dt));
    }
    const dx = CHUTE.x - play.trolleyX;
    const dz = CHUTE.z - play.trolleyZ;
    const dist = Math.hypot(dx, dz);
    const step = 0.85 * dt;
    if (dist <= step) {
      play.trolleyX = CHUTE.x;
      play.trolleyZ = CHUTE.z;
      const hangOff = Math.hypot(play.clawX - play.trolleyX, play.clawZ - play.trolleyZ);
      if (hangOff < 0.06 || play.t > 1.15) setPhase("open");
    } else {
      play.trolleyX += (dx / dist) * step;
      play.trolleyZ += (dz / dist) * step;
    }
  } else if (play.phase === "open") {
    play.open = THREE.MathUtils.lerp(play.open, CLAW_OPEN, 1 - Math.exp(-10 * dt));
    if (play.t > 0.2 && play.heldId >= 0) {
      play.heldDropped = true;
      releaseHeld(true);
    }
    if (play.t > 2.15) {
      settleDeliveries();
      play.heldDropped = false;
      if (!play.ended) setPhase("home");
    }
  } else if (play.phase === "reset" || play.phase === "home") {
    play.open = CLAW_OPEN;
    const dx = HOME.x - play.trolleyX;
    const dz = HOME.z - play.trolleyZ;
    play.trolleyX += dx * Math.min(1, 3.2 * dt);
    play.trolleyZ += dz * Math.min(1, 3.2 * dt);
    if (Math.hypot(dx, dz) < 0.03 && Math.hypot(play.clawX - HOME.x, play.clawZ - HOME.z) < 0.05) {
      play.trolleyX = HOME.x;
      play.trolleyZ = HOME.z;
      setPhase("idle");
    }
  }
}

function syncMachine() {
  if (!machine || !play) return;
  machine.trolley.position.set(play.trolleyX, GANTRY_Y + 0.02, play.trolleyZ);
  machine.railX.position.z = play.trolleyZ;
  const clawTopY = play.clawY + 0.16;
  _v.set(play.clawX - play.trolleyX, clawTopY - (GANTRY_Y + 0.02), play.clawZ - play.trolleyZ);
  const cableLen = Math.max(0.12, _v.length());
  machine.cable.scale.y = cableLen;
  machine.cable.position.set(
    (play.trolleyX + play.clawX) / 2,
    (GANTRY_Y + 0.02 + clawTopY) / 2,
    (play.trolleyZ + play.clawZ) / 2,
  );
  machine.cable.quaternion.setFromUnitVectors(_up, _v.normalize());
  machine.claw.position.set(play.clawX, play.clawY, play.clawZ);
  machine.claw.rotation.set(0, 0, 0);
  machine.fingers.forEach((f) => {
    f.rotation.x = play.open;
  });
  machine.aim.position.set(play.clawX, 0.03, play.clawZ);
  machine.aim.visible = play.phase === "idle" && !overHole({ x: play.clawX, z: play.clawZ });
  if (machineChuteFlap) {
    machineChuteFlap.rotation.x += (0 - machineChuteFlap.rotation.x) * 0.08;
  }
}

function loop() {
  if (!running) return;
  raf = requestAnimationFrame(loop);
  const dt = Math.min(0.033, clock.getDelta());
  if (play && !play.ended) {
    moveGantry(dt);
    stepHang(dt);
    stepClaw(dt);
    syncMachine();
    stepPhysics(dt);
  }
  setCam();
  renderer.render(scene, camera);
}

function startLoop() {
  if (!ensureRenderer()) return;
  resize();
  running = true;
  clock.getDelta();
  cancelAnimationFrame(raf);
  loop();
}

function stopLoop() {
  running = false;
  cancelAnimationFrame(raf);
}

function renderMapHint() {
  const box = $("#claw-map-hint");
  if (!box) return;
  if (mapPick === -1) {
    box.innerHTML = `<p class="claw-map-hint-title">商人小舖</p>
      <p>用過關金幣強化爪子。再點一次這個據點就能進去。</p>`;
    return;
  }
  if (mapPick <= 0) {
    box.textContent = "點路線上的據點，會先出現關卡提示。";
    return;
  }
  const lv = clawLevelById(mapPick);
  const stars = Number(loadProgress().stars[lv.id] || 0);
  box.innerHTML = `<p class="claw-map-hint-title">第 ${lv.id} 關 · ${rewriteClawText(lv.name)}${stars ? " · " + "★".repeat(stars) : ""}</p>
    <p>目標：${rewriteClawText(lv.goal)}</p>
    <p>${rewriteClawText(lv.hint)}</p>
    <p class="claw-map-hint-go">再點一次這個據點進入關卡。</p>`;
}

function pickMapNode(id) {
  if (mapPick === id) {
    if (id === -1) openShop();
    else startLevel(id);
    return;
  }
  mapPick = id;
  renderMenu();
}

function mapStops() {
  const stops = [];
  for (const zone of MAP_ZONES) {
    if (zone.shop) stops.push({ id: -1, zone: "商人小舖" });
    else for (const id of zone.ids) stops.push({ id, zone: zone.title });
  }
  return stops;
}

function stopPos(i, boardW) {
  const cols = 3;
  const row = Math.floor(i / cols);
  const k = i % cols;
  const col = row % 2 === 0 ? k : cols - 1 - k;
  const margin = Math.max(50, boardW * 0.16);
  const span = boardW - margin * 2;
  return {
    x: margin + (col / (cols - 1)) * span,
    y: 76 + row * 108,
    row,
    col,
  };
}

function roadPath(pts, boardW) {
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.row === b.row) {
      const midX = (a.x + b.x) / 2;
      const bend = a.row % 2 === 0 ? -10 : 10;
      d += ` Q ${midX} ${(a.y + b.y) / 2 + bend}, ${b.x} ${b.y}`;
    } else {
      const side = a.x >= boardW / 2 ? 1 : -1;
      const bulge = Math.min(boardW - 18, Math.max(18, a.x + side * 34));
      d += ` C ${bulge} ${a.y}, ${bulge} ${b.y}, ${b.x} ${b.y}`;
    }
  }
  return d;
}

function renderMenu() {
  const wrap = $("#claw-level-list");
  if (!wrap) return;
  const prog = loadProgress();
  const coinEl = $("#claw-menu-coins");
  if (coinEl) coinEl.textContent = `金幣 ${prog.coins}`;
  const stops = mapStops();
  const boardW = Math.max(280, wrap.clientWidth || 320);
  const pts = stops.map((_, i) => stopPos(i, boardW));
  const boardH = pts[pts.length - 1].y + 64;
  const d = roadPath(pts, boardW);
  wrap.innerHTML = "";
  wrap.style.height = `${boardH}px`;
  wrap.insertAdjacentHTML(
    "beforeend",
    `<svg class="claw-map-road" viewBox="0 0 ${boardW} ${boardH}" aria-hidden="true">
      <path d="${d}" fill="none" stroke="#c9954e" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="#f3d7a0" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="#fff8e6" stroke-width="5" stroke-dasharray="8 11" stroke-linecap="round"/>
    </svg>
    <span class="claw-map-deco claw-map-deco-a"></span>
    <span class="claw-map-deco claw-map-deco-b"></span>
    <span class="claw-map-deco claw-map-deco-c"></span>`,
  );
  let lastZone = "";
  stops.forEach((stop, i) => {
    const p = pts[i];
    if (stop.zone !== lastZone) {
      const tag = document.createElement("span");
      tag.className = "claw-map-zone-tag";
      tag.style.left = `${Math.min(boardW - 78, Math.max(8, p.x - 30))}px`;
      tag.style.top = `${Math.max(8, p.y - 56)}px`;
      tag.textContent = stop.zone;
      wrap.appendChild(tag);
      lastZone = stop.zone;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    const on = mapPick === stop.id ? " claw-map-node-on" : "";
    btn.style.left = `${p.x}px`;
    btn.style.top = `${p.y}px`;
    if (stop.id === -1) {
      btn.className = "claw-map-node claw-map-shop-node" + on;
      btn.setAttribute("aria-label", "商人小舖");
      btn.innerHTML = `<span class="claw-map-num">商</span>`;
    } else {
      const lv = clawLevelById(stop.id);
      const stars = Number(prog.stars[lv.id] || 0);
      btn.className = "claw-map-node" + on;
      btn.setAttribute("aria-label", `第 ${lv.id} 關 ${rewriteClawText(lv.name)}`);
      btn.innerHTML = `<span class="claw-map-num">${lv.id}</span>${stars ? `<span class="claw-map-stars">${"★".repeat(stars)}</span>` : ""}`;
    }
    btn.addEventListener("click", () => pickMapNode(stop.id));
    wrap.appendChild(btn);
  });
  renderMapHint();
}

function openShop() {
  stopLoop();
  renderShop();
  deps.showView("clawShop");
}

function renderShop() {
  const wrap = $("#claw-shop-list");
  const coinEl = $("#claw-shop-coins");
  if (!wrap) return;
  const prog = loadProgress();
  if (coinEl) coinEl.textContent = `金幣 ${prog.coins}`;
  wrap.innerHTML = "";
  for (const item of SHOP_ITEMS) {
    const lv = prog.ups[item.id] || 0;
    const row = document.createElement("div");
    row.className = "claw-shop-item";
    const price = lv >= 3 ? 0 : item.prices[lv];
    row.innerHTML = `<div>
        <p class="claw-shop-name">${item.name}　${"●".repeat(lv)}${"○".repeat(3 - lv)}</p>
        <p class="claw-shop-desc">${item.desc}</p>
      </div>`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-primary claw-shop-buy";
    btn.textContent = lv >= 3 ? "已滿級" : `買 ${price}`;
    btn.disabled = lv >= 3 || prog.coins < price;
    btn.addEventListener("click", () => buyUpgrade(item.id));
    row.appendChild(btn);
    wrap.appendChild(row);
  }
}

function buyUpgrade(id) {
  const item = SHOP_ITEMS.find((it) => it.id === id);
  if (!item) return;
  const prog = loadProgress();
  const lv = prog.ups[id] || 0;
  if (lv >= 3) return;
  const price = item.prices[lv];
  if (prog.coins < price) return;
  prog.coins -= price;
  prog.ups[id] = lv + 1;
  saveProgress(prog);
  renderShop();
}

function loadSeriesId() {
  try {
    const saved = localStorage.getItem(SERIES_KEY);
    if (CLAW_SERIES.some((s) => s.id === saved)) return saved;
  } catch {
    /* ignore */
  }
  return "conan";
}

function saveSeriesId(id) {
  seriesId = id;
  try {
    localStorage.setItem(SERIES_KEY, id);
  } catch {
    /* ignore */
  }
}

function rewriteClawText(text) {
  const n = (kind) => dollOf(seriesId, kind).name;
  const pairs = [
    ["粉紅小豬", n("pig")],
    ["藍色兔子", n("rabbit")],
    ["小藍兔", n("rabbit")],
    ["藍兔", n("rabbit")],
    ["紅兔", n("rabbit")],
    ["黃色小狗", n("dog")],
    ["後排小狗", n("dog")],
    ["大熊", n("bear")],
    ["小熊", n("bear")],
    ["小豬", n("pig")],
    ["兔子", n("rabbit")],
    ["小狗", n("dog")],
    ["熊", n("bear")],
    ["兔", n("rabbit")],
    ["狗", n("dog")],
    ["豬", n("pig")],
  ];
  let out = String(text || "");
  pairs.forEach(([from], i) => {
    out = out.replaceAll(from, `\u0000${i}\u0000`);
  });
  pairs.forEach(([, to], i) => {
    out = out.replaceAll(`\u0000${i}\u0000`, to);
  });
  return out;
}

function renderSeriesList() {
  const wrap = $("#claw-series-list");
  if (!wrap) return;
  wrap.innerHTML = "";
  for (const series of CLAW_SERIES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "claw-series-card";
    btn.innerHTML = `<span class="claw-series-swatch" style="background:${series.swatch}"></span>
      <span><strong>${series.name}</strong><small>${series.blurb}</small></span>`;
    btn.addEventListener("click", () => openClawPick(series.id));
    wrap.appendChild(btn);
  }
}

export function openClawSeries() {
  stopLoop();
  seriesId = loadSeriesId();
  deps.showView("clawSeries");
  renderSeriesList();
}

function openClawPick(id) {
  pickSeriesId = id;
  saveSeriesId(id);
  const series = seriesById(id);
  const title = $("#claw-pick-title");
  const hint = $("#claw-pick-hint");
  if (title) title.textContent = series.name;
  if (hint) hint.textContent = "點一隻娃娃，直接夾牠。也可以用這個系列去闖關。";
  const wrap = $("#claw-pick-list");
  if (wrap) {
    wrap.innerHTML = "";
    for (const kind of ["bear", "rabbit", "dog", "pig"]) {
      const doll = series.dolls[kind];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "claw-pick-card";
      btn.innerHTML = `<span class="claw-series-swatch" style="background:${series.swatch}"></span><strong>${doll.name}</strong><small>夾這隻</small>`;
      btn.addEventListener("click", () => startPractice(kind));
      wrap.appendChild(btn);
    }
  }
  deps.showView("clawPick");
}

function practiceLevel(kind) {
  const name = dollOf(seriesId, kind).name;
  const spots = [
    { kind: "bear", x: -0.16, z: 0.28, s: 1.02 },
    { kind: "rabbit", x: 0.28, z: 0.34, s: 1 },
    { kind: "dog", x: 0.58, z: 0.08, s: 1.02 },
    { kind: "pig", x: 0.08, z: -0.28, s: 1 },
    { kind, x: 0.46, z: -0.22, s: 1.08 },
  ];
  const palettes = {
    conan: { bear: 0x3d6fd8, rabbit: 0xf2a0b8, dog: 0x6fbf78, pig: 0xf4f1ea },
    cinnamon: { bear: 0xfffdf8, rabbit: 0x8ec8f0, dog: 0xffb7c8, pig: 0xf2d48a },
    pony: { bear: 0xb48ae0, rabbit: 0x7ec8f0, dog: 0xff9ec8, pig: 0xf0a04a },
    chiikawa: { bear: 0xfff8f2, rabbit: 0xf6e27a, dog: 0xf4f7fb, pig: 0xf3d56a },
    sumikko: { bear: 0xfffdf8, rabbit: 0x2c3d55, dog: 0xf4f1ea, pig: 0xe7b15a },
  };
  const colors = palettes[seriesId] || palettes.conan;
  return {
    id: 0,
    practice: true,
    name,
    goal: `夾起${name}`,
    hint: `這櫃是${seriesById(seriesId).name}。目標是${name}，夾進洞口就算成功。`,
    tries: 7,
    need: 1,
    strength: 0.94,
    speed: 0.78,
    chuteWide: 1.04,
    camHint: "iso",
    targetKind: kind,
    prizes: spots.map((spot, i) => ({
      kind: spot.kind,
      color: colors[spot.kind],
      x: spot.x,
      z: spot.z,
      s: spot.s,
      target: i === spots.length - 1 || spot.kind === kind,
    })),
  };
}

function startPractice(kind) {
  seriesId = pickSeriesId;
  const level = practiceLevel(kind);
  if (!ensureRenderer()) {
    deps.showWarn("無法開始", "這台裝置暫時開不了 3D 畫面。");
    return;
  }
  spawnLevel(level);
  deps.showView("clawPlay");
  requestAnimationFrame(() => {
    resize();
    startLoop();
  });
}

function renderSeriesChips() {
  const wrap = $("#claw-menu-series-list");
  if (!wrap) return;
  wrap.innerHTML = "";
  for (const series of CLAW_SERIES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "claw-series-chip" + (series.id === seriesId ? " claw-series-chip-on" : "");
    btn.textContent = series.name;
    btn.addEventListener("click", () => {
      saveSeriesId(series.id);
      renderSeriesChips();
      renderMenu();
    });
    wrap.appendChild(btn);
  }
}

export function openClawMenu() {
  stopLoop();
  mapPick = 0;
  seriesId = loadSeriesId();
  const title = $("#claw-menu-series");
  if (title) title.textContent = "3D 夾娃娃";
  deps.showView("clawMenu");
  renderSeriesChips();
  requestAnimationFrame(() => renderMenu());
}

function startLevel(id) {
  const level = clawLevelById(id);
  if (!ensureRenderer()) {
    deps.showWarn("無法開始", "這台裝置暫時開不了 3D 畫面。");
    return;
  }
  spawnLevel(level);
  deps.showView("clawPlay");
  requestAnimationFrame(() => {
    resize();
    startLoop();
  });
}

export function onClawViewChange(name) {
  if (name === "clawPlay") {
    startLoop();
    return;
  }
  stopLoop();
}

function bindOrbit() {
  const canvas = $("#claw-canvas");
  if (!canvas || canvas.dataset.orbitBound === "1") return;
  canvas.dataset.orbitBound = "1";
  let pid = null;
  let lastX = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (!$("#view-claw-play")?.classList.contains("view-active")) return;
    pid = e.pointerId;
    lastX = e.clientX;
    canvas.setPointerCapture(pid);
    canvas.classList.add("claw-orbiting");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (pid !== e.pointerId) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    if (!dx) return;
    camMode = "free";
    camYaw -= dx * 0.008;
    syncCamButtons();
  });
  const end = (e) => {
    if (pid !== e.pointerId) return;
    pid = null;
    canvas.classList.remove("claw-orbiting");
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
}

function bindJoystick() {
  const pad = $("#claw-joystick");
  const knob = $("#claw-joystick-knob");
  if (!pad || pad.dataset.bound === "1") return;
  pad.dataset.bound = "1";
  let pid = null;
  const setFrom = (e) => {
    const r = pad.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let x = (e.clientX - cx) / (r.width * 0.42);
    let z = (e.clientY - cy) / (r.height * 0.42);
    const m = Math.hypot(x, z);
    if (m > 1) {
      x /= m;
      z /= m;
    }
    joy = { x, z };
    if (knob) knob.style.transform = `translate(${x * 28}px, ${z * 28}px)`;
  };
  const end = () => {
    pid = null;
    joy = { x: 0, z: 0 };
    if (knob) knob.style.transform = "translate(0,0)";
  };
  pad.addEventListener("pointerdown", (e) => {
    pid = e.pointerId;
    pad.setPointerCapture(pid);
    setFrom(e);
  });
  pad.addEventListener("pointermove", (e) => {
    if (pid === e.pointerId) setFrom(e);
  });
  pad.addEventListener("pointerup", end);
  pad.addEventListener("pointercancel", end);
}

function bindKeys() {
  const map = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    a: [-1, 0],
    d: [1, 0],
    w: [0, -1],
    s: [0, 1],
  };
  window.addEventListener("keydown", (e) => {
    if (!$("#view-claw-play")?.classList.contains("view-active")) return;
    if (e.code === "Space") {
      e.preventDefault();
      onGrabAction();
      return;
    }
    if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      trySwingGrab();
      return;
    }
    const m = map[e.key] || map[e.key.toLowerCase?.()];
    if (!m) return;
    e.preventDefault();
    if (m[0]) keys.x = m[0];
    if (m[1]) keys.z = m[1];
  });
  window.addEventListener("keyup", (e) => {
    const m = map[e.key] || map[e.key.toLowerCase?.()];
    if (!m) return;
    if (m[0] && keys.x === m[0]) keys.x = 0;
    if (m[1] && keys.z === m[1]) keys.z = 0;
  });
}

export function initClaw(options) {
  deps = options;
  $("#btn-start-claw")?.addEventListener("click", (e) => {
    e.preventDefault();
    openClawMenu();
  });
  $("#btn-claw-series-back")?.addEventListener("click", () => openClawMenu());
  $("#btn-claw-menu-pick")?.addEventListener("click", () => openClawSeries());
  $("#btn-claw-pick-back")?.addEventListener("click", () => openClawSeries());
  $("#btn-claw-pick-campaign")?.addEventListener("click", () => openClawMenu());
  $("#btn-claw-menu-back")?.addEventListener("click", () => deps.showView("home"));
  $("#btn-claw-play-back")?.addEventListener("click", () => {
    if (!confirm("離開這一關？")) return;
    if (play?.level?.practice) openClawPick(seriesId);
    else openClawMenu();
  });
  $("#btn-claw-grab")?.addEventListener("click", () => onGrabAction());
  $("#btn-claw-swing")?.addEventListener("click", () => trySwingGrab());
  $("#btn-claw-close")?.addEventListener("click", () => tryClose());
  $("#btn-claw-shop-back")?.addEventListener("click", () => openClawMenu());
  document.querySelectorAll("[data-claw-cam]").forEach((btn) => {
    btn.addEventListener("click", () => {
      camMode = btn.getAttribute("data-claw-cam") || "iso";
      syncCamButtons();
    });
  });
  $("#btn-claw-retry")?.addEventListener("click", () => {
    if (!play) return;
    if (play.level.practice) startPractice(play.level.targetKind);
    else startLevel(play.level.id);
  });
  $("#btn-claw-next")?.addEventListener("click", () => {
    if (play) startLevel(Math.min(CLAW_LEVEL_COUNT, play.level.id + 1));
  });
  $("#btn-claw-menu")?.addEventListener("click", () => {
    if (play?.level?.practice) openClawPick(seriesId);
    else openClawMenu();
  });
  $("#btn-claw-home")?.addEventListener("click", () => {
    stopLoop();
    deps.showView("home");
  });
  bindOrbit();
  bindJoystick();
  bindKeys();
}
