/**
 * 3D 夾娃娃：單人闖關 1～4。
 */
import * as THREE from "three";
import { getSelectedChild } from "../store.js";
import { CLAW_LEVELS, clawLevelById } from "./levels.js?v=claw-v9";
import { createPlush, plushRadius, KIND_NAME } from "./prizes.js?v=claw-v9";

const $ = (sel) => document.querySelector(sel);

const BOUNDS = { x: 0.92, z: 0.72 };
const HOME = { x: -0.72, z: 0.58 };
const CHUTE = { x: -0.72, z: 0.58 };
const FLOOR_Y = 0.02;
const GANTRY_Y = 1.42;
const CLAW_OPEN = 0.5;
const CLAW_SHUT = 0.08;
const FINGER_R = 0.05;
const _fingerLocal = [
  [0, -0.08, 0.03],
  [0, -0.17, 0.055],
  [0, -0.26, 0.09],
  [0, -0.34, 0.04],
  [0, -0.37, 0.012],
];
const _v = new THREE.Vector3();

/** @type {null | { showView: Function, showWarn: Function }} */
let deps = null;
let renderer = null;
let scene = null;
let camera = null;
let clock = null;
let raf = 0;
let running = false;
let camMode = "iso";
let keys = { x: 0, z: 0 };
let joy = { x: 0, z: 0 };
let audioCtx = null;

/** @type {any} */
let play = null;

function saveKey() {
  return `kid-quiz-claw-${getSelectedChild() || "A"}`;
}

function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(saveKey()) || "{}");
    return {
      unlocked: Math.max(1, Number(raw.unlocked) || 1),
      stars: raw.stars && typeof raw.stars === "object" ? raw.stars : {},
    };
  } catch {
    return { unlocked: 1, stars: {} };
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
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1430);
  camera = new THREE.PerspectiveCamera(52, 1, 0.1, 40);
  clock = new THREE.Clock();
  buildMachine();
  window.addEventListener("resize", resize);
  return true;
}

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08, ...extra });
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
  const clawLight = new THREE.PointLight(0xfff4dd, 1.15, 3.6);
  clawLight.position.set(0.2, 1.45, 0.85);
  scene.add(clawLight);
  const clawFill = new THREE.PointLight(0xd8e8ff, 0.7, 2.8);
  clawFill.position.set(-0.4, 1.2, 1.1);
  scene.add(clawFill);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 1.9), mat(0xf3c6d8));
  floor.position.y = -0.04;
  floor.receiveShadow = true;
  scene.add(floor);

  const pit = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.04, 1.62), mat(0xffe8f2));
  pit.position.y = 0.0;
  pit.receiveShadow = true;
  scene.add(pit);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbfe7ff,
    transparent: true,
    opacity: 0.14,
    roughness: 0.05,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const walls = [
    [2.12, 1.55, 0.04, 0, 0.78, -0.84],
    [0.04, 1.55, 1.7, -1.06, 0.78, 0],
    [0.04, 1.55, 1.7, 1.06, 0.78, 0],
  ];
  for (const [w, h, d, x, y, z] of walls) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
    wall.position.set(x, y, z);
    scene.add(wall);
  }

  const frame = mat(0xff7aa2);
  const posts = [
    [-1.08, 0.78, -0.86],
    [1.08, 0.78, -0.86],
    [-1.08, 0.78, 0.86],
    [1.08, 0.78, 0.86],
  ];
  for (const [x, y, z] of posts) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.56, 0.08), frame);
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
  roof.position.y = 1.58;
  scene.add(roof);

  const chute = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), mat(0x6b3a2a));
  chute.position.set(CHUTE.x, 0.02, CHUTE.z);
  scene.add(chute);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 20), mat(0x2a1a14));
  hole.position.set(CHUTE.x, 0.06, CHUTE.z);
  scene.add(hole);

  const railX = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 0.05), mat(0xd9dee8, { metalness: 0.4 }));
  railX.position.y = GANTRY_Y + 0.08;
  scene.add(railX);
  playRailX = railX;

  const trolley = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.22), mat(0xffd36a, { metalness: 0.3 }));
  trolley.add(box);
  scene.add(trolley);

  const cable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 1, 12),
    mat(0xf2f4f8, { metalness: 0.35, roughness: 0.35 }),
  );
  scene.add(cable);

  const claw = new THREE.Group();
  const chrome = new THREE.MeshPhongMaterial({
    color: 0xf4f7fc,
    specular: 0xffffff,
    shininess: 96,
  });
  const steel = new THREE.MeshPhongMaterial({
    color: 0xc5cedb,
    specular: 0xe8eef6,
    shininess: 70,
  });
  const rubber = new THREE.MeshPhongMaterial({
    color: 0xff6f9c,
    specular: 0x662244,
    shininess: 22,
  });
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.092, 0.1, 24), chrome);
  housing.castShadow = true;
  claw.add(housing);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 18, 14), steel);
  cap.position.y = 0.055;
  cap.castShadow = true;
  claw.add(cap);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.012, 10, 24), steel);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.02;
  claw.add(ring);

  const fingers = [];
  const prongCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0.02),
    new THREE.Vector3(0, -0.08, 0.03),
    new THREE.Vector3(0, -0.17, 0.055),
    new THREE.Vector3(0, -0.26, 0.09),
    new THREE.Vector3(0, -0.34, 0.04),
    new THREE.Vector3(0, -0.375, 0.012),
  ]);
  for (let i = 0; i < 3; i++) {
    const finger = new THREE.Group();
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.055, 12), steel);
    pin.rotation.z = Math.PI / 2;
    pin.castShadow = true;
    finger.add(pin);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(prongCurve, 28, 0.034, 16, false), chrome);
    tube.castShadow = true;
    tube.receiveShadow = true;
    finger.add(tube);
    const ridge = new THREE.Mesh(new THREE.TubeGeometry(prongCurve, 28, 0.013, 10, false), steel);
    ridge.position.z = 0.014;
    finger.add(ridge);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 12), rubber);
    tip.position.set(0, -0.375, 0.012);
    tip.castShadow = true;
    finger.add(tip);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), rubber);
    pad.scale.set(1.2, 0.72, 0.9);
    pad.position.set(0, -0.33, 0.058);
    finger.add(pad);
    finger.rotation.y = (i * Math.PI * 2) / 3 + Math.PI / 6;
    claw.add(finger);
    fingers.push(finger);
  }
  claw.scale.setScalar(1.55);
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

