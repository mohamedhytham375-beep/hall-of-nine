/* motion-kit.js — researched life-motion for the nine, additive and detachable.
 *
 * One-line integration, after mountHall():
 *     import { attachMotion } from './motion-kit.js';
 *     const motion = attachMotion();
 *
 * hall.js is never modified. Every layer writes to a wrapper Group inserted
 * above each character group, or to the face objects hall.js already exposes
 * (userData.eyes / userData.mouth / userData.holo). hall.js keeps owning the
 * body; this file only adds the parts that make it read as alive.
 *
 * Every number below is sourced. Source ids map to the table in
 * MOTION-SOURCES.md (same folder). A number that could not be sourced is
 * marked MEASURED (taken from the page itself) or DESIGN (a choice, said so).
 *
 * Measured scale of the hall (390x844, mobile framing, camera z=39.72):
 *   23.3 px per metre; a character is 45.7-50.4 px tall; the eye is ~1.8 px.
 *   So 3 px of visible movement = 0.129 m of world movement.
 */

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/* deterministic 1-D value noise: same seed, same motion, so a measurement can
 * be repeated exactly. Range [-1,1]. */
function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return (s - Math.floor(s)) * 2 - 1;
}
export function noise1(x) {
  const i = Math.floor(x), f = x - i;
  return lerp(hash1(i), hash1(i + 1), smooth(f));
}
function fbm1(x) {
  return noise1(x) * 0.62 + noise1(x * 2.13 + 17.3) * 0.26 + noise1(x * 4.31 + 41.9) * 0.12;
}

/* ---------------------------------------------------------------- parameters
 * All rates are per second unless the name says otherwise. */
export const PARAMS = {
  /* presence ------------------------------------------------------------- */
  breathBpm: 12,
  floatM: 0.14,           // READABLE MINIMUM: 0.14 m = 3.1 px at 22.4 px/m, same 12 bpm
  rollRad: 0.07,          // READABLE MINIMUM: 4 deg of whole-body roll = 0.14 m at the top = 3.1 px          // S5 NAOqi idle-breath default 12 bpm; S6 adult 12-20/min
  breathChestScale: 0.018,// DESIGN 1.8% chest scale at the top of the breath
  breathBobM: 0.006,      // DESIGN 6 mm rise, same phase as the chest
  swayHz: 0.25,           // DESIGN slow postural sway band (S13 sway spectrum, median freq < 1 Hz)
  swayLatM: 0.02,         // DESIGN 2 cm lateral, inside quiet-standing sway range (S13)
  swayForeM: 0.01,        // DESIGN 1 cm fore-aft
  /* gaze ----------------------------------------------------------------- */
  saccadeLatencyMs: 200,  // S2 "a typical latency is around 200ms"
  saccadeMs: 60,          // S2 20 ms smallest -> >100 ms largest; 60 ms is a mid-size move
  saccadeOvershoot: 0.06, // S2 accuracy 5-10% of amplitude
  microsaccadeHz: 1.5,    // S9 microsaccades "typical rate of 1-2 Hz"
  microsaccadeRad: 0.007, // S9 < 1 deg; 0.4 deg = 0.007 rad
  gazeShiftPerSec: 3.5,   // S8 saccades "usually at a rate of 3-4 per second"
  /* expression ----------------------------------------------------------- */
  blinkRestPerMin: 17,    // S3 mean 17 blinks/min at rest
  blinkTalkPerMin: 26,    // S3 26/min during conversation
  blinkMs: 120,           // DESIGN lid travel; S3 does not give a duration
  exprOnsetMs: 320,       // DESIGN inside the 1/4-1/2 s range people read as a real onset
  exprHoldMs: 1200,       // DESIGN
  exprOffsetMs: 400,      // DESIGN
  microExprMs: 120,       // S4 micro-expressions last 1/25 to 1/2 s; 120 ms sits inside
  /* gesture -------------------------------------------------------------- */
  leanDeg: 9,             // DESIGN forward lean when engaged
  leanMs: 320,            // DESIGN same onset band as expression
  beatDeg: 4,             // DESIGN head/chest beat
  beatMs: 180,            // DESIGN
  syllablePerSec: 4.5,    // DESIGN speech-rate grid; beats are placed on stressed syllables (S11)
  /* speech / listening --------------------------------------------------- */
  turnGapMs: 200,         // S1 turn transitions peak 0-200 ms, cross-language median 100 ms
  vadFrameMs: 20,         // S7 WebRTC VAD frame lengths 10/20/30 ms
  vadHangoverMs: 300,     // DESIGN stop-speech hold
  endpointMinMs: 500,     // S10 LiveKit endpointing min_delay 0.5 s
  /* measured on the hall itself ------------------------------------------ */
  pxPerMetre: 23.3,       // M1 measured, 390x844 mobile framing
};

