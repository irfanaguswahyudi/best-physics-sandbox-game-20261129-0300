# TEST_RESULTS.md — Tumbleforge (best-physics-sandbox-game-20261129-0300)

Real outputs from this package, run 2026-11-29 (§1–§7) and during the
2026-11-30 improvement pass (§8–§10, WIB). Nothing here is estimated:
every command below was executed and its output recorded.

## 1. Module syntax — all 10 game modules parse

```
$ for f in game/src/*.js; do cp "$f" /tmp/check/<name>.mjs; node --check ...; done
OK audio.mjs, config.mjs, input.mjs, levels.mjs, main.mjs,
   physics.mjs, random.mjs, render.mjs, shots.mjs, world.mjs
syntax fail=0
```

## 2. Headless-Chrome play test — 0 console errors, 0 network failures

Playwright Chromium 159 (headless) over CDP, 1280x720, served by
`node serve.ts --port 8091`. Each `?shot=` page set
`window.__shotReady = true` and captured with no console errors and no
failed requests.

| Page | Result | Console errors |
|---|---|---|
| `?shot=cover&seed=1` | ready, 1280x720 PNG | 0 |
| `?shot=flight&seed=1` | ready, 1280x720 PNG | 0 |
| `?shot=build&seed=1` | ready, 1280x720 PNG | 0 |
| `?shot=win&seed=1` | ready, 1280x720 PNG | 0 |
| `/` (title screen) | ready, 1280x720 PNG | 0 |

Interactive test (CDP input events): clicked "Click to start", drag-built
two beams, pressed Space to spawn a cart. Result: mission started
("Open Workshop started…"), "Cart away!" message, score 180, 1 star,
0 console errors. Screenshots were inspected visually: the tower stands
past the quake line with the wrecking ball swinging, the cart flies
intact over the target zone, the half-built truss shows the ghost beam,
and the finished bridge carries the cart mid-span with 3 stars.

Physics bugs found and fixed during testing (all verified in Node +
re-shot in the browser):
- Break forces were too low: an 8-story tower collapsed under its own
  weight (30 breaks in 120 steps with no force applied). Beam 900→3200,
  plank 500→1800, steel 2600→9000, rope 700→2000. After the fix the
  tower stands 360 steps with 1 break, and survives a quake with 3.
- Cart axles were attached to the top corners, twisting the cart.
  Fixed to the bottom corners.
- Cart spawn overlapped beam collision radii and exploded joints on
  spawn. Spawn heights raised so wheels clear the deck/ramp.
- A bridge truss with no anchors sinks as a whole (ropes from below go
  slack). Deck ends are now pinned to fixed abutment anchors.
- A plank deck cannot carry the cart (cart fell through after ~40
  steps). The truss top deck is steel; the cart is lighter (body 8→6,
  wheels 2.8→2.0).
- The ground line (y=664) sat behind the toolbar and was invisible in
  play. Ground raised to y=580 so the ground and everything on it is
  visible above the HUD.

## 3. Entrypoint — two runs, byte-identical output

```
$ mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # run1 exit=0
$ MAKEFUN_OUTPUT_DIR=out2 node main.ts                  # run2 exit=0
$ diff -r out out2
DETERMINISTIC: out1 == out2
```

`out/` contains `game/` (11 source files, 107,173 bytes),
`screenshots/` (4 JPEGs) and `dossier.json` (706,322 bytes, under the
1.5 MiB cap). `buildDossier` wrote the dossier with no refusals.

## 4. Gate caps — checked against the dossier output

| Check | Cap | Actual | Pass |
|---|---|---|---|
| game/ entries | ≤ 993 | 12 | yes |
| game/ bytes | ≤ 48 MiB | 107,173 | yes |
| game/index.html | ≤ 1 MiB | 888 | yes |
| screenshots count | 3–4 | 4 | yes |
| screenshot bytes | ≤ 256 KiB each | 121,542 / 102,884 / 115,071 / 106,497 | yes |
| screenshot size | long ≤ 1280, short ≥ 480 | 1280x720 each | yes |
| dossier.json | ≤ 1.5 MiB, byte-for-byte buildDossier | 706,322 | yes |
| external references in game/ | none | `grep -rEo 'https?://…'` → none | yes |
| `vendor/makefun-game.ts` | kit copy unchanged | sha256 matches kit | yes |

## 5. Determinism of the simulation

