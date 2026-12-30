/** 夾娃娃系列：Q 版大頭絨毛，方便夾取 */
import * as THREE from "three";

const plushCache = new Map();
let minkyBump = null;
let minkyMap = null;

function minkyTexture() {
  if (minkyBump || typeof document === "undefined") return minkyBump;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = Math.sin(x * 0.9) * Math.cos(y * 1.1) + Math.sin((x + y) * 0.37) * 0.6;
      const fiber = ((x * 13 + y * 7) % 17) / 17;
      const v = Math.max(0, Math.min(255, 128 + n * 28 + (fiber - 0.5) * 36));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  minkyBump = new THREE.CanvasTexture(canvas);
  minkyBump.wrapS = THREE.RepeatWrapping;
  minkyBump.wrapT = THREE.RepeatWrapping;
  minkyBump.repeat.set(3, 3);
  minkyBump.colorSpace = THREE.NoColorSpace;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const colorCtx = colorCanvas.getContext("2d");
  const colorImg = colorCtx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const shade = 198 + Math.round((img.data[i] - 128) * 0.55);
    colorImg.data[i] = colorImg.data[i + 1] = colorImg.data[i + 2] = shade;
    colorImg.data[i + 3] = 255;
  }
  colorCtx.putImageData(colorImg, 0, 0);
  minkyMap = new THREE.CanvasTexture(colorCanvas);
  minkyMap.wrapS = THREE.RepeatWrapping;
  minkyMap.wrapT = THREE.RepeatWrapping;
  minkyMap.repeat.set(3, 3);
  minkyMap.colorSpace = THREE.SRGBColorSpace;
  return minkyBump;
}

function fur(color, roughness = 0.92) {
  const key = `${color}:${roughness}`;
  const hit = plushCache.get(key);
  if (hit) return hit;
  const base = new THREE.Color(color);
  const sheen = base.clone().lerp(new THREE.Color(0xfff6ee), 0.62);
  const bump = minkyTexture();
  const mat = new THREE.MeshPhysicalMaterial({
    color: base,
    roughness,
    metalness: 0,
    sheen: 1,
    sheenColor: sheen,
    sheenRoughness: 0.42,
    specularIntensity: 0.12,
    map: minkyMap,
    bumpMap: bump,
    bumpScale: 0.08,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `float plushFres = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.3);
      outgoingLight += diffuse * plushFres * 0.38;
      #include <opaque_fragment>`,
    );
  };
  mat.customProgramCacheKey = () => "plush-rim";
  plushCache.set(key, mat);
  return mat;
}

function gloss(color, roughness = 0.16) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.02,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });
}

function dark(color) {
  return gloss(color, 0.22);
}

function ball(parent, mat, x, y, z, r, sx = 1, sy = 1, sz = 1, seg = 28) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(18, seg - 6)), mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function capsule(parent, mat, x, y, z, r, len, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 16), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addEye(parent, x, y, z, s = 1, iris = 0x3a2a55) {
  ball(parent, gloss(0xfffdf8, 0.2), x, y, z, 0.062 * s, 1, 1.18, 0.7, 20);
  ball(parent, gloss(iris, 0.18), x, y - 0.006 * s, z + 0.03 * s, 0.042 * s, 1, 1.2, 0.52, 18);
  ball(parent, gloss(0x1a1410, 0.12), x, y - 0.006 * s, z + 0.044 * s, 0.024 * s, 1, 1.12, 0.48, 14);
  ball(parent, gloss(0xffffff, 0.08), x - 0.016 * s, y + 0.02 * s, z + 0.052 * s, 0.016 * s, 1, 1, 0.55, 10);
  ball(parent, gloss(0xffffff, 0.08), x + 0.016 * s, y - 0.012 * s, z + 0.05 * s, 0.008 * s, 1, 1, 0.55, 8);
}

function addBlush(parent, x, y, z, s = 1) {
  ball(
    parent,
    new THREE.MeshStandardMaterial({ color: 0xff8aa0, roughness: 1, transparent: true, opacity: 0.78 }),
    x,
    y,
    z,
    0.042 * s,
    1.35,
    0.62,
    0.32,
    12,
  );
}

function addMouth(parent, y, z, color = 0x5a3a32, s = 1) {
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.03 * s, 0.007 * s, 8, 16, Math.PI), dark(color));
  mouth.rotation.x = Math.PI;
  mouth.position.set(0, y, z);
  parent.add(mouth);
}

