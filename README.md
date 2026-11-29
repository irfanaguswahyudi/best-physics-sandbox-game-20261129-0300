# Tumbleforge — Physics Sandbox

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/irfanaguswahyudi/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/irfanaguswahyudi/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)

An original 2D verlet-physics sandbox: build towers, bridges and ramps
from timber, steel, rope and springs, launch carts, swing a wrecking
ball, set off bombs, and survive quakes and wind. Four missions plus a
free-play workshop. Runs offline in desktop Chrome from static files —
no network requests, no build step, no libraries.

What makes it a game and not just a toy:

- **Scrap economy.** Every part costs scrap and each mission caps the
  budget. Steel is ~3× as strong as timber at 2× the scrap — that
  tradeoff is the engineering. Unspent scrap converts to score on a
  win, so lean builds beat brute force.
- **Live stress.** Every member is painted with its real load: past
  half its breaking force it glows amber, then red, and the HUD shows
  the peak stress %. You can see the failure coming and fix it first.
- **Undo + retry from blueprint.** **Z** removes the last part and
  refunds its scrap. **R** resets the mission and rebuilds every part
  you placed, in order — iterate on a design instead of starting over.
- **Cinematic slow motion.** Big collapses (3+ breaks at once) drop
  into 0.3× slow-mo automatically; **S** toggles it by hand.
- **Every mission is proven winnable** by scripted play-tests that use
  the game's own build functions — see TEST_RESULTS.md §8.

## Play

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

Open http://localhost:8080, pick a mission, drag to build, press
**Space** for a cart, **X** for a quake, **C** for wind, **Z** to undo,
**R** to retry from blueprint, **S** for slow-mo, **P** to pause,
**1–0** to switch tools, **M** to mute.

Missions: **Open Workshop** (free build), **Shake the Sky** (tower past
the red line, survive the quake), **Mind the Gap** (bridge the chasm for
the cart), **Special Delivery** (launch the cart into the target zone),
**Wrecking Day** (knock all six crates off the platform).

## Quick test

```sh
# syntax-check every game module
for f in game/src/*.js; do node --check "$f"; done
# hand the entry in twice — the two runs must be byte-identical
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
rm -rf out2 && MAKEFUN_OUTPUT_DIR=out2 node main.ts && diff -r out out2
```

See [TEST_RESULTS.md](TEST_RESULTS.md) for the real outputs of these
commands from this package.

## Files

- `main.ts` — the entrypoint: copies `game/` + `screenshots/` to
  `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json`.
- `game/index.html` + `game/src/` — the game. One clear job per file:
  `physics.js` (verlet engine), `world.js` (build ops, missions,
  scoring), `render.js` (canvas, HUD, toolbar), `effects.js` (dust,
  splinters, explosions, camera shake), `input.js` (mouse + keyboard),
  `audio.js` (procedural WebAudio), `levels.js` (mission catalogue),
  `shots.js` (deterministic screenshot staging), `config.js` (tuning),
  `random.js` (seeded RNG), `main.js` (boot + loop).
- `screenshots/` — 4 real renders of the game's own code (1280x720):
  tower mid-collapse, cart mid-flight, bridge build, bridge complete.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `serve.ts` — a tiny static server for local play-testing.

## License

MIT — see [LICENSE](LICENSE).