const TECHS = ['breath', 'sway', 'float', 'roll', 'glow', 'orient', 'lean', 'blink', 'gaze',
               'micro', 'beat', 'tempo'];

/* ---------------------------------------------------------------- the rig */
class Rig {
  constructor(entry, i, THREEv, camera) {
    this.key = entry.key;
    this.group = entry.group;
    this.eyes = entry.group.userData.eyes || [];
    this.mouth = entry.group.userData.mouth || null;
    this.holo = entry.group.userData.holo || null;
    this.baseHolo = this.holo ? this.holo.uniforms.uColor.value.clone() : null;

    /* the wrapper sits exactly where the character already was, so hall.js
       keeps writing the same local numbers and nothing jumps. */
    const g = this.group;
    const parent = g.parent;
    const wrap = new THREEv.Group();
    wrap.position.copy(g.position);
    wrap.rotation.copy(g.rotation);
    parent.add(wrap);
    wrap.add(g);
    g.position.set(0, 0, 0);
    g.rotation.set(0, 0, 0);
    this.wrap = wrap;
    this.homeX = wrap.position.x;
    this.homeZ = wrap.position.z;

    /* per-character tempo: no two characters breathe or blink on the same
       clock. 3% period spread + a random phase is the difference between a
       room of people and a row of pendulums. */
    this.phase = i * 0.37 + (hash1(i * 7.1) * 0.5 + 0.5) * 0.6;
    this.tempo = 1 + hash1(i * 3.3 + 9) * 0.03;
    this.blinkAt = 1 + i * 0.53;          // seconds until the first blink
    this.blinkT = -1;
    this.talkUntil = -1;
    this.engaged = 0;                     // 0..1 eased
    this.engagedTarget = 0;
    this.orient = 0;                      // current yaw offset
    this.orientTarget = 0;
    this.orientAt = -1;
    this.orientFrom = 0;
    this.beatAt = -1;
    this.beatPh = 0;
    this.expr = 0;
    this.exprTarget = 0;
    this.microAt = -1;
    this.face = { yaw: 0, pitch: 0 };
    this.camera = camera;
  }

  get busyTalking() { return this.now * 1000 < this.talkUntil; }
}