function chibiBody(g, bodyMat, headMat) {
  const body = ball(g, bodyMat, 0, 0.12, 0, 0.118, 1.12, 0.86, 0.96, 22);
  body.name = "body";
  ball(g, bodyMat, 0, 0.23, 0.01, 0.068, 1.15, 0.62, 0.9);
  const head = ball(g, headMat || bodyMat, 0, 0.41, 0.012, 0.236, 1.06, 1.0, 0.98, 26);
  head.name = "head";
  ball(g, bodyMat, -0.15, 0.135, 0.03, 0.046, 0.7, 1.05, 0.7);
  ball(g, bodyMat, 0.15, 0.135, 0.03, 0.046, 0.7, 1.05, 0.7);
  ball(g, bodyMat, -0.062, 0.036, 0.055, 0.048, 1.08, 0.46, 1.18);
  ball(g, bodyMat, 0.062, 0.036, 0.055, 0.048, 1.08, 0.46, 1.18);
}

function bow(g, color, y, z, s = 1) {
  const mat = fur(color, 0.62);
  ball(g, mat, -0.046 * s, y, z, 0.036 * s, 1.3, 0.7, 0.42);
  ball(g, mat, 0.046 * s, y, z, 0.036 * s, 1.3, 0.7, 0.42);
  ball(g, mat, 0, y, z + 0.014 * s, 0.018 * s);
}

function ribbon(g, color, y, z) {
  const mat = fur(color, 0.58);
  ball(g, mat, 0, y, z, 0.07, 1.55, 0.38, 0.42);
  bow(g, color, y + 0.01, z + 0.03, 1.05);
  bow(g, color, 0.605, 0.1, 1.25);
}

function floppyEar(g, mat, inner, sx, len, radius) {
  const ear = new THREE.Group();
  ear.position.set(sx * 0.17, 0.43, -0.015);
  ear.rotation.z = sx * 1.12;
  ear.rotation.x = 0.18;
  const drop = len * 0.5 + radius;
  capsule(ear, mat, 0, -drop, 0, radius, len);
  capsule(ear, inner, 0, -drop + 0.01, radius * 0.55, radius * 0.46, len * 0.72);
  g.add(ear);
}

function glasses(g) {
  const frame = dark(0x1c2838);
  for (const sx of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.014, 8, 20), frame);
    rim.position.set(sx * 0.078, 0.4, 0.228);
    g.add(rim);
    ball(
      g,
      new THREE.MeshStandardMaterial({
        color: 0xd7f1ff,
        roughness: 0.12,
        metalness: 0.04,
        transparent: true,
        opacity: 0.22,
      }),
      sx * 0.078,
      0.4,
      0.22,
      0.056,
      1,
      1,
      0.18,
      12,
    );
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.012), frame);
  bridge.position.set(0, 0.404, 0.232);
  g.add(bridge);
}

function spikeHair(g, color, spots) {
  const mat = fur(color, 0.78);
  for (const [x, y, z, r, sx, sy, sz] of spots) ball(g, mat, x, y, z, r, sx, sy, sz);
}