function setCam() {
  if (!camera) return;
  const portrait = camera.aspect < 0.85;
  if (camMode === "front") camera.position.set(0, portrait ? 1.85 : 1.55, portrait ? 3.15 : 2.7);
  else if (camMode === "side") camera.position.set(portrait ? 3.2 : 2.75, portrait ? 1.8 : 1.5, 0.08);
  else camera.position.set(portrait ? 2.05 : 1.8, portrait ? 2.7 : 2.35, portrait ? 2.45 : 2.1);
  camera.lookAt(0, 0.42, 0);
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
    const mesh = createPlush(spec.kind, spec.color, spec.s || 1);
    const r = plushRadius(spec.s || 1);
    const y = spec.y != null ? spec.y : FLOOR_Y;
    mesh.position.set(spec.x, y, spec.z);
    scene.add(mesh);
    return {
      id: i,
      kind: spec.kind,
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
      mesh,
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
    clawX: HOME.x,
    clawZ: HOME.z,
    clawY: GANTRY_Y - 0.18,
    open: CLAW_OPEN,
    heldId: -1,
    slip: 0,
    heldDropped: false,
    ended: false,
  };
  camMode = level.camHint || "iso";
  syncCamButtons();
  updateHud();
  $("#claw-msg").textContent = level.hint;
}

function prizeCounts(level, prize) {
  if (!prize.target) return false;
  if (level.targetKind && prize.kind !== level.targetKind) return false;
  if (level.targetColor && prize.color !== level.targetColor) return false;
  return true;
}

function updateHud() {
  if (!play) return;
  $("#claw-hud-level").textContent = `第 ${play.level.id} 關 · ${play.level.name}`;
  $("#claw-hud-goal").textContent = `${play.level.goal}　${play.got}/${play.level.need}`;
  $("#claw-hud-tries").textContent = `剩餘 ${play.triesLeft} 次`;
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
  return { x, z };
}

