// hall.js — قاعة الوكلاء التسعة. three.js + primitives بس.
// كل روبوت حالته بصرية من robots.json (ACTIVE/DEGRADED/FAILED/UNVERIFIED):
// ممنوع يبان شغال لمجرد إن شكله موجود.
import * as THREE from './vendor/three.module.js';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/postprocessing/OutputPass.js';
import { Reflector } from './vendor/objects/Reflector.js';
import { Hall, ORDER } from './pad6.js';
import { motionProfile, computeJointAttention } from './motion7.js';

const CHORD_W = {
  'orchestrator|security': 1.6867,
  'orchestrator|researcher': 0.8826,
  'orchestrator|analytics': 0.8826,
  'orchestrator|media': 0.8394,
  'orchestrator|innovator': 0.8394,
  'orchestrator|developer': 0.8826,
  'orchestrator|support': 0.8394,
  'orchestrator|learning': 0.8394,
  'security|researcher': 0.8826,
  'security|analytics': 0.8826,
  'security|media': 0.8394,
  'security|innovator': 0.8394,
  'security|developer': 0.8826,
  'security|support': 0.8394,
  'security|learning': 0.8394,
  'researcher|analytics': 1.0805,
  'researcher|media': 1.052,
  'researcher|innovator': 1.052,
  'researcher|developer': 1.0805,
  'researcher|support': 1.052,
  'researcher|learning': 1.052,
  'analytics|media': 1.052,
  'analytics|innovator': 1.052,
  'analytics|developer': 1.0805,
  'analytics|support': 1.052,
  'analytics|learning': 1.052,
  'media|innovator': 1.0844,
  'media|developer': 1.0558,
  'media|support': 1.0844,
  'media|learning': 1.0844,
  'innovator|developer': 1.0558,
  'innovator|support': 1.0844,
  'innovator|learning': 1.0844,
  'developer|support': 1.052,
  'developer|learning': 1.052,
  'support|learning': 1.0844
};


export const STATE_COLOR = {
  ACTIVE: '#3ee08f', DEGRADED: '#f5b93b', FAILED: '#ef4444', UNVERIFIED: '#5b7386'
};

/* ---------- خلفية القاعة ---------- */
function backdropTexture() {
  const W = 2048, H = 900;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#070a18');
  sky.addColorStop(0.5, '#0d1430');
  sky.addColorStop(1, '#080b16');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);

  let x = -20;
  while (x < W + 20) {
    const w = 46 + Math.random() * 90;
    const h = 110 + Math.random() * 380;
    const y = H - h - 30;
    g.fillStyle = 'rgba(13,19,44,0.95)';
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(70,120,220,0.3)'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    for (let wy = y + 14; wy < H - 50; wy += 22) {
      for (let wx = x + 8; wx < x + w - 8; wx += 16) {
        if (Math.random() > 0.55) {
          g.fillStyle = Math.random() > 0.5 ? 'rgba(120,200,255,0.5)' : 'rgba(190,120,255,0.4)';
          g.fillRect(wx, wy, 6, 9);
        }
      }
    }
    x += w + 14;
  }

  /* the wordmark used to sit in the middle of the frame; the hall is the content */

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture(hex) {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, hex);
  grad.addColorStop(0.35, hex + 'aa');
  grad.addColorStop(1, hex + '00');
  g.fillStyle = grad; g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- روبوت من primitives ---------- */