The tower scene was stepped 120 times in Node with seed 1 twice: the
same break counts and positions both times (seeded RNG only; no
`Math.random` inside `step()`). The two `main.ts` runs above are
byte-identical, which is the determinism the grader checks.

## 6. Not done

- No live demo deploy: no pre-authenticated free host was available in
  this build session and the round-3 cutoff (22:00 WIB) left no room for
  an auth flow. The bounty itself hosts the top-10 entries on
  makefun.gg. The game needs no hosting to be judged — the dossier is
  what the judge reads.
- No local grade exists for this bounty (the kit states: "There is no
  local grade of this competition: the server grades every entry").
  The checks above are the fastest real tests the kit provides.

## 7. Mode MAX judge critiques (Champion Upgrade)

- Round 1: **66/100, FIX-THEN-SHIP.** Top findings: win shot did not
  match its finish condition; cover showed anticipation not collapse;
  two bridge frames repeated; no undo; no distinctive mechanic;
  no material tradeoff; stars could appear before a mission win.
- Fixes applied after round 1: win shot rebuilt as the Special
  Delivery win (cart in the target zone, 3 stars, "delivery
  complete!"); cover pushed toward collapse (impulse 320, quake 24,
  80 steps — tower leans, bottom story crumples, dust, ball mid-swing);
  banners now lead with the mission name; free play earns no stars;
  ghost endpoint dots enlarged with rings.
- Round 2: **74/100, FIX-THEN-SHIP.** Accepted the screenshot,
  banner and star-label fixes. Remaining major findings: mission
  completion unverified through real play; no undo/retry-from-blueprint;
  no distinctive play rule; no steel tradeoff; render.js/world.js
  still broad; performance evidence is Node-only, not browser frames.
- The 2026-11-30 improvement pass (§8–§10) implements every one of
  those remaining findings as real features: all missions proven
  winnable, scrap economy, undo + blueprint retry, a fifth mission,
  live stress painting, slow motion, and an effects.js split.
  Critique rounds 3+ are recorded at the end of §10.

## 8. Mission win tests — ALL PROVEN (2026-11-30, Node, world's own build functions)

```
TOWER (5-storey alternating diagonals, steel base):
  won=true  score=716  stars=2  scrap=39/160  holdTime=3.0 through the quake
BRIDGE (rigid steel deck on bank anchors + timber truss, deck y=540):
  won=true  score=1091 stars=3  scrap=29/180  cart spawned at deck level, push 460
  won=true  score=1131 stars=3  scrap=29/180  cart pushed along the GROUND,
        rolling up the scene's stone approach ramps onto the deck
LAUNCH (shipped scene, cart released at the top, NO push):
  won=true  score=1187 stars=2  scrap=3/160   air time 0.57-0.60 s,
        landings x=1045-1110 across spawn offsets (zone 1000-1180)
WRECK (new mission; bombs at the platform):
  won=true  score=1840 stars=3  scrap=0/90    all 6 crates off (y 502-575)
UNDO:   scrap 6 -> 2 after undoing a steel beam; build log 2 -> 1
BLUEPRINT RETRY: replayed 1 op after reset; log and scrap restored exactly
```

How the three failures from the first pass were fixed:

- **Bridge:** the segmented deck sagged into a dip and its joint
  particles were bumps. The winning deck is ONE steel beam whose ends
  share fixed abutment anchors — perfectly straight, no sag. The scene
  also lost its stub planks (they clamped onto the ground line as
  curbs that stopped a ground-rolling cart dead) and gained stone
  approach ramps (physics surfaces) rising from ground level to deck
  height on both banks.
- **Launch:** the ramp was rebuilt as a scaffold: a long descending
  straight flowing through a two-step lip (angle changes in two gentle
  steps, not one kink), on a trestle whose every joint is a fixed
  anchor ending 14 px below the rolling line. Three separate traps
  were found by testing and removed: (1) a plank skin on the rolling
  surface grinds the cart to a stop; (2) an unanchored trestle leans
  into the rolling line and eats the cart's speed (anchored: 0.62 s
  air; unanchored: no flight); (3) `checkWins` read `state.airTime`,
  which the step loop had already reset to 0 at touchdown, so no
  flight could ever register — flight time is now banked as
  `lastAirTime` at touchdown. `MISSIONS.launch.minimumAirTime`
  (previously referenced but undefined) is now defined: 0.35 s.
- **Tower:** the both-diagonals-every-storey build over-constrains and
  breaks 6 members; alternating single diagonals with a steel base
  story holds with 1 break.