function moveGantry(dt) {
  if (!play || play.phase !== "idle") return;
  const v = inputVec();
  const sp = play.level.speed;
  play.clawX = THREE.MathUtils.clamp(play.clawX + v.x * sp * dt, -BOUNDS.x, BOUNDS.x);
  play.clawZ = THREE.MathUtils.clamp(play.clawZ + v.z * sp * dt, -BOUNDS.z, BOUNDS.z);
}

function setPhase(phase) {
  play.phase = phase;
  play.t = 0;
}

function tryGrab() {
  if (!play || play.ended || play.phase !== "idle") return;
  if (play.triesLeft <= 0) return;
  play.triesLeft -= 1;
  updateHud();
  beep(420, 0.06);
  setPhase("drop");
}

function prizeSpheres(p) {
  const s = p.s;
  return [
    { x: p.x, y: p.y + 0.2 * s, z: p.z, r: 0.21 * s },
    { x: p.x, y: p.y + 0.42 * s, z: p.z + 0.02 * s, r: 0.17 * s },
  ];
}

function fingerWorldPoints() {
  const pts = [];
  if (!machine) return pts;
  machine.claw.updateMatrixWorld(true);
  machine.fingers.forEach((finger, fi) => {
    for (const loc of _fingerLocal) {
      _v.set(loc[0], loc[1], loc[2]);
      finger.localToWorld(_v);
      pts.push({ x: _v.x, y: _v.y, z: _v.z, r: FINGER_R, finger: fi });
    }
  });
  return pts;
}

function tipMinY() {
  const pts = fingerWorldPoints();
  let min = 9;
  for (const p of pts) min = Math.min(min, p.y);
  return min;
}

function resetFingerHits() {
  for (const p of play.prizes) p.fingerHits = [false, false, false];
}

function collideClawPrizes() {
  const samples = fingerWorldPoints();
  if (!samples.length) return;
  const pad = 0.018 * play.level.strength;
  for (const p of play.prizes) {
    if (p.gone || p.held) continue;
    if (play.phase !== "close") p.fingerHits = [false, false, false];
    const spheres = prizeSpheres(p);
    for (const s of samples) {
      for (const sph of spheres) {
        const dx = sph.x - s.x;
        const dy = sph.y - s.y;
        const dz = sph.z - s.z;
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        const min = sph.r + s.r + pad;
        if (dist >= min) continue;
        p.fingerHits[s.finger] = true;
        const push = min - dist;
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        const closing = play.phase === "close";
        const shove = closing ? 0.22 : 0.1;
        p.x += nx * push * shove;
        p.z += nz * push * shove;
        if (ny > 0) p.y += ny * push * 0.08;
        p.vx += nx * push * (closing ? 1.1 : 0.55);
        p.vz += nz * push * (closing ? 1.1 : 0.55);
        if (ny > 0.15) p.vy += ny * push * 0.6;
      }
    }
    const hits = p.fingerHits.filter(Boolean).length;
    if (play.phase === "close" && hits >= 1) {
      const pull = hits >= 2 ? 0.22 : 0.1;
      p.x += (play.clawX - p.x) * pull;
      p.z += (play.clawZ - p.z) * pull;
    }
  }
}

function findGrabTarget() {
  let best = null;
  let bestScore = -1;
  let hooked = null;
  for (const p of play.prizes) {
    if (p.gone || p.held) continue;
    const hits = p.fingerHits.filter(Boolean).length;
    const d = Math.hypot(p.x - play.clawX, p.z - play.clawZ);
    const wrapped = play.clawY < p.y + 0.58 * p.s + 0.22;
    if (hits >= 1 && wrapped) hooked = hooked || p;
    if (hits >= 2 && wrapped && d < 0.32) {
      const score = hits * 2 - d;
      if (score > bestScore) {
        best = p;
        bestScore = score;
      }
    }
  }
  if (best) return { prize: best, slip: false };
  if (hooked) return { prize: hooked, slip: true };
  return null;
}

function releaseHeld(drop = true) {
  if (play.heldId < 0) return;
  const p = play.prizes[play.heldId];
  if (p) {
    p.held = false;
    if (drop) {
      p.vy = -0.2;
      p.vx = (Math.random() - 0.5) * 0.04;
      p.vz = (Math.random() - 0.5) * 0.04;
    }
  }
  play.heldId = -1;
}

