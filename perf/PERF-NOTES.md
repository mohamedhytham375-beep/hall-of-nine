# Hall of Nine - adaptive quality prototype (19 Dec 2026)

This folder is the whole hall with an adaptive quality controller in `hall.js`.
It is meant to sit at `/perf/` so the live page is untouched.

## What the controller does

* Samples the real frame interval on every frame (unclamped, so a slow frame is not
  hidden by the page's own 50 ms clamp) into a 60-frame rolling window.
* Target 16.7 ms. Every 900 ms (dwell) it looks at the p75 of the window:
  - p75 > 22.5 ms (1.35 x target) and not at the floor -> step DOWN one level, immediately.
  - p75 < 13.4 ms (0.80 x target) and not at the ceiling -> step UP one level, but only
    after three good windows in a row (hysteresis: down is fast, up is slow).
* The window is cleared on every change, so the old cost never contaminates the new level.

## The levels

| level | pixel ratio | bloom resolution | what it costs visually |
| --- | --- | --- | --- |
| L0 full | min(dpr, 2) | full | the signed-off look |
| L1 dpr1 | min(dpr, 1) | full | nothing on a dpr-1 screen; on a phone 2-3x fewer pixels |
| L2 bloom/2 | min(dpr, 1) | half | glow slightly softer, not measurable at 720p |
| L3 lean | min(dpr, 1) x 0.75 | half | whole frame rendered at 75%, upscaled |

`antialias` is off in all levels: the composer presents the frame as a fullscreen quad,
so canvas MSAA only resolved every pixel twice.

## Measured (one session, Chrome 159, ANGLE D3D11, RTX 4060 Ti, 301 frames per level)

| level | frame p50 | frame p95 | draw calls | triangles | canvas |
| --- | --- | --- | --- | --- | --- |
| L0 full | 240.4 ms | 286.1 ms | 353 | 42,181 | 1280x720 |
| L1 dpr1 | 239.1 ms | 283.7 ms | 353 | 42,181 | 1280x720 |
| L2 bloom/2 | 163.1 ms | 193.1 ms | 353 | 42,181 | 1280x720 |
| L3 lean | 144.3 ms | 174.9 ms | 353 | 42,181 | 960x540 |

L2 is -32% p50 / -32% p95 against L0, L3 is -40% p50 / -39% p95, with the same
353 draw calls and 42,181 triangles at every level: the scene never changes, only the
pixels it is drawn into.

L0 and L1 are identical on a dpr-1 desktop by design; the split only exists for phones.

## How to use it

* `.../perf/` - auto. The controller picks the level from the measured frame time.
* `.../perf/?hud=1` - same, plus a small meter: `fps  ms  level`.
* `.../perf/?q=0` .. `?q=3` - pin a level (adds `(pinned)`, the controller stops stepping).
* `.../perf/?hud=1&q=2` - both.
* From code: `window.__quality.set(n)` and `window.__quality.level`.

## Caveat

The absolute milliseconds belong to this cloud browser. The same L0 build measured
193-200 ms earlier in the day and 240 ms in this session, so treat the table as a
within-session comparison. What transfers is the shape: the post chain dominates, and
cutting pixels is what buys frames. On a phone at dpr 2-3 the gap between L0 and L2 is
larger than the numbers here, not smaller.
