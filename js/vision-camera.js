/**
 * 前置鏡頭看手臂停住的方向。同一方向維持 2 秒才記一次。
 * 小孩面對鏡頭：畫面左邊是小孩的右邊。
 */

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const MIN_VIS = 0.45;
const MIN_EXTEND = 0.08;
const HOLD_MS = 2000;
const MATCH_DEG = 28;
const SWITCH_MS = 400;
const GRACE_MS = 500;
const DIR_ANGLES = {
  up: -90,
  left: 180,
  right: 0,
  upRight: -45,
  upLeft: -135,
  downRight: 45,
  downLeft: 135,
};

function angleDiff(a, b) {
  let diff = Math.abs(a - b);
  if (diff > 180) diff = 360 - diff;
  return diff;
}

export function directionOf(dx, dy) {
  const dist = Math.hypot(dx, dy);
  if (dist < MIN_EXTEND) return null;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  let best = null;
  let bestDiff = 180;
  for (const [id, target] of Object.entries(DIR_ANGLES)) {
    const diff = angleDiff(deg, target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = id;
    }
  }
  if (bestDiff > MATCH_DEG) return null;
  return best;
}

export function createHoldTracker() {
  let dir = null;
  let since = 0;
  let locked = false;
  let pending = null;
  let pendingSince = 0;
  let gapSince = 0;
  /** @type {{ dx: number, dy: number, t: number }[]} */
  const history = [];

  const smoothed = (now) => {
    while (history.length && now - history[0].t > 350) history.shift();
    if (!history.length) return null;
    const dx = history.reduce((sum, item) => sum + item.dx, 0) / history.length;
    const dy = history.reduce((sum, item) => sum + item.dy, 0) / history.length;
    return { dx, dy, dist: Math.hypot(dx, dy), t: now };
  };

  return {
    push(sample) {
      const now = sample?.t || 0;
      if (sample && sample.dist >= 0.04) history.push(sample);
      const smooth = smoothed(now || history.at(-1)?.t || 0);
      const nowDir = smooth ? directionOf(smooth.dx, smooth.dy) : null;
      if (!nowDir) {
        pending = null;
        if (dir && !gapSince) gapSince = now;
        if (dir && now - gapSince < GRACE_MS) {
          return { dir, ms: Math.max(0, now - since), fire: false };
        }
        dir = null;
        since = 0;
        locked = false;
        gapSince = 0;
        return { dir: null, ms: 0, fire: false };
      }
      gapSince = 0;
      if (dir && nowDir !== dir) {
        if (pending !== nowDir) {
          pending = nowDir;
          pendingSince = now;
        }
        if (now - pendingSince < SWITCH_MS) {
          return { dir, ms: Math.max(0, now - since), fire: false };
        }
        dir = nowDir;
        since = pendingSince;
        pending = null;
        locked = false;
        return { dir, ms: now - since, fire: false };
      }
      pending = null;
      if (nowDir !== dir) {
        dir = nowDir;
        since = now;
        locked = false;
        return { dir, ms: 0, fire: false };
      }
      const ms = now - since;
      if (locked) return { dir, ms, fire: false };
      if (ms >= HOLD_MS) {
        locked = true;
        return { dir, ms, fire: true };
      }
      return { dir, ms, fire: false };
    },
  };
}

function armSample(landmarks, t) {
  if (!landmarks || landmarks.length < 17) return null;
  let best = null;
  for (const [shoulderI, wristI] of [
    [11, 15],
    [12, 16],
  ]) {
    const shoulder = landmarks[shoulderI];
    const wrist = landmarks[wristI];
    if (!shoulder || !wrist) continue;
    const vis = Math.min(shoulder.visibility ?? 1, wrist.visibility ?? 1);
    if (vis < MIN_VIS) continue;
    const dx = shoulder.x - wrist.x;
    const dy = wrist.y - shoulder.y;
    const dist = Math.hypot(dx, dy);
    if (!best || dist > best.dist) best = { dx, dy, dist, t };
  }
  return best;
}

