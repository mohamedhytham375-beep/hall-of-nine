var O = Object.defineProperty;
var v = (l, t, n) => t in l ? O(l, t, { enumerable: !0, configurable: !0, writable: !0, value: n }) : l[t] = n;
var f = (l, t, n) => v(l, typeof t != "symbol" ? t + "" : t, n);
function W(l) {
  const t = new DataView(l).getUint32(0, !0), n = JSON.parse(new TextDecoder().decode(new Uint8Array(l, 4, t))), o = {};
  for (const { name: s, shape: i, offset: a } of n.tensors)
    o[s] = new Float32Array(l, 4 + t + a * 4, i.reduce((e, h) => e * h, 1));
  return { ...n, tensors: o };
}
function H({ SR: l, NFFT: t, N_MELS: n, FMIN: o, FMAX: s }) {
  const i = (p) => 2595 * Math.log10(1 + p / 700), a = (p) => 700 * (10 ** (p / 2595) - 1), e = (i(s) - i(o)) / (n + 1), h = Array.from({ length: n + 2 }, (p, y) => a(i(o) + e * y)), c = t / 2 + 1, r = new Float32Array(n * c);
  for (let p = 0; p < n; p += 1) {
    const [y, d, g] = [h[p], h[p + 1], h[p + 2]];
    for (let M = 0; M < c; M += 1) {
      const u = M * l / t;
      r[p * c + M] = Math.max(0, Math.min((u - y) / (d - y), (g - u) / (g - d)));
    }
  }
  return r;
}
function P(l, t) {
  const n = l.length;
  for (let o = 1, s = 0; o < n; o += 1) {
    let i = n >> 1;
    for (; s & i; i >>= 1) s ^= i;
    s ^= i, o < s && ([l[o], l[s]] = [l[s], l[o]], [t[o], t[s]] = [t[s], t[o]]);
  }
  for (let o = 2; o <= n; o <<= 1) {
    const s = -2 * Math.PI / o, i = o / 2;
    for (let a = 0; a < n; a += o)
      for (let e = 0; e < i; e += 1) {
        const h = Math.cos(s * e), c = Math.sin(s * e), r = l[a + e + i] * h - t[a + e + i] * c, p = l[a + e + i] * c + t[a + e + i] * h;
        l[a + e + i] = l[a + e] - r, t[a + e + i] = t[a + e] - p, l[a + e] += r, t[a + e] += p;
      }
  }
}
function S(l, t, n, o, s, i, a) {
  for (let e = 0; e < o; e += 1) {
    let h = 0;
    const c = e * s * i + a;
    for (let r = 0; r < s; r += 1) h += t[c + r * i] * n[r];
    l[e] += h;
  }
}
class R {
  constructor(t) {
    f(this, "window");
    f(this, "filters");
    f(this, "frame");
    // ring of the last WIN samples
    f(this, "filled", 0);
    f(this, "sinceHop", 0);
    f(this, "re");
    f(this, "im");
    f(this, "mel");
    f(this, "history");
    // per block: last (kernel-1)*dilation+1 inputs, zero-initialised
    f(this, "x");
    f(this, "y");
    f(this, "logits");
    this.m = t;
    const { WIN: n, NFFT: o, N_MELS: s, channels: i, kernel: a, dilations: e, classes: h } = t;
    this.window = Float32Array.from({ length: n }, (c, r) => 0.5 - 0.5 * Math.cos(2 * Math.PI * r / n)), this.filters = H(t), this.frame = new Float32Array(n), this.re = new Float64Array(o), this.im = new Float64Array(o), this.mel = new Float32Array(s), this.history = e.map((c) => Array.from({ length: (a - 1) * c + 1 }, () => new Float32Array(i))), this.x = new Float32Array(i), this.y = new Float32Array(i), this.logits = new Float32Array(h);
  }
  /** Feed 16 kHz samples; calls onFrame(visemeId) once per completed 10 ms frame. */
  push(t, n) {
    const { WIN: o, HOP: s } = this.m;
    for (const i of t)
      this.frame.copyWithin(0, 1), this.frame[o - 1] = i, this.filled = Math.min(o, this.filled + 1), this.sinceHop += 1, this.filled === o && this.sinceHop >= s && (this.sinceHop = 0, n(this.step()));
  }
  step() {
    const { NFFT: t, N_MELS: n, LOG_FLOOR: o, channels: s, kernel: i, dilations: a, classes: e, tensors: h } = this.m, { re: c, im: r, mel: p } = this;
    c.fill(0), r.fill(0);
    for (let u = 0; u < this.frame.length; u += 1) c[u] = this.frame[u] * this.window[u];
    P(c, r);
    const y = t / 2 + 1;
    for (let u = 0; u < n; u += 1) {
      let F = 0;
      for (let m = 0; m < y; m += 1) F += this.filters[u * y + m] * (c[m] * c[m] + r[m] * r[m]);
      p[u] = (Math.log(F + o) - h.mean[u]) / h.std[u];
    }
    let { x: d, y: g } = this;
    d.set(h["inp.bias"]), S(d, h["inp.weight"], p, s, n, 1, 0), a.forEach((u, F) => {
      const m = this.history[F];
      m.push(m.shift()), m[m.length - 1].set(d), g.set(h[`blocks.${F}.bias`]);
      for (let w = 0; w < i; w += 1)
        S(g, h[`blocks.${F}.weight`], m[m.length - 1 - (i - 1 - w) * u], s, s, i, w);
      for (let w = 0; w < s; w += 1) g[w] = d[w] + Math.max(0, g[w]);
      [d, g] = [g, d];
    }), [this.x, this.y] = [d, g], this.logits.set(h["out.bias"]), S(this.logits, h["out.weight"], d, e, s, 1, 0);
    let M = 0;
    for (let u = 1; u < e; u += 1) this.logits[u] > this.logits[M] && (M = u);
    return M;
  }
}
const b = 12, A = 128;
class _ {
  // next output position, in `input` samples
  constructor(t, n) {
    f(this, "step");
    // input samples per output sample
    f(this, "half");
    // taps per side, in input samples
    f(this, "kernels");
    f(this, "input");
    f(this, "pos");
    this.step = t / n;
    const o = 0.9 * Math.min(t, n) / 2 / t;
    this.half = Math.ceil(b / (2 * o)), this.kernels = Array.from({ length: A }, (s, i) => {
      const a = i / A;
      return Float32Array.from({ length: 2 * this.half }, (e, h) => {
        const c = h - this.half + 1 - a, r = 2 * o * c, p = r === 0 ? 1 : Math.sin(Math.PI * r) / (Math.PI * r), y = 0.42 + 0.5 * Math.cos(Math.PI * c / this.half) + 0.08 * Math.cos(2 * Math.PI * c / this.half);
        return 2 * o * p * y;
      });
    }), this.input = new Float32Array(this.half - 1), this.pos = this.half - 1;
  }
  push(t) {
    const n = new Float32Array(this.input.length + t.length);
    n.set(this.input), n.set(t, this.input.length);
    const o = [], { half: s } = this;
    for (; ; ) {
      let a = Math.floor(this.pos), e = Math.round((this.pos - a) * A);
      if (e === A && (a += 1, e = 0), a + s >= n.length) break;
      const h = this.kernels[e];
      let c = 0;
      for (let r = 0; r < h.length; r += 1) c += h[r] * n[a - s + 1 + r];
      o.push(c), this.pos += this.step;
    }
    const i = Math.max(0, Math.floor(this.pos) - s + 1);
    return this.input = n.slice(i), this.pos -= i, Float32Array.from(o);
  }
}
const k = 2, E = 0, N = 21;
class C {
  constructor(t, n, o, s) {
    f(this, "resampler");
    f(this, "stream");
    f(this, "frames", 0);
    f(this, "last", -1);
    f(this, "candidate", -1);
    f(this, "candidateRun", 0);
    this.model = t, this.inRate = n, this.startMs = o, this.onViseme = s, this.resampler = new _(n, t.SR), this.stream = new R(t);
  }
  push(t) {
    this.stream.push(this.resampler.push(t), (n) => this.onFrame(n));
  }
  /** Push silence through so the last sounds (held back by the model's lookahead) are reported. */
  flush() {
    const { lookahead: t, HOP: n, WIN: o, SR: s } = this.model;
    this.push(new Float32Array(Math.ceil(((t + k) * n + o) * this.inRate / s) + 64));
  }
  onFrame(t) {
    if (this.frames += 1, this.frames <= this.model.lookahead || (this.candidateRun = t === this.candidate ? this.candidateRun + 1 : 1, this.candidate = t, t === this.last) || this.candidateRun < k && !(t === N && this.last === E)) return;
    this.last = t;
    const { lookahead: n, HOP: o, WIN: s, SR: i } = this.model, a = this.frames - this.candidateRun;
    this.onViseme({ id: t, ms: this.startMs + ((a - n) * o + s / 2) / i * 1e3 });
  }
}
const x = [
  "sil",
  "aa",
  "aa",
  "O",
  "E",
  "E",
  "I",
  "U",
  "O",
  "aa",
  "O",
  "aa",
  "kk",
  "RR",
  "nn",
  "SS",
  "CH",
  "TH",
  "FF",
  "DD",
  "kk",
  "PP"
], V = /* @__PURE__ */ new Set([12, 14, 19, 20]), L = /* @__PURE__ */ new Set([7, 8, 10, 16]), U = /* @__PURE__ */ new Set(["PP", "FF"]), I = 250, D = 0.25;
function j(l) {
  const t = l.map(({ id: s, ms: i }) => ({
    viseme: x[s] ?? "sil",
    ms: i,
    tongue: V.has(s),
    lipHeavy: L.has(s),
    level: 1
  })), n = (s) => t[s].viseme === "sil" || U.has(t[s].viseme);
  t.forEach((s, i) => {
    if (!s.tongue) return;
    let a = null;
    for (let e = i + 1; e < t.length && t[e].ms - s.ms <= I && !n(e); e += 1)
      if (!t[e].tongue) {
        a = e;
        break;
      }
    for (let e = i - 1; a === null && e >= 0 && s.ms - t[e].ms <= I && !n(e); e -= 1)
      t[e].tongue || (a = e);
    a !== null && (s.viseme = t[a].viseme, s.lipHeavy = t[a].lipHeavy, s.level = D);
  });
  const o = [];
  return t.forEach((s, i) => {
    var h;
    const a = ((h = t[i + 1]) == null ? void 0 : h.ms) ?? Number.POSITIVE_INFINITY, e = o[o.length - 1];
    e && e.viseme === s.viseme && e.level === s.level ? (e.end = a, e.lipHeavy || (e.lipHeavy = s.lipHeavy)) : o.push({ viseme: s.viseme, start: s.ms, end: a, lipHeavy: s.lipHeavy, level: s.level });
  }), o;
}
export {
  _ as Resampler,
  C as VisemeDetector,
  R as VisemeStream,
  j as buildSegments,
  W as parseVisemeModel
};
