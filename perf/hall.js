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
function buildLegacyRobot(role, cfg) {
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
    /* chest and hip blocks: the arms had nothing to hang from on a bare column */
    add(new THREE.BoxGeometry(W * 0.86, H * 0.16, W * 0.62), shell2, 0, H * 0.62, 0);
    add(new THREE.BoxGeometry(W * 0.80, H * 0.12, W * 0.58), shell2, 0, H * 0.30, 0);
    add(new THREE.BoxGeometry(W * 0.92, H * 0.02, W * 0.64), neonSoft, 0, H * 0.70, 0);
  }


  /* ---- robot anatomy: a head, a face, two arms, two legs and real joints,
     wrapped around the frozen silhouette so the far-away outline is unchanged ---- */
  {
    const bb = new THREE.Box3().setFromObject(G);
    const size = bb.getSize(new THREE.Vector3());
    const bodyH = Math.max(size.y, 0.4), bodyW = Math.max(size.x, 0.22);
    const topY = bb.max.y, botY = bb.min.y;
    const seg = (r, h) => new THREE.CylinderGeometry(r, r * 0.92, h, 10);
    const legH = bodyH * 0.22, legR = bodyW * 0.075;
    [-1, 1].forEach((sgn) => {
      const hip = new THREE.Mesh(new THREE.SphereGeometry(legR * 0.9, 10, 8), neonSoft);
      hip.position.set(sgn * bodyW * 0.24, botY + legH, 0); G.add(hip);
      const leg = new THREE.Mesh(seg(legR, legH), shell2);
      leg.position.set(sgn * bodyW * 0.24, botY + legH / 2, 0); G.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(legR * 3, legR * 1.2, legR * 4.2), shell2);
      foot.position.set(sgn * bodyW * 0.24, botY + legR * 0.6, legR * 0.9); G.add(foot);
    });
    const shY = botY + bodyH * 0.66, armR = bodyW * 0.055;
    [-1, 1].forEach((sgn) => {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(armR * 1.15, 10, 8), neonSoft);
      sh.position.set(sgn * bodyW * 0.52, shY, 0); G.add(sh);
      const upper = new THREE.Mesh(seg(armR, bodyH * 0.34), shell2);
      upper.position.set(sgn * bodyW * 0.60, shY - bodyH * 0.11, 0);
      upper.rotation.z = sgn * 0.22; G.add(upper);
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(armR * 0.95, 10, 8), neonSoft);
      elbow.position.set(sgn * bodyW * 0.66, shY - bodyH * 0.24, 0); G.add(elbow);
      const fore = new THREE.Mesh(seg(armR * 0.9, bodyH * 0.30), shell2);
      fore.position.set(sgn * bodyW * 0.70, shY - bodyH * 0.36, bodyW * 0.06);
      fore.rotation.x = -0.28; G.add(fore);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(armR * 0.85, 10, 8), shell2);
      hand.position.set(sgn * bodyW * 0.72, shY - bodyH * 0.47, bodyW * 0.10); G.add(hand);
    });
    /* a chest plate and a waist band: cheap geometry, big "robot" read */
    const chest = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.72, bodyH * 0.20, bodyW * 0.16), shell2);
    chest.position.set(0, botY + bodyH * 0.70, bodyW * 0.44); G.add(chest);
    const waist = new THREE.Mesh(new THREE.TorusGeometry(bodyW * 0.42, bodyW * 0.045, 8, 26), neonSoft);
    waist.position.set(0, botY + bodyH * 0.46, 0); waist.rotation.x = Math.PI / 2; G.add(waist);
    const headR = Math.max(bodyW * 0.30, 0.11), neckH = bodyH * 0.06;
    const neck = new THREE.Mesh(seg(headR * 0.38, neckH), shell2);
    neck.position.set(0, topY + neckH / 2, 0); G.add(neck);
    const headY = topY + neckH + headR * 0.92;
    const head = new THREE.Mesh(new THREE.SphereGeometry(headR, 20, 14), shell);
    head.position.set(0, headY, 0); G.add(head);
    /* two eyes, not one lens: the expression lives here, the body stays simple */
    const faceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(role.accent || '#7fd0ff'),
      transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96,
      blending: THREE.AdditiveBlending, depthWrite: false });
    const eyes = [];
    [-1, 1].forEach((sgn) => {
      const socket = new THREE.Mesh(new THREE.RingGeometry(headR * 0.30, headR * 0.44, 26), faceMat);
      socket.position.set(sgn * headR * 0.46, headY, headR * 1.00);
      socket.userData.isFace = true; G.add(socket);
      const eye = new THREE.Mesh(new THREE.CircleGeometry(headR * 0.29, 24), whiteMat);
      eye.position.set(sgn * headR * 0.46, headY, headR * 1.03);
      eye.userData.isFace = true; G.add(eye);
      eyes.push({ socket, eye, side: sgn, baseX: sgn * headR * 0.46, baseY: headY });
    });
    G.userData.eyes = eyes;
    G.userData.headY = headY; G.userData.headR = headR;
    const ant = new THREE.Mesh(seg(headR * 0.045, headR * 0.9), shell2);
    ant.position.set(headR * 0.42, headY + headR * 0.95, 0); G.add(ant);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.09, 8, 6), neon);
    tip.position.set(headR * 0.42, headY + headR * 1.42, 0); G.add(tip);
    G.userData.topY = headY + headR * 1.55;   // antenna tip, used to float the label above it
  }

  const rimLight = new THREE.PointLight(new THREE.Color(role.accent), (alive ? 1.6 : 0.35) * 1.0, 2.0, 2);
  rimLight.position.set(0, H * 0.6, -0.4);
  G.add(rimLight);
  return G;
}


