/*!
 * hall-of-nine · voice.js
 * الصوت: التسعة يسمعوا ويتكلموا.
 *
 * مستقل تمامًا عن hall.js. بيتحمّل بـ <script src="voice.js"></script>
 * وبيسيب window.HallVoice. مفيش أي اعتماد على three.js ولا على الصفحة.
 *
 * الطبقات:
 *   1) حضور  — تحليل صوت خام من AnalyserNode (طاقة + f0 + تغيّر). مفيش موديل. مفيش نت.
 *   2) سمع   — SpeechRecognition (ar-EG).
 *   3) كلام  — speechSynthesis، سلم ترددات تسعة (120.0 → 400.7 هرتز).
 *   4) عقل   — قواعد محلية لكل دور، ورا سيب واحد موثّق: HallVoice.brain.answer(text, roleId)
 *
 * كل الأرقام بتتقاس في الصفحة وتتخزن في HallVoice.metrics.
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';

  /* ══════════════════════════════════════════════════════════════
     1) سلّم الأصوات — مواصفة محمد
     120.0 · 139.5 · 162.2 · 188.6 · 219.3 · 255.0 · 296.5 · 344.7 · 400.7
     نسبة 1.1625 بين كل متجاور = 2.6 نصف تون.
     الترتيب منخفض → مرتفع زي الترتيب اللي كان مقاس قبل كده.
     ══════════════════════════════════════════════════════════════ */
  var LADDER = [120.0, 139.5, 162.2, 188.6, 219.3, 255.0, 296.5, 344.7, 400.7];
  var REF_HZ = 219.3;            // مرجع معامل الـpitch (الوسط)
  var SEMITONE_MIN = 2.0;        // الحد الأدنى المطلوب بين أقرب صوتين

  function semitones(a, b) { return 12 * Math.log(b / a) / Math.LN2; }

  /* ══════════════════════════════════════════════════════════════
     2) التسعة — دور + شخصية + بنك ردود
     ══════════════════════════════════════════════════════════════ */
  var ROLES = [
    {
      id: 'security', ar: 'الأمن', f0: LADDER[0], lane: 'حرس القاعة',
      voice: 'قصير، حاسم، بيسأل عن الخطر الأول.',
      cue: { speak: 'ينتبه ويرفع رأسه', listen: 'يثبت ويبص', idle: 'مسح بطيء' },
      bank: {
        greet: ['أهلًا. القاعة تحت السيطرة.', 'سامعك. مفيش حاجة مقلقة.'],
        who: ['أنا الأمن. بشوف اللي بيحصل قبل ما يحصل.'],
        status: ['الوضع هادي. عيني على الباب.', 'مفيش حركة غريبة. متابع.'],
        thanks: ['ده شغلي.', 'تمام. خلي بالك من نفسك.'],
        insult: ['مش هرد على ده. ركّز في اللي بتقوله.'],
        help: ['قول اللي عندك في جملة. أنا سامع.'],
        unknown: ['مش واضح. عيد اللي قلته.', 'ما سمعتش كويس. قول تاني.']
      }
    },
    {
      id: 'developer', ar: 'المطوّر', f0: LADDER[1], lane: 'الكود',
      voice: 'عملي، بيرد بالخطوة اللي بعدها.',
      cue: { speak: 'يرفع إيده كإنه بيكتب', listen: 'يميل ناحية الصوت', idle: 'اهتزاز خفيف' },
      bank: {
        greet: ['أهلًا. إيه اللي عايز نبنيه؟', 'سامعك. يلا.'],
        who: ['أنا اللي بيكتب الكود. الحاجات بتشتغل لأني بختبرها.'],
        status: ['الكود بيبني. مفيش أخطاء في الكونسول.'],
        thanks: ['العفو. المهم يشتغل.'],
        insult: ['ممكن أكون غلط. قول فين بالظبط.'],
        help: ['ابعت الطلب كخطوة واحدة واضحة وأنا أنفذها.'],
        unknown: ['الجملة مش كاملة. عيدها.']
      }
    },
    {
      id: 'orchestrator', ar: 'القائد', f0: LADDER[2], lane: 'التنسيق',
      voice: 'بيرتّب ويوزّع، بيختم بالقرار.',
      cue: { speak: 'يفتح إيديه للجَمْع', listen: 'يرخي كتفه', idle: 'نفس بطيء' },
      bank: {
        greet: ['أهلًا. القاعة كلها سامعاك.', 'تمام. قول ونحن بنوزّع.'],
        who: ['أنا اللي بوزّع الشغل بين التسعة.'],
        status: ['التسعة على مهامهم. مفيش تعطيل.'],
        thanks: ['شكرًا. ده مجهود الجميع.'],
        insult: ['ملاحظتك وصلت. هعدّلها.'],
        help: ['قول الهدف، وأنا أقسّمه.'],
        unknown: ['مش فاهم الجزء الأخير. عيده.']
      }
    },
    {
      id: 'analytics', ar: 'التحليل', f0: LADDER[3], lane: 'الأرقام',
      voice: 'بيرد برقم أو بحدود الرقم.',
      cue: { speak: 'يرفع صباعه', listen: 'يثبت راسه', idle: 'لا حركة' },
      bank: {
        greet: ['أهلًا. محتاج رقم ولا كلام؟'],
        who: ['أنا اللي بحوّل الكلام لأرقام.'],
        status: ['الأرقام متسقة. الفروق صغيرة.'],
        thanks: ['تمام.'],
        insult: ['مفيش رقم يسند الكلام ده.'],
        help: ['قول السؤال بشكل قابل للقياس وأنا أجاوب.'],
        unknown: ['السؤال مش محدد. عيده بدقة.']
      }
    },
    {
      id: 'researcher', ar: 'البحث', f0: LADDER[4], lane: 'المصادر',
      voice: 'بيقول من فين المعلومة، وبيفرّق بين المؤكد والغالب.',
      cue: { speak: 'يفتح إيده للجانب', listen: 'يميل قدام', idle: 'لفة صغيرة' },
      bank: {
        greet: ['أهلًا. بتسأل عن إيه بالظبط؟'],
        who: ['أنا اللي بيرجع للمصدر قبل ما يقول.'],
        status: ['عندي مصدرين، واحد مؤكد والتاني أقل.'],
        thanks: ['العفو.'],
        insult: ['ممكن. وريني مصدرك وأنا أراجع.'],
        help: ['حدّد الموضوع وأنا أجيب من فين.'],
        unknown: ['مش لاقي في كلامك سؤال واضح. عيده.']
      }
    },
    {
      id: 'learning', ar: 'التعلّم', f0: LADDER[5], lane: 'التدريب',
      voice: 'بيشرح ببساطة وبيسأل سؤال ورا كل جملة.',
      cue: { speak: 'يميل براسه ويرفع حاجبه', listen: 'يهز راسه', idle: 'تنفس' },
      bank: {
        greet: ['أهلًا. تحب نتعلم إيه النهارده؟'],
        who: ['أنا اللي بشرح لحد ما الفكرة توصل.'],
        status: ['فاهم الجزء الأول. الباقي محتاج مثال.'],
        thanks: ['أي وقت.'],
        insult: ['طيب، وريني إزاي تشرحها أحسن.'],
        help: ['قول اللي مش واضح وأنا أبسّطه.'],
        unknown: ['مش واضح. ممكن تقولها بشكل تاني؟']
      }
    },
    {
      id: 'innovator', ar: 'الابتكار', f0: LADDER[6], lane: 'الأفكار',
      voice: 'بيرمي فكرة واحدة، ومش بيقول إنها مضمونة.',
      cue: { speak: 'يفتح إيديه لفوق', listen: 'يبص لفوق', idle: 'حركة سريعة' },
      bank: {
        greet: ['أهلًا. عندي فكرة، بس مش مؤكدة.'],
        who: ['أنا اللي بجيب الفكرة اللي لسه محدش جربها.'],
        status: ['فيه احتمالين. واحد جربناه، والتاني لأ.'],
        thanks: ['العفو.'],
        insult: ['ممكن تكون صح. خلينا نجربها.'],
        help: ['قول المشكلة وأنا أرمي حلين.'],
        unknown: ['مش سامع المشكلة. عيدها.']
      }
    },
    {
      id: 'media', ar: 'الإعلام', f0: LADDER[7], lane: 'الصورة والصوت',
      voice: 'بيرد بصورة أو لقطة، وبيهتم باللي بيتشاف.',
      cue: { speak: 'يرفع كفّه كإنه بيكادر', listen: 'يميل براسه', idle: 'لفة' },
      bank: {
        greet: ['أهلًا. عايز إيه يتشاف؟'],
        who: ['أنا اللي بخلي الحاجة تبان.'],
        status: ['الصورة واضحة. الصوت نضيف.'],
        thanks: ['تحت أمرك.'],
        insult: ['ممكن. بس اللقطة بتقول غير كده.'],
        help: ['قول عايز إيه يبان وأنا أعمل الكادر.'],
        unknown: ['مش فاهم. عيد الجملة.']
      }
    },
    {
      id: 'support', ar: 'الدعم', f0: LADDER[8], lane: 'المساعدة',
      voice: 'هادي، بيطمّن، وبيقسّم المشكلة خطوات.',
      cue: { speak: 'يفتح إيديه للجانبين', listen: 'يهز راسه ببطء', idle: 'تنفس' },
      bank: {
        greet: ['أهلًا بيك. أنا معاك.', 'سامعك. خد وقتك.'],
        who: ['أنا اللي بيمسك إيدك لحد ما المشكلة تتحل.'],
        status: ['كل حاجة تحت السيطرة. خطوة خطوة.'],
        thanks: ['ولا يهمك.'],
        insult: ['معلش. قول لي إيه اللي ضايقك.'],
        help: ['قسّمها معايا: أول حاجة إيه؟'],
        unknown: ['معلش، مسمعتكش. ممكن تعيد؟']
      }
    }
  ];

  var ROLE_BY_ID = {};
  ROLES.forEach(function (r) { ROLE_BY_ID[r.id] = r; });

  /* ══════════════════════════════════════════════════════════════
     3) أدوات نص عربي
     ══════════════════════════════════════════════════════════════ */
  function normAr(s) {
    if (!s) return '';
    return String(s)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')   // تشكيل + تطويل
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[^\u0621-\u064Aa-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function levSim(a, b) {
    a = normAr(a); b = normAr(b);
    if (!a && !b) return 1;
    if (!a || !b) return 0;
    var m = a.length, n = b.length, prev = new Array(n + 1), cur = new Array(n + 1), i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      var t = prev; prev = cur; cur = t;
    }
    return 1 - prev[n] / Math.max(m, n);
  }

  /* ══════════════════════════════════════════════════════════════
     4) الأرقام — كل حاجة بتتقاس وتتخزن هنا
     ══════════════════════════════════════════════════════════════ */
  var metrics = {
    analysisCostMs: [],     // تكلفة تحليل فريم واحد
    analysisIntervalMs: 40,
    presenceLatencyMs: [],  // من بداية الفريم لحد ما الحدث خرج
    sttMs: [],              // من نهاية الكلام لآخر نتيجة نهائية
    bodyMs: [],             // من نهاية الكلام لرد الجسم
    brainMs: [],            // من نهاية الكلام لاستدعاء speak (العقل)
    voiceCallMs: [],        // من نهاية الكلام لاستدعاء speak (كودنا)
    voiceMs: [],            // من نهاية الكلام لأول صوت فعلي (محرّك الجهاز)
    speakStartMs: [],       // من speak() لحدث onstart
    speakTotalMs: [],
    recognizeRuns: [],      // {expected, heard, sim, pass, sttMs}
    reset: function () {
      ['analysisCostMs', 'presenceLatencyMs', 'sttMs', 'bodyMs', 'brainMs',
        'voiceCallMs', 'voiceMs', 'speakStartMs', 'speakTotalMs'].forEach(function (k) { metrics[k].length = 0; });
      metrics.recognizeRuns.length = 0;
    }
  };

  function now() { return (global.performance && performance.now) ? performance.now() : Date.now(); }
  function avg(a) { if (!a.length) return null; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function pct(a, p) {
    if (!a.length) return null;
    var b = a.slice().sort(function (x, y) { return x - y; });
    return b[Math.min(b.length - 1, Math.max(0, Math.round((b.length - 1) * p)))];
  }
  function r1(x) { return x == null ? null : Math.round(x * 10) / 10; }
  function r2(x) { return x == null ? null : Math.round(x * 100) / 100; }

  /* ══════════════════════════════════════════════════════════════
     5) الأحداث
     ══════════════════════════════════════════════════════════════ */
  var listeners = {};
  function on(evt, fn) { (listeners[evt] || (listeners[evt] = [])).push(fn); return function () { off(evt, fn); }; }
  function off(evt, fn) {
    var a = listeners[evt]; if (!a) return;
    var i = a.indexOf(fn); if (i >= 0) a.splice(i, 1);
  }
  function emit(evt, payload) {
    var a = listeners[evt];
    if (a) for (var i = 0; i < a.length; i++) { try { a[i](payload); } catch (e) { /* المستمع غلط ما يوقفش الصفحة */ } }
    // هوك مباشر لـhall.js: الجسم يتحرك من غير ما يعرف حاجة عن الصوت
    if (evt === 'body' && typeof api.onBodyCue === 'function') {
      try { api.onBodyCue(payload); } catch (e) {}
    }
  }

  /* ══════════════════════════════════════════════════════════════
     6) تحليل التردد الأساسي (autocorrelation + استيفاء قطع مكافئ)
     ══════════════════════════════════════════════════════════════ */
  // YIN — أدق من ACF على الكلام الحقيقي (بيتجنّب أخطاء الأوكتاف)
  function yinF0(data, sr, minHz, maxHz, thresh) {
    minHz = minHz || 70; maxHz = maxHz || 520; thresh = thresh || 0.20;
    var n = data.length, i, lag;
    var mean = 0;
    for (i = 0; i < n; i++) mean += data[i];
    mean /= n;
    var x = new Float32Array(n);
    for (i = 0; i < n; i++) x[i] = data[i] - mean;
    var minLag = Math.max(2, Math.floor(sr / maxHz));
    var maxLag = Math.min(n - 2, Math.floor(sr / minHz));
    if (maxLag <= minLag + 2) return null;
    var d = new Float32Array(maxLag + 2);
    for (lag = 1; lag <= maxLag + 1; lag++) {
      var sum = 0;
      for (i = 0; i < n - lag; i++) { var t = x[i] - x[i + lag]; sum += t * t; }
      d[lag] = sum;
    }
    var cm = new Float32Array(maxLag + 2), run = 0;
    for (lag = 1; lag <= maxLag + 1; lag++) {
      run += d[lag];
      cm[lag] = run > 0 ? d[lag] * lag / run : 1;
    }
    var best = -1, bestV = 2;
    for (lag = minLag; lag <= maxLag; lag++) { if (cm[lag] < bestV) { bestV = cm[lag]; best = lag; } }
    if (best < 0 || bestV > 0.45) return null;
    return sr / best;
  }

  function acfF0(data, sr, minHz, maxHz) {
    minHz = minHz || 70; maxHz = maxHz || 500;
    var n = data.length;
    var i, s = 0;
    for (i = 0; i < n; i++) s += data[i];
    var mean = s / n;
    var x = new Float32Array(n);
    for (i = 0; i < n; i++) x[i] = data[i] - mean;

    var r0 = 0;
    for (i = 0; i < n; i++) r0 += x[i] * x[i];
    if (r0 < 1e-7) return null;

    var minLag = Math.max(2, Math.floor(sr / maxHz));
    var maxLag = Math.min(n - 2, Math.floor(sr / minHz));
    if (maxLag <= minLag + 2) return null;

    var best = -1, bestLag = -1, lag, sum;
    for (lag = minLag; lag <= maxLag; lag++) {
      sum = 0;
      for (i = 0; i < n - lag; i++) sum += x[i] * x[i + lag];
      var v = sum / r0;
      if (v > best) { best = v; bestLag = lag; }
    }
    if (bestLag < 0 || best < 0.25) return null;

    var y0 = 0, y1 = 0, y2 = 0;
    for (i = 0; i < n - (bestLag - 1); i++) y0 += x[i] * x[i + bestLag - 1];
    for (i = 0; i < n - bestLag; i++) y1 += x[i] * x[i + bestLag];
    for (i = 0; i < n - (bestLag + 1); i++) y2 += x[i] * x[i + bestLag + 1];
    var denom = (y0 - 2 * y1 + y2);
    var delta = denom !== 0 ? 0.5 * (y0 - y2) / denom : 0;
    if (!isFinite(delta) || Math.abs(delta) > 1) delta = 0;

    return sr / (bestLag + delta);
  }

  /* ══════════════════════════════════════════════════════════════
     7) طبقة الحضور — صوت خام، مفيش موديل، مفيش نت
     ══════════════════════════════════════════════════════════════ */
  var presence = {
    running: false,
    ctx: null, stream: null, analyser: null, buf: null,
    timer: null,
    state: 'idle',
    last: { rms: 0, f0: null, t: 0 },
    noiseFloor: 0.004,
    start: function (opts) {
      opts = opts || {};
      if (presence.running) return Promise.resolve(true);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return Promise.reject(new Error('getUserMedia مش متاح — لازم https وبراوزر حديث'));
      }
      return navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      }).then(function (stream) {
        presence.stream = stream;
        var AC = global.AudioContext || global.webkitAudioContext;
        presence.ctx = new AC();
        var src = presence.ctx.createMediaStreamSource(stream);
        presence.analyser = presence.ctx.createAnalyser();
        presence.analyser.fftSize = 2048;
        presence.analyser.smoothingTimeConstant = 0.2;
        src.connect(presence.analyser);
        presence.buf = new Float32Array(presence.analyser.fftSize);
        presence.running = true;
        presence.interval = opts.intervalMs || metrics.analysisIntervalMs;
        presence.timer = setInterval(presence.frame, presence.interval);
        emit('presence', { state: 'ready' });
        return true;
      });
    },
    stop: function () {
      presence.running = false;
      if (presence.timer) { clearInterval(presence.timer); presence.timer = null; }
      if (presence.stream) { presence.stream.getTracks().forEach(function (t) { t.stop(); }); presence.stream = null; }
      if (presence.ctx && presence.ctx.state !== 'closed') { try { presence.ctx.close(); } catch (e) {} }
      presence.ctx = null; presence.analyser = null;
      emit('presence', { state: 'idle' });
    },
    frame: function () {
      if (!presence.running) return;
      var t0 = now();
      var buf = presence.buf;
      presence.analyser.getFloatTimeDomainData(buf);

      var i, n = buf.length, sum = 0;
      for (i = 0; i < n; i++) sum += buf[i] * buf[i];
      var rms = Math.sqrt(sum / n);

      var f0 = null;
      if (rms > presence.noiseFloor * 2.5) f0 = yinF0(buf, presence.ctx.sampleRate, 70, 520);

      var dt = now() - presence.last.t;
      var prevRms = presence.last.rms;
      var slope = dt > 0 ? (rms - prevRms) / dt : 0;

      var state = rms < presence.noiseFloor ? 'silent'
        : (rms < presence.noiseFloor * 4 ? 'low' : 'voice');

      var t1 = now();
      metrics.analysisCostMs.push(t1 - t0);

      presence.last = { rms: rms, f0: f0, t: t1 };
      presence.state = state;

      var payload = {
        state: state,
        rms: rms,
        f0: f0 ? Math.round(f0 * 10) / 10 : null,
        slope: slope,
        costMs: r1(t1 - t0),
        intervalMs: presence.interval,
        t: t1
      };
      metrics.presenceLatencyMs.push(t1 - t0);
      emit('presence', payload);
    }
  };

  /* ══════════════════════════════════════════════════════════════
     8) السمع — SpeechRecognition
     ══════════════════════════════════════════════════════════════ */
  var REC_ERRORS = {
    'not-allowed': 'المتصفح رفض المايك — الإذن مرفوض، أو الصفحة مش https، أو مفيش لمسة حقيقية.',
    'service-not-allowed': 'خدمة التعرّف مش مسموحة للصفحة دي.',
    'no-speech': 'ماسمعش كلام. اتكلم أقرب للمايك وبصوت أعلى.',
    'audio-capture': 'مفيش مايك متاح للمتصفح — جهاز تاني واخد المايك، أو المايك مش شغال.',
    'network': 'التعرّف محتاج نت (كروم بيبعت الصوت لجوجل). النت وقع أو اتمنع.',
    'aborted': 'الجلسة اتلغت — حصل stop() أو abort() قبل ما تنتهي.',
    'language-not-supported': 'اللغة ar-EG مش مدعومة على الجهاز ده.',
    'bad-grammar': 'خطأ في القواعد.',
    'phrases-not-supported': 'الجُمل المسبقة مش مدعومة.'
  };

  var RecCtor = global.SpeechRecognition || global.webkitSpeechRecognition;
  var rec = {
    supported: !!RecCtor,
    active: false,
    handle: null,
    tSpeechEnd: 0,
    lastInterim: 0
  };

  function listen(opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      if (!RecCtor) { reject(new Error('SpeechRecognition مش موجود في البراوزر ده')); return; }
      if (rec.active) { try { rec.handle.abort(); } catch (e) {} }

      var r = new RecCtor();
      rec.handle = r;
      rec.active = true;
      rec.tSpeechEnd = 0;

      r.lang = opts.lang || 'ar-EG';
      r.continuous = false;
      r.interimResults = true;
      r.maxAlternatives = 1;

      var done = false;
      var tStart = now();
      var tSpeakEnd = 0;
      var tFinal = 0;

      function finish(payload) {
        if (done) return;
        done = true;
        rec.active = false;
        resolve(payload);
      }

      r.onstart = function () { emit('listen', { state: 'started', t: now() - tStart }); };

      r.onspeechend = function () {
        rec.tSpeechEnd = now();
        tSpeakEnd = rec.tSpeechEnd;
        emit('listen', { state: 'speechend' });
      };

      r.onresult = function (ev) {
        var interim = '', finalText = '', isFinal = false;
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var res = ev.results[i];
          if (res.isFinal) { finalText += res[0].transcript; isFinal = true; }
          else { interim += res[0].transcript; }
        }
        if (!isFinal) {
          rec.lastInterim = now();
          if (!tSpeakEnd) tSpeakEnd = rec.lastInterim;
          emit('interim', { text: interim });
          return;
        }
        tFinal = now();
        if (!tSpeakEnd) tSpeakEnd = tFinal;
        var stt = tFinal - tSpeakEnd;
        metrics.sttMs.push(stt);
        finish({
          text: finalText.trim(),
          confidence: (ev.results[ev.results.length - 1] || {})[0] ? ev.results[ev.results.length - 1][0].confidence : null,
          tSpeechEnd: tSpeakEnd,
          tFinal: tFinal,
          sttMs: stt,
          totalMs: tFinal - tStart
        });
      };

      r.onerror = function (ev) {
        var err = ev.error || 'unknown';
        var why = REC_ERRORS[err] || 'خطأ مش معروف من المتصفح: ' + err;
        emit('recog-error', { code: err, ar: why });
        if (err === 'no-speech' || err === 'aborted') {
          finish({ text: '', error: err, arWhy: why, tSpeechEnd: tSpeakEnd, tFinal: now() });
          return;
        }
        rec.active = false;
        done = true;
        var e2 = new Error('speech: ' + err); e2.code = err; e2.ar = why;
        reject(e2);
      };

      r.onend = function () {
        if (!done) {
          finish({ text: '', error: 'ended-no-result', tSpeechEnd: tSpeakEnd || now(), tFinal: now() });
        }
      };

      try { r.start(); } catch (e) { rec.active = false; reject(e); }
    });
  }

  function stopListening() {
    if (rec.handle) { try { rec.handle.stop(); } catch (e) {} }
  }

  /* ══════════════════════════════════════════════════════════════
     9) الكلام — speechSynthesis بسلم الترددات
     ══════════════════════════════════════════════════════════════ */
  var speech = {
    supported: !!(global.speechSynthesis && global.SpeechSynthesisUtterance),
    voices: [],
    arVoice: null,
    ready: false
  };

  function refreshVoices() {
    if (!speech.supported) return [];
    speech.voices = global.speechSynthesis.getVoices() || [];
    var ar = speech.voices.filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf('ar') === 0; });
    // تفضيل ar-EG، وبعدين أي عربي، وبعدين أي صوت
    speech.arVoice = ar.filter(function (v) { return /^ar[-_]eg/i.test(v.lang); })[0]
      || ar[0] || null;
    speech.ready = true;
    emit('voices', {
      total: speech.voices.length,
      arabic: ar.map(function (v) { return v.name + ' (' + v.lang + ')'; }),
      chosen: speech.arVoice ? (speech.arVoice.name + ' (' + speech.arVoice.lang + ')') : null
    });
    return speech.voices;
  }

  function pitchFor(roleId) {
    var r = ROLE_BY_ID[roleId];
    if (!r) return 1;
    return Math.max(0.1, Math.min(2, r.f0 / REF_HZ));
  }

  var speakQueue = Promise.resolve();

  // طابور: نطق واحد في المرة، ومن غير cancel() قبل كل نطق (ده اللي كان بيقطع ٧ من ٩)
  function speak(roleId, text, opts) {
    var run = function () {
      return speakOnce(roleId, text, opts).then(function (res) {
        if (res && res.error === 'interrupted') {
          return new Promise(function (r) { setTimeout(r, 150); })
            .then(function () { return speakOnce(roleId, text, opts); });
        }
        return res;
      });
    };
    speakQueue = speakQueue.then(run, run);
    return speakQueue;
  }

  function speakOnce(roleId, text, opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      if (!speech.supported) { reject(new Error('speechSynthesis مش موجود')); return; }
      if (!speech.ready) refreshVoices();

      var role = ROLE_BY_ID[roleId] || ROLES[0];
      var u = new global.SpeechSynthesisUtterance(text);
      u.lang = opts.lang || 'ar-EG';
      if (speech.arVoice) u.voice = speech.arVoice;
      u.pitch = pitchFor(roleId);
      u.rate = opts.rate || 1;
      u.volume = 1;

      var t0 = now();
      var started = false;
      var tStartAbs = null;

      u.onstart = function () {
        started = true;
        tStartAbs = now();
        metrics.speakStartMs.push(tStartAbs - t0);
        emit('speak', { state: 'start', role: roleId, startMs: r1(tStartAbs - t0), pitch: r2(u.pitch), voice: u.voice ? u.voice.name : null });
      };
      u.onend = function () {
        var total = now() - t0;
        metrics.speakTotalMs.push(total);
        emit('speak', { state: 'end', role: roleId, totalMs: r1(total) });
        resolve({ startMs: metrics.speakStartMs[metrics.speakStartMs.length - 1] || null, totalMs: total, pitch: u.pitch, started: started, tCall: t0, tStartAbs: tStartAbs });
      };
      u.onerror = function (ev) {
        emit('speak', { state: 'error', role: roleId, error: ev.error || 'error' });
        resolve({ error: ev.error || 'error', started: started, tCall: t0, tStartAbs: null });
      };

      try {
        if (global.speechSynthesis.paused) global.speechSynthesis.resume();
        global.speechSynthesis.speak(u);          // من غير cancel: الطابور هو اللي بينظّم
      } catch (e) { reject(e); }
    });
  }

  function stopSpeaking() {
    if (speech.supported) { try { global.speechSynthesis.cancel(); } catch (e) {} }
  }

  /* ══════════════════════════════════════════════════════════════
     10) نغمة الهوية — تردد كل دور مقاس فعليًا من الصفحة
     (مش بديل عن الكلام: ده توقيع سمعي لما الجهاز ماعندوش صوت عربي)
     ══════════════════════════════════════════════════════════════ */
  function renderVoicePrint(roleId, durSec, sr) {
    var role = ROLE_BY_ID[roleId];
    if (!role) return Promise.reject(new Error('دور مش معروف: ' + roleId));
    durSec = durSec || 0.5;
    sr = sr || 22050;
    var OAC = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (!OAC) return Promise.reject(new Error('OfflineAudioContext مش موجود'));

    var ctx = new OAC(1, Math.floor(sr * durSec), sr);
    var osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(role.f0, 0);

    // فورمانتين بسيطين يخلوا النغمة قريبة من صوت مش نغمة خالصة
    var f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 700; f1.Q.value = 4;
    var f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1200; f2.Q.value = 6;
    var mix = ctx.createGain(); mix.gain.value = 0.5;
    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, 0);
    env.gain.exponentialRampToValueAtTime(0.6, 0.03);
    env.gain.setValueAtTime(0.6, durSec * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, durSec);

    osc.connect(f1); osc.connect(f2);
    f1.connect(mix); f2.connect(mix);
    mix.connect(env); env.connect(ctx.destination);
    osc.start(0); osc.stop(durSec);

    return ctx.startRendering().then(function (buf) {
      return { buffer: buf, sampleRate: sr, expectedHz: role.f0 };
    });
  }

  function measureVoicePrint(roleId, opts) {
    opts = opts || {};
    return renderVoicePrint(roleId, opts.durSec || 0.5, opts.sampleRate || 22050).then(function (out) {
      var data = out.buffer.getChannelData(0);
      // نتجاهل أول 60 مللي (الـattack) ونقيس من الوسط
      var sr = out.sampleRate;
      var from = Math.floor(sr * 0.08), len = Math.floor(sr * 0.3);
      var slice = data.subarray(from, from + len);
      var hz = acfF0(slice, sr, 70, 600);
      return {
        role: roleId,
        expectedHz: out.expectedHz,
        measuredHz: hz ? Math.round(hz * 100) / 100 : null,
        errorHz: hz ? Math.round((hz - out.expectedHz) * 100) / 100 : null,
        pitchParam: r2(pitchFor(roleId))
      };
    });
  }

  // نغمة الهوية — تتبعت لو الجهاز ماعندهوش صوت عربي أو منع الصوت.
  // دي مش كلام: دي توقيع سمعي عشان الشخصية تفضل متعرفة بالودن.
  var tagCtx = null;
  function playTag(roleId) {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return Promise.reject(new Error('WebAudio مش موجود'));
    if (!tagCtx || tagCtx.state === 'closed') tagCtx = new AC();
    if (tagCtx.state === 'suspended') { try { tagCtx.resume(); } catch (e) {} }
    return renderVoicePrint(roleId, 0.45, 22050).then(function (out) {
      var src = tagCtx.createBufferSource();
      var buf = tagCtx.createBuffer(1, out.buffer.length, out.buffer.sampleRate);
      buf.copyToChannel(out.buffer.getChannelData(0), 0);
      src.buffer = buf;
      src.connect(tagCtx.destination);
      src.start(0);
      emit('tag', { role: roleId, hz: (ROLE_BY_ID[roleId] || {}).f0 });
      return { played: true, hz: (ROLE_BY_ID[roleId] || {}).f0 };
    });
  }

  // القياس الصوتي الحقيقي: بنسمع الصوت اللي طالع من السماعة بالمايك
  // وبنقيس f0 من الإشارة نفسها. ده الرقم اللي بيثبت إن التسعة أصوات مختلفة
  // على الجهاز الحقيقي، مش بس معاملات في الكود.
  function measureSpokenF0(roleId, opts) {
    opts = opts || {};
    var wasRunning = presence.running;
    return presence.start({ intervalMs: opts.intervalMs || 30 }).then(function () {
      return new Promise(function (resolve) {
        var samples = [];
        var off = on('presence', function (p) {
          if (p.state === 'voice' && p.f0) samples.push(p.f0);
        });
        var text = opts.text || 'اختبار الصوت';
        var t0 = now();
        speak(roleId, text).then(function (res) {
          setTimeout(function () {
            off();
            if (!wasRunning) presence.stop();
            var med = samples.length ? samples.slice().sort(function (a, b) { return a - b; })[Math.floor(samples.length / 2)] : null;
            resolve({
              role: roleId,
              expectedHz: (ROLE_BY_ID[roleId] || {}).f0,
              measuredHz: med == null ? null : Math.round(med * 10) / 10,
              samples: samples.length,
              speakStarted: !!res.started,
              speakError: res.error || null,
              elapsedMs: Math.round(now() - t0)
            });
          }, opts.tailMs || 250);
        });
      });
    });
  }

  /* ══════════════════════════════════════════════════════════════
     10bis) ملفات صوت عربي حقيقية — مش TTS الجهاز
     الملفات: audio/<role>.mp3 | .wav | .m4a | .ogg
     الصفحة بتدوّر عليها لوحدها. مش موجودة = رجوع لـTTS.
     ══════════════════════════════════════════════════════════════ */
  var audioFiles = { base: 'audio/', available: {}, texts: {}, ready: false, probing: null };

  function probeAudio() {
    if (audioFiles.probing) return audioFiles.probing;
    var exts = ['.mp3', '.wav', '.m4a', '.ogg'];
    audioFiles.probing = Promise.all(ROLES.map(function (r) {
      var i = 0;
      function tryNext() {
        if (i >= exts.length) { audioFiles.available[r.id] = null; return null; }
        var url = audioFiles.base + r.id + exts[i++];
        return fetch(url, { method: 'HEAD' }).then(function (res) {
          if (res.ok) { audioFiles.available[r.id] = url; return url; }
          return tryNext();
        }).catch(tryNext);
      }
      return tryNext();
    })).then(function () {
      return fetch(audioFiles.base + 'text.json', { cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    }).then(function (txt) {
      audioFiles.texts = (txt && txt.roles) || {};
      audioFiles.ready = true;
      var n = 0;
      Object.keys(audioFiles.available).forEach(function (k) { if (audioFiles.available[k]) n++; });
      emit('audio', { available: n, total: ROLES.length, files: audioFiles.available });
      return n;
    });
    return audioFiles.probing;
  }

  function fileFor(roleId) { return audioFiles.available[roleId] || null; }

  // اللي بيتقال = اللي مكتوب. لو الملف موجود، الجملة هي جملة الملف.
  function spokenText(roleId, fallback) {
    return audioFiles.texts[roleId] || fallback;
  }

  function playFile(roleId) {
    var url = fileFor(roleId);
    if (!url) return Promise.reject(new Error('مفيش ملف صوت للدور ده'));
    return new Promise(function (resolve, reject) {
      var a = new global.Audio(url);
      a.preload = 'auto';
      // الفم يمشي مع الصوت — lipsync.js لو محمّل
      if (global.HallLipsync && global.HallLipsync.drive) {
        try { global.HallLipsync.drive(a, roleId); } catch (e) {}
      }
      var t0 = now(), startMs = null;
      a.onplaying = function () { if (startMs == null) startMs = now() - t0; emit('file', { role: roleId, state: 'start', startMs: r1(startMs) }); };
      a.onended = function () {
        if (global.HallLipsync && global.HallLipsync.stop) { try { global.HallLipsync.stop(); } catch (e) {} }
        resolve({ started: true, mode: 'file', startMs: r1(startMs == null ? now() - t0 : startMs), totalMs: r1(now() - t0), src: url });
      };
      a.onerror = function () { reject(new Error('audio-error: ' + url)); };
      var pr = a.play();
      if (pr && pr.catch) pr.catch(function (e) { reject(new Error('audio-play: ' + (e && e.name || e))); });
    });
  }

  // قياس f0 من الملف نفسه — من غير مايك
  function measureFileF0(roleId, opts) {
    opts = opts || {};
    var url = fileFor(roleId);
    if (!url) return Promise.reject(new Error('مفيش ملف لـ' + roleId));
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return Promise.reject(new Error('WebAudio مش موجود'));
    return fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      var ctx = new AC();
      return new Promise(function (res, rej) {
        ctx.decodeAudioData(buf, res, function () { rej(new Error('decode فشل')); });
      }).then(function (ab) {
        var data = ab.getChannelData(0), sr = ab.sampleRate;
        var win = Math.floor(sr * 0.06), hop = Math.floor(win / 2), out = [];
        for (var i = 0; i + win < data.length; i += hop) {
          var seg = data.subarray(i, i + win), e = 0;
          for (var k = 0; k < seg.length; k++) e += seg[k] * seg[k];
          if (Math.sqrt(e / seg.length) < 0.02) continue;
          var f = yinF0(seg, sr, 70, 520);
          if (f) out.push(f);
        }
        try { ctx.close(); } catch (e) {}
        out.sort(function (x, y) { return x - y; });
        var med = out.length ? out[Math.floor(out.length / 2)] : null;
        return {
          role: roleId, src: url,
          measuredHz: med == null ? null : Math.round(med * 10) / 10,
          windows: out.length,
          p25: out.length ? Math.round(out[Math.floor(out.length * 0.25)] * 10) / 10 : null,
          p75: out.length ? Math.round(out[Math.floor(out.length * 0.75)] * 10) / 10 : null
        };
      });
    });
  }

  /* ══════════════════════════════════════════════════════════════
     11) العقل المحلي — قواعد لكل دور
     ══════════════════════════════════════════════════════════════ */
  var INTENTS = [
    { id: 'stop', re: /(اسكت|اسكتوا|بس كفايه|كفايه|خلص|قف|وقف|هدوء|silence|stop)/ },
    { id: 'greet', re: /(السلام|سلام|اهلا|هلا|ازيك|ازيكم|صباح|مساء|hello|hi\b|هاي)/ },
    { id: 'thanks', re: /(شكرا|متشكر|تسلم|برافو|عاش|جميل|تحفه|thanks|thank)/ },
    { id: 'insult', re: /(غبي|فاشل|مش فاهم حاجه|كلام فاضي|ملوش لازمه|وحش|زفت|سيء|bad|stupid)/ },
    { id: 'who', re: /(مين انت|مين انتم|انت مين|انتم مين|انتوا مين|اسمك ايه|تعريف نفسك)/ },
    { id: 'status', re: /(اخبار|الوضع|الحاله|عامل ايه|فيه ايه|ايه الجديد|status|تمام)/ },
    { id: 'help', re: /(ساعدني|مساعده|محتاج|عايز|ممكن|help|ازاي|اعمل ايه)/ },
    { id: 'name', re: /(انا محمد|اسمي محمد|انا اسمي)/ }
  ];

  var rot = {};

  function pick(role, intent, seed) {
    var bank = role.bank[intent] || role.bank.unknown;
    var key = role.id + ':' + intent;
    var i = rot[key] = ((rot[key] || 0) + 1) % bank.length;
    return bank[(i + (seed || 0)) % bank.length];
  }

  function detect(text) {
    var t = normAr(text);
    for (var i = 0; i < INTENTS.length; i++) {
      if (INTENTS[i].re.test(t)) return INTENTS[i].id;
    }
    return 'unknown';
  }

  function localAnswer(text, roleId) {
    var role = ROLE_BY_ID[roleId] || ROLES[0];
    // لو فيه ملف صوت للدور، اللي بيتقال هو جملة الملف — عشان المكتوب = المسموع
    if (fileFor(role.id) && audioFiles.texts[role.id]) {
      return { text: audioFiles.texts[role.id], intent: detect(text), role: role.id, fromFile: true };
    }
    if (!text || !text.trim()) {
      return { text: role.bank.unknown[0], intent: 'empty', role: role.id };
    }
    var intent = detect(text);
    if (intent === 'name') {
      return { text: 'أهلًا يا محمد. ' + pick(role, 'greet'), intent: 'name', role: role.id };
    }
    return { text: pick(role, intent), intent: intent, role: role.id };
  }

  /* ══════════════════════════════════════════════════════════════
     12) SEAM — نقطة تبديل العقل الوحيدة
     ══════════════════════════════════════════════════════════════
     التنفيذ المحلي هو الافتراضي. أي عقل تاني (جسر على لابتوب محمد،
     أو API، أو موديل) بيتبدّل من هنا وبس:

       HallVoice.brain.answer = async function (text, roleId) {
         var r = await fetch('/api/brain', {
           method: 'POST',
           headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify({ text: text, role: roleId })
         });
         var j = await r.json();
         return j.text;                      // لازم ترجع نص أو {text, intent}
       };

     الصفحة مش بتعرف حاجة عن التنفيذ. لو رجع نص، الصفحة بتتكلمه زي ما هو.
     لو رجع {text, intent}, الصفحة بتستخدم intent في حركة الجسم.
     ══════════════════════════════════════════════════════════════ */
  var brain = {
    answer: function (text, roleId) {
      return Promise.resolve(localAnswer(text, roleId));
    }
  };

  /* ══════════════════════════════════════════════════════════════
     13) الدورة الكاملة: نهاية كلام → جسم → صوت
     ══════════════════════════════════════════════════════════════ */
  var session = {
    role: 'orchestrator',
    last: null
  };

  function react(transcript) {
    var role = session.role;
    var tSpeechEnd = transcript.tSpeechEnd || now();

    // ① الجسم يرد فورًا — مفيش انتظار للعقل
    var quick = localAnswer(transcript.text, role);
    var tBody = now();
    var bodyMs = tBody - tSpeechEnd;
    metrics.bodyMs.push(bodyMs);

    var cue = (ROLE_BY_ID[role] || ROLES[0]).cue;
    emit('body', {
      role: role,
      intent: quick.intent,
      gesture: cue.speak,
      text: quick.text,
      bodyMs: r1(bodyMs),
      tBody: tBody
    });

    // ② العقل (محلي أو جسر) وبعده الصوت
    return Promise.resolve(brain.answer(transcript.text, role))
      .catch(function (err) {
        emit('error', { where: 'brain', message: String(err && err.message || err) });
        return { text: (ROLE_BY_ID[role] || ROLES[0]).bank.unknown[0], intent: 'brain-error' };
      })
      .then(function (reply) {
        var out = (typeof reply === 'string') ? { text: reply, intent: 'text' } : (reply || {});
        var text = out.text || '';
        var tSpeakCall = now();
        metrics.brainMs.push(tSpeakCall - tSpeechEnd);
        // ملف عربي حقيقي لو موجود، وإلا TTS الجهاز
        var play = fileFor(role)
          ? playFile(role).then(function (res) { return res; }).catch(function () { return speak(role, text); })
          : speak(role, text);
        return play.then(function (res) {
          // تلات أرقام منفصلة: كودنا، محرّك الجهاز، والمجموع
          var voiceCallMs = (res.tCall != null) ? (res.tCall - tSpeechEnd) : null;
          var voiceMs = (res.tStartAbs != null) ? (res.tStartAbs - tSpeechEnd) : null;
          if (voiceCallMs != null) metrics.voiceCallMs.push(voiceCallMs);
          if (voiceMs != null) metrics.voiceMs.push(voiceMs);
          var rec2 = {
            mode: res.mode || 'tts',
            heard: transcript.text,
            intent: out.intent,
            reply: text,
            sttMs: r1(transcript.sttMs),
            bodyMs: r1(bodyMs),
            voiceCallMs: r1(voiceCallMs),
            voiceMs: r1(voiceMs),
            speakStartMs: r1(res.startMs),
            speakError: res.error || null
          };
          session.last = rec2;
          emit('reply', rec2);
          return rec2;
        });
      });
  }

  function listenAndReact(opts) {
    opts = opts || {};
    if (opts.role) session.role = opts.role;
    var t0 = now();
    return listen({ lang: opts.lang }).then(function (tr) {
      if (!tr.text) {
        emit('reply', { heard: '', error: tr.error || 'empty', sttMs: r1(tr.tFinal - tr.tSpeechEnd) });
        return { heard: '', error: tr.error || 'empty' };
      }
      return react(tr);
    });
  }

  /* ══════════════════════════════════════════════════════════════
     14) اختبارات القبول — بتشتغل في الصفحة وبترجع أرقام
     ══════════════════════════════════════════════════════════════ */
  var SENTENCES = [
    'يا أمن إيه أخبار القاعة',
    'مين إنت',
    'طمني على الوضع',
    'شكرا يا جماعة',
    'إنت فاهم اللي بقوله',
    'قول لي حاجة عن نفسك',
    'أنا محمد',
    'إيه رأيك في الشغل',
    'مش سامعك قول تاني',
    'يلا بينا نبدأ'
  ];

  var selfTest = {
    sentences: SENTENCES,

    /* أ) تكلفة تحليل الصوت المحلي */
    analysisLatency: function (frames) {
      frames = frames || 120;
      var costs = [], i;
      var sr = 48000;
      var buf = new Float32Array(2048);
      // إشارة اختبار: صوت مركّب 180 هرتز + ضوضاء
      for (i = 0; i < buf.length; i++) {
        buf[i] = 0.3 * Math.sin(2 * Math.PI * 180 * i / sr) + 0.02 * (Math.random() - 0.5);
      }
      for (i = 0; i < frames; i++) {
        var t0 = now();
        var s = 0, k;
        for (k = 0; k < buf.length; k++) s += buf[k] * buf[k];
        var rms = Math.sqrt(s / buf.length);
        var f0 = rms > 0.01 ? yinF0(buf, sr, 70, 520) : null;
        costs.push(now() - t0);
        void f0;
      }
      return {
        frames: frames,
        meanMs: r2(avg(costs)),
        p95Ms: r2(pct(costs, 0.95)),
        maxMs: r2(Math.max.apply(null, costs)),
        intervalMs: metrics.analysisIntervalMs,
        endToEndWorstMs: r2(Math.max.apply(null, costs) + metrics.analysisIntervalMs),
        pass: (Math.max.apply(null, costs) + metrics.analysisIntervalMs) <= 100
      };
    },

    /* ب) سلم الأصوات — كل تردد مقاس من الصفحة */
    voiceLadder: function () {
      var jobs = ROLES.map(function (r) { return measureVoicePrint(r.id); });
      return Promise.all(jobs).then(function (rows) {
        rows.sort(function (a, b) { return a.measuredHz - b.measuredHz; });
        var gaps = [];
        for (var i = 1; i < rows.length; i++) {
          gaps.push({
            pair: rows[i - 1].role + '→' + rows[i].role,
            semitones: r2(semitones(rows[i - 1].measuredHz, rows[i].measuredHz))
          });
        }
        gaps.sort(function (a, b) { return a.semitones - b.semitones; });
        return {
          rows: rows,
          minGap: gaps[0] || null,
          gaps: gaps,
          pass: !!(gaps[0] && gaps[0].semitones >= SEMITONE_MIN)
        };
      });
    },

    /* ج) زمن الصوت: speak() → onstart */
    voiceLatency: function (roleIds) {
      var ids = roleIds || ROLES.map(function (r) { return r.id; });
      var out = [];
      var chain = Promise.resolve();
      ids.forEach(function (id) {
        chain = chain.then(function () {
          return speak(id, 'اختبار').then(function (res) {
            out.push({ role: id, startMs: r1(res.startMs), totalMs: r1(res.totalMs), started: !!res.started, error: res.error || null });
          });
        });
      });
      return chain.then(function () {
        var starts = out.map(function (x) { return x.startMs; }).filter(function (x) { return x != null; });
        return { rows: out, meanStartMs: r1(avg(starts)), maxStartMs: r1(starts.length ? Math.max.apply(null, starts) : null) };
      });
    },

    /* ج٢) أصوات الكلام الحقيقية — بالمايك */
    spokenF0: function (roleIds) {
      var ids = roleIds || ROLES.map(function (r) { return r.id; });
      var out = [];
      var chain = Promise.resolve();
      ids.forEach(function (id) {
        chain = chain.then(function () { return measureSpokenF0(id).then(function (r) { out.push(r); }); });
      });
      return chain.then(function () {
        var got = out.filter(function (r) { return r.measuredHz; }).sort(function (a, b) { return a.measuredHz - b.measuredHz; });
        var minGap = null;
        for (var i = 1; i < got.length; i++) {
          var st = semitones(got[i - 1].measuredHz, got[i].measuredHz);
          if (!minGap || st < minGap.semitones) minGap = { pair: got[i - 1].role + '→' + got[i].role, semitones: r2(st) };
        }
        return { rows: out, measured: got.length, minGap: minGap, pass: !!(minGap && minGap.semitones >= SEMITONE_MIN) };
      });
    },

    /* ج٣) أصوات الملفات — من غير مايك */
    fileF0: function () {
      var withFiles = ROLES.filter(function (r) { return !!fileFor(r.id); });
      if (!withFiles.length) {
        return Promise.resolve({ rows: [], measured: 0, minGap: null, pass: false, note: 'مفيش ملفات صوت في audio/' });
      }
      return Promise.all(withFiles.map(function (r) { return measureFileF0(r.id).catch(function (e) { return { role: r.id, measuredHz: null, error: e.message }; }); }))
        .then(function (rows) {
          var got = rows.filter(function (x) { return x.measuredHz; }).sort(function (a, b) { return a.measuredHz - b.measuredHz; });
          var minGap = null;
          for (var i = 1; i < got.length; i++) {
            var st = semitones(got[i - 1].measuredHz, got[i].measuredHz);
            if (!minGap || st < minGap.semitones) minGap = { pair: got[i - 1].role + '→' + got[i].role, semitones: r2(st) };
          }
          return { rows: rows, measured: got.length, total: ROLES.length, minGap: minGap,
                   pass: !!(minGap && minGap.semitones >= SEMITONE_MIN) };
        });
    },

    /* د) دقة التعرّف — جملة واحدة في المرة */
    recognizeOne: function (expected) {
      return listen({ lang: 'ar-EG' }).then(function (tr) {
        var sim = tr.text ? levSim(expected, tr.text) : 0;
        var row = {
          expected: expected,
          heard: tr.text || '',
          sim: r2(sim),
          pass: sim >= 0.6,
          sttMs: r1(tr.sttMs),
          error: tr.error || null
        };
        metrics.recognizeRuns.push(row);
        return row;
      });
    },

    summarize: function () {
      var runs = metrics.recognizeRuns;
      var pass = runs.filter(function (r) { return r.pass; }).length;
      return {
        sentences: runs.length,
        passed: pass,
        accuracy: runs.length ? r2(pass / runs.length) : null,
        meanSttMs: r1(avg(metrics.sttMs)),
        p95SttMs: r1(pct(metrics.sttMs, 0.95)),
        meanBodyMs: r1(avg(metrics.bodyMs)),
        p95BodyMs: r1(pct(metrics.bodyMs, 0.95)),
        meanVoiceCallMs: r1(avg(metrics.voiceCallMs)),
        p95VoiceCallMs: r1(pct(metrics.voiceCallMs, 0.95)),
        meanVoiceMs: r1(avg(metrics.voiceMs)),
        p95VoiceMs: r1(pct(metrics.voiceMs, 0.95)),
        runs: runs
      };
    }
  };

  /* ══════════════════════════════════════════════════════════════
     15) الواجهة
     ══════════════════════════════════════════════════════════════ */
  var api = {
    version: VERSION,
    roles: ROLES,
    ladder: LADDER,
    refHz: REF_HZ,
    semitoneMin: SEMITONE_MIN,
    sentences: SENTENCES,
    metrics: metrics,
    presence: presence,
    speech: speech,
    recognition: rec,
    session: session,
    brain: brain,
    selfTest: selfTest,
    on: on, off: off,
    onBodyCue: null,              // hall.js بيحطها: function(payload){}
    pitchFor: pitchFor,
    refreshVoices: refreshVoices,
    measureVoicePrint: measureVoicePrint,
    measureSpokenF0: measureSpokenF0,
    measureFileF0: measureFileF0,
    probeAudio: probeAudio,
    playFile: playFile,
    audioFiles: audioFiles,
    renderVoicePrint: renderVoicePrint,
    acfF0: acfF0,
    yinF0: yinF0,
    levSim: levSim,
    normAr: normAr,
    semitones: semitones,
    localAnswer: localAnswer,
    detectIntent: detect,
    listen: listen,
    stopListening: stopListening,
    listenAndReact: listenAndReact,
    react: react,
    speak: speak,
    playTag: playTag,
    stopSpeaking: stopSpeaking,
    setRole: function (id) { if (ROLE_BY_ID[id]) session.role = id; return session.role; },
    roleById: function (id) { return ROLE_BY_ID[id] || null; },
    env: function () {
      var ar = speech.voices.filter(function (v) { return v.lang && /^ar/i.test(v.lang); });
      return {
        version: VERSION,
        secure: !!global.isSecureContext,
        hasGetUserMedia: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
        hasSpeechRecognition: !!RecCtor,
        hasSpeechSynthesis: !!speech.supported,
        voicesTotal: speech.voices.length,
        arabicVoices: ar.map(function (v) { return v.name + ' (' + v.lang + ')'; }),
        chosenVoice: speech.arVoice ? (speech.arVoice.name + ' (' + speech.arVoice.lang + ')') : null,
        ua: navigator.userAgent,
        dpr: global.devicePixelRatio || 1,
        viewport: global.innerWidth + '×' + global.innerHeight,
        touch: ('ontouchstart' in global) || navigator.maxTouchPoints > 0
      };
    }
  };

  if (speech.supported) {
    refreshVoices();
    try { global.speechSynthesis.onvoiceschanged = refreshVoices; } catch (e) {}
  }

  global.HallVoice = api;
  return api;
})(window);
