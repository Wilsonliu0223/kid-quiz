/** 可愛絨毛娃娃：熊、兔、狗、豬 */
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
    roughness: 0.7,
    metalness: 0.04,
  });
}

function addEye(parent, x, y, z, s = 1) {
  const white = new THREE.Mesh(new THREE.SphereGeometry(0.045 * s, 12, 10), fur(0xfffaf4));
  white.position.set(x, y, z);
  parent.add(white);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.026 * s, 10, 8), dark(0x2a2118));
  pupil.position.set(x, y, z + 0.028 * s);
  parent.add(pupil);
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

function addLimb(parent, mat, x, y, z, sx, sy, sz) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  parent.add(m);
}

/**
 * @param {"bear"|"rabbit"|"dog"|"pig"} kind
 * @param {number} color
 * @param {number} scale
 */
export function createPlush(kind, color, scale = 1) {
  const g = new THREE.Group();
  const bodyMat = fur(color);
  const cream = fur(0xfff1dc);
  const innerEar = fur(0xffc1c8);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), bodyMat);
  body.name = "body";
  body.scale.set(1.05, 0.95, 0.95);
  body.position.y = 0.2;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), bodyMat);
  head.name = "head";
  head.position.set(0, 0.42, 0.02);
  g.add(head);

  addEye(g, -0.06, 0.45, 0.15);
  addEye(g, 0.06, 0.45, 0.15);
  addBlush(g, -0.11, 0.38, 0.13);
  addBlush(g, 0.11, 0.38, 0.13);

  addLimb(g, bodyMat, -0.2, 0.2, 0.02, 0.7, 1.05, 0.7);
  addLimb(g, bodyMat, 0.2, 0.2, 0.02, 0.7, 1.05, 0.7);
  addLimb(g, bodyMat, -0.1, 0.06, 0.08, 0.85, 0.55, 1.05);
  addLimb(g, bodyMat, 0.1, 0.06, 0.08, 0.85, 0.55, 1.05);

  if (kind === "bear") {
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), bodyMat);
      ear.position.set(sx * 0.13, 0.56, 0);
      g.add(ear);
      const inn = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), innerEar);
      inn.position.set(sx * 0.13, 0.56, 0.035);
      g.add(inn);
    }
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), cream);
    muzzle.scale.set(1.15, 0.85, 0.8);
    muzzle.position.set(0, 0.37, 0.14);
    g.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), dark(0x4a2c1a));
    nose.position.set(0, 0.39, 0.2);
    g.add(nose);
  } else if (kind === "rabbit") {
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), bodyMat);
      ear.scale.set(0.7, 2.3, 0.55);
      ear.position.set(sx * 0.07, 0.68, -0.01);
      g.add(ear);
      const inn = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), innerEar);
      inn.scale.set(0.6, 2, 0.4);
      inn.position.set(sx * 0.07, 0.68, 0.02);
      g.add(inn);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), dark(0xe87890));
    nose.position.set(0, 0.4, 0.17);
    g.add(nose);
  } else if (kind === "dog") {
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), fur(color));
      ear.scale.set(0.55, 1.35, 0.4);
      ear.position.set(sx * 0.16, 0.4, 0);
      ear.rotation.z = sx * 0.5;
      g.add(ear);
    }
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), cream);
    muzzle.scale.set(1.1, 0.8, 0.95);
    muzzle.position.set(0, 0.36, 0.14);
    g.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), dark(0x3a2a22));
    nose.position.set(0, 0.38, 0.21);
    g.add(nose);
  } else {
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), bodyMat);
      ear.scale.set(1, 1.15, 0.45);
      ear.position.set(sx * 0.12, 0.54, 0);
      g.add(ear);
    }
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.06, 12), fur(0xff8fa3));
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.38, 0.17);
    g.add(snout);
  }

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

export const KIND_NAME = {
  bear: "熊熊",
  rabbit: "兔子",
  dog: "小狗",
  pig: "小豬",
};