/* ---------- hologram: fresnel rim, scanlines, fringes, cone, dust ---------- */
const HOLO_VERT = `
  varying vec3 vN; varying vec3 vV; varying vec3 vP;
  void main() {
    vP = position;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const HOLO_FRAG = `
  uniform float uTime; uniform vec3 uColor;
  varying vec3 vN; varying vec3 vV; varying vec3 vP;
  void main() {
    float facing = abs(dot(normalize(vN), normalize(vV)));
    float fres = pow(1.0 - facing, 2.4);                 // the hologram signature: edges glow, faces clear
    float band = fract(vP.y * 55.0 - uTime * 1.6);
    float scan = smoothstep(0.42, 0.52, band) * step(0.18, fract(vP.y * 9.0 + uTime * 0.07));  // broken lines
    float glitch = step(0.985, fract(sin(floor(uTime * 9.0) + vP.y * 31.0) * 43758.5453));      // rare dropouts
    vec3 col = uColor * (0.75 + fres * 1.35) + vec3(0.06, 0.01, 0.01) * fres + vec3(0.01, 0.03, 0.09) * fres;
    col += vec3(0.15, 0.35, 0.9) * scan * 0.18;          // red fringe
    col -= vec3(0.10, 0.18, 0.0) * scan * 0.12;          // blue/cyan separation
    float alpha = (0.10 + fres * 0.85 + scan * 0.16) * (1.0 - glitch * 0.75);
    gl_FragColor = vec4(col, alpha);
  }`;

function makeHologram(group, color) {
  const uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: HOLO_VERT, fragmentShader: HOLO_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });
  group.traverse((o) => { if (o.isMesh && !o.userData.isFace) { o.material = mat; o.castShadow = false; o.receiveShadow = false; } });
  group.userData.holo = mat;
  return mat;
}


/* ---------- particle hologram: the body is points, not a shader shell ---------- */
function sampleSurface(group, total) {
  const meshes = [];
  group.updateWorldMatrix(true, true);
  group.traverse((o) => { if (o.isMesh && !o.userData.isFace) meshes.push(o); });
  const tris = []; const marks = [];
  let sum = 0;
  meshes.forEach((m) => {
    const g2 = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const pos = g2.attributes.position;
    const list = [];
    for (let i = 0; i < pos.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1).applyMatrix4(m.matrixWorld);
      const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2).applyMatrix4(m.matrixWorld);
      const ab = new THREE.Vector3().subVectors(b, a), ac = new THREE.Vector3().subVectors(c, a);
      const ar = ab.cross(ac).length() * 0.5;
      list.push({ a, b, c }); sum += ar;
    }
    tris.push(list); marks.push(sum);
  });
  const pts = new Float32Array(total * 3);
  let written = 0;
  meshes.forEach((m, mi) => {
    const share = Math.round(total * (marks[mi] - (mi ? marks[mi - 1] : 0)) / Math.max(sum, 1e-6));
    for (let n = 0; n < share && written < total; n++) {
      const t = tris[mi][Math.floor(Math.random() * tris[mi].length)];
      let u = Math.random(), v = Math.random();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      pts[written * 3] = t.a.x + (t.b.x - t.a.x) * u + (t.c.x - t.a.x) * v;
      pts[written * 3 + 1] = t.a.y + (t.b.y - t.a.y) * u + (t.c.y - t.a.y) * v;
      pts[written * 3 + 2] = t.a.z + (t.b.z - t.a.z) * u + (t.c.z - t.a.z) * v;
      written++;
    }
  });
  return { pts: pts.subarray(0, written * 3), count: written };
}


/* ---------- raymarched hologram: SDF in a fragment shader, no geometry ---------- */
const RAY_VERT = `
  varying vec3 vLocal; varying vec3 vView;
  void main() {
    vLocal = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const RAY_FRAG = `
  uniform float uTime; uniform vec3 uColor; uniform vec3 uCam; uniform float uD; uniform int uSteps;
  varying vec3 vLocal; varying vec3 vView;
  float sdSphere(vec3 p, vec3 c, float r) { return length(p - c) - r; }
  float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
    vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - r;
  }
  float map(vec3 p) {
    float d = sdSphere(p, vec3(0.0, 1.05, 0.0), 0.60);          // body
    d = min(d, sdSphere(p, vec3(0.0, 2.12, 0.0), 0.30));        // head
    d = min(d, sdCapsule(p, vec3(-0.55, 1.45, 0.0), vec3(-0.92, 0.98, 0.0), 0.075)); // arm L
    d = min(d, sdCapsule(p, vec3( 0.55, 1.45, 0.0), vec3( 0.92, 0.98, 0.0), 0.075)); // arm R
    d = min(d, sdCapsule(p, vec3(-0.24, 0.50, 0.0), vec3(-0.26, 0.02, 0.0), 0.085)); // leg L
    d = min(d, sdCapsule(p, vec3( 0.24, 0.50, 0.0), vec3( 0.26, 0.02, 0.0), 0.085)); // leg R
    d = min(d, sdCapsule(p, vec3(0.0, 2.40, 0.0), vec3(0.06, 2.78, 0.0), 0.02));     // antenna
    /* reconstruction: a noise band dissolves part of the body, tied to D */
    float n = sin(p.y * 6.0 + uTime * 0.9) * 0.5 + 0.5;
    float cut = smoothstep(0.55, 1.0, n) * (0.02 + 0.06 * uD);
    return d + cut;
  }
  void main() {
    vec3 ro = uCam;
    vec3 rd = normalize(vLocal - uCam);
    float t = 0.0;
    vec3 col = vec3(0.0);
    float alpha = 0.0;
    float glow = 0.0;
    int steps = uSteps;
    for (int i = 0; i < 128; i++) {
      if (i >= steps) break;
      vec3 p = ro + rd * t;
      float d = map(p);
      if (d < 0.004) {
        /* surface hit: fresnel from the ray/surface angle, scanline band, glow */
        float fres = pow(1.0 - abs(dot(rd, normalize(p - vec3(0.0, 1.1, 0.0)))), 2.2);
        float scan = smoothstep(0.45, 0.55, fract(p.y * 42.0 - uTime * 1.5));
        glow += 0.045 + fres * 0.55 + scan * 0.10;
        alpha += 0.05 + fres * 0.30 + scan * 0.06;
        t += 0.05;                       // keep marching: depth is free inside the volume
      } else {
        t += max(d * 0.85, 0.012);
      }
      if (t > 6.0) break;
    }
    /* the face: a bright disc on the head, the strongest element */
    vec3 headP = vec3(0.0, 2.12, 0.30);
    float face = 1.0 - smoothstep(0.10, 0.17, length(vLocal.xy - headP.xy));
    vec3 c = uColor * glow + vec3(0.55, 0.85, 1.0) * face * 1.6;
    float a = clamp(alpha + face, 0.0, 1.0);
    if (a < 0.004) discard;
    gl_FragColor = vec4(c, a);
  }`;

function makeRaymarch(color, steps) {
  const uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) },
                     uCam: { value: new THREE.Vector3() }, uD: { value: 0.5 }, uSteps: { value: steps } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: RAY_VERT, fragmentShader: RAY_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.2), mat);
  return { quad, mat };
}


/* ---------- the reference robot: boxy torso, shoulder caps, visor, two eyes ---------- */
const MOUTH_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const MOUTH_FRAG = `
precision highp float;
uniform float uOpen, uTime, uAsym, uAxis;
uniform vec3 uColor;
varying vec2 vUv;
void main(){
  vec2 p = (vUv - 0.5) * vec2(0.34, 0.13);            // metres on the face
  float a = radians(uAxis);                            // axis offset, degrees
  p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
  float asym = p.x > 0.0 ? (1.0 + uAsym) : (1.0 - uAsym * 0.35);   // 6-10% one-sided
  float w = 0.095 * asym;                              // fixed width, wide enough to read at this framing
  float h = 0.008 + 0.052 * uOpen;                     // the opening grows vertically
  float d = length(vec2(p.x / w, p.y / h));
  float hole = smoothstep(1.0, 0.90, d);               // the opening
  float rim  = smoothstep(1.10, 1.00, d) - smoothstep(0.99, 0.88, d);   // lit from the edge that stayed
  float corners = 0.45 + 0.55 * smoothstep(0.15, 1.0, abs(p.x) / max(w, 0.001));  // the corners carry the read
  float breathe = 0.90 + 0.10 * sin(uTime * 31.0);
  vec3 rimCol = uColor * (0.35 + 1.45 * rim) * corners * breathe;
  vec3 holeCol = vec3(0.012, 0.022, 0.035);
  float alpha = max(rim * 0.98, hole * 0.88);
  vec3 col = mix(holeCol, rimCol, clamp(rim * 1.6, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}`;

/* ---------- one parametric builder, nine specs: same hardware, different body ---------- */
const ROBOT_SPECS = {
  orchestrator: { scale: 1.00, leg: [0.40, 0.42], legR: 0.075, foot: [0.26, 0.08, 0.36],
    pelvis: [0.62, 0.28, 0.46], torso: [0.92, 1.05, 0.55], taper: 1.00,
    shoulder: [0.20, 0.52], armR: [0.065, 0.065], arm: 0.34, head: [0.46, 0.40, 0.40],
    headShape: 'box', neck: 0.10, antenna: 'rod', visor: [0.36, 0.18], plate: [0.30, 0.16] },
  researcher:  { scale: 0.99, leg: [0.52, 0.50], legR: 0.060, foot: [0.22, 0.07, 0.30],
    pelvis: [0.52, 0.24, 0.40], torso: [0.66, 1.02, 0.42], taper: 1.18,
    shoulder: [0.15, 0.38], armR: [0.052, 0.052], arm: 0.38, head: [0.38, 0.46, 0.36],
    headShape: 'box', neck: 0.12, antenna: 'rod', visor: [0.30, 0.20], plate: [0.20, 0.26] },
  developer:   { scale: 1.02, leg: [0.34, 0.36], legR: 0.090, foot: [0.30, 0.10, 0.40],
    pelvis: [0.72, 0.30, 0.52], torso: [1.02, 0.92, 0.62], taper: 0.86,
    shoulder: [0.24, 0.58], armR: [0.078, 0.078], arm: 0.30, head: [0.52, 0.36, 0.44],
    headShape: 'box', neck: 0.08, antenna: 'plate', visor: [0.40, 0.16], plate: [0.44, 0.12] },
  innovator:   { scale: 1.00, leg: [0.44, 0.44], legR: 0.070, foot: [0.24, 0.08, 0.34],
    pelvis: [0.56, 0.26, 0.44], torso: [0.80, 1.10, 0.50], taper: 1.30,
    shoulder: [0.17, 0.46], armR: [0.058, 0.058], arm: 0.36, head: [0.42, 0.42, 0.42],
    headShape: 'sphere', neck: 0.09, antenna: 'double', visor: [0.34, 0.18], plate: null },
  media:       { scale: 1.01, leg: [0.32, 0.34], legR: 0.082, foot: [0.28, 0.09, 0.38],
    pelvis: [0.66, 0.26, 0.48], torso: [0.98, 0.96, 0.58], taper: 1.10,
    shoulder: [0.26, 0.60], armR: [0.070, 0.070], arm: 0.32, head: [0.54, 0.44, 0.46],
    headShape: 'box', neck: 0.08, antenna: 'double', visor: [0.42, 0.20], plate: [0.34, 0.18] },
  security:    { scale: 1.03, leg: [0.38, 0.38], legR: 0.095, foot: [0.32, 0.10, 0.42],
    pelvis: [0.78, 0.32, 0.54], torso: [1.06, 1.00, 0.66], taper: 0.92,
    shoulder: [0.28, 0.62], armR: [0.082, 0.082], arm: 0.32, head: [0.40, 0.34, 0.42],
    headShape: 'box', neck: 0.07, antenna: 'plate', visor: [0.36, 0.22], plate: [0.50, 0.20] },
  analytics:   { scale: 1.00, leg: [0.48, 0.46], legR: 0.058, foot: [0.20, 0.07, 0.32],
    pelvis: [0.48, 0.22, 0.38], torso: [0.62, 1.06, 0.40], taper: 1.42,
    shoulder: [0.13, 0.36], armR: [0.048, 0.048], arm: 0.44, head: [0.30, 0.50, 0.32],
    headShape: 'box', neck: 0.14, antenna: 'rod', visor: [0.24, 0.22], plate: [0.16, 0.30] },
  learning:    { scale: 1.00, leg: [0.42, 0.40], legR: 0.072, foot: [0.26, 0.08, 0.36],
    pelvis: [0.60, 0.28, 0.46], torso: [0.86, 1.00, 0.54], taper: 1.06,
    shoulder: [0.22, 0.50], armR: [0.062, 0.062], arm: 0.34, head: [0.44, 0.44, 0.44],
    headShape: 'sphere', neck: 0.10, antenna: 'rod', visor: [0.34, 0.20], plate: [0.26, 0.20] },
  support:     { scale: 0.97, leg: [0.30, 0.32], legR: 0.086, foot: [0.30, 0.10, 0.40],
    pelvis: [0.74, 0.30, 0.52], torso: [0.94, 0.84, 0.60], taper: 1.16,
    shoulder: [0.20, 0.56], armR: [0.072, 0.072], arm: 0.26, head: [0.50, 0.36, 0.42],
    headShape: 'sphere', neck: 0.08, antenna: 'none', visor: [0.38, 0.16], plate: null },
};

