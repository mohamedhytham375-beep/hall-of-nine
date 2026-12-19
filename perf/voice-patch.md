# voice-patch — ربط الصوت في قاعة التسعة

الحالة: `voice.js` + `voice-demo.html` منشورين على `main`.
**`hall.js` مش محتاج أي تعديل.** الهوك اللي محتاجينه (`window.__feed`) موجود بالفعل جواه.
كل الشغل هنا في `index.html`، وسطرين اختياريين في `hall.js` لو عايز API صريح.

أرقام السطور من كوميت `f4917953`. لو اتحركت، دوّر على النص اللي بين علامات التنصيص.

---

## ١) `index.html` — حمّل `voice.js` قبل سكربت الموديول

**السطر 28** هو `<script type="module">`. أضف فوقه سطر واحد:

```html
<script src="voice.js?v=1.2.1"></script>
<script src="lipsync.js?v=1.1.0"></script>
```

التاني (`lipsync.js`) هو اللي بيحرّك الفم مع الصوت. لو مش محمّل، الكلام شغال والفم ساكت —
مش بيبوظ حاجة، بس الفم ما بيتحركش.

`voice.js` سكربت عادي (IIFE) بيسيب `window.HallVoice`. الـ`?v=1.1.1` مش تزيين:
GitHub Pages بيcache الـjs عشر دقايق، ولو النسبة قديمة الصفحة بتشتغل بكود قديم من غير ما تبان.

---

## ٢) `index.html` — زرار المايك

بعد `<div id="hint"></div>` (**السطر 27**) أضف:

```html
<button id="mic" aria-label="اسمعني">🎙 اسمعني</button>
```

وفي الـ`<style>` (جوه `<head>`، بعد `#hint` — **السطر 22**):

```css
#mic{position:absolute;bottom:42px;left:50%;transform:translateX(-50%);z-index:9;
  font:600 15px system-ui,Tahoma,sans-serif;padding:12px 22px;border-radius:30px;
  border:1px solid rgba(110,150,220,.5);background:rgba(12,20,36,.85);color:#dfe9ff;cursor:pointer}
#mic.rec{border-color:#ff5c5c;background:rgba(70,16,16,.9)}
#mic:disabled{opacity:.45}
```

---

## ٣) `index.html` — الربط (٦ سطور + سطر في `onPick`)

### أ) في `onPick` (**السطر 39**)

```js
onPick(agentId){ recordTouch(agentId); window.__voiceTarget = (agentId||'').split('.')[1] || 'orchestrator';
                 if (window.__press) window.__press(agentId.split('.')[1] || agentId); }
```

⚠️ الكود الحالي بيستخدم `agentId.split('.').pop()`، وده بيرجّع `v1` مش اسم الدور
(`agent.researcher.v1` ← الصح `split('.')[1]` = `researcher`). يعني `window.__press('v1')`
هتقع لأن `bots['v1']` مش موجود. **ده مش جزء من شغلي — بس لازم يتصلّح وإلا اللمس على الشخصية هيقع.**

### ب) قبل `window.__ready = true;` (**آخر سطر في الموديول**)

```js
/* ---- الصوت: يسمعوا ويتكلموا ---- */
const HV = window.HallVoice;
HV.setRole(window.__voiceTarget || 'orchestrator');
HV.onBodyCue = (b) => window.__feed(b.role, 'greeted', 1);      // الجسم يرد فورًا (b.bodyMs)
document.getElementById('mic').addEventListener('click', async () => {
  const mic = document.getElementById('mic');
  HV.setRole(window.__voiceTarget || 'orchestrator');
  await HV.presence.start().catch(() => {});                     // أول لمسة = إذن المايك
  mic.classList.add('rec');
  const r = await HV.listenAndReact({ role: window.__voiceTarget || 'orchestrator' });
  mic.classList.remove('rec');
  if (r && r.heard) document.getElementById('hint').textContent = r.heard;
});
```