async function createLandmarker() {
  const { PoseLandmarker, FilesetResolver } = await import(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14"
  );
  const files = await FilesetResolver.forVisionTasks(WASM);
  const base = {
    modelAssetPath: MODEL,
  };
  try {
    return await PoseLandmarker.createFromOptions(files, {
      baseOptions: { ...base, delegate: "GPU" },
      runningMode: "VIDEO",
      numPoses: 1,
    });
  } catch {
    return PoseLandmarker.createFromOptions(files, {
      baseOptions: { ...base, delegate: "CPU" },
      runningMode: "VIDEO",
      numPoses: 1,
    });
  }
}

function cameraFailMessage(err) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "瀏覽器未允許鏡頭。請到網址左側設定允許相機，或改按綠圈／紅叉";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "找不到鏡頭，請改按綠圈或紅叉";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "鏡頭被其他 App 占用，請關掉後再試，或改按綠圈／紅叉";
  }
  if (name === "SecurityError") {
    return "此瀏覽器無法開鏡頭，請用 Safari／Chrome 開本站，或改按綠圈／紅叉";
  }
  return "鏡頭沒打開，請改按綠圈或紅叉";
}

async function openUserCamera() {
  const media = navigator.mediaDevices;
  if (!media?.getUserMedia) {
    const err = new Error("getUserMedia missing");
    err.name = "SecurityError";
    throw err;
  }
  const attempts = [
    { audio: false, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } },
    { audio: false, video: { facingMode: "user" } },
    { audio: false, video: true },
  ];
  let lastErr;
  for (const constraints of attempts) {
    try {
      return await media.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        throw err;
      }
    }
  }
  throw lastErr || new Error("camera failed");
}

/**
 * @param {HTMLVideoElement} video
 * @param {{ onStatus: (text: string) => void, onDirection: (dir: string) => void }} hooks
 */
export function startArmCamera(video, hooks) {
  let stopped = false;
  let raf = 0;
  /** @type {MediaStream | null} */
  let stream = null;
  /** @type {{ close?: () => void, detectForVideo: Function } | null} */
  let landmarker = null;
  const tracker = createHoldTracker();

  const stopTracks = () => {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (video) video.srcObject = null;
  };

  let lastDetect = 0;
  const loop = () => {
    if (stopped) return;
    raf = requestAnimationFrame(loop);
    if (!landmarker || !video.videoWidth) return;
    const now = performance.now();
    if (now - lastDetect < 80) return;
    lastDetect = now;
    let sample = null;
    try {
      const result = landmarker.detectForVideo(video, now);
      sample = armSample(result?.landmarks?.[0], now);
    } catch {
      return;
    }
    const state = tracker.push(sample || { dx: 0, dy: 0, dist: 0, t: now });
    hooks.onProgress?.(state.dir ? state.ms : 0);
    if (!state.dir) {
      hooks.onStatus("把手停在開口方向");
      return;
    }
    if (state.fire) {
      hooks.onStatus("可以換方向了");
      hooks.onDirection(state.dir);
      return;
    }
    hooks.onStatus(`停住 ${(state.ms / 1000).toFixed(1)} 秒`);
  };

  const run = async () => {
    hooks.onStatus("正在打開鏡頭…");
    try {
      stream = await openUserCamera();
    } catch (err) {
      hooks.onStatus(cameraFailMessage(err));
      return;
    }
    if (stopped) {
      stopTracks();
      return;
    }
    video.srcObject = stream;
    video.muted = true;
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "");
    video.playsInline = true;
    try {
      await video.play();
    } catch (err) {
      hooks.onStatus(cameraFailMessage(err));
      return;
    }
    hooks.onStatus("正在載入辨識…");
    try {
      landmarker = await createLandmarker();
    } catch {
      hooks.onStatus("辨識載入失敗，請改按綠圈或紅叉");
      return;
    }
    if (stopped) return;
    hooks.onStatus("把手停在開口方向 2 秒");
    raf = requestAnimationFrame(loop);
  };

  void run();

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    try {
      landmarker?.close?.();
    } catch {
      /* already closed */
    }
    landmarker = null;
    stopTracks();
  };
}