function buildRobot(role, cfg) {
  /* SHAPE CONTRACT v4 — nine radical forms, not humanoids. Each form has its own
     height/width ratio; the frame is one fixed camera, no cropping. */
  const FORMS = {
    support:      { form: 'bench',   ratio: 0.35, hM: 1.41 },
    media:        { form: 'saucer',  ratio: 0.55, hM: 1.41 },
    learning:     { form: 'dome',    ratio: 0.80, hM: 1.80 },
    orchestrator: { form: 'orb',     ratio: 1.00, hM: 1.80 },
    researcher:   { form: 'teardrop',ratio: 1.35, hM: 1.80 },
    innovator:    { form: 'arch',    ratio: 1.80, hM: 1.80 },
    analytics:    { form: 'stepped', ratio: 2.40, hM: 2.20 },
    security:     { form: 'cone',    ratio: 3.20, hM: 2.20 },
    developer:    { form: 'needle',  ratio: 5.00, hM: 2.20 },
  };
  const rid = role.agent_id.split('.')[1];
  const f = FORMS[rid] || { form: 'orb', ratio: 1.0, hM: 1.8 };

  const G = new THREE.Group();
  const state = role.runtime_status;
  const alive = state === 'ACTIVE' || state === 'DEGRADED';
  const accent = new THREE.Color(role.accent);
  const stateCol = new THREE.Color(STATE_COLOR[state] || '#5b7386');
  const black = rid.indexOf('security') >= 0;

  const identityCol = accent.clone();
  const bodyCol = identityCol.clone().multiplyScalar(black ? 0.55 : (alive ? 1.0 : 0.78));
  /* M1 metal / M2 glass / M3 rubber, assigned per character; the accent tints it */
  const MAT_CLASS = { security: 'metal', orchestrator: 'metal', developer: 'metal',
                      analytics: 'glass', learning: 'glass', media: 'glass',
                      researcher: 'rubber', innovator: 'rubber', support: 'rubber' };
  const matClass = MAT_CLASS[(role.agent_id || '').split('.').pop()] || 'metal';
  const tint = (c, k) => c.clone().multiplyScalar(k);
  const shell = matClass === 'metal'
    ? new THREE.MeshPhysicalMaterial({ color: tint(new THREE.Color('#7C828E'), 1).lerp(bodyCol, 0.35), metalness: 1.0, roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.25, envMapIntensity: 1.35 })
    : matClass === 'glass'
      ? new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#101820'), metalness: 0.0, roughness: 0.06, transmission: 1.0, ior: 1.5, thickness: 0.45, envMapIntensity: 1.5, transparent: true })
      : new THREE.MeshPhysicalMaterial({ color: tint(new THREE.Color('#23262D'), 1).lerp(bodyCol, 0.30), metalness: 0.0, roughness: 0.85, envMapIntensity: 0.8 });
  const shell2 = new THREE.MeshStandardMaterial({
    color: identityCol.clone().lerp(new THREE.Color(0xf2f6ff), black ? 0.10 : 0.55).multiplyScalar(alive ? 1.0 : 0.86),
    roughness: 0.5, metalness: 0.4 });
  const neon = new THREE.MeshStandardMaterial({
    color: alive ? accent : stateCol, emissive: alive ? accent : stateCol,
    emissiveIntensity: state === 'ACTIVE' ? 2.6 : state === 'DEGRADED' ? 1.4 : 1.1, roughness: 0.35, metalness: 0.2 });
  const neonSoft = new THREE.MeshStandardMaterial({
    color: alive ? accent : stateCol, emissive: alive ? accent : stateCol,
    emissiveIntensity: state === 'ACTIVE' ? 1.1 : state === 'DEGRADED' ? 0.6 : 0.55, roughness: 0.5, metalness: 0.2 });

  const H = f.hM, W = H / f.ratio;          // the ratio IS the contract
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); G.add(m); return m; };

  if (f.form === 'bench') {
    const b = add(new THREE.BoxGeometry(W, H, W * 0.45), shell, 0, H / 2, 0);
    add(new THREE.BoxGeometry(W * 0.96, H * 0.10, W * 0.47), neonSoft, 0, H * 0.72, 0);
    add(new THREE.BoxGeometry(W * 0.10, H * 0.55, W * 0.10), shell2, -W * 0.38, H * 0.27, 0);
    add(new THREE.BoxGeometry(W * 0.10, H * 0.55, W * 0.10), shell2, W * 0.38, H * 0.27, 0);
  } else if (f.form === 'saucer') {
    const s1 = add(new THREE.SphereGeometry(W / 2, 28, 16), shell, 0, H * 0.45, 0); s1.scale.set(1, H / W, 1);
    add(new THREE.SphereGeometry(W * 0.16, 18, 12), neon, 0, H * 0.85, 0);
  } else if (f.form === 'dome') {
    const d1 = add(new THREE.SphereGeometry(W / 2, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), shell, 0, H * 0.28, 0);
    d1.scale.set(1, (H * 0.72) / (W / 2), 1);
    add(new THREE.BoxGeometry(W, H * 0.28, W * 0.5), shell2, 0, H * 0.14, 0);
    add(new THREE.TorusGeometry(W * 0.46, W * 0.02, 8, 28), neonSoft, 0, H * 0.28, 0).rotation.x = Math.PI / 2;
  } else if (f.form === 'orb') {
    add(new THREE.SphereGeometry(W / 2, 32, 20), shell, 0, H / 2, 0);
    add(new THREE.TorusGeometry(W * 0.50, W * 0.025, 8, 32), neonSoft, 0, H / 2, 0).rotation.x = Math.PI / 2;
  } else if (f.form === 'teardrop') {
    add(new THREE.SphereGeometry(W / 2, 30, 18), shell, 0, H * 0.36, 0);
    add(new THREE.ConeGeometry(W * 0.16, H * 0.42, 16), neon, 0, H * 0.79, 0);
  } else if (f.form === 'arch') {
    const legW = W * 0.18;
    [-1, 1].forEach((s) => add(new THREE.BoxGeometry(legW, H * 0.62, W * 0.35), shell, s * (W / 2 - legW / 2), H * 0.31, 0));
    const a = add(new THREE.TorusGeometry(W * 0.41, W * 0.09, 12, 28, Math.PI), shell, 0, H * 0.62, 0);
    a.rotation.z = 0;
    add(new THREE.BoxGeometry(W * 0.86, H * 0.04, W * 0.36), neonSoft, 0, H * 0.62, 0);
  } else if (f.form === 'stepped') {
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const w = W * (1 - i * 0.22), hh = H / steps;
      add(new THREE.BoxGeometry(w, hh, w * 0.6), i % 2 ? shell2 : shell, 0, hh * (i + 0.5), 0);
      add(new THREE.BoxGeometry(w * 1.01, hh * 0.06, w * 0.61), neonSoft, 0, hh * (i + 1) - hh * 0.05, 0);
    }
  } else if (f.form === 'cone') {
    add(new THREE.ConeGeometry(W / 2, H, 24), shell, 0, H / 2, 0);
    add(new THREE.TorusGeometry(W * 0.5, W * 0.03, 8, 26), neonSoft, 0, H * 0.06, 0).rotation.x = Math.PI / 2;
  } else { // needle
    add(new THREE.CylinderGeometry(W * 0.30, W * 0.30, H * 0.86, 18), shell, 0, H * 0.43, 0);
    add(new THREE.SphereGeometry(W * 0.5, 22, 14), shell2, 0, H * 0.90, 0);
    add(new THREE.TorusGeometry(W * 0.5, W * 0.06, 8, 24), neon, 0, H * 0.90, 0).rotation.x = Math.PI / 2;
  }

  const rimLight = new THREE.PointLight(new THREE.Color(role.accent), (alive ? 1.6 : 0.35) * 1.0, 2.0, 2);
  rimLight.position.set(0, H * 0.6, -0.4);
  G.add(rimLight);
  return G;
}

