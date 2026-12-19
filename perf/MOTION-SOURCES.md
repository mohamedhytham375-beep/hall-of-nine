# motion-kit — المصادر والأرقام

كل صف هنا اتفتح واتقرا. الرقم اللي في العمود التاني هو الرقم اللي في الجملة المنقولة، مش تقدير.

| # | المرجع | الرقم | الجملة الدالة (منقولة) |
|---|--------|-------|------------------------|
| S1 | Stivers et al. 2009, PNAS — Universals and cultural variation in turn-taking in conversation · https://www.pnas.org/doi/10.1073/pnas.0903616106 | فجوة الدور: ذروة 0–200 مللي، وسيط عبر اللغات 100 مللي | "a unimodal distribution with a mode offset for each language between 0 and 200 ms, and an overall mode of 0 ms" · "overall cross-linguistic median 100 ms" · "a silence of 200 ms, judged as a delay in most languages, was still considered on time" |
| S2 | Scholarpedia — Human saccadic eye movements · http://www.scholarpedia.org/article/Human_saccadic_eye_movements | كمون 200 مللي · مدة 20–100+ مللي · سرعة 10–300+ درجة/ث · خطأ 5–10% | "a typical latency is around 200ms (Carpenter, 1988)" · "from about 20ms for the smallest movements to over 100ms for the largest possible ones" · "from around 10 deg/sec ... to over 300 deg/sec" · "saccadic accuracy is only moderate – 5%-10% of the saccade amplitude" |
| S3 | Bentivoglio et al. 1997, Mov Disord · https://pubmed.ncbi.nlm.nih.gov/9399231/ | رمش 17/دقيقة سكون، 26/دقيقة كلام، 4.5 قراءة | "Mean BR at rest was 17 blinks/min, during conversation it increased to 26, and it was as low as 4.5 while reading" |
| S4 | Paul Ekman Group — micro-expressions · https://www.paulekman.com/blog/suppressed-emotions-and-deception-the-discovery-of-micro-expressions/ | تعبير دقيق 1/25–1/2 ثانية | "very fast facial movements lasting 1/25 to 1/2 of a second micro expressions" |
| S5 | NAOqi ALMotion idle · https://fileadmin.cs.lth.se/robot/nao/doc/naoqi/motion/idle.html | تنفّس افتراضي 12/دقيقة، المدى 5–30 | "The default breathing configuration is: [['Bpm', 12], ['Amplitude', 0.5]]" · "between 5 and 30" |
| S6 | StatPearls — Physiology, Respiratory Rate · https://www.ncbi.nlm.nih.gov/books/NBK537306/ | 12–20 نفس/دقيقة للبالغ الساكن | "12 to 20 respirations per minute for a resting adult" |
| S7 | WebRTC VAD — vad_core.c · https://webrtc.googlesource.com/src/+/refs/heads/main/common_audio/vad/vad_core.c | إطار VAD 10/20/30 مللي | "Thresholds for different frame lengths (10 ms, 20 ms and 30 ms)" · frame_length 80/160/240 |
| S8 | Hessels 2020, gaze review · https://pmc.ncbi.nlm.nih.gov/articles/PMC7547045/ | 3–4 ساكاد/ثانية · تعبير يُقرأ في 50 مللي | "saccades are made continuously, usually at a rate of 3–4 per second" · "recognition of emotional expression is often already possible within 50 ms" |
| S9 | Martinez-Conde 2018, Front Neurol · https://www.frontiersin.org/journals/neurology/articles/10.3389/fneur.2018.00144/full | ميكروساكاد 1–2 هرتز · دريفت < 2°/ث | "Microsaccades ... occur at a typical rate of 1–2 Hz" · "Drift is a slow (typically less than 2°/s)" |
| S10 | LiveKit — turn-taking tuning · https://docs.livekit.io/agents/logic/turns/tuning/ | endpointing min_delay 0.5 ث، max 3.0 ث | `endpointing={ "mode": "fixed", "min_delay": 0.5, "max_delay": 3.0 }` |
| S11 | Repp, Muhtz & Heim 2023, Interspeech · https://www.isca-archive.org/interspeech_2023/repp23_interspeech.pdf | إيماءة الإيقاع على المقطع المشدّد | "beat gestures almost always align with prosodically prominent syllables, i.e., syllables carrying a pitch accent" |
| S12 | Troje 2008 — Biological motion · https://www.biomotionlab.ca/Text/biomotionTroje08.pdf | أقل من 10 نقاط و150 مللي تكفي لقراءة إنسان | "Less than 10 dots and 150 ms of display time were sufficient for a human observer to perceptually organize the dots into a fully coherent, articulated shape of a human figure" |
| S13 | FACS — Paul Ekman Group · https://www.paulekman.com/facial-action-coding-system/ | الوجه = وحدات عضلية منفصلة (AUs)، 1978 | "It breaks down facial expressions into individual components of muscle movement, called Action Units (AUs)" |
| S14 | Sozzi et al. 2022 — postural sway · https://pmc.ncbi.nlm.nih.gov/articles/PMC9339954/ | مقاييس تمايل (مساحة، طول مسار، تردد وسيط) — **بدون رقم سعة بالمليمتر في النص المسحوب** | "Geometric measures (Sway Area, Path Length), standard deviation (SD) of the excursions, and spectral measure ... Median Frequency" |
| M1 | القاعة نفسها، مقاسة | 22.4 بكسل/متر · الشخصية 44.7–66.9 بكسل | مقياس إسقاطي على 390×844: كاميرا z=39.72 على الصفحة الحية، 40.48 في صفحة القياس |