function buildDetective(g, kind, color) {
  const skin = fur(0xffe0c4, 0.72);
  const cloth = fur(color, 0.78);
  chibiBody(g, cloth, skin);
  const eyeY = 0.398;
  const eyeZ = 0.2;
  if (kind === "bear") {
    addEye(g, -0.078, eyeY, eyeZ, 1.02, 0x2a4f86);
    addEye(g, 0.078, eyeY, eyeZ, 1.02, 0x2a4f86);
  } else if (kind === "rabbit") {
    addEye(g, -0.078, eyeY, eyeZ, 1.08, 0x6a3d52);
    addEye(g, 0.078, eyeY, eyeZ, 1.08, 0x6a3d52);
  } else {
    addEye(g, -0.076, eyeY, eyeZ, 1.04, 0x3a2a22);
    addEye(g, 0.076, eyeY, eyeZ, 1.04, 0x3a2a22);
  }
  addBlush(g, -0.145, 0.345, 0.17);
  addBlush(g, 0.145, 0.345, 0.17);
  addMouth(g, 0.332, 0.208);
  ball(g, cloth, 0, 0.255, 0.03, 0.078, 1.35, 0.42, 0.72);

  if (kind === "bear") {
    spikeHair(g, 0x241c16, [
      [0, 0.6, -0.02, 0.15, 1.2, 0.62, 1.05],
      [-0.12, 0.56, 0.04, 0.07, 0.7, 1.05, 0.7],
      [0.12, 0.555, 0.03, 0.068, 0.65, 1.0, 0.65],
      [-0.08, 0.545, 0.14, 0.055, 0.55, 1.15, 0.42],
      [-0.01, 0.56, 0.155, 0.05, 0.7, 0.95, 0.38],
      [0.08, 0.54, 0.14, 0.048, 0.5, 1.05, 0.38],
      [0.02, 0.64, 0.02, 0.055, 0.45, 0.9, 0.45],
    ]);
    glasses(g);
    bow(g, 0xd23b3b, 0.262, 0.15, 1.15);
    ball(g, fur(0xf7f9fc, 0.7), 0, 0.245, 0.125, 0.048, 1.15, 0.62, 0.32);
  } else if (kind === "rabbit") {
    spikeHair(g, 0x6a3b2a, [
      [0, 0.585, -0.03, 0.175, 1.18, 0.7, 1.08],
      [-0.17, 0.36, -0.01, 0.07, 0.62, 1.85, 0.55],
      [0.17, 0.36, -0.01, 0.07, 0.62, 1.85, 0.55],
      [0, 0.535, 0.15, 0.1, 1.35, 0.38, 0.38],
      [-0.1, 0.5, 0.13, 0.055, 0.7, 0.7, 0.4],
      [0.11, 0.5, 0.12, 0.05, 0.65, 0.65, 0.38],
    ]);
    ball(g, fur(0xff7aa2, 0.6), 0.13, 0.545, 0.09, 0.038, 1.35, 0.62, 0.48);
    ball(g, fur(0xffd0dc, 0.7), 0, 0.238, 0.125, 0.055, 1.25, 0.5, 0.28);
  } else if (kind === "dog") {
    spikeHair(g, 0x3a2a22, [
      [0, 0.575, -0.02, 0.145, 1.15, 0.48, 1.02],
      [-0.11, 0.55, 0.06, 0.06, 0.7, 0.7, 0.55],
      [0.1, 0.545, 0.05, 0.055, 0.65, 0.65, 0.5],
    ]);
    const cap = ball(g, fur(0x3f9a4c, 0.7), 0, 0.59, 0.01, 0.168, 1.14, 0.4, 1.08);
    cap.rotation.x = -0.08;
    ball(g, fur(0x2d7340, 0.7), 0, 0.545, 0.17, 0.1, 1.45, 0.2, 0.72);
    ball(g, fur(0xf4f1e4, 0.7), 0, 0.242, 0.125, 0.042, 1.35, 0.38, 0.28);
  } else {
    spikeHair(g, 0x2a3144, [
      [0, 0.56, -0.02, 0.13, 1.12, 0.38, 1],
      [-0.1, 0.54, 0.05, 0.05, 0.6, 0.55, 0.45],
    ]);
    ball(g, fur(0xf7f4ee, 0.62), 0, 0.615, 0, 0.125, 1.02, 0.78, 1.02);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.02, 24), fur(0xf7f4ee, 0.62));
    brim.position.set(0, 0.528, 0.012);
    g.add(brim);
    ball(g, fur(0x3d6fd8, 0.55), 0.02, 0.55, 0.13, 0.028, 1.9, 0.38, 0.38);
    const cape = ball(g, fur(0xf4f7fb, 0.7), 0, 0.15, -0.11, 0.125, 1.2, 1.05, 0.32);
    cape.rotation.x = 0.18;
    const mono = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 8, 16), dark(0xd8dee8));
    mono.position.set(0.078, 0.4, 0.214);
    g.add(mono);
  }
}

function buildLongEar(g, kind, color, accent) {
  const white = fur(0xfff8f2, 0.9);
  chibiBody(g, white, white);
  addEye(g, -0.078, 0.4, 0.205, 1.18, 0x3d9adf);
  addEye(g, 0.078, 0.4, 0.205, 1.18, 0x3d9adf);
  addBlush(g, -0.15, 0.342, 0.172, 1.12);
  addBlush(g, 0.15, 0.342, 0.172, 1.12);
  ball(g, fur(0xffb0be, 0.55), 0, 0.352, 0.228, 0.02, 1.25, 0.78, 0.7);
  addMouth(g, 0.326, 0.214, 0xc47a88, 0.9);
  ribbon(g, color, 0.248, 0.12);

  const earLen = kind === "pig" ? 0.14 : 0.28;
  const earR = kind === "pig" ? 0.046 : 0.058;
  for (const sx of [-1, 1]) floppyEar(g, white, fur(0xffc9d4, 0.8), sx, earLen, earR);

  const curl = [
    [0.04, 0.12, -0.16, 0.062],
    [0.1, 0.15, -0.175, 0.052],
    [0.13, 0.2, -0.16, 0.044],
    [0.1, 0.235, -0.14, 0.036],
    [0.055, 0.21, -0.13, 0.03],
  ];
  for (const [x, y, z, r] of curl) ball(g, white, x, y, z, r);
  if (accent) bow(g, color, 0.575, 0.06, 1.2);
}