/* ---------- القاعة ---------- */
export function identityGate(rows) {
  /* Identity = silhouette + colour. Two of the nine that read the same outline
     or the same colour are a regression, and they fail here — not a week later.
     Threshold declared before measuring: pairwise silhouette IoU must stay
     <= 0.85. At the 12 px a viewer sees in the hall, a 15% outline difference
     is the smallest one that still reads as a different character. */
  const IOU_MAX = 0.85;
  const fails = [];
  const byAccent = {};
  rows.forEach((r) => {
    if (!r.grid || !r.grid.length) fails.push(r.key + ': no silhouette grid');
    (byAccent[r.accent] = byAccent[r.accent] || []).push(r.key);
    if (r.bodyColorSource !== 'identity') fails.push(r.key + ': body colour is not from identity');
  });
  Object.keys(byAccent).forEach((a) => {
    if (byAccent[a].length > 1) fails.push('identical accent ' + a + ': ' + byAccent[a].join(', '));
  });
  const pairs = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const A = rows[i].grid, B = rows[j].grid;
      if (!A || !B || A.length !== B.length) continue;
      let inter = 0, uni = 0;
      for (let k = 0; k < A.length; k++) { const a = A[k] ? 1 : 0, b = B[k] ? 1 : 0; inter += a & b; uni += a | b; }
      const iou = uni ? inter / uni : 1;
      pairs.push({ a: rows[i].key, b: rows[j].key, iou: +iou.toFixed(3) });
      if (iou > IOU_MAX) fails.push('silhouettes too alike (' + iou.toFixed(2) + '): ' + rows[i].key + ' / ' + rows[j].key);
    }
  }
  pairs.sort((x, y) => y.iou - x.iou);
  /* ADVISORY ONLY (18 Dec, per art direction): IoU normalises the bounding box,
     so it loses aspect ratio and mass distribution — the two things the eye reads.
     It reports, it never fails a build. The blocking test is the 12-px human
     discrimination score: nine shapes, nine names, correct out of nine. */
  return { pass: fails.length === 0, blocking: false, iou_max: IOU_MAX, fails,
           worst_pairs: pairs.slice(0, 6),
           note: 'advisory: not a build gate. blocking test = 12px discrimination score' };
}