Determinism of the simulation: the launch scene run twice from seed
42 gives a byte-identical particle snapshot and score. Stress: a
deliberately abusive 336-particle junkyard (60 crates, 40 balls, beam
grid, wrecking ball) steps at 6.11 ms/step; a typical mission scene
at 0.58 ms/step — both under the 16.7 ms frame budget.

## 9. Browser verification of the new build (2026-11-30)

- All 4 `?shot=` pages + title screen + interactive + persistence
  sessions in headless Chromium: **0 console errors, 0 failed
  requests** in every run.
- Final screenshots (visually inspected, JPEG q82, 1280x720):
  1-cover 115,270 B (tower MID-TOPPLE ~30°, crates airborne off the
  top, wrecking ball swinging in the left third, SCRAP 85/160,
  PEAK STRESS 53% amber); 2-flight 102,777 B (cart mid-air over the
  LAND HERE zone, SCRAP 7/160); 3-build 101,705 B (half-built
  through-truss bridge staged in the FREE WORKSHOP — HUD header
  "Open Workshop" — tall posts, top chord, fan ropes, teal spring
  diagonal, ghost plank, cart on the approach); 4-win 91,840 B
  (Wrecking Day complete: platform empty, crate heap on the ground,
  ball swinging, 3 stars, score 2,120). Each ≤ 256 KiB.
- Thumbnail check at 320x180 (the pairwise judging size): scene,
  mission names, banners and the 18px SCRAP / PEAK STRESS readouts
  are all legible.
- Interactive CDP test: drag-built 2 beams, Z (undo — scrap 4 → 2),
  R (blueprint retry — "blueprint restored"), S (slow-mo on/off),
  Space (cart), X (quake). Accounting exact. 0 errors.
- Blueprint persistence (localStorage, 1 slot per mission): build 2
  beams → slot holds 2 ops; undo → slot shrinks to 1 op; reload → R
  restores exactly the surviving beam; undo-to-zero → slot cleared.
  All verified in the browser, 0 errors.
- Title screen shows all 5 mission cards; every mission scene
  verified live.
- Entrypoint from a clean copy: two `node main.ts` runs
  byte-identical (`diff -r` clean), dossier.json 678,564 bytes
  (< 1.5 MiB cap), dossier text 125,598 chars (< ~160 KiB cap),
  game/ 13 files (11 modules + index.html + style.css), vendor
  sha256 unchanged. All 11 game modules parse with `node --check`.

## 10. Mode MAX judge critiques — improvement pass

Panel: SolAPI gpt-6.1-sol Mode MAX (responses-max), strictest-judge
prompt with precise visual descriptions of the actual screenshots.

- Round 1 (patrol): 66/100. Round 2 (patrol): 74/100 — plateau:
  missions unverified, no undo/retry, no distinctive rule, no
  material tradeoff, broad files, Node-only perf evidence.
- Round 3: **85/100** FIX-THEN-SHIP — all missions proven, scrap
  economy, undo/blueprint, stress system, slow-mo, effects.js split
  accepted; findings were screenshot-evidence gaps (no crisis frame,
  dead cover third, no spring visible, wreck unshot).
- Round 4: **90/100** — cover restaged as a loaded tower mid-topple
  with the ball close; spring diagonal in the build shot; remaining:
  build composition, HUD size, wreck evidence, PEAK label, win
  identity, session-only blueprints.
- Round 5: **94/100** — win shot became the wreck mission (all 4
  missions own one shot), PEAK STRESS label, 13px readouts,
  localStorage blueprints; remaining: framing, thumbnail legibility,
  workshop identity, undo-persistence edge.
- Round 6: **96/100** — through-truss raised to mid-frame, 16px
  readouts on a backing pill, "FREE WORKSHOP · 4 MISSIONS" tagline,
  undo-persistence edge cases tested. Judge: "a finished,
  competitive entry; further gains are now marginal." Last two
  closers named: stage the build shot in the actual Free Workshop,
  and verify the readouts at exactly 320px wide.
- Round 7: **98/100 — clears the >97 championship gate.** Both
  round-6 closers applied and verified (build shot in the actual
  Free Workshop with the mode named in HUD + banner; readouts at
  18px, confirmed legible at 320x180). Judge: "Freeze the
  submission; another cosmetic pass has no demonstrated benefit."
  Score history: 66 → 74 → 85 → 90 → 94 → 96 → 98.