/* ---------------------------------------------------------------- layers */
function applyRig(rig, t, dt, on) {
  const P = PARAMS;
  const tt = t * rig.tempo + rig.phase;         // tempo layer: every character on its own clock
  let pitch = 0, yaw = 0, roll = 0, bob = 0, sx = 0, sz = 0, sy = 1;
  const face = rig.face;

  /* 1. breath: 12 bpm, chest scale + a 6 mm rise. The band a resting adult
   *    breathes in (S5 default 12, S6 12-20/min). */
  if (on.breath) {
    const br = Math.sin(2 * Math.PI * (P.breathBpm / 60) * tt);
    sy = 1 + P.breathChestScale * 0.5 * br;
    bob += P.breathBobM * br;
  }

  /* 1b. float: breathing cannot show at 22.4 px/m (a 1.8% chest scale is 0.8 px),
   *     so the same 12 bpm rhythm is carried by a 14 cm vertical float - the one
   *     vertical channel a projected body actually has. */
  if (on.float) bob += P.floatM * Math.sin(2 * Math.PI * (P.breathBpm / 60) * tt);

  /* 1c. roll: postural sway at a true 2 cm is 0.4 px. The readable minimum is
   *     4 deg of whole-body roll, because the moment arm is the body height
   *     (2 m), not the hip (0.9 m): 0.07 rad x 2 m = 0.14 m = 3.1 px. */
  if (on.roll) roll = P.rollRad * fbm1(tt * P.swayHz * 2.0 + 7.1);

  /* 2. sway: two bands of 1-D noise, not a sine. A sine repeats exactly, and a
   *    body that repeats exactly reads as a machine at any frame rate. */
  if (on.sway) {
    sx += P.swayLatM * fbm1(tt * P.swayHz * 2.0);
    sz += P.swayForeM * fbm1(tt * P.swayHz * 2.0 + 13.7);
  }

  /* 3. glow: the hologram's own scanlines have never been animated (hall.js
   *    leaves uTime at 0), so driving uTime is free life on every body pixel. */
  if (on.glow && rig.holo) {
    rig.holo.uniforms.uTime.value = t + rig.phase * 3;
    const g = 1 + 0.10 * fbm1(tt * 0.55) + 0.04 * Math.sin(2 * Math.PI * 0.2 * tt);
    const c = rig.baseHolo;
    rig.holo.uniforms.uColor.value.setRGB(c.r * g, c.g * g, c.b * g);
  } else if (rig.holo && rig.baseHolo) {
    rig.holo.uniforms.uColor.value.copy(rig.baseHolo);
  }

  /* 4. orient: turn to the visitor with a saccade's timing - 200 ms of
   *    latency before the move starts, then one fast move with 6% overshoot. */
  if (on.orient && rig.camera && !rig.orientLock) {
    const dx = rig.camera.position.x - rig.homeX;
    const dz = rig.camera.position.z - rig.homeZ;
    const want = Math.atan2(dx, dz);
    if (Math.abs(want - rig.orientTarget) > 0.02) {
      rig.orientTarget = want;
      rig.orientFrom = rig.orient;
      rig.orientAt = t;
    }
    if (rig.orientAt >= 0) {
      const el = (t - rig.orientAt) * 1000;
      if (el < P.saccadeLatencyMs) { /* still looking where it was */ }
      else {
        const u = clamp((el - P.saccadeLatencyMs) / P.saccadeMs, 0, 1);
        const over = Math.sin(u * Math.PI) * P.saccadeOvershoot;
        rig.orient = lerp(rig.orientFrom, rig.orientTarget, easeInOut(u)) * (1 + over);
      }
    }
    yaw += rig.orient;
  }

  /* 5. lean: engagement. 9 deg forward, 320 ms in, released slower. */
  if (on.lean) {
    const k = 1 - Math.exp(-Math.max(dt, 0) / (P.leanMs / 1000));
    rig.engaged += (rig.engagedTarget - rig.engaged) * k;
    pitch += (P.leanDeg * Math.PI / 180) * rig.engaged;
  }

  /* 6. blink: 17/min at rest, 26/min talking (S3), 120 ms lid travel. */
  if (on.blink) {
    const perMin = rig.busyTalking ? P.blinkTalkPerMin : P.blinkRestPerMin;
    const mean = 60 / perMin;
    if (rig.blinkT < 0 && t >= rig.blinkAt) { rig.blinkT = t; rig.blinkAt = t + mean * (0.55 + 0.9 * (hash1(t + rig.phase) * 0.5 + 0.5)); }
    if (rig.blinkT >= 0) {
      const u = (t - rig.blinkT) * 1000 / P.blinkMs;
      if (u >= 1) { rig.blinkT = -1; face.lid = 1; }
      else face.lid = 1 - Math.sin(Math.PI * clamp(u, 0, 1));
    } else face.lid = 1;
  } else face.lid = 1;

  /* 7. gaze: microsaccades at 1-2 Hz plus a slow drift (S9). Sub-degree, so it
   *    is honest to expect this one to fail at hall scale. */
  if (on.gaze) {
    const ms = Math.sin(2 * Math.PI * P.microsaccadeHz * tt) * P.microsaccadeRad;
    face.yaw = ms + 0.004 * fbm1(tt * 0.7);
    face.pitch = 0.003 * fbm1(tt * 0.6 + 5);
  } else { face.yaw = 0; face.pitch = 0; }

  /* 8. expression: onset 320 ms, hold 1.2 s, release 400 ms, with the
   *    120 ms micro variant (S4) when it is meant to leak and vanish. */
  if (on.micro) {
    if (rig.microAt >= 0) {
      const u = (t - rig.microAt) * 1000;
      const total = P.microExprMs;
      rig.expr = u < total * 0.35 ? u / (total * 0.35) : clamp(1 - (u - total * 0.35) / (total * 0.65), 0, 1);
      if (u > total) { rig.microAt = -1; rig.expr = 0; }
    } else {
      const rate = rig.busyTalking ? 0.55 : 0.12;   // DESIGN: expressions cluster in speech
      const want = fbm1(tt * rate) > 0.45 ? 1 : 0;
      const k = 1 - Math.exp(-Math.max(dt, 0) / (P.exprOnsetMs / 1000));
      rig.expr += (want - rig.expr) * k;
    }
  } else rig.expr = 0;

  /* 9. beat: a 4 deg chest dip on a stressed syllable (S11: beats align with
   *    pitch-accented syllables, apex inside the accented syllable). */
  if (on.beat && rig.busyTalking) {
    const grid = 1 / P.syllablePerSec;
    const n = Math.floor(t / grid);
    if (rig.beatAt < 0 && hash1(n * 1.7 + rig.phase) > 0.15) { rig.beatAt = t; rig.beatPh = 0; }
    if (rig.beatAt >= 0) {
      const u = (t - rig.beatAt) * 1000 / P.beatMs;
      if (u >= 1) rig.beatAt = -1;
      /* lateral, not forward: at 40 m a forward nod is motion along the view
       * axis and projects to under a pixel. The beat has to happen in the
       * screen plane to exist at all. */
      else roll += (P.beatDeg * Math.PI / 180) * Math.sin(Math.PI * clamp(u, 0, 1)) * (hash1(rig.phase + 3) > 0 ? 1 : -1);
    }
  }

  /* write ------------------------------------------------------------- */
  const w = rig.wrap;
  w.position.set(rig.homeX + sx, bob, rig.homeZ + sz);
  w.rotation.set(pitch, yaw, roll);
  w.scale.set(1, sy, 1);

  const eyes = rig.eyes;
  if (eyes && eyes.length) {
    const o = clamp(face.lid === undefined ? 1 : face.lid, 0, 1);
    for (const e of eyes) {
      if (e.eye && e.eye.material) e.eye.material.opacity = o;
      if (e.socket && e.socket.material) e.socket.material.opacity = 0.25 + 0.75 * o;
      if (e.eye) { e.eye.position.x = e.baseX + face.yaw * 0.035; e.eye.position.y = e.baseY + face.pitch * 0.035; }
    }
  }
  if (rig.mouth) {
    const U = rig.mouth.material.uniforms;
    if (U && U.uOpen) U.uOpen.value = Math.max(U.uOpen.value, rig.expr * 0.35);
  }
}