`__feed` موجود في `hall.js` سطر **873** (`window.__feed = (key, type, weight) => {...}`)،
وبينادي `cue(key)` + `hallPads.interact` + `tone`. الأنواع المسموحة في `pad6.js` سطر 16:
`greeted · praised · approached · startled · ignored · left_alone · proposed · approved · disagreed · deferred`.
أي نوع تاني `Pad.apply` بيرمي `throw new Error(type)` — فمتخترعش نوع جديد.

### ج) اختياري — API صريح في `hall.js`

جوه الـ`return` بتاع `mountHall` (**سطر 1419**)، أضف:

```js
    feed: (key, type, weight) => window.__feed(key, type, weight),
```

وبعدها استخدم `window.__hall.feed(...)` بدل `window.__feed(...)`. مش لازم.

---

## ٤) شرط اللمسة الأولى — وليه

متصفح الموبايل بيرفض `speechSynthesis` قبل أي تفاعل من المستخدم:

```
SpeechSynthesisUtterance.onerror → { error: "not-allowed" }
```

مقاسة عندي فعليًا على كروم: قبل أي ضغطة التسعة بيرجّعوا `not-allowed`، وبعد ضغطة واحدة
على نفس الصفحة بدأوا كلهم (٩/٩، بداية الصوت ٠.٤ مللي متوسط).

عشان كده:
- زرار `#enter` (ادخل القاعة) أو زرار المايك **لازم يتلمسوا قبل أي كلام**.
- مفيش داعي تعمل «unlock» وهمي؛ أي لمسة حقيقية على الصفحة كفاية، واللمسة على المايك بتبدأ الحضور والسمع في نفس الوقت.
- `getUserMedia` كمان محتاج لمسة + إذن. لو المستخدم رفض، `HV.presence.start()` بيرفض الوعد — عشان كده `.catch(() => {})`.

---

## ٥) خطوة التحقق — إيه اللي يتقاس وإيه اللي يبان

على تليفون، أندرويد كروم، من اللينك المنشور:

1. دوس **ادخل القاعة**.
2. دوس **المايك**، اسمح بالمايك.
3. قول: «مين إنت».

**اللي يبان:**
- الشخصية المختارة تعمل حركة جسم في نفس اللحظة (قبل أي كلام).
- كلامك يظهر نصًا في `#hint`.
- تسمع ردها بصوتها (لو الجهاز عنده صوت عربي).

**اللي يتقاس** — من الكونسول (`chrome://inspect` أو أي console على الصفحة):

```js
HallVoice.metrics.bodyMs        // من نهاية كلامك لرد الجسم    — المطلوب ≤ 200
HallVoice.metrics.voiceCallMs   // من نهاية كلامك لاستدعاء الصوت
HallVoice.metrics.voiceMs       // من نهاية كلامك لأول صوت فعلي — المطلوب ≤ 600
HallVoice.metrics.sttMs         // زمن التعرّف نفسه
HallVoice.metrics.analysisCostMs// تكلفة تحليل الصوت المحلي    — المطلوب ≤ 100
```

**علامة الفشل:** لو `metrics.sttMs` عدّى ٦٠٠، يبقى الـ٦٠٠ مش قابلة للتحقيق على الجهاز ده،
والحل مش في الكود — الحل إن الجسم يفضل يرد في ٢٠٠ من الحضور المحلي (اللي بيشتغل من غير STT).

---

## ٦) حدود معروفة

- **`SpeechRecognition` على أندرويد كروم** بيبعت الصوت لسيرفرات جوجل: محتاج نت، ومش بيشتغل offline.
- **iOS Safari** مابيدعمش `webkitSpeechRecognition` خالص — المايك هيشتغل، والسمع لأ.
- **صوت عربي:** لو الجهاز ماعندهوش صوت `ar`, الشخصية بتنطق نغمة هويتها (ترددها) بدل السكوت. الصفحة بتقول ده في بانر.
- **أول صوت بعد فتح الصفحة** ممكن يتأخر شوية (تحميل محرك الصوت) — مش عيب في الكود.

---

## ٧) الفم مع الصوت — `uOpen` (من `lipsync.js`)

