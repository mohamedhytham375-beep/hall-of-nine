/*!
 * hall-of-nine · lipsync.js
 * فتحة الفم من الصوت نفسه — موديل viseme محلي، من غير سيرفر ولا API.
 *
 * المحرّك: @interviewflowai/talking-avatar (MIT) — model/viseme-model.bin (1.04MB)
 * مبني كـES module مستقل (lipsync/lipsync-engine.js، 8.5KB) بدون three.js.
 *
 * المخرج: { t, viseme, open } لكل فريم ١٠ مللي — `open` رقم من ٠ لـ١
 * يتغذّى على uOpen في hall.js (الربط مش هنا).
 */
(function (global) {
  'use strict';

  var ENGINE_URL = './lipsync/lipsync-engine.js';
  var MODEL_URL = 'lipsync/viseme-model.bin';

  // id → فتحة الفم. الأرقام من تعريف الموديل نفسه:
  // 0 silence · 1 æəʌ · 2 ɑ · 3 ɔ · 4 ɛʊeɪ · 5 ɝ · 6 jiɪ · 7 wu · 8 oʊ · 9 aʊ · 10 ɔɪ · 11 aɪ
  // 12 h · 13 ɹ · 14 l · 15 sz · 16 ʃtʃdʒʒ · 17 ð · 18 fv · 19 tdnθ · 20 kgŋ · 21 pbm
  var OPEN = [0, 0.80, 1.00, 0.85, 0.70, 0.60, 0.35, 0.45, 0.70, 0.90, 0.80, 1.00,
              0.30, 0.40, 0.40, 0.25, 0.30, 0.25, 0.15, 0.25, 0.30, 0.05];

  var state = { engine: null, model: null, loading: null, modelBytes: 0 };

  function loadEngine() {
    if (state.engine) return Promise.resolve(state.engine);
    if (state.loading) return state.loading;
    state.loading = import(ENGINE_URL).then(function (m) {
      state.engine = m;
      return m;
    });
    return state.loading;
  }

  function loadModel(url) {
    url = url || MODEL_URL;
    if (state.model) return Promise.resolve(state.model);
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('موديل الفم مش موجود: ' + url + ' (' + r.status + ')');
      return r.arrayBuffer();
    }).then(function (buf) {
      state.modelBytes = buf.byteLength;
      return loadEngine().then(function (m) {
        state.model = m.parseVisemeModel(buf);
        state.model.bytes = buf.byteLength;
        return state.model;
      });
    });
  }

  // يحلّل AudioBuffer كامل ويطلّع مسار الفتحة لكل ١٠ مللي
  function analyze(audioBuffer, opts) {
    opts = opts || {};
    return loadModel(opts.modelUrl).then(function (model) {
      var eng = state.engine;
      var sr = audioBuffer.sampleRate;
      var data = audioBuffer.getChannelData(0);
      var frames = [];
      var det = new eng.VisemeDetector(model, sr, 0, function (ev) {
        frames.push({ t: ev.ms, viseme: ev.id, open: OPEN[ev.id] == null ? 0 : OPEN[ev.id] });
      });
      var chunk = Math.floor(sr * 0.1);
      for (var i = 0; i < data.length; i += chunk) {
        det.push(data.subarray(i, Math.min(i + chunk, data.length)));
      }
      det.flush();

      // مسار فتحة لكل فريم ١٠ مللي (آخر قيمة معروفة)
      var durMs = (data.length / sr) * 1000;
      var track = [];
      var fi = 0, cur = 0;
      for (var t = 0; t < durMs; t += 10) {
        while (fi < frames.length && frames[fi].t <= t) { cur = frames[fi].open; fi++; }
        track.push({ t: t, open: cur });
      }
      return { frames: frames, track: track, durationMs: Math.round(durMs), modelBytes: state.modelBytes };
    });
  }

  // طاقة الصوت لكل ١٠ مللي — للمقارنة مع حركة الفم
  function envelope(audioBuffer, stepMs) {
    stepMs = stepMs || 10;
    var sr = audioBuffer.sampleRate;
    var d = audioBuffer.getChannelData(0);
    var n = Math.floor(sr * stepMs / 1000);
    var out = [];
    for (var i = 0; i + n <= d.length; i += n) {
      var s = 0;
      for (var k = 0; k < n; k++) s += d[i + k] * d[i + k];
      out.push({ t: (i / sr) * 1000, e: Math.sqrt(s / n) });
    }
    return out;
  }

  // تأخير الصوت→الفم: إزاحة أكبر ارتباط بين الطاقة والفتحة
  function latencyMs(env, track) {
    var best = null;
    for (var lag = -300; lag <= 300; lag += 10) {
      var num = 0, a2 = 0, b2 = 0, cnt = 0;
      for (var i = 0; i < track.length; i++) {
        var j = i + Math.round(lag / 10);
        if (j < 0 || j >= env.length) continue;
        var a = env[j].e, b = track[i].open;
        num += a * b; a2 += a * a; b2 += b * b; cnt++;
      }
      if (cnt < 30) continue;
      var r = num / (Math.sqrt(a2 * b2) || 1);
      if (!best || r > best.r) best = { r: r, lag: lag };
    }
    return best;
  }

  function decodeAudio(arrayBuffer) {
    var AC = global.AudioContext || global.webkitAudioContext;
    var ctx = new AC();
    return new Promise(function (res, rej) {
      ctx.decodeAudioData(arrayBuffer, function (b) { res({ buffer: b, ctx: ctx }); },
        function () { rej(new Error('فك ترميز الصوت فشل')); });
    });
  }

  function fetchRoleAudio(roleId, base) {
    base = base || 'audio/';
    return fetch(base + roleId + '.mp3').then(function (r) {
      if (!r.ok) throw new Error('ملف الصوت مش موجود: ' + roleId);
      return r.arrayBuffer();
    });
  }

  // قياس كامل لدور واحد: يفتح الملف، يحلّله، ويقيس
  function measure(roleId, opts) {
    opts = opts || {};
    return fetchRoleAudio(roleId, opts.base).then(decodeAudio).then(function (a) {
      return analyze(a.buffer, opts).then(function (an) {
        var env = envelope(a.buffer);
        var lag = latencyMs(env, an.track);
        var voiced = an.track.filter(function (p, i) { return env[i] && env[i].e > 0.02; });
        var opens = voiced.map(function (p) { return p.open; });
        var maxOpen = opens.length ? Math.max.apply(null, opens) : 0;
        var minOpen = opens.length ? Math.min.apply(null, opens) : 0;
        var moving = voiced.filter(function (p, i) {
          return i > 0 && Math.abs(p.open - voiced[i - 1].open) > 0.2;
        }).length;
        var out = {
          role: roleId,
          durationMs: an.durationMs,
          frames: an.frames.length,
          voicedFrames: voiced.length,
          maxOpen: Math.round(maxOpen * 100) / 100,
          minOpen: Math.round(minOpen * 100) / 100,
          openChanges: moving,
          changeRate: voiced.length ? Math.round((moving / voiced.length) * 1000) / 10 : null,
          latencyMs: lag ? lag.lag : null,
          correlation: lag ? Math.round(lag.r * 100) / 100 : null,
          modelBytes: an.modelBytes
        };
        try { a.ctx.close(); } catch (e) {}
        return out;
      });
    });
  }

  global.HallLipsync = {
    version: '1.0.0',
    loadEngine: loadEngine,
    loadModel: loadModel,
    analyze: analyze,
    envelope: envelope,
    measure: measure,
    latencyMs: latencyMs,
    openTable: OPEN,
    state: state
  };
})(window);