function buildRobot(spec) {
  const G = new THREE.Group();
  const K = 0.73 * (spec.scale || 1);           // spec sizes are for a 2.73 m stack; bring it to ~2.0 m
  const mat = (hex, rough, metal) => new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: rough, metalness: metal });
  const body = mat('#2a3340', 0.55, 0.35);
  const trim = mat('#4a5568', 0.4, 0.6);
  const dark = mat('#0b1018', 0.6, 0.2);
  const pelvisMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#1b2330'), roughness: 1.0, metalness: 0.0 });
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w * K, h * K, d * K), m); o.position.set(x * K, y * K, z * K); G.add(o); return o; };
  const cyl = (r, h, m, x, y, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r * K, r * K, h * K, 14), m); o.position.set(x * K, y * K, z * K); G.add(o); return o; };
  const sph = (r, m, x, y, z) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r * K, 16, 12), m); o.position.set(x * K, y * K, z * K); G.add(o); return o; };

  const [shin, thigh] = spec.leg, footH = spec.foot[1];
  const legX = spec.pelvis[0] * 0.27;
  const pelvisY = footH + shin + thigh + spec.pelvis[1] / 2;
  const torsoBottom = footH + shin + thigh + spec.pelvis[1];
  const torsoY = torsoBottom + spec.torso[1] / 2;
  const headY = torsoBottom + spec.torso[1] + spec.neck + spec.head[1] / 2;

  [-1, 1].forEach((sg) => {
    box(spec.foot[0], footH, spec.foot[2], dark, sg * legX, footH / 2, spec.foot[2] * 0.16);
    cyl(spec.legR, shin, trim, sg * legX, footH + shin / 2, 0);
    sph(spec.legR * 1.33, trim, sg * legX, footH + shin, 0);
    cyl(spec.legR, thigh, body, sg * legX, footH + shin + thigh / 2, 0);
  });
  box(spec.pelvis[0], spec.pelvis[1], spec.pelvis[2], pelvisMat, 0, pelvisY, 0);
  box(spec.torso[0], spec.torso[1], spec.torso[2], body, 0, torsoY, 0);
  if (spec.taper !== 1) {
    const tw = spec.torso[0] * spec.taper, th = spec.torso[1] * 0.42;
    box(tw, th, spec.torso[2] * 0.96, body, 0, torsoY + spec.torso[1] * 0.29, 0);
  }
  box(spec.torso[0] * 0.94, 0.02, spec.torso[2] * 1.03, dark, 0, torsoY + spec.torso[1] * 0.33, 0);
  if (spec.plate) box(spec.plate[0], spec.plate[1], 0.02, trim, 0, torsoY + spec.torso[1] * 0.26, spec.torso[2] * 0.51);
  const shY = torsoY + spec.torso[1] * 0.36;
  [-1, 1].forEach((sg) => {
    sph(spec.shoulder[0], trim, sg * spec.shoulder[1], shY, 0);
    cyl(spec.armR[0], spec.arm, body, sg * (spec.shoulder[1] + 0.04), shY - spec.arm * 0.70, 0);
    sph(spec.armR[0] * 1.38, trim, sg * (spec.shoulder[1] + 0.04), shY - spec.arm * 1.24, 0);
    cyl(spec.armR[1], spec.arm * 0.88, trim, sg * (spec.shoulder[1] + 0.04), shY - spec.arm * 1.74, 0.02);
    sph(spec.armR[1] * 1.15, dark, sg * (spec.shoulder[1] + 0.04), shY - spec.arm * 2.24, 0.04);
  });
  cyl(0.10, spec.neck, trim, 0, torsoBottom + spec.torso[1] + spec.neck / 2, 0);
  const hw = spec.head[0], hh = spec.head[1], hd = spec.head[2];
  if (spec.headShape === 'sphere') {
    const o = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), body);
    o.scale.set(hw / 2 * K, hh / 2 * K, hd / 2 * K); o.position.set(0, headY * K, 0); G.add(o);
  } else {
    box(hw, hh, hd, body, 0, headY, 0);
  }
  box(spec.visor[0], spec.visor[1], 0.02, dark, 0, headY + hh * 0.05, hd * 0.50);
  const eyes = [];
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending, depthWrite: false });
  const rimMat = new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending, depthWrite: false });
  const eyeY = headY + hh * 0.05, eyeZ = hd * 0.50 + 0.006;
  [-1, 1].forEach((sg) => {
    const rimG = new THREE.RingGeometry(1, 1.35, 32); rimG.scale(0.055 * K, 0.039 * K, 1);
    const rim = new THREE.Mesh(rimG, rimMat);
    rim.position.set(sg * 0.12 * K, eyeY * K, (eyeZ - 0.004) * K); rim.userData.isFace = true; G.add(rim);
    const eyeG = new THREE.CircleGeometry(1, 32); eyeG.scale(0.055 * K, 0.039 * K, 1);
    const eye = new THREE.Mesh(eyeG, eyeMat);
    eye.position.set(sg * 0.12 * K, eyeY * K, eyeZ * K); eye.userData.isFace = true; G.add(eye);
    const pupG = new THREE.CircleGeometry(1, 20); pupG.scale(0.020 * K, 0.014 * K, 1);
    const pupil = new THREE.Mesh(pupG, new THREE.MeshBasicMaterial({ color: 0x081018, transparent: true, opacity: 0.85 }));
    pupil.position.set(sg * 0.12 * K, eyeY * K, (eyeZ + 0.004) * K); pupil.userData.isFace = true; G.add(pupil);
    eyes.push({ eye, socket: rim, side: sg, baseX: sg * 0.12 * K, baseY: eyeY * K });
  });
  const mouthMat = new THREE.ShaderMaterial({
    uniforms: { uOpen: { value: 0 }, uTime: { value: 0 }, uAsym: { value: 0.08 },
                uAxis: { value: 6 }, uColor: { value: new THREE.Color('#dff2ff') } },
    vertexShader: MOUTH_VERT, fragmentShader: MOUTH_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.13), mouthMat);
  mouth.position.set(0, (headY - hh * 0.36) * K, (eyeZ + 0.008) * K);
  mouth.userData.isFace = true; G.add(mouth);
  G.userData.mouth = mouth;
  if (spec.antenna === 'rod') cyl(0.012, 0.22, trim, 0, headY + hh * 0.775, 0);
  if (spec.antenna === 'double') { [-1, 1].forEach((sg) => cyl(0.010, 0.16, trim, sg * 0.09, headY + hh * 0.70, 0)); }
  if (spec.antenna === 'plate') box(0.10, 0.16, 0.03, trim, 0, headY + hh * 0.70, 0);
  G.userData.eyes = eyes;
  G.userData.topY = (headY + hh * 0.5) * K;
  G.userData.headY = headY * K;
  G.userData.headR = hw / 2 * K;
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
  /* PERF: the composer presents the frame as a fullscreen quad, so canvas MSAA only
     resolved every pixel a second time. Adaptive quality owns the pixel ratio below. */
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x04060c, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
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
  const keyLight = new THREE.DirectionalLight(0xdfeeff, 4.2); keyLight.position.set(3.2, 6.0, 4.5); scene.add(keyLight);
  const rimLight2 = new THREE.DirectionalLight(0x7a86ff, 2.4); rimLight2.position.set(-5.0, 3.4, -6.0); scene.add(rimLight2);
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
    clipBias: 0.003, textureWidth: 1024, textureHeight: 1024, color: 0x0a1018
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.visible = false;   // the reflection read as a second character
  mirror.position.y = 0;
  scene.add(mirror);
  // طبقة تظليل فوق الانعكاس: بتخفّفه مع البعد
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(52, 52),
    new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, opacity: 0.93, depthWrite: false }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.004;
  scene.add(shade);

  const neonMat = (hex, i) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: i, roughness: 0.3 });
  [[-5.4, 0x2f7bff], [5.4, 0xa63bff]].forEach(([x, hex]) => {
    /* the vertical neon tubes were reading as stray lines over the frame */


  });


  /* ---------- التوزيع ---------- */
  /* one readable arc: every character gets its own screen column, the leader
     sits centre and forward, the wings fall back along a gentle curve. */
  /* two rows instead of one long line: at a row of nine the eye is 3 px wide and
     no shader fixes that. Five in front, four behind, camera close enough to read faces. */
  const ARC_STEP = 2.15, ARC_R = 26;
  const SLOT = ['media', 'analytics', 'security', 'researcher', 'orchestrator',
                'innovator', 'developer', 'support', 'learning'];
  const layout = {};
  const MOBILE_MODE = (typeof innerWidth === 'number' ? innerWidth : 1024) < 620 || new URLSearchParams(location.search).get('m') === '1';
  const HIDDEN_ON_MOBILE = ['analytics', 'researcher', 'innovator', 'support'];
  const FRONT_ROW = ['media', 'security', 'orchestrator', 'developer', 'learning'];
  const BACK_ROW = ['analytics', 'researcher', 'innovator', 'support'];
  /* two columns walking into depth: a procession, not a wide row.
     A wide row needs ~40 m of camera; two columns need ~10 and the body reads. */
  const COL_L = ['security', 'analytics', 'learning', 'support'];
  const COL_R = ['media', 'developer', 'innovator', 'researcher'];
  layout.orchestrator = [0, 0.9];
  COL_L.forEach((k, i) => { layout[k] = [-3.30, -1.0 - i * 2.6]; });
  COL_R.forEach((k, i) => { layout[k] = [3.30, -2.3 - i * 2.6]; });   // staggered: no shoulder-to-shoulder
  if (true) {
    /* one character fills the frame; the rest stand 4 m apart, reached by the selector */
    SLOT.forEach((k, i) => { layout[k] = [(i - 4) * 4.0, 0]; });
    window.__mobIdx = 0;
    window.__mobKeys = SLOT.slice();
  }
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
    window.__lastFeed = Date.now();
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

  window.__ptr = { x: 0.5, y: 0.5, t: 0 };
  window.__lastInteraction = Date.now();
  window.__eyeState = { angle: 0, updateAt: 0, latencyMs: null };
  window.__ptrMove = (x, y) => {
    if (!isFinite(x) || !isFinite(y)) return;                 // a stray event with no coords must not poison the pointer
    window.__ptr.x = x / Math.max(innerWidth, 1); window.__ptr.y = y / Math.max(innerHeight, 1);
    window.__ptr.t = performance.now(); window.__lastInteraction = Date.now();
  };
  window.addEventListener('pointermove', (e) => {
    window.__ptrMove(e.clientX, e.clientY);
  }, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    window.__ptrMove(e.clientX, e.clientY);          // a tap on a phone has no hover
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    const t = e.touches && e.touches[0];
    if (t) window.__ptrMove(t.clientX, t.clientY);
  }, { passive: true });

  const duoParam = new URLSearchParams(location.search).get('duo');
  const shown = duoParam
    ? robots.filter((r) => duoParam.split(',').some((k) => String(r.agent_id).includes('.' + k + '.')))
    : robots;
  window.__duo = !!duoParam;
  window.__duoCount = duoParam ? duoParam.split(',').length : 0;
  if (duoParam) {
    /* side by side, close enough to read the body plan */
    const slots = duoParam.split(',').length === 1 ? [[0, 0]] : [[-0.95, 0], [0.95, 0]];
    shown.forEach((r, i) => {
      const key = String(r.agent_id).split('.')[1];
      layout[key] = slots[i % slots.length];
    });
  }
  robots.forEach((role) => {
    if (duoParam && !shown.includes(role)) return;
    const key = role.agent_id.split('.')[1];
    const pos = layout[key] || [0, 0];
    const sc = scales[key] || 1;
    const alive = role.runtime_status === 'ACTIVE' || role.runtime_status === 'DEGRADED';
    const stateCol = new THREE.Color(STATE_COLOR[role.runtime_status] || '#5b7386');

    const __n0 = scene.children.length;                 // stage meshes created below belong to this key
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

    const spec = Object.assign({}, ROBOT_SPECS[key] || ROBOT_SPECS.support);
    if (key === 'orchestrator' && sc) spec.scale = (spec.scale || 1) * sc;
    const g = buildRobot(spec);
    (window.__robotGroups = window.__robotGroups || []).push({ key, group: g, accent: role.accent, state: role.runtime_status, baseX: pos[0], baseZ: pos[1] });
    window.__eyesAll = window.__eyesAll || {};
    if (g.userData.eyes) window.__eyesAll[key] = g.userData.eyes;
    if (key === 'orchestrator' && g.userData.eyes) window.__eyes = g.userData.eyes;   // not the last one built
    if (g.userData.mouth) window.__mouth = g.userData.mouth;
    g.position.set(pos[0], 0.1, pos[1]);
    if (key === 'security') g.rotation.y = 0.12;
    if (key === 'support') g.rotation.y = -0.12;
    scene.add(g);

    /* the same medium for all nine: what differs is size and place, not the material */
    const holoMat = makeHologram(g, '#123a55');
    g.traverse((o) => { if (o.isMesh && o.material && !o.userData.isFace) o.material = o.material.clone(); });
    if (key === 'orchestrator') {
      /* raymarch is behind ?ray=1: measured ~1 FPS at 8 steps under software GL,
         so particles stay the default until it is proven on a real GPU. */
      if (new URLSearchParams(location.search).get('ray')) {
        const ray = makeRaymarch('#3fb6ff', Number(new URLSearchParams(location.search).get('ray')) || 64);
        ray.quad.position.set(0, 1.35, 0.02);
        g.add(ray.quad);
        g.traverse((o) => { if (o.isMesh && !o.userData.isFace) o.visible = false; });
        window.__ray = ray;
      }
      /* the shader shell goes faint; the points carry the form */
      const wantParticles = new URLSearchParams(location.search).get('particles');
      const cloud = wantParticles ? sampleSurface(g, 12000) : { pts: new Float32Array(0), count: 0 };
      const mkCloud = (scale, size, opacity) => {
        const geo = new THREE.BufferGeometry();
        const arr = new Float32Array(cloud.count * 3);
        arr.set(cloud.pts);
        geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
        const m = new THREE.PointsMaterial({ color: new THREE.Color('#5ec8ff'), size, transparent: true,
          opacity, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
        const p = new THREE.Points(geo, m); p.scale.setScalar(scale); scene.add(p); return p;
      };
      /* surface layer + three contour layers inside the body */
      const layers = wantParticles ? [mkCloud(1.0, 0.035, 0.85), mkCloud(0.72, 0.030, 0.45),
                      mkCloud(0.50, 0.026, 0.30), mkCloud(0.30, 0.022, 0.18)] : [];
      const phases = new Float32Array(cloud.count), freqs = new Float32Array(cloud.count);
      for (let i = 0; i < cloud.count; i++) { phases[i] = Math.random() * Math.PI * 2; freqs[i] = 0.6 + Math.random() * 1.9; }
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.78, 2.5, 28, 1, true),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(role.accent || '#7fd0ff'), transparent: true,
          opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      cone.position.set(pos[0], 1.2, pos[1]);
      cone.userData.stageDim = true;                       // the grey wedge: off in the focus view
      scene.add(cone);
      const dustN = 160, dustPos = new Float32Array(dustN * 3), dustSeed = new Float32Array(dustN);
      for (let i = 0; i < dustN; i++) {
        const a = Math.random() * Math.PI * 2, r = 0.85 * Math.sqrt(Math.random());
        dustPos[i * 3] = pos[0] + Math.cos(a) * r;
        dustPos[i * 3 + 1] = 0.05 + Math.random() * 2.0;
        dustPos[i * 3 + 2] = pos[1] + Math.sin(a) * r - 0.55;   // biased behind the body
        dustSeed[i] = Math.random();
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
      const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: new THREE.Color('#4fb8ff'),
        size: 0.032, transparent: true, opacity: 0.40, blending: THREE.AdditiveBlending, depthWrite: false }));
      scene.add(dust);
      window.__holo = { mat: holoMat, dust, dustSeed, baseY: pos[1], group: g, cloud, layers, phases, freqs };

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
        new THREE.MeshStandardMaterial({ color: 0x6fb8ff, emissive: 0x6fb8ff, emissiveIntensity: 0.30 }));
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
    backGlow.userData.stageDim = true;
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

    for (let __i = __n0; __i < scene.children.length; __i++) {
      const __o = scene.children[__i];
      if (__o === g) continue;
      __o.userData.stageKey = key;
      __o.userData.stageBase = __o.position.clone();
      __o.userData.baseX = pos[0]; __o.userData.baseZ = pos[1];
    }
    const topY = (g.userData && g.userData.topY) ? g.userData.topY : 1.42 * sc;
    marks.push({ el, pos: new THREE.Vector3(pos[0], -0.42, pos[1]), key, foot: true });   // below the base, clear of the ring
  });

  /* ---------- كاميرا ---------- */
  let yaw = 0, pitch = 0.06, targetYaw = 0, targetPitch = 0.06;
  let dist = 8.4, targetDist = 8.4, userZoomed = false;
  const CAMFACE = new URLSearchParams(location.search).get('cam') === 'face';
  const FOCUS_MODE = !window.__duo && !CAMFACE;   // one character, the selector picks it
  /* fit the whole hall: the distance that keeps every character inside the
     vertical and horizontal field of view, with a 8% margin. */
  const hallExtent = (() => {
    let maxAbsX = 0, minZ = 0, maxZ = 0;
    ORDER.forEach((k) => { const p = layout[k]; if (!p) return;
      maxAbsX = Math.max(maxAbsX, Math.abs(p[0])); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); });
    return { halfW: maxAbsX + 0.75, halfD: (maxZ - minZ) / 2 + 0.6 };   // character half-width + margin
  })();
  const baseDist = () => {
    if (window.__duo) return (window.__duoCount === 1 ? 3.4 : 3.6);
    const a = container.clientWidth / Math.max(container.clientHeight, 1);
    const halfV = Math.tan((camera.fov * Math.PI / 180) / 2);
    const halfH = halfV * a;
    if (MOBILE_MODE) return Math.max(hallExtent.halfW / halfH, 1.30 / halfV) * 1.05;
    return 9.0;                                  // nearest character >= 25% of the frame height, measured
  };

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.5, 0.85);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  /* ---------- quality: calibrate once behind the gate, then lock for the session ----------
     The page's animation delta is clamped at 50 ms (rawDt), so a governor chasing 16.7 ms can
     never win: it walked to the floor and resized the canvas while the user watched, which is
     what read as shimmer and glitching. Now it measures for one 3 s window, picks one level and
     stops. If dropping resolution does not improve the frame, resolution was never the problem,
     so it goes back up before locking. */
  const QUALITY = (() => {
    const qp = new URLSearchParams(location.search);
    const qParam = qp.get('q');
    const pinned = (qParam !== null && qParam !== '') ? Math.max(0, Math.min(3, Number(qParam) | 0)) : null;
    const hudOn = qp.get('hud') === '1';
    const CAP_MS = 50;        /* the page's own frame ceiling (rawDt is clamped to 0.05 s) */
    const CAL_MS = 3000;      /* the whole calibration window, spent behind the gate */
    const STEP_MS = 900;      /* frames each level gets before it is judged */
    const MIN_PR = 0.75;      /* resolution floor: below this the scene reads as mush */
    const dprCap = () => (window.innerWidth >= 768 ? 1.5 : 2);
    const LEVELS = [
      { name: 'L0 full',    pr: () => Math.max(MIN_PR, Math.min(window.devicePixelRatio || 1, dprCap())), bloom: 1.0 },
      { name: 'L1 dpr1',    pr: () => Math.max(MIN_PR, Math.min(window.devicePixelRatio || 1, 1)), bloom: 1.0 },
      { name: 'L2 bloom/2', pr: () => Math.max(MIN_PR, Math.min(window.devicePixelRatio || 1, 1)), bloom: 0.5 },
      { name: 'L3 lean',    pr: () => Math.max(MIN_PR, Math.min(window.devicePixelRatio || 1, 1) * 0.75), bloom: 0.5 }
    ];
    let level = pinned === null ? 0 : pinned;
    let locked = pinned !== null;
    let changes = 0;
    const calibration = [];
    let calStart = 0, stepStart = 0, stepFrames = [], prevP75 = null;
    let msAvg = 0, lastPaint = 0;
    const hud = hudOn ? document.createElement('div') : null;
    if (hud) {
      hud.id = 'qhud';
      hud.style.cssText = 'position:absolute;top:10px;left:10px;z-index:20;direction:ltr;pointer-events:none;' +
        'font:600 12px/1.45 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.3px;color:#9fd8ff;' +
        'background:rgba(6,10,20,.74);border:1px solid rgba(110,150,220,.38);border-radius:8px;padding:6px 9px';
      container.appendChild(hud);
    }
    function paint() {
      if (!hud) return;
      hud.textContent = (1000 / msAvg).toFixed(0) + ' fps  ' + msAvg.toFixed(1) + ' ms  ' + LEVELS[level].name +
        (pinned !== null ? '  (pinned)' : (locked ? '  locked' : '  calibrating'));
    }
    function p75Of(arr) {
      if (!arr.length) return 0;
      const s = arr.slice().sort((a, b) => a - b);
      return s[Math.min(s.length - 1, Math.floor(s.length * 0.75))];
    }
    function setLevel(n) {
      const v = Math.max(0, Math.min(3, n | 0));
      if (v === level) return;
      level = v;
      changes++;
      resize();
      paint();
    }
    function lock() { locked = true; paint(); }
    function sample(dtMs) {
      if (!(dtMs > 0) || dtMs > 400) return;
      msAvg = msAvg ? msAvg * 0.85 + dtMs * 0.15 : dtMs;
      const t = performance.now();
      if (t - lastPaint > 250) { lastPaint = t; paint(); }
      if (locked) return;
      if (!calStart) { calStart = t; stepStart = t; }
      stepFrames.push(dtMs);
      if (t - stepStart < STEP_MS) return;
      const p = p75Of(stepFrames);
      calibration.push({ level: level, name: LEVELS[level].name, p75: +p.toFixed(1), frames: stepFrames.length });
      stepFrames = [];
      stepStart = t;
      const improved = prevP75 === null || p < prevP75 * 0.88;
      const done = (t - calStart) >= CAL_MS;
      if (p <= CAP_MS || level >= 3 || done || !improved) {
        /* resolution is not the bottleneck when a step bought nothing: go back up, then lock */
        if (prevP75 !== null && !improved && level > 0) setLevel(level - 1);
        lock();
        return;
      }
      prevP75 = p;
      setLevel(level + 1);
    }
    function pixelRatio() { return LEVELS[level].pr(); }
    function bloomScale() { return LEVELS[level].bloom; }
    function dispose() { if (hud) hud.remove(); }
    window.__quality = {
      get level() { return level; }, get locked() { return locked; }, get changes() { return changes; },
      set: setLevel, names: LEVELS.map((l) => l.name), pinned: pinned, calibration: calibration,
      capMs: CAP_MS, hud: !!hud
    };
    return { sample: sample, setLevel: setLevel, pixelRatio: pixelRatio, bloomScale: bloomScale, dispose: dispose, paint: paint };
  })();
  /* the composer sizes every pass in device pixels; the bloom pass is the one we scale */
  const _composerSetSize = composer.setSize.bind(composer);
  composer.setSize = (w, h) => {
    _composerSetSize(w, h);
    const px = renderer.getPixelRatio(), sc = QUALITY.bloomScale();
    bloomPass.setSize(Math.max(1, Math.round(w * px * sc)), Math.max(1, Math.round(h * px * sc)));
  };

  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setPixelRatio(QUALITY.pixelRatio());
    renderer.setSize(w, h, false);
    /* the CSS size is pinned to the container: a quality step only touches the backing store */
    renderer.domElement.style.width = w + 'px';
    renderer.domElement.style.height = h + 'px';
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
    if (MOBILE_MODE && Math.abs(e.clientX - lastX) > 40) {
      const n = (window.__mobKeys || []).length;
      window.__mobIdx = Math.max(0, Math.min(n - 1, (window.__mobIdx || 0) + (e.clientX < lastX ? 1 : -1)));
    }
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
  /* the laugh pulse: 4 -> 7 Hz, accelerating, phase accumulated so the rate can change smoothly.
     Exposed so the pulse can be measured at a realistic frame rate. */
  function laughPulse(tNow, dt) {
    if (window.__laughT0 === undefined) { window.__laughT0 = tNow; window.__laughPh = 0; }
    const frac = Math.min(1, ((tNow - window.__laughT0) % 2.5) / 2.5);
    const freq = 4 + 3 * frac;
    window.__laughPh += 2 * Math.PI * freq * Math.max(0, Math.min(0.1, dt));
    return { freq, ph: window.__laughPh, pulse: 0.55 + 0.45 * Math.sin(window.__laughPh) };
  }
  window.__laughStep = laughPulse;

  let lastFrameMs = performance.now();
  function frame() {
    raf = requestAnimationFrame(frame);
    /* motion time is clamped so a backgrounded tab never jumps; mood (PAD) and
       neglect always read real Date.now(), never this clamped dt. */
    const nowMsF = performance.now();
    QUALITY.sample(nowMsF - lastFrameMs);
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
      r.group.rotation.z = (m.headTilt * Math.PI / 180) * 0.08   /* body tilt kept tiny: it was making the shoulders look uneven */
        + Math.sin(tSec * m.speed) * 0.012 * m.amplitude
        + bump * 0.06;
      r.group.position.y = baseY
        + Math.abs(Math.sin(tSec * m.speed * 0.5)) * 0.028 * m.amplitude * m.jerk
        + bump * mp.overshoot * 0.35;
      r.group.rotation.x = (r.key === 'orchestrator') ? 0 : m.approach * 0.05 + mp.leanIn * 0.4 + bump * 0.05;
      const cu = cues[r.key];
      if (cu) {
        const a = nowMs - cu.at;
        if (a > cu.dur) { delete cues[r.key]; applyDim(r.key, r.group, 1); }
        else applyDim(r.key, r.group, 1 - cu.ratio * Math.sin(Math.PI * (a / cu.dur)));  // brightness ratio
      }
    }
    if (window.__eyes && window.__eyes.length && window.__robotGroups) {
      const gOrch = window.__robotGroups.find((o) => o.key === 'orchestrator');
      if (gOrch) {
        /* pointer measured from the frame centre: the head sits near it, and the
           projected head position drifted with the camera ease */
        const dx = window.__ptr.x - 0.5, dy = window.__ptr.y - 0.5;
        const dist = Math.hypot(dx, dy);
        /* yaw/pitch from the pointer offset, clamped like an eyeball's range */
        const yaw = isFinite(dx) ? Math.max(-0.611, Math.min(0.611, dx * 2.2)) : 0;   // +-35 deg, linear in pointer distance
        const pitch = isFinite(dy) ? Math.max(-0.35, Math.min(0.35, -dy * 2.2)) : 0;
        window.__eyeState.yaw = +yaw.toFixed(3);
        window.__eyeState.pitch = +pitch.toFixed(3);
        window.__eyeState.updateAt = performance.now();
        if (window.__ptr.t > (window.__eyeState.lastPtr || 0)) {
          window.__eyeState.lastPtr = window.__ptr.t;
          window.__eyeState.latencyMs = +(performance.now() - window.__ptr.t).toFixed(1);
        }
        window.__eyes.forEach((e) => {
          e.eye.position.x = e.baseX + yaw * 0.035;
          e.eye.position.y = e.baseY + pitch * 0.035;
          e.socket.position.x = e.baseX + yaw * 0.020;
          e.socket.position.y = e.baseY + pitch * 0.020;
        });
        /* proximity raises arousal: A_eff = A + 0.30 * (1 - d/0.5) */
        window.__aEff = Math.max(0, Math.min(1, (window.__pad.orchestrator.A + 1) / 2 + 0.30 * Math.max(0, 1 - dist / 0.5)));
        window.__proxDist = +dist.toFixed(3);
        /* neglect: after 10 s with no interaction the character acts on its own */
        const idleMs = Date.now() - window.__lastInteraction;
        window.__idleMs = idleMs;
        if (idleMs <= 10000) gOrch.group.rotation.z = 0;         // zero tilt in the default state
        if (idleMs > 10000) {
          const k = (idleMs - 10000) / 1000;
          gOrch.group.rotation.z = Math.sin(tSec * 0.9) * 0.085;   // absolute and symmetric, never accumulated, big enough to measure
          window.__idleAction = { at: Date.now(), tilt: +(Math.sin(tSec * 0.9) * 0.085).toFixed(3), seconds: +k.toFixed(1) };
        }
      }
    }
    if (window.__mouth && window.__pad && window.__pad.orchestrator) {
      const b = window.__pad.orchestrator;
      b.tick(Date.now());
      const U = window.__mouth.material.uniforms;
      /* one buffer: L. Everything about the laugh is derived from it. */
      const Pn = (b.P + 1) / 2;
      const L = window.__laughForce !== undefined ? window.__laughForce
              : Math.max(0, Math.min(1, (Pn - 0.30) / 0.55));
      window.__laugh = L;
      const lp = laughPulse(tSec, rawDt);
      const freq = lp.freq, pulse = lp.pulse;
      window.__mouthFreq = freq;
      /* the voice leads when it is playing; the laugh is the floor, not a second writer */
      const voice = (window.__voiceOpen || 0);
      U.uOpen.value = Math.max(L * pulse, voice);
      U.uTime.value = tSec;
      U.uAsym.value = 0.06 + 0.04 * (0.5 + 0.5 * Math.sin(tSec * 0.70));      // 6-10%
      U.uAxis.value = 4 + 4 * (0.5 + 0.5 * Math.sin(tSec * 0.53));            // 4-8 degrees
      window.__mouthState = { L: +L.toFixed(3), uOpen: +U.uOpen.value.toFixed(3), vOpen: +voice.toFixed(3), freq: +freq.toFixed(2),
        asym: +U.uAsym.value.toFixed(3), axis: +U.uAxis.value.toFixed(2), ph: window.__laughPh };
      /* the second channel: the mouth alone does not read at this distance */
      const gg = (window.__robotGroups || []).find((r) => r.key === 'orchestrator');
      if (gg) {
        const ph2 = tSec * 2 * Math.PI * 1.7;
        gg.group.rotation.x = -0.105 * L;                                  // chest / shoulder lift
        gg.group.rotation.y = 0.035 * L * Math.sin(ph2);                   // head shake
        gg.group.position.y = 0.35 + 0.010 * L * Math.sin(ph2 * 0.5);      // bounce
        const hm = gg.group.userData.holo;
        const kp = 1 + 0.90 * L * (0.5 + 0.5 * Math.sin(tSec * 12.0));     // body light pulse
        if (hm) hm.uniforms.uColor.value.setRGB(0.0706 * kp, 0.2275 * kp, 0.3333 * kp);
        window.__laughMotion = { liftDeg: +(0.105 * L * 180 / Math.PI).toFixed(1),
          shakeDeg: +(0.035 * L * 180 / Math.PI).toFixed(1), shakeHz: 1.7,
          bobM: +(0.010 * L).toFixed(3), lightGain: +kp.toFixed(2) };
      }
    }
    if (window.__eyes && window.__pad && window.__pad.orchestrator) {
      const b = window.__pad.orchestrator;
      b.tick(Date.now());
      const since = (Date.now() - (window.__lastFeed || 0)) / 1000;
      const relax = Math.max(0, 1 - since / 3.0);          // expression is fully back at 3.0 s
      const Pbase = 0.05;
      const P = ((b.P - Pbase) * relax + Pbase + 1) / 2, A = (b.A + 1) / 2, Dd = b.D * relax;
      const open = 0.45 + 0.55 * P;                      // P -> eyelid opening
      const tilt = Dd * 0.45;                            // D -> eye tilt
      const blinkPeriod = 5.5 - 3.5 * A;                 // A -> blink rate
      const ph = (tSec % blinkPeriod) / blinkPeriod;
      const blink = ph < 0.06 ? Math.max(0.08, 1 - Math.abs(ph - 0.03) / 0.03) : 1;
      window.__eyes.forEach((e) => {
        const lid = 1 - 0.35 * (window.__laugh || 0);      // 30-40% lid closure at full laugh
        e.eye.scale.y = open * blink * lid;
        e.socket.scale.y = open * blink * lid;
        e.eye.rotation.z = tilt; e.socket.rotation.z = tilt;
        e.eye.position.y = e.baseY - Math.abs(tilt) * 0.03;
        e.socket.position.y = e.eye.position.y;
      });
    }
    if (window.__ray) {
      const R0 = window.__ray;
      R0.mat.uniforms.uTime.value = tSec;
      R0.mat.uniforms.uD.value = Math.max(0, Math.min(1, (1 - (window.__pad.orchestrator.D + 1) / 2)));
      const camLocal = camera.position.clone();
      R0.quad.parent.worldToLocal(camLocal);
      camLocal.sub(R0.quad.position);
      R0.mat.uniforms.uCam.value.copy(camLocal);
      R0.quad.lookAt(camera.position);
    }
    if (window.__holo && window.__holo.cloud && window.__holo.cloud.count > 0) {
      const h = window.__holo, c = h.cloud;
      const pos = h.layers[0].geometry.attributes.position;
      const a = pos.array;
      const dN = Math.max(0, Math.min(1, (1 - (window.__pad.orchestrator.D + 1) / 2)));
      const amp = 0.02 + 0.02 * dN;
      for (let i = 0; i < c.count; i++) {
        const br = 1 + amp * Math.sin(tSec * c.freqs[i] * 1.6 + c.phases[i]);
        a[i * 3] = c.pts[i * 3] * br;
        a[i * 3 + 1] = c.pts[i * 3 + 1] * br;
        a[i * 3 + 2] = c.pts[i * 3 + 2] * br;
      }
      pos.needsUpdate = true;
      const period = 4 + dN * 5;
      const ph = (tSec % period) / period;
      const burst = ph < 0.45 ? Math.sin(ph / 0.45 * Math.PI) * (0.10 + 0.22 * dN) : 0;
      h.layers[0].position.set(0, burst * 0.5, 0);
      h.layers[1].position.set(burst * 0.35, -burst * 0.2, burst * 0.2);
      h.layers[2].position.set(-burst * 0.25, burst * 0.35, -burst * 0.15);
      h.layers[3].position.set(burst * 0.15, -burst * 0.4, 0);
    }
    if (window.__holo) {
      const h = window.__holo;
      h.mat.uniforms.uTime.value = tSec;
      const posA = h.dust.geometry.attributes.position;
      for (let i = 0; i < h.dustSeed.length; i++) {
        let y = posA.array[i * 3 + 1] + 0.0035 + h.dustSeed[i] * 0.004;
        if (y > 2.6) y = 0.15;
        posA.array[i * 3 + 1] = y;
      }
      posA.needsUpdate = true;
      /* unstable by design: ~1.5 px of vertical jitter */
      const j = (Math.sin(tSec * 13.7) * 0.5 + Math.sin(tSec * 31.3) * 0.5) * 0.006;
      h.group.position.y = (h.group.userData.baseY !== undefined ? h.group.userData.baseY : 0.35) + j;
    }
    /* idle life: every character breathes, blinks and shifts weight on its own rhythm */
    (window.__robotGroups || []).forEach((r, i) => {
      const rate = 0.75 + (i % 5) * 0.16;
      const ph = i * 0.83;
      if (r.key !== 'orchestrator') {
        /* big enough to read on a phone: 0.06 m of bob plus a 2.4 degree weight shift */
        r.group.position.y = 0.1 + 0.045 * Math.sin(tSec * rate + ph);   // the feet stay on the base
        r.group.rotation.z = 0.042 * Math.sin(tSec * rate * 0.8 + ph * 1.3);
        r.group.rotation.y = (r.key === 'security' ? 0.12 : r.key === 'support' ? -0.12 : 0)
                           + 0.055 * Math.sin(tSec * rate * 0.47 + ph * 1.7);
      }
      const eyes = r.group.userData.eyes;
      if (eyes && r.key !== 'orchestrator') {
        const per = 3.2 + (i % 4) * 1.3;
        const q = ((tSec + i * 1.1) % per) / per;
        const bl = q < 0.05 ? Math.max(0.10, 1 - Math.abs(q - 0.025) / 0.025) : 1;
        eyes.forEach((e) => { e.eye.scale.y = 0.78 * bl; e.socket.scale.y = 0.78 * bl; });
      }
    });
    yaw += (targetYaw - yaw) * 0.12;
    pitch += (targetPitch - pitch) * 0.12;
    dist += (targetDist - dist) * 0.1;
    if (FOCUS_MODE) {
      const sel = (window.__robotGroups || [])[window.__mobIdx || 0];
      if (sel) {
        /* safe area: the selector, the label and a 24 px breath are subtracted first,
           then head-top .. label-anchor is fitted inside what is left */
        const VW = container.clientWidth || 1, VH = container.clientHeight || 1;
        const selEl = document.getElementById('sel');
        const selH = selEl ? selEl.offsetHeight : 0;
        const mk = marks.find((m) => m.key === sel.key);
        const labH = mk ? (mk.el.offsetHeight || 34) : 34;
        const h2 = document.getElementById('hint2');
        if (h2) h2.style.bottom = (selH + 14) + 'px';
        const hintH = h2 ? h2.offsetHeight : 0;
        const SAFE = selH + hintH + labH + 24;
        const usable = Math.max(140, VH - SAFE);
        const bb = new THREE.Box3().setFromObject(sel.group);
        /* the feet stand on the disc, not above it: measured every frame from the world box */
        const footGap = bb.min.y - 0.105;
        if (Math.abs(footGap) > 0.004) { sel.group.position.y -= footGap; sel.group.updateMatrixWorld(true); bb.setFromObject(sel.group); }
        const headTop = bb.max.y;
        const labY = -0.42;
        const extent = Math.max(0.9, headTop - labY);
        const tanV = Math.tan((camera.fov * Math.PI / 180) / 2);
        const gp = new THREE.Vector3(); sel.group.getWorldPosition(gp);
        let d = (extent * VH) / (2 * tanV * usable * 0.90);
        let cy = (headTop + labY) / 2 - (VH / 2 - usable / 2) * (2 * d * tanV / VH);
        /* a short frame gets a raised camera, so the base ring reads as a ring and not a line */
        const elev = VH < 430 ? 0.22 : 0.0;
        if (VH < 430) {
          if (mk && mk.el) mk.el.style.fontSize = '11px';
          if (selEl) { selEl.style.transform = 'scale(0.86)'; selEl.style.transformOrigin = 'bottom center'; }
          if (h2) h2.style.fontSize = '11px';
        }
        for (let it = 0; it < 3; it++) {
          camera.position.set(gp.x, cy + Math.sin(elev) * d, gp.z + Math.cos(elev) * d);
          camera.lookAt(gp.x, cy, gp.z);
          camera.updateMatrixWorld(true);
          const pT = new THREE.Vector3(gp.x, headTop, gp.z).project(camera);
          const pB = new THREE.Vector3(gp.x, labY, gp.z).project(camera);
          const yT = (-pT.y * 0.5 + 0.5) * VH, yB = (-pB.y * 0.5 + 0.5) * VH;
          const span = Math.max(1, yB - yT);
          d *= span / (usable * 0.90);
          cy -= ((yT + yB) / 2 - usable / 2) * (extent / span);
        }
        /* the hero's own disc goes under the hero, and its label anchor follows the hero */
        for (let ci = 0; ci < scene.children.length; ci++) {
          const o = scene.children[ci];
          if (!o.userData || o.userData.stageKey !== sel.key) continue;
          o.position.x = o.userData.stageBase.x + (gp.x - o.userData.baseX);
          o.position.z = o.userData.stageBase.z + (gp.z - o.userData.baseZ);
          if (o.userData.stageDim) o.visible = false;
        }
        window.__heroX = (bb.min.x + bb.max.x) / 2; window.__heroZ = (bb.min.z + bb.max.z) / 2;   // the body's own centre
        /* the hero hides what is behind it: its own materials go opaque and write depth,
           so nothing from the back row can show through the chest */
        sel.group.traverse((o) => {
          if (!o.isMesh || !o.material) return;
          const m = o.material;
          if (m.userData.__solid) return;
          m.userData.__solid = true;
          m.transparent = false; m.opacity = 1; m.depthWrite = true; m.needsUpdate = true;
        });
        const want = new THREE.Vector3(gp.x, cy + Math.sin(elev) * d, gp.z + Math.cos(elev) * d);
        camera.position.lerp(want, 0.22);            // smooth, not a cut
        camera.lookAt(gp.x, cy, gp.z);
        camera.updateMatrixWorld(true);

        /* the other eight stand behind on their own platforms, smaller and dim,
           and every one of them stays inside the frame: no body cut by an edge */
        const M = window.__motion;
        const others = (window.__robotGroups || []).filter((x) => x && x.key !== sel.key);
        const placeAt = (key, nx, nz) => {
          const rig = M && M.rigsByKey && M.rigsByKey.get(key);
          if (rig) { rig.homeX = nx; rig.homeZ = nz; rig.wrap.position.x = nx; rig.wrap.position.z = nz; }
          for (let ci = 0; ci < scene.children.length; ci++) {
            const o = scene.children[ci];
            if (!o.userData || o.userData.stageKey !== key) continue;
            o.position.x = o.userData.stageBase.x + (nx - o.userData.baseX);
            o.position.z = o.userData.stageBase.z + (nz - o.userData.baseZ);
            if (o.userData.stageDim) o.visible = false;      // the bright additive planes stay off behind
          }
        };
        /* place them by screen budget, not by a world radius: the lateral spread is
           capped by the frame width at their depth, so no body can reach an edge */
        const halfV2 = Math.tan(camera.fov * Math.PI / 360);
        const aspect2 = VW / Math.max(VH, 1);
        const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        let R = 5.2, edgePx = 0;
        for (let it = 0; it < 3; it++) {
          edgePx = 0;
          const depth = d + R;
          const halfWworld = depth * halfV2 * aspect2 * 0.90;
          const X = Math.max(0.55, halfWworld - 0.85);
          const narrow = VW <= 600;                                  // a phone: four bodies, eight rings
          const dimGroup = (gr, f) => gr.traverse((o) => {
            if (!o.isMesh || !o.material) return;
            const m = o.material;
            if (m.uniforms && m.uniforms.uColor) { if (!m.userData.__c) m.userData.__c = m.uniforms.uColor.value.clone();
              m.uniforms.uColor.value.copy(m.userData.__c).multiplyScalar(f); }
            if (m.color) { if (!m.userData.__c2) m.userData.__c2 = m.color.clone();
              m.color.copy(m.userData.__c2).multiplyScalar(f); }
          });
          const perRow = Math.ceil(others.length / 2);
          const nBodies = narrow ? 4 : others.length;
          others.forEach((x, i2) => {
            const row = narrow ? Math.floor(i2 / 2) : i2 % 2;
            const col = narrow ? 0 : Math.floor(i2 / 2);
            const rr = R * (1 + (narrow ? 0.62 : 0.85) * row);
            const halfRow = (d + rr) * halfV2 * aspect2 * 0.90;
            const XR = Math.max(0.4, halfRow - (narrow ? 0.95 : 0.80));
            const side = narrow ? (i2 % 2 ? 1 : -1) : (col % 2 ? 1 : -1);
            const u = narrow ? (0.45 + 0.55 * Math.min(1, row / 3))
                             : (perRow > 2 ? Math.floor(col / 2) / (perRow / 2 - 1) : 1);
            const back = narrow ? 1 : (row ? 0.62 : 1);              // the back row nests in the front row's gaps
            const nx = gp.x + side * (0.45 + 0.55 * u) * XR * back;
            placeAt(x.key, nx, gp.z - rr);
            const vis = i2 < nBodies;
            let top = x.group; while (top.parent && top.parent !== scene) top = top.parent;
            top.visible = vis;
            if (narrow && vis) dimGroup(x.group, 0.55);              // behind the hero: 55% brightness
            for (let ci = 0; ci < scene.children.length; ci++) {
              const o = scene.children[ci];
              if (!o.userData || o.userData.stageKey !== x.key) continue;
              if (o.userData.stageDim) o.visible = false;         // the cone and the bright planes stay off
              else if (!vis) o.visible = false;                   // a hidden body keeps no disc in the frame
            }
            if (vis) {                                               // a hidden body cannot touch an edge
              const bb2 = new THREE.Box3().setFromObject(x.group);
              corners[0].set(bb2.min.x, bb2.max.y, bb2.min.z); corners[1].set(bb2.max.x, bb2.max.y, bb2.min.z);
              corners[2].set(bb2.min.x, bb2.min.y, bb2.min.z); corners[3].set(bb2.max.x, bb2.min.y, bb2.min.z);
              for (const v of corners) { v.project(camera); edgePx = Math.max(edgePx, Math.abs(v.x) * VW * 0.5); }
            }
          });
          if (edgePx < VW * 0.5 - 24) break;
          R *= 1.6;
        }
        window.__hall = { radius: +R.toFixed(2), maxEdgePx: Math.round(edgePx), halfW: Math.round(VW * 0.5), others: others.length };
        window.__fit = { safeBottom: SAFE, selH, labH, usable, dist: +d.toFixed(3), cy: +cy.toFixed(3), vh: VH };
      }
    } else if (CAMFACE) {
      /* a real close camera, honoured inside the loop so it does not snap back */
      const gf = (window.__robotGroups || [])[0];
      if (gf) {
        const hp = new THREE.Vector3();
        gf.group.getWorldPosition(hp);
        hp.y += (gf.group.userData.headY || 1.85);
        camera.position.set(hp.x, hp.y + 0.03, hp.z + 0.70);
        camera.lookAt(hp.x, hp.y, hp.z);
      } else { camera.position.set(0, 2.20, 0.70); camera.lookAt(0, 2.20, 0); }
    } else {
      camera.position.set(Math.sin(yaw) * dist, 1.65 + pitch * 3.0, Math.cos(yaw) * dist);
      camera.lookAt(0, 1.30, -0.6);
    }

    const w = container.clientWidth, h = container.clientHeight;
    const placed = [];
    for (const m of marks) {
      const selKey = ((window.__robotGroups || [])[window.__mobIdx || 0] || {}).key;
      if (FOCUS_MODE && m.key !== selKey) { m.el.style.display = 'none'; continue; }
      if (FOCUS_MODE && window.__heroX !== undefined) v.set(window.__heroX, -0.42, window.__heroZ);
      else v.copy(m.pos);
      v.project(camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      const show = v.z < 1 && x > -70 && x < w + 70;
      if (show) placed.push({ el: m.el, x, y });
      else m.el.style.display = 'none';
    }
    // تفادي التراكب: نرفع اللافتة فوق اللي قبلها لو اتقاطعوا
    placed.sort((a, b) => b.y - a.y);
    const put = [];
    for (const p of placed) {
      const wEl = p.el.offsetWidth || 92, hEl = p.el.offsetHeight || 34;
      let y = p.y, x = p.x;
      for (let k = 0; k < 30; k++) {
        const hit = put.find((q) => Math.abs(q.x - x) < (q.w + wEl) / 2 + 4 &&
                                     Math.abs(q.y - y) < (q.h + hEl) / 2 + 3);
        if (!hit) break;
        x = hit.x + (hit.w + wEl) / 2 + 6;      // slide sideways, never stack into the sky
      }
      put.push({ x, y, w: wEl, h: hEl });
      p.el.style.display = 'flex';
      const cx = Math.max(42, Math.min(w - 42, x));
      p.el.style.transform = 'translate(-50%,-50%) translate(' + cx.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    }
    composer.render();
  }
  frame();
  /* the phone is the target: re-derive the frame on every resize and rotation */
  const reframe = () => { try { resize(); targetDist = baseDist(); dist = targetDist; } catch (e) {} };
  window.addEventListener('resize', reframe);
  window.addEventListener('orientationchange', () => setTimeout(reframe, 140));

  return {
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      marks.forEach((m) => m.el.remove());
      composer.dispose?.();
      QUALITY.dispose();
      renderer.dispose();
      el.remove();
    }
  };
}