function buildPony(g, kind, color) {
  const bodyMat = fur(color, 0.84);
  const body = ball(g, bodyMat, 0, 0.145, -0.01, 0.13, 1.18, 0.86, 1.28, 22);
  body.name = "body";
  ball(g, bodyMat, 0, 0.25, 0.02, 0.07, 1.05, 0.6, 0.9);
  const head = ball(g, bodyMat, 0, 0.41, 0.035, 0.22, 1.06, 0.98, 1.02, 24);
  head.name = "head";
  for (const [x, z] of [
    [-0.075, 0.07],
    [0.075, 0.07],
    [-0.075, -0.09],
    [0.075, -0.09],
  ]) {
    ball(g, bodyMat, x, 0.042, z, 0.042, 0.82, 0.62, 0.9);
  }
  const iris = kind === "rabbit" ? 0xd23b62 : kind === "dog" ? 0x3d7ad6 : kind === "pig" ? 0x3f8a46 : 0x5a3a9a;
  addEye(g, -0.072, 0.412, 0.215, 1.22, iris);
  addEye(g, 0.072, 0.412, 0.215, 1.22, iris);
  addBlush(g, -0.135, 0.35, 0.168);
  addBlush(g, 0.135, 0.35, 0.168);
  ball(g, bodyMat, 0, 0.338, 0.215, 0.072, 0.95, 0.68, 0.82);
  ball(g, dark(0x5a3a48), -0.022, 0.338, 0.275, 0.009);
  ball(g, dark(0x5a3a48), 0.022, 0.338, 0.275, 0.009);
  addMouth(g, 0.308, 0.245, 0x5a3a32, 0.85);
  for (const sx of [-1, 1]) {
    capsule(g, bodyMat, sx * 0.085, 0.6, 0.015, 0.032, 0.07, 0, 0, sx * -0.28);
    capsule(g, fur(0xffd0dc, 0.75), sx * 0.085, 0.598, 0.038, 0.016, 0.045, 0, 0, sx * -0.28);
  }
  const maneColors =
    kind === "rabbit"
      ? [0xe23b4a, 0xf0a03a, 0xf2d24a, 0x4caf62, 0x3d7ad6, 0x7a4ad6]
      : kind === "dog"
        ? [0xff8ec8, 0xffb0d8, 0xff7ab8, 0xffc4e4, 0xff9ad0]
        : kind === "pig"
          ? [0xf2d48a, 0xe8c06a, 0xf6e2b0, 0xf0c878]
          : [0x3a2a78, 0x6a4ad0, 0xe070c8, 0x8a62e0, 0x5a48c8];
  maneColors.forEach((c, i) => {
    capsule(g, fur(c, 0.78), -0.03 + (i % 2) * 0.06, 0.62 - i * 0.012, -0.02 - i * 0.018, 0.038, 0.12, 0.35, 0, (i - 2) * 0.14);
  });
  maneColors.forEach((c, i) => {
    capsule(g, fur(c, 0.78), 0.12 + (i % 2) * 0.02, 0.2 - i * 0.012, -0.18 - i * 0.012, 0.03, 0.07, 0.9, 0.2, 0.3);
  });
  if (kind === "bear") {
    ball(g, fur(0xf2d48a, 0.55), 0.0, 0.5, 0.2, 0.028, 0.45, 1.3, 0.3);
    ball(g, fur(0xf2d48a, 0.55), 0, 0.175, 0.145, 0.03);
  }
  if (kind === "dog") {
    for (const [x, y] of [
      [-0.1, 0.2],
      [0.02, 0.16],
      [0.11, 0.21],
    ]) {
      ball(g, fur(0xfff1a8, 0.5), x, y, 0.13, 0.022);
    }
  }
  if (kind === "pig") ball(g, fur(0xf0c878, 0.55), 0.08, 0.175, 0.14, 0.026);
}