function inChute(p) {
  const wide = 0.28 * play.level.chuteWide;
  return Math.hypot(p.x - CHUTE.x, p.z - CHUTE.z) < wide && p.y < 0.36;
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
        $("#claw-msg").textContent = `這隻不是目標（${KIND_NAME[p.kind] || "娃娃"}），再試試。`;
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
  if (won) {
    const prog = loadProgress();
    const prev = Number(prog.stars[play.level.id] || 0);
    prog.stars[play.level.id] = Math.max(prev, stars);
    prog.unlocked = Math.max(prog.unlocked, Math.min(4, play.level.id + 1));
    saveProgress(prog);
  }
  $("#claw-result-title").textContent = won ? "過關！" : "再試一次";
  $("#claw-result-detail").textContent = won
    ? `${play.level.name} · ${stars} 星 · 夾到 ${play.got} 隻`
    : `${play.level.goal}。還差一點，調整對準再夾。`;
  const nextBtn = $("#btn-claw-next");
  if (nextBtn) nextBtn.hidden = !(won && play.level.id < 4);
  stopLoop();
  deps.showView("clawResult");
}

function stepPhysics(dt) {
  const prizes = play.prizes;
  for (const p of prizes) {
    if (p.gone) continue;
    if (p.held) {
      const follow = 10;
      p.x += (play.clawX - p.x) * Math.min(1, follow * dt);
      p.z += (play.clawZ - p.z) * Math.min(1, follow * dt);
      p.y += (play.clawY - 0.4 * p.s - p.y) * Math.min(1, follow * dt);
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.y += dt * 0.6;
      continue;
    }
    p.vy -= 2.6 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vx *= 0.98;
    p.vz *= 0.98;
    if (p.y < FLOOR_Y) {
      p.y = FLOOR_Y;
      p.vy *= -0.18;
      p.vx *= 0.82;
      p.vz *= 0.82;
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
        a.x -= nx * push;
        a.y -= ny * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.y += ny * push;
        b.z += nz * push;
      }
    }
  }
  if (play.phase === "drop" || play.phase === "close" || play.phase === "lift" || play.phase === "toChute") {
    collideClawPrizes();
  }
  if (play.phase === "close" && play.t > 0.52) {
    const hit = findGrabTarget();
    if (hit?.prize && !hit.slip) {
      hit.prize.held = true;
      play.heldId = hit.prize.id;
      play.slip = Math.hypot(hit.prize.x - play.clawX, hit.prize.z - play.clawZ);
      beep(520, 0.07);
      $("#claw-msg").textContent = "三爪夾住了，正在升起…";
    } else {
      play.wasted += 1;
      $("#claw-msg").textContent = hit?.slip ? "只勾到一邊，娃娃滑掉了。" : "爪子沒夾到娃娃，再對準一點。";
      beep(180, 0.1, "sawtooth");
    }
    setPhase("lift");
  }
  for (const p of prizes) {
    if (p.gone) continue;
    p.x = THREE.MathUtils.clamp(p.x, -BOUNDS.x + 0.05, BOUNDS.x - 0.05);
    p.z = THREE.MathUtils.clamp(p.z, -BOUNDS.z + 0.05, BOUNDS.z - 0.05);
    if (p.y < FLOOR_Y) p.y = FLOOR_Y;
    p.mesh.position.set(p.x, p.y, p.z);
  }
}