## الأرقام اللي مقاسة على القاعة (390×844)

| التقنية | الرقم المطلوب من البحث | الحركة بالمتر | الإزاحة المقاسة | الحكم |
|---|---|---|---|---|
| تنفّس (مقياس صدر 1.8% + 6مم) | 12/دقيقة (S5,S6) | 0.036 م | 1.13 بكسل | مش بيبان |
| نقل وزن 2 سم | تمايل ساكن (S14) | 0.02 م | 0.18 بكسل | مش بيبان |
| طفو 14 سم | 12/دقيقة (S5,S6) | 0.28 م | 6.37 بكسل | بيبان |
| ميل جسم 4° | تمايل (S14) | 0.14 م | 3.37 بكسل | بيبان |
| ميل للأمام 9° | — | 0.31 م (في العمق) | 0.65 بكسل | مش بيبان |
| لفّ الرأس 20° | 200 مللي كمون (S2) | 0.036 م (حافة) | 0.13 بكسل | مش بيبان |
| رمشة 120 مللي | 17–26/دقيقة (S3) | العين كلها 2 بكسل | 0 بكسل | مش بيبان |
| ميكروساكاد | 1–2 هرتز (S9) | < 1° | 0 بكسل | مش بيبان |
| تعبير دقيق 120 مللي | 1/25–1/2 ث (S4) | الفم 5×2 بكسل | 0 بكسل | مش بيبان |
| إيماءة إيقاع 4° جانبية | على المقطع المشدّد (S11) | 0.14 م | 4.74 بكسل | بيبان |
| لمعان الهولوجرام | — | 0 م | 0 بكسل · 445 بلوك إضاءة | ضوء مش حركة |

## الاستنتاج الحاكم
على 390×844 القاعة بتحط التسعة على 22.4 بكسل/متر، والشخصية 45–67 بكسل.
**3 بكسل = 0.129 متر.** فأي حركة أقل من 13 سم مش موجودة على الشاشة.
والحركة في العمق (ناحية الكاميرا) مش بتبان أصلاً: ميل 9° للأمام بيقرّب الرأس 31 سم من كاميرا على بعد 40 متر، وده 0.8% تكبير = 0.65 بكسل.
فالقناة الوحيدة اللي بتقرا هي الحركة في مستوى الشاشة: فوق/تحت وجانبي، بمقدار ≥ 13 سم.