function buildCritter(g, kind, color) {
  const palette = {
    bear: 0xfff8f2,
    rabbit: 0xf6e27a,
    dog: 0xf7fbff,
    pig: 0xf3d56a,
  };
  const bodyMat = fur(palette[kind] || 0xfff8f2, 0.9);
  const body = ball(g, bodyMat, 0, 0.155, 0, 0.168, 1.08, 1.0, 0.96, 24);
  body.name = "body";
  const head = ball(g, bodyMat, 0, 0.4, 0.012, 0.2, 1.08, 0.98, 0.96, 24);
  head.name = "head";
  ball(g, bodyMat, -0.145, 0.145, 0.03, 0.046, 0.68, 1.0, 0.68);
  ball(g, bodyMat, 0.145, 0.145, 0.03, 0.046, 0.68, 1.0, 0.68);
  ball(g, bodyMat, -0.06, 0.038, 0.05, 0.046, 1.0, 0.46, 1.05);
  ball(g, bodyMat, 0.06, 0.038, 0.05, 0.046, 1.0, 0.46, 1.05);
  addEye(g, -0.062, 0.4, 0.185, 1.05, 0x2a2118);
  addEye(g, 0.062, 0.4, 0.185, 1.05, 0x2a2118);
  addBlush(g, -0.125, 0.342, 0.15);
  addBlush(g, 0.125, 0.342, 0.15);
  ball(g, dark(0x3a2a22), 0, 0.352, 0.208, 0.011);
  addMouth(g, 0.326, 0.192, 0x5a3a32, 0.82);
  ribbon(g, color, 0.24, 0.13);

  if (kind === "rabbit") {
    for (const sx of [-1, 1]) {
      capsule(g, bodyMat, sx * 0.078, 0.72, -0.01, 0.044, 0.28, 0.04, 0, sx * 0.1);
      capsule(g, fur(0xffd0a8, 0.8), sx * 0.078, 0.715, 0.02, 0.02, 0.2, 0.04, 0, sx * 0.1);
    }
    addMouth(g, 0.318, 0.196, 0x8a4a32, 1.05);
  } else if (kind === "dog") {
    ball(g, fur(0x5d7ea8, 0.8), -0.08, 0.5, 0.12, 0.09, 1.2, 0.72, 0.32);
    ball(g, fur(0x5d7ea8, 0.8), 0.03, 0.545, 0.1, 0.062, 1.05, 0.55, 0.28);
    ball(g, fur(0x5d7ea8, 0.8), 0.0, 0.575, 0.04, 0.04, 0.7, 0.9, 0.35);
    for (const sx of [-1, 1]) {
      capsule(g, bodyMat, sx * 0.145, 0.575, 0, 0.04, 0.055, 0, 0, sx * 0.35);
      ball(g, fur(0xffd0dc, 0.8), sx * 0.148, 0.57, 0.028, 0.024, 0.7, 0.85, 0.28);
    }
  } else if (kind === "pig") {
    for (const sx of [-1, 1]) {
      ball(g, bodyMat, sx * 0.13, 0.545, 0, 0.05, 1.05, 0.95, 0.42);
      ball(g, fur(0xffe7a8, 0.8), sx * 0.13, 0.545, 0.024, 0.026);
    }
    ball(g, fur(0xfff4c8, 0.75), 0, 0.175, 0.145, 0.062, 1.35, 0.8, 0.32);
  } else {
    for (const sx of [-1, 1]) {
      capsule(g, bodyMat, sx * 0.12, 0.575, -0.01, 0.028, 0.07, 0, 0, sx * 0.22);
      ball(g, fur(0xffe0d0, 0.8), sx * 0.122, 0.57, 0.016, 0.016);
    }
    ball(g, bodyMat, 0, 0.575, -0.01, 0.04, 1.4, 0.42, 0.5);
  }
}