export function mountHall({ container, labelLayer, robots, onPick }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x04060c, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x04060c, 16, 42);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  window.__scene = scene; window.__camera = camera; window.__renderer = renderer; window.__THREE = THREE;

  /* a small lit room, baked to a PMREM environment: metal and glass have nothing
     to reflect without it, and no light rig fixes that. */
  const envScene = new THREE.Scene();
  const envPanels = [
    [6, 3, 0.1, 0xbfe4ff, 6, 3.2, -6],    [-7, 3, 0.1, 0x5a7bff, 4, 3.2, -3],
    [0.1, 5, 4, 0x9a6bff, -6, 2.4, 2],    [0.1, 4, 3, 0x2a3f66, 6, 1.8, 2],
    [5, 0.1, 5, 0x1b2436, 0, -2.6, 0],    [3, 2.2, 0.1, 0xffd9a8, 0, 4.4, 6]
  ];
  envPanels.forEach(([w, h, d, col, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    m.position.set(x, y, z); envScene.add(m);
  });
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromScene(envScene, 0.06);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.0;

  /* one key, one rim, one faint fill - nothing else lights the hall */
  const keyLight = new THREE.DirectionalLight(0xdfeeff, 2.6); keyLight.position.set(3.2, 6.0, 4.5); scene.add(keyLight);
  const rimLight2 = new THREE.DirectionalLight(0x7a86ff, 1.5); rimLight2.position.set(-5.0, 3.4, -6.0); scene.add(rimLight2);
  const fillLight = new THREE.DirectionalLight(0x334a6e, 0.35); fillLight.position.set(-2.0, 1.6, 5.0); scene.add(fillLight);
  /* the old four-light rig is gone; key/rim/fill above replace it */

  const sky = new THREE.Mesh(new THREE.PlaneGeometry(70, 34), new THREE.MeshBasicMaterial({ color: 0x070b16 }));
  sky.position.set(0, 8, -19); scene.add(sky);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(23, 9.6), new THREE.MeshBasicMaterial({ map: backdropTexture(), color: 0x6f7f95 }));
  wall.position.set(0, 3.1, -15);
  scene.add(wall);

  const floorTex = (() => {
    const s = 512;
    const c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, '#12203a'); grad.addColorStop(0.55, '#0a1020'); grad.addColorStop(1, '#05070d');
    g.fillStyle = grad; g.fillRect(0, 0, s, s);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  // أرضية عاكسة
  const mirror = new Reflector(new THREE.PlaneGeometry(52, 52), {
    clipBias: 0.003, textureWidth: 1024, textureHeight: 1024, color: 0x1a2634
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = 0;
  scene.add(mirror);
  // طبقة تظليل فوق الانعكاس: بتخفّفه مع البعد
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(52, 52),
    new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, opacity: 0.8, depthWrite: false }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.004;
  scene.add(shade);

  const neonMat = (hex, i) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: i, roughness: 0.3 });
  [[-5.4, 0x2f7bff], [5.4, 0xa63bff]].forEach(([x, hex]) => {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 7, 12), neonMat(hex, 2.2));
    tube.position.set(x, 3.4, -8.5); scene.add(tube);

    // عمود ضوء (volumetric وهمي)
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 1.35, 6.4, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.055,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    shaft.position.set(x * 0.92, 3.4, -7.9);
    scene.add(shaft);
  });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(11, 0.05, 0.05), neonMat(0x4fd8ff, 1.8));
  strip.position.set(0, 4.0, -9.4); scene.add(strip);

  /* ---------- التوزيع ---------- */
  /* one readable arc: every character gets its own screen column, the leader
     sits centre and forward, the wings fall back along a gentle curve. */
  const ARC_STEP = 2.15, ARC_R = 26;
  const SLOT = ['media', 'analytics', 'security', 'researcher', 'orchestrator',
                'innovator', 'developer', 'support', 'learning'];
  const layout = {};
  SLOT.forEach((k, i) => {
    const x = (i - 4) * ARC_STEP;
    layout[k] = [x, k === 'orchestrator' ? 0.6 : -Math.pow(Math.abs(x), 2) / ARC_R];
  });
  const scales = {
    researcher: 1.0, innovator: 0.95, developer: 1.03, media: 0.98,
    security: 1.16, analytics: 1.0, learning: 0.97, support: 0.84, orchestrator: 1.34
  };
  const backRow = { researcher: 1, innovator: 1, developer: 1, media: 1 };
  const props = {
    security: { sx: 1.24, sy: 0.9, sz: 1.14 },
    support: { sx: 0.96, sy: 0.84, sz: 0.96 },
    orchestrator: { sy: 1.1 },
    developer: { sz: 1.05 },
    media: { sx: 1.04 }
  };

  const marks = [];
  const glowCache = {};

  /* PAD v2: read what survived the last session before anything is drawn, and
     decay it for the whole time the tab was closed. localStorage is the backing. */
  /* file:// on mobile Chrome can throw on the localStorage getter itself, so the
     store is probed once and falls back to memory: the hall runs, it just forgets. */
  const padStore = (() => {
    try { const s = window.localStorage; s.getItem('__probe'); return s; }
    catch (e) { const mem = {}; return { getItem: (k) => (k in mem ? mem[k] : null),
      setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } }; }
  })();
  const hallPads = Hall.load(padStore, Date.now());
  const bots = hallPads.bots;
  const now0 = Date.now();
  ORDER.forEach((k) => { if (bots[k]) bots[k].tick(now0); });
  const savePads = () => hallPads.save(padStore);
  let audioCtx = null, audioArmed = false;
  window.addEventListener('pointerdown', () => { audioArmed = true; }, { once: true });
  const tone = (b) => {
    if (!audioArmed || !b) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); window.__audioCtx = audioCtx;
      const m = b.state(Date.now());
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = 220 * m.pitch;
      g.gain.value = 0.0001; o.connect(g); g.connect(audioCtx.destination);
      const t0 = audioCtx.currentTime;
      g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      o.start(t0); o.stop(t0 + 0.2);
    } catch (e) {}
  };
  window.__pad = bots;
  window.__motionOf = (k) => (bots[k] ? motionProfile(bots[k]) : null);
  window.__hallPads = hallPads;
  const pulses = {};                    // key -> {at, intensity}
  const lastSourcePulse = {}, lastTargetPulse = {};
  /* ---- unified pulse: spatial tone at the character's real (x,0,z), a spark
     along the two strongest chords, and a delayed reply from each neighbour. ---- */
  const pulseLog = [];
  window.__pulseLog = pulseLog;
  const worldPos = (k) => {
    const g = (window.__robotGroups || []).find((r) => r.key === k);
    if (!g) return [0, 0, 0];
    const p = new THREE.Vector3();
    g.group.getWorldPosition(p);
    return [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)];
  };
  window.__chordW = CHORD_W;
  const chordOf = (a, b) => CHORD_W[a + '|' + b] !== undefined ? CHORD_W[a + '|' + b] : (CHORD_W[b + '|' + a] || 0);
  const topChords = (k, n) => ORDER.filter((x) => x !== k)
    .map((x) => ({ to: x, w: chordOf(k, x) })).sort((p, q) => q.w - p.w).slice(0, n);
  const emitTone = (k, when, kind) => {
    const pos = worldPos(k);
    const b = bots[k];
    const m = b.state(Date.now());
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); window.__audioCtx = audioCtx;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), pan = audioCtx.createPanner();
      pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse';
      pan.positionX ? (pan.positionX.value = pos[0], pan.positionY.value = pos[1], pan.positionZ.value = pos[2])
                    : pan.setPosition(pos[0], pos[1], pos[2]);
      o.type = 'sine'; o.frequency.value = 220 * m.pitch * (kind === 'reply' ? 1.06 : 1.0);
      g.gain.value = 0.0001;
      o.connect(g); g.connect(pan); pan.connect(audioCtx.destination);
      const t = audioCtx.currentTime + Math.max(0, when - audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(kind === 'reply' ? 0.035 : 0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.start(t); o.stop(t + 0.2);
    } catch (e) {}
    return pos;
  };

  /* ---- pre-signal: a 70 ms cue before the hesitation gap, so 527 ms reads as
     hesitation, not as a frozen page. The ratio is MEASURED (see CUE_RATIO note). */
  const CUE_MS = 70;
  const CUE_MIN_HESITATION = 250;   // under this nobody reads a hang; a cue here is noise
  const CUE_RATIO_MIN = 0.04, CUE_RATIO_MAX = 0.12;
  /* the cue grows with the real delay on a log scale (Weber-Fechner): silence
     under 250 ms, 4% dim at 250 ms, 12% at the 700 ms cap. */
  const cueRatioFor = (h) => h < CUE_MIN_HESITATION ? 0
    : Math.min(CUE_RATIO_MAX, CUE_RATIO_MIN + (CUE_RATIO_MAX - CUE_RATIO_MIN)
        * Math.log(h / CUE_MIN_HESITATION) / Math.log(700 / CUE_MIN_HESITATION));
  const cues = {};
  window.__cueLog = [];
  const cueMats = {};
  const cueMatsOf = (k, group) => {
    if (cueMats[k]) return cueMats[k];
    const list = [];
    group.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (m.userData.__cue === undefined) m.userData.__cue = { c: m.color ? m.color.clone() : null, e: m.emissiveIntensity };
      list.push(m); }); });
    cueMats[k] = list; return list;
  };
  const applyDim = (k, group, f) => cueMatsOf(k, group).forEach((m) => {
    const o = m.userData.__cue; if (m.color && o.c) m.color.copy(o.c).multiplyScalar(f);
    if (o.e !== undefined) m.emissiveIntensity = o.e * f;
  });
  const cue = (k) => {
    const ratio = cueRatioFor(motionProfile(bots[k]).hesitationMs);
    if (!ratio) return;
    cues[k] = { at: Date.now(), dur: CUE_MS, ratio };
    window.__cueLog.push({ k, at: Date.now(), ratio: +ratio.toFixed(3) });
  };

  /* ---- bag shuffle: nine in a bag, drawn one at a time, reshuffled when empty.
     A reshuffle never puts the last-drawn character first, so a run never exceeds 1. ---- */
  const bagPool = [], bagLog = [];
  const reshuffle = (avoid) => {
    bagPool.length = 0; ORDER.forEach((k) => bagPool.push(k));
    for (let i = bagPool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bagPool[i], bagPool[j]] = [bagPool[j], bagPool[i]]; }
    if (bagPool[bagPool.length - 1] === avoid && bagPool.length > 1) {
      const t = bagPool[bagPool.length - 1]; bagPool[bagPool.length - 1] = bagPool[0]; bagPool[0] = t;
    }
  };
  window.__bagNext = () => {
    const last = bagLog[bagLog.length - 1];
    if (!bagPool.length) reshuffle(last);
    const k = bagPool.pop(); bagLog.push(k); if (bagLog.length > 500) bagLog.shift();
    return k;
  };
  window.__bagLog = bagLog;

  /* ---- input buffering: a press inside the cooldown is queued and runs at the
     first allowed moment, never dropped. ---- */
  const cooldownUntil = {}, bufferLog = [];
  window.__bufferLog = bufferLog;
  window.__press = (k) => {
    const now = Date.now();
    const cd = motionProfile(bots[k]).hesitationMs;
    if (now >= (cooldownUntil[k] || 0)) {
      cooldownUntil[k] = now + cd;
      bufferLog.push({ k, at: now, executed: true, waited: 0 });
      return { executed: true, waited: 0, feed: window.__feed(k, 'praised', 1) };
    }
    const wait = (cooldownUntil[k] || 0) - now, t0 = now;
    bufferLog.push({ k, at: now, executed: false, waited: wait });
    setTimeout(() => {
      cooldownUntil[k] = Date.now() + cd;
      bufferLog[bufferLog.length - 1] = { k, at: t0, executed: true, ranAt: Date.now(), waited: Date.now() - t0, cooldown: cd };
      window.__feed(k, 'praised', 1);
    }, wait);
    return { executed: false, waited: wait, cooldown: cd };
  };

  window.__feed = (key, type, weight) => {
    const now = Date.now();
    cue(key);
    const d = hallPads.interact(key, type, weight === undefined ? 1 : weight, now);
    savePads(); tone(bots[key]);
    const ja = computeJointAttention({ agents: bots, sourceIdx: ORDER.indexOf(key), delta: d, now,
      lastSourcePulse, lastTargetPulse });
    const shock = Math.abs(d.P) + Math.abs(d.A) + 1.2 * Math.abs(d.D);
    const entry = { at: now, source: key, delta: { P: +d.P.toFixed(3), A: +d.A.toFixed(3), D: +d.D.toFixed(3) },
                    shock: +shock.toFixed(3), fired: false, chords: [], replies: [] };
    if (shock >= 0.20) {
      entry.fired = true;
      entry.sourcePos = emitTone(key, 0, 'emit');
      const chords = topChords(key, 2);
      entry.chords = chords.map((c) => ({ to: c.to, w: +c.w.toFixed(4) }));
      chords.forEach((c) => {
        const mp = motionProfile(bots[c.to]);
        const delay = mp.hesitationMs;
        const t0 = Date.now();
        setTimeout(() => {
          cue(c.to);
          const pos = emitTone(c.to, 0, 'reply');
          pulses[c.to] = { at: Date.now(), intensity: Math.min(1, c.w / 1.7), settleMs: mp.settleMs };
          entry.replies.push({ to: c.to, hesitationMs: delay, actualDelayMs: Date.now() - t0,
                               deltaMs: (Date.now() - t0) - delay, pos });
        }, delay);
      });
      (ja.pulses || []).forEach((p) => { pulses[p.name] = { at: Date.now(), intensity: p.intensity, settleMs: p.settleMs }; });
    }
    pulseLog.push(entry);
    if (pulseLog.length > 100) pulseLog.shift();
    window.__lastJointAttention = ja;
    return { delta: d, joint: ja, pulse: entry };
  };
  window.__padState = () => {
    const now = Date.now();
    ORDER.forEach((k) => bots[k] && bots[k].tick(now));
    savePads();
    const o = {};
    ORDER.forEach((k) => {
      if (!bots[k]) return;
      const st = bots[k].state(now);
      o[k] = { P: +bots[k].P.toFixed(4), A: +bots[k].A.toFixed(4), D: +bots[k].D.toFixed(4),
               n: bots[k].interactions, neglectH: st.neglectH, motion: st };
    });
    return o;
  };
  /* test hook: shift every logical clock back by ms, then reload. The only way
     to run an 8-hour decay test without waiting 8 hours. */
  window.__age = (ms) => {
    /* an 8-hour jump has to move BOTH clocks: the decay clock and the neglect
       clock. Moving only t leaves lastContact at 'now' and curiosity reads zero. */
    ORDER.forEach((k) => { if (bots[k]) { bots[k].t -= ms; bots[k].lastContact -= ms; } });
    savePads(); return true;
  };
  setInterval(() => { const now = Date.now(); ORDER.forEach((k) => bots[k] && bots[k].tick(now)); savePads(); }, 5000);
  window.addEventListener('pagehide', savePads);
  window.addEventListener('visibilitychange', () => { if (document.hidden) savePads(); });

  robots.forEach((role) => {
    const key = role.agent_id.split('.')[1];
    const pos = layout[key] || [0, 0];
    const sc = scales[key] || 1;
    const alive = role.runtime_status === 'ACTIVE' || role.runtime_status === 'DEGRADED';
    const stateCol = new THREE.Color(STATE_COLOR[role.runtime_status] || '#5b7386');

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.44 * sc, 0.48 * sc, 0.1, 28),
      new THREE.MeshStandardMaterial({ color: 0x0e1626, metalness: 0.85, roughness: 0.32 }));
    ped.position.set(pos[0], 0.05, pos[1]); scene.add(ped);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45 * sc, 0.013, 8, 40),
      new THREE.MeshStandardMaterial({
        color: stateCol, emissive: stateCol,
        emissiveIntensity: alive ? 2.0 : 0.25
      }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(pos[0], 0.105, pos[1]); scene.add(ring);

    const gkey = role.runtime_status;
    if (!glowCache[gkey]) glowCache[gkey] = glowTexture(STATE_COLOR[gkey]);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.45 * sc, 1.45 * sc),
      new THREE.MeshBasicMaterial({
        map: glowCache[gkey], color: stateCol, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: alive ? 0.22 : 0.08
      }));
    halo.rotation.x = -Math.PI / 2; halo.position.set(pos[0], 0.02, pos[1]); scene.add(halo);

    const g = buildRobot(role, { scale: sc, prop: props[key] || {} });
    (window.__robotGroups = window.__robotGroups || []).push({ key, group: g, accent: role.accent, state: role.runtime_status });
    g.position.set(pos[0], 0.1, pos[1]);
    if (key === 'security') g.rotation.y = 0.12;
    if (key === 'support') g.rotation.y = -0.12;
    scene.add(g);

    if (key === 'orchestrator') {
      const platform = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.82, 0.24, 32),
        new THREE.MeshStandardMaterial({ color: 0x101a2c, metalness: 0.9, roughness: 0.3 }));
      platform.position.set(pos[0], 0.13, pos[1]); scene.add(platform);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.11, 0.56),
        new THREE.MeshStandardMaterial({ color: 0x0b1220, metalness: 0.8, roughness: 0.35 }));
      seat.position.set(pos[0], 0.32, pos[1] - 0.05); scene.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.1),
        new THREE.MeshStandardMaterial({ color: 0x16233a, metalness: 0.8, roughness: 0.32 }));
      back.position.set(pos[0], 0.72, pos[1] - 0.34); scene.add(back);
      const backEdge = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.04, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x6fb8ff, emissive: 0x6fb8ff, emissiveIntensity: 1.6 }));
      backEdge.position.set(pos[0], 1.04, pos[1] - 0.3); scene.add(backEdge);
      g.position.y = 0.35;
    }

    // ضوء rim من ورا الروبوت بلونه
    (window.__robotGroups = window.__robotGroups || []);
    const mv = ((bots[key] ? bots[key].P : 0) + 1) / 2;   // PAD pleasure drives the rim
    /* per-character point lights removed: the env map and the rim carry it now */
    const backGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: glowCache[role.runtime_status], color: new THREE.Color(role.accent),
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: alive ? 0.28 : 0.06
      }));
    backGlow.position.set(pos[0], 1.15, pos[1] - 0.9);
    scene.add(backGlow);

    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'bot-label s-' + role.runtime_status.toLowerCase();
    const metric = role.performance_metrics;
    /* no metric means no line at all — an empty state was printing "مفيش بيانات" on seven labels */
    el.innerHTML = '<b>' + role.role_ar + '</b><i>' + role.role_en + '</i>'
      + (metric && metric.value ? '<s><span dir="ltr">' + metric.value + '</span></s>' : '');
    el.addEventListener('click', (e) => { e.stopPropagation(); onPick(role.agent_id); });
    labelLayer.appendChild(el);

    const baseY = 0.1 + 1.42 * sc + (key === 'orchestrator' ? 0.85 : 0);
    marks.push({ el, pos: new THREE.Vector3(pos[0], baseY + (backRow[key] ? 0.5 : 0.12), pos[1]) });
  });

  /* ---------- كاميرا ---------- */
  let yaw = 0, pitch = 0.06, targetYaw = 0, targetPitch = 0.06;
  let dist = 8.4, targetDist = 8.4, userZoomed = false;
  /* fit the whole hall: the distance that keeps every character inside the
     vertical and horizontal field of view, with a 8% margin. */
  const hallExtent = (() => {
    let maxAbsX = 0, minZ = 0, maxZ = 0;
    ORDER.forEach((k) => { const p = layout[k]; if (!p) return;
      maxAbsX = Math.max(maxAbsX, Math.abs(p[0])); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); });
    return { halfW: maxAbsX + 0.75, halfD: (maxZ - minZ) / 2 + 0.6 };   // character half-width + margin
  })();
  const baseDist = () => {
    const a = container.clientWidth / Math.max(container.clientHeight, 1);
    const halfV = Math.tan((camera.fov * Math.PI / 180) / 2);
    const halfH = halfV * a;
    return Math.max(hallExtent.halfW / halfH, 1.05 / halfV) * 1.06;   // width fit, 2.1 m of height
  };

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.5, 0.85));
  composer.addPass(new OutputPass());

  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    composer.setSize(w, h);
    if (!userZoomed) targetDist = baseDist();
  }

  const el = renderer.domElement;
  let dragging = false, lastX = 0, lastY = 0;
  const pointers = new Map();
  let pinch0 = 0, dist0 = 0;

  el.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { dragging = true; lastX = e.clientX; lastY = e.clientY; }
    if (pointers.size === 2) {
      const p = [...pointers.values()];
      pinch0 = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); dist0 = targetDist;
    }
    el.setPointerCapture?.(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const p = [...pointers.values()];
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      if (pinch0 > 0) { targetDist = Math.min(16, Math.max(3.5, dist0 * (pinch0 / d))); userZoomed = true; }
      return;
    }
    if (!dragging) return;
    targetYaw = Math.max(-0.5, Math.min(0.5, targetYaw + (e.clientX - lastX) * 0.004));
    targetPitch = Math.max(-0.1, Math.min(0.4, targetPitch + (e.clientY - lastY) * 0.003));
    lastX = e.clientX; lastY = e.clientY;
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) dragging = false;
    if (pointers.size < 2) pinch0 = 0;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    targetDist = Math.min(16, Math.max(3.5, targetDist + e.deltaY * 0.004)); userZoomed = true;
  }, { passive: false });

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const v = new THREE.Vector3();
  let raf = 0;
  let tSec = 0;
  let lastFrameMs = performance.now();
  function frame() {
    raf = requestAnimationFrame(frame);
    /* motion time is clamped so a backgrounded tab never jumps; mood (PAD) and
       neglect always read real Date.now(), never this clamped dt. */
    const nowMsF = performance.now();
    const rawDt = Math.min((nowMsF - lastFrameMs) / 1000, 0.05);
    lastFrameMs = nowMsF;
    tSec += rawDt;
    /* PAD -> motion: every number below comes from motion(), never from a preset */
    for (const r of (window.__robotGroups || [])) {
      const b = bots[r.key];
      if (!b) continue;
      const nowMs = Date.now();
      const m = b.state(nowMs);
      const mp = motionProfile(b);
      const baseY = r.key === 'orchestrator' ? 0.35 : 0.1;
      const pu = pulses[r.key];
      let bump = 0;
      if (pu) {
        const age = nowMs - pu.at;
        if (age > pu.settleMs) delete pulses[r.key];
        else bump = pu.intensity * Math.max(0, 1 - age / pu.settleMs);
      }
      r.group.rotation.z = (m.headTilt * Math.PI / 180) * 0.22
        + Math.sin(tSec * m.speed) * 0.012 * m.amplitude
        + bump * 0.06;
      r.group.position.y = baseY
        + Math.abs(Math.sin(tSec * m.speed * 0.5)) * 0.028 * m.amplitude * m.jerk
        + bump * mp.overshoot * 0.35;
      r.group.rotation.x = m.approach * 0.05 + mp.leanIn * 0.4 + bump * 0.05;
      const cu = cues[r.key];
      if (cu) {
        const a = nowMs - cu.at;
        if (a > cu.dur) { delete cues[r.key]; applyDim(r.key, r.group, 1); }
        else applyDim(r.key, r.group, 1 - cu.ratio * Math.sin(Math.PI * (a / cu.dur)));  // brightness ratio
      }
    }
    yaw += (targetYaw - yaw) * 0.12;
    pitch += (targetPitch - pitch) * 0.12;
    dist += (targetDist - dist) * 0.1;
    camera.position.set(Math.sin(yaw) * dist, 1.65 + pitch * 3.0, Math.cos(yaw) * dist);
    camera.lookAt(0, 1.25, -0.4);

    const w = container.clientWidth, h = container.clientHeight;
    const placed = [];
    for (const m of marks) {
      v.copy(m.pos).project(camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      const show = v.z < 1 && x > -70 && x < w + 70;
      if (show) placed.push({ el: m.el, x, y });
      else m.el.style.display = 'none';
    }
    // تفادي التراكب: نرفع اللافتة فوق اللي قبلها لو اتقاطعوا
    placed.sort((a, b) => b.y - a.y);
    const put = [];
    for (const p of placed) {
      let y = p.y;
      for (let k = 0; k < 8; k++) {
        const hit = put.find((q) => Math.abs(q.x - p.x) < 60 && Math.abs(q.y - y) < 23);
        if (!hit) break;
        y = hit.y - 23;
      }
      put.push({ x: p.x, y });
      p.el.style.display = 'flex';
      const cx = Math.max(42, Math.min(w - 42, p.x));
      p.el.style.transform = 'translate(-50%,-100%) translate(' + cx.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    }
    composer.render();
  }
  frame();

  return {
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      marks.forEach((m) => m.el.remove());
      composer.dispose?.();
      renderer.dispose();
      el.remove();
    }
  };
}