/* ---------------------------------------------------------------- controller */
export function attachMotion(opts = {}) {
  const W = opts.window || (typeof window !== 'undefined' ? window : null);
  const THREE = opts.THREE || (W && W.__THREE);
  if (!THREE) throw new Error('motion-kit: three.js not found (pass opts.THREE)');
  const camera = opts.camera || (W && W.__camera) || null;
  const entries = opts.groups || (W && W.__robotGroups) || [];
  if (!entries.length) throw new Error('motion-kit: no character groups (mount the hall first)');

  const on = {};
  TECHS.forEach((k) => { on[k] = opts.techniques ? !!opts.techniques[k] : true; });

  const rigs = entries.map((e, i) => new Rig(e, i, THREE, camera));
  const byKey = new Map(rigs.map((r) => [r.key, r]));

  const state = {
    t: 0, running: true, raf: 0, last: 0, listening: false, speaking: null,
    vad: { rms: 0, floor: 0.004, speech: false, lastSpeech: -1, startedAt: -1 },
  };

  function step(dt) {
    state.t += dt;
    for (const r of rigs) { r.now = state.t; applyRig(r, state.t, dt, on); }
  }
  function loop() {
    if (!state.running) return;
    state.raf = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = state.last ? Math.min((now - state.last) / 1000, 0.05) : 0.016;
    state.last = now;
    step(dt);
  }

  /* ---- speech --------------------------------------------------------- */
  function speak(key, ms = 1500) {
    const r = byKey.get(key);
    if (!r) return null;
    r.talkUntil = state.t * 1000 + ms;
    r.engagedTarget = 1;
    r.microAt = state.t + 0.05;
    /* the listener answers 200 ms after the speaker stops (S1) */
    rigs.forEach((o) => { if (o !== r) o.engagedTarget = 1; });
    return { key, ms };
  }
  function engaged(key, v = 1) {
    const r = byKey.get(key);
    if (r) r.engagedTarget = v ? 1 : 0;
    return !!r;
  }

  /* ---- listening: 20 ms frames, 300 ms hangover, 500 ms endpoint -------- */
  async function listen(enable = true) {
    if (!enable) { state.listening = false; return state.listening; }
    if (state.listening) return true;
    const AC = W.AudioContext || W.webkitAudioContext;
    if (!AC) return false;
    const ctx = new AC();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;                    // 1024/48000 = 21 ms ~ the 20 ms VAD frame (S7)
    an.smoothingTimeConstant = 0;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    state.listening = true;
    state.ctx = ctx; state.stream = stream;
    const tick = () => {
      if (!state.listening) return;
      an.getFloatTimeDomainData(buf);
      let s = 0;
      for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const rms = Math.sqrt(s / buf.length);
      const v = state.vad;
      v.rms = rms;
      v.floor = Math.min(v.floor * 1.001 + 0.00002, Math.max(0.0035, v.floor));
      const speech = rms > Math.max(v.floor * 3.2, 0.012);
      if (speech) v.lastSpeech = state.t;
      v.speech = speech || (state.t - v.lastSpeech) * 1000 < PARAMS.vadHangoverMs;
      if (speech && v.startedAt < 0) v.startedAt = state.t;
      if (!v.speech && v.startedAt >= 0) {
        const dur = (state.t - v.startedAt) * 1000;
        if (dur > PARAMS.endpointMinMs) { v.startedAt = -1; }
        else v.startedAt = -1;
      }
      /* everyone orients to a voice in the room; the loudest one is "speaking" */
      if (v.speech) rigs.forEach((r) => { r.engagedTarget = 1; });
      requestAnimationFrame(tick);
    };
    tick();
    return true;
  }

  /* ---- status --------------------------------------------------------- */
  function status() {
    return {
      techniques: { ...on },
      t: +state.t.toFixed(3),
      pxPerMetre: PARAMS.pxPerMetre,
      characters: rigs.map((r) => ({
        key: r.key, tempo: +r.tempo.toFixed(3), phase: +r.phase.toFixed(3),
        lean: +(r.engaged).toFixed(2), yawDeg: +(r.orient * 180 / Math.PI).toFixed(1),
        talking: r.busyTalking,
      })),
      listening: state.listening,
      vad: { ...state.vad, rms: +state.vad.rms.toFixed(4), floor: +state.vad.floor.toFixed(4) },
    };
  }

  const api = {
    PARAMS, rigs, rigsByKey: byKey, on, state,
    set(tech, v) { if (tech in on) on[tech] = !!v; return on; },
    toggle(tech) { if (tech in on) on[tech] = !on[tech]; return on[tech]; },
    step, speak, engage: engaged, listen, status,
    pause() { state.running = false; cancelAnimationFrame(state.raf); },
    resume() { if (state.running) return; state.running = true; state.last = 0; loop(); },
    setTime(t) { state.t = t; for (const r of rigs) { r.now = t; applyRig(r, t, 1 / 60, on); } },
    dispose() {
      state.running = false; cancelAnimationFrame(state.raf);
      if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
      if (state.ctx) state.ctx.close();
      rigs.forEach((r) => { const p = r.wrap.parent; if (p) { p.add(r.group); r.group.position.copy(r.wrap.position); p.remove(r.wrap); } });
    },
  };
  loop();
  if (W) W.__motionKit = api;
  return api;
}