function stepClaw(dt) {
  play.t += dt;
  if (play.phase === "drop") {
    play.clawY -= 0.78 * dt;
    play.open = CLAW_OPEN;
    syncMachine();
    const tipY = machine ? tipMinY() : play.clawY - 0.28;
    if (tipY <= 0.055 || play.clawY <= 0.28 || play.t > 2.1) {
      play.clawY = Math.max(play.clawY, 0.28);
      resetFingerHits();
      setPhase("close");
    }
  } else if (play.phase === "close") {
    play.open = THREE.MathUtils.lerp(play.open, CLAW_SHUT, 1 - Math.exp(-8 * dt));
  } else if (play.phase === "lift") {
    play.clawY += 0.9 * dt;
    if (play.clawY >= GANTRY_Y - 0.18) {
      play.clawY = GANTRY_Y - 0.18;
      setPhase(play.heldId >= 0 ? "toChute" : "reset");
    }
  } else if (play.phase === "toChute") {
    const dx = CHUTE.x - play.clawX;
    const dz = CHUTE.z - play.clawZ;
    const dist = Math.hypot(dx, dz);
    const step = 0.85 * dt;
    if (dist <= step) {
      play.clawX = CHUTE.x;
      play.clawZ = CHUTE.z;
      setPhase("open");
    } else {
      play.clawX += (dx / dist) * step;
      play.clawZ += (dz / dist) * step;
    }
  } else if (play.phase === "open") {
    play.open = THREE.MathUtils.lerp(play.open, CLAW_OPEN, 1 - Math.exp(-10 * dt));
    if (play.t > 0.2 && play.heldId >= 0) {
      play.heldDropped = true;
      releaseHeld(true);
    }
    if (play.t > 1.55) {
      settleDeliveries();
      play.heldDropped = false;
      if (!play.ended) setPhase("home");
    }
  } else if (play.phase === "reset" || play.phase === "home") {
    play.open = CLAW_OPEN;
    const dx = HOME.x - play.clawX;
    const dz = HOME.z - play.clawZ;
    play.clawX += dx * Math.min(1, 3.2 * dt);
    play.clawZ += dz * Math.min(1, 3.2 * dt);
    if (Math.hypot(dx, dz) < 0.03) setPhase("idle");
  }
}

function syncMachine() {
  if (!machine || !play) return;
  machine.trolley.position.set(play.clawX, GANTRY_Y + 0.02, play.clawZ);
  machine.railX.position.z = play.clawZ;
  const cableLen = Math.max(0.12, GANTRY_Y - play.clawY);
  machine.cable.scale.y = cableLen;
  machine.cable.position.set(play.clawX, play.clawY + cableLen / 2, play.clawZ);
  machine.claw.position.set(play.clawX, play.clawY, play.clawZ);
  machine.fingers.forEach((f) => {
    f.rotation.x = play.open;
  });
  machine.aim.position.set(play.clawX, 0.03, play.clawZ);
  machine.aim.visible = play.phase === "idle";
}

function loop() {
  if (!running) return;
  raf = requestAnimationFrame(loop);
  const dt = Math.min(0.033, clock.getDelta());
  if (play && !play.ended) {
    moveGantry(dt);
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

function renderMenu() {
  const wrap = $("#claw-level-list");
  if (!wrap) return;
  const prog = loadProgress();
  wrap.innerHTML = "";
  for (const lv of CLAW_LEVELS) {
    const locked = lv.id > prog.unlocked;
    const stars = Number(prog.stars[lv.id] || 0);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-block claw-level-btn" + (locked ? " claw-level-locked" : " btn-primary");
    btn.disabled = locked;
    btn.innerHTML = `<span class="claw-level-name">第 ${lv.id} 關 · ${lv.name}</span>
      <span class="claw-level-meta">${locked ? "尚未解鎖" : lv.goal}${stars ? " · " + "★".repeat(stars) : ""}</span>`;
    btn.addEventListener("click", () => startLevel(lv.id));
    wrap.appendChild(btn);
  }
}

export function openClawMenu() {
  stopLoop();
  renderMenu();
  deps.showView("clawMenu");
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
      tryGrab();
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
  $("#btn-claw-menu-back")?.addEventListener("click", () => deps.showView("home"));
  $("#btn-claw-play-back")?.addEventListener("click", () => {
    if (confirm("離開這一關？")) openClawMenu();
  });
  $("#btn-claw-grab")?.addEventListener("click", () => tryGrab());
  document.querySelectorAll("[data-claw-cam]").forEach((btn) => {
    btn.addEventListener("click", () => {
      camMode = btn.getAttribute("data-claw-cam") || "iso";
      syncCamButtons();
    });
  });
  $("#btn-claw-retry")?.addEventListener("click", () => {
    if (play) startLevel(play.level.id);
  });
  $("#btn-claw-next")?.addEventListener("click", () => {
    if (play) startLevel(Math.min(4, play.level.id + 1));
  });
  $("#btn-claw-menu")?.addEventListener("click", () => openClawMenu());
  $("#btn-claw-home")?.addEventListener("click", () => {
    stopLoop();
    deps.showView("home");
  });
  bindJoystick();
  bindKeys();
}