function buildCorner(g, kind, color) {
  if (kind === "rabbit") {
    const navy = fur(0x2c3d55, 0.84);
    const white = fur(0xfffdf8, 0.88);
    const body = ball(g, navy, 0, 0.16, 0, 0.16, 1.02, 1.08, 0.92, 22);
    body.name = "body";
    const head = ball(g, white, 0, 0.4, 0.015, 0.185, 1.04, 0.96, 0.96, 22);
    head.name = "head";
    ball(g, navy, 0, 0.505, -0.02, 0.165, 1.08, 0.48, 1.02);
    addEye(g, -0.058, 0.405, 0.175, 0.95, 0x243044);
    addEye(g, 0.058, 0.405, 0.175, 0.95, 0x243044);
    addBlush(g, -0.11, 0.35, 0.145, 0.85);
    addBlush(g, 0.11, 0.35, 0.145, 0.85);
    ball(g, fur(0xf0b429, 0.6), 0, 0.348, 0.19, 0.03, 1.4, 0.52, 0.78);
    ball(g, white, 0, 0.17, 0.14, 0.105, 1.05, 1.15, 0.3);
    ball(g, fur(0xf0b429, 0.6), -0.055, 0.032, 0.085, 0.038, 1.25, 0.38, 0.85);
    ball(g, fur(0xf0b429, 0.6), 0.055, 0.032, 0.085, 0.038, 1.25, 0.38, 0.85);
    ribbon(g, color, 0.255, 0.12);
    return;
  }
  if (kind === "pig") {
    const coat = fur(0xe7b15a, 0.88);
    const crust = fur(0xc9843a, 0.8);
    const body = ball(g, coat, 0, 0.13, 0, 0.15, 1.48, 0.68, 0.95, 22);
    body.name = "body";
    const head = ball(g, coat, 0, 0.32, 0.02, 0.145, 1.32, 0.78, 0.9, 22);
    head.name = "head";
    ball(g, crust, 0, 0.145, 0.02, 0.162, 1.34, 0.22, 0.95);
    addEye(g, -0.048, 0.355, 0.145, 0.82, 0x3a2a22);
    addEye(g, 0.048, 0.355, 0.145, 0.82, 0x3a2a22);
    addBlush(g, -0.1, 0.31, 0.12, 0.8);
    addBlush(g, 0.1, 0.31, 0.12, 0.8);
    addMouth(g, 0.292, 0.15, 0x6a4030, 0.7);
    ball(g, fur(0x7cbc62, 0.75), 0.1, 0.13, 0.12, 0.032, 1.3, 0.45, 0.7);
    ribbon(g, color, 0.22, 0.13);
    return;
  }
  const bodyMat = fur(kind === "dog" ? 0xf4f1ea : 0xfffdf8, 0.9);
  chibiBody(g, bodyMat, bodyMat);
  addEye(g, -0.064, 0.398, 0.2, 0.98, 0x3a2e28);
  addEye(g, 0.064, 0.398, 0.2, 0.98, 0x3a2e28);
  addBlush(g, -0.13, 0.34, 0.165);
  addBlush(g, 0.13, 0.34, 0.165);
  addMouth(g, 0.326, 0.205, 0x5a4030, 0.8);
  ribbon(g, color, 0.248, 0.12);
  if (kind === "dog") {
    for (const sx of [-1, 1]) {
      capsule(g, bodyMat, sx * 0.13, 0.595, 0, 0.042, 0.06, 0, 0, sx * 0.4);
      ball(g, fur(0xffd0dc, 0.8), sx * 0.132, 0.59, 0.026, 0.024, 0.7, 0.8, 0.28);
    }
    ball(g, fur(0xf0a0b0, 0.55), 0, 0.352, 0.22, 0.016);
  } else {
    for (const sx of [-1, 1]) {
      ball(g, bodyMat, sx * 0.145, 0.575, -0.01, 0.068);
      ball(g, fur(0xffe0c8, 0.8), sx * 0.145, 0.575, 0.032, 0.034);
    }
    ball(g, fur(0x5a4030, 0.5), 0, 0.352, 0.222, 0.016);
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
  else if (doll.build === "longEar") buildLongEar(g, kind, color, doll.accent);
  else if (doll.build === "pony") buildPony(g, kind, color);
  else if (doll.build === "critter") buildCritter(g, kind, color);
  else buildCorner(g, kind, color);
  g.scale.setScalar(scale);
  const cores = [];
  g.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    if (o.name === "head" || o.name === "body") cores.push(o);
  });
  for (const core of cores) {
    const tint = core.material.color.clone().lerp(new THREE.Color(0xfff8f2), 0.35).getHex();
    for (const [grow, opacity] of [
      [1.045, 0.42],
      [1.09, 0.2],
    ]) {
      const fuzz = core.clone();
      fuzz.name = "";
      fuzz.scale.multiplyScalar(grow);
      fuzz.material = fur(tint, 1).clone();
      fuzz.material.transparent = true;
      fuzz.material.opacity = opacity;
      fuzz.material.depthWrite = false;
      fuzz.castShadow = false;
      fuzz.receiveShadow = false;
      core.parent.add(fuzz);
    }
  }
  return g;
}

export function plushRadius(scale = 1) {
  return 0.23 * scale;
}