### أين بالحرف

`hall.js` **سطر 1293**، جوه لوب الرسم، تحت الشرط اللي في **سطر 1281**
(`if (window.__mouth && window.__pad && window.__pad.orchestrator) {`):

```js
U.uOpen.value = L * pulse;
```

### التعديل — سطرين بس

```js
const vOpen = window.__voiceOpen || 0;          // من lipsync.js: 0..1 كل فريم، متأخر ٢٠ مللي
U.uOpen.value = Math.max(L * pulse, vOpen);     // الصوت يقود، والضحك ما بيلغيش الصوت
```

وحدّث السطر اللي بعده (**1297**) عشان الحالة تتسجل صح:

```js
window.__mouthState = { L: +L.toFixed(3), uOpen: +U.uOpen.value.toFixed(3),
  vOpen: +vOpen.toFixed(3), freq: +freq.toFixed(2), asym: +U.uAsym.value.toFixed(3),
  axis: +U.uAxis.value.toFixed(2), ph: window.__laughPh };
```

### ليه `max()` مش جمع

`L * pulse` هي الضحكة. لو الصوت شغال والفم على 0.9 والضحكة بتحسب 0.4، الجمع = 1.3 (يتشبع) والضحكة تختفي جوه الصوت. بالـ`max` الصوت بيقود، والضحكة بترفع الفم بس لما تبقى أعلى من الصوت. الاتنين مش بيكتبوا على نفس القيمة ويلغوا بعض.

### إزاحة التأخير

`HallLipsync.DEFAULT_OFFSET_MS = 20` — الفم بيتأخر ٢٠ مللي عن الصوت، لأن الفم السابق للصوت بيبان أغرب من المتأخر.

المقاس على الصوت العربي: الموديل بيسبق الصوت **١٠ مللي** (تأخير مقاس `-10`، ارتباط 0.76)، فالإزاحة الصافية بعد الـ٢٠ = **+١٠ مللي** لصالح التأخير.

المدى المسموح ٠–٤٠ مللي، وبيتغيّر من مكان واحد:

```js
HallLipsync.drive(audioEl, roleId, { offsetMs: 30 });
```

### مين بيربط مين

`voice.js` → `playFile()` بينادي `HallLipsync.drive(audioEl, roleId)` لوحده، وبينادي `stop()` عند نهاية الملف. **`hall.js` مش محتاج يعرف حاجة عن الصوت** — بيقرأ `window.__voiceOpen` في اللوب وخلاص.

الملفات: `lipsync.js` (الواجهة) · `lipsync/lipsync-engine.js` (المحرّك، 8.5 كيلو، بدون three.js) · `lipsync/viseme-model.bin` (1016 كيلو، MIT، في الريبو).

---

## ٨) إيه اللي محتاج إذن المستخدم وإيه اللي شغال من غيره

| الحاجة | إذن؟ | ملاحظة |
|---|---|---|
| فتح الصفحة والشخصيات والكلام (ملفات `audio/`) | **لأ** | محتاج **لمسة واحدة** (زرار «ادخل القاعة») عشان المتصفح يسمح بالصوت |
| الفم بيتحرك مع الصوت | **لأ** | بيشتغل من الملف نفسه — مفيش مايك خالص |
| قياس f0 من الملفات | **لأ** | بيفك ترميز الملف ويقيس |
| الحضور المحلي (طاقة + تردد) | **أيوه — مايك** | `getUserMedia`، بيطلب الإذن أول مرة |
| السمع (`SpeechRecognition`) | **أيوه — مايك + نت** | كروم بيبعت الصوت لجوجل |

الصفحة بتقول ده كله في **«حالة الجهاز»** فوق: أربع سطور (مايك · سمع · كلام · ملفات) وكل واحد بحالته وسببه. اللي مش مقاس بيتكتب «مش مقاس» مش رقم.

**قاعدة التصميم:** كل حاجة ممكنة بتشتغل من غير مايك، والمايك بيضيف — مش بيشرط.
