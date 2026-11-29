// Boot and the one game loop: input every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the random pattern. ?shot=cover|flight|build|win stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP, BUILD, MISSIONS, TOOLS } from './config.js';
import { makeRng } from './random.js';
import { createWorld } from './world.js';
import {
  createRenderer,
  SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_OVER,
} from './render.js';
import {
  ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_TOOL_NEXT,
  ACTION_QUAKE, ACTION_WIND, ACTION_UNDO, ACTION_SLOWMO, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { MISSION_ORDER, starsFor, missionBlurb } from './levels.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number(params.get('seed'));
const seed = shotName
  ? 1
  : Number.isSafeInteger(seedParam)
    ? seedParam
    : Math.floor(Math.random() * 2147483647);
const requestedMission = params.get('mission');
const initialMission = MISSION_ORDER.includes(requestedMission) ? requestedMission : 'free';

const world = createWorld(makeRng(seed));
const renderer = createRenderer(canvas);
const input = createInput(canvas, renderer);
const audio = createAudio();

let best = 0;
try {
  const stored = Number(localStorage.getItem(BEST_KEY));
  if (Number.isFinite(stored) && stored > 0) best = stored;
} catch {
  best = 0;
}

world.reset(initialMission);
world.state.best = best;

if (shotName) {
  window.__shotReady = false;
  stageShot(shotName, world, renderer, input);
} else {
  runGame();
}

function runGame() {
  let screen = SCREEN_TITLE;
  let currentMission = initialMission;
  let accumulator = 0;
  let lastFrame = 0;
  let freeWindTimer = 0;
  let windDir = 1;
  let shake = 0;
  let dragStart = null;
  let grabbed = null;
  let windWasOn = false;
  let slowmoHeld = false; // S toggles manual slow motion
  let slowmoT = 0; // auto slow-mo timer after a big collapse (seconds)

  function announce(text) {
    if (status) status.textContent = text;
  }

  announce(`Tumbleforge ready. ${missionBlurb(currentMission)}`);

  function setScreen(next) {
    screen = next;
    world.state.mode = next;
  }

  function startMission(missionId = currentMission) {
    currentMission = MISSION_ORDER.includes(missionId) ? missionId : 'free';
    world.reset(currentMission);
    world.state.best = best;
    accumulator = 0;
    freeWindTimer = 0;
    windDir = 1;
    dragStart = null;
    grabbed = null;
    setScreen(SCREEN_PLAY);
    const saved = loadSavedOps(currentMission);
    announce(saved && saved.length
      ? `${MISSIONS[currentMission].name} started. A saved blueprint (${saved.length} parts) waits — press R to restore it.`
      : `${MISSIONS[currentMission].name} started. ${missionBlurb(currentMission)}`);
  }

  // One saved blueprint slot per mission in localStorage: the build
  // log is written whenever it grows, so a design survives a reload.
  const blueprintKey = (id) => `tumbleforge.blueprint.${id}`;
  let lastSavedLog = '';
  function loadSavedOps(id) {
    try {
      const raw = localStorage.getItem(blueprintKey(id));
      const ops = raw ? JSON.parse(raw) : null;
      return Array.isArray(ops) ? ops : null;
    } catch {
      return null;
    }
  }
  function persistBlueprint() {
    const ops = world.buildLog.map((e) => ({ op: e.op, args: e.args }));
    const serial = `${currentMission}:${JSON.stringify(ops)}`;
    if (serial === lastSavedLog) return;
    lastSavedLog = serial;
    try {
      // The saved slot mirrors the log exactly — including shrinking
      // it after an undo, and clearing it when the last part goes.
      if (ops.length) localStorage.setItem(blueprintKey(currentMission), JSON.stringify(ops));
      else localStorage.removeItem(blueprintKey(currentMission));
    } catch {
      // Storage can be off: blueprints then last this visit only.
    }
  }

  // R: retry from blueprint — the mission resets and every part the
  // player built is rebuilt in order, ready for another attempt.
  // With no builds this session, the saved blueprint is restored.
  function retryBlueprint() {
    world.replayBlueprint(loadSavedOps(currentMission));
    world.state.best = best;
    accumulator = 0;
    freeWindTimer = 0;
    dragStart = null;
    grabbed = null;
    setScreen(SCREEN_PLAY);
    announce(`${MISSIONS[currentMission].name} — blueprint restored.`);
  }

  function finishMission(won) {
    if (screen === SCREEN_OVER) return;
    world.state.won = !!won;
    world.state.stars = won ? starsFor(currentMission, world.state.score) : 0;
    if (Number(world.state.score) > best) {
      best = Number(world.state.score) || 0;
      world.state.best = best;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        // Storage can be off: the best score then lasts this visit only.
      }
    }
    setScreen(SCREEN_OVER);
    announce(won
      ? `${MISSIONS[currentMission].name} complete. ${world.state.stars} stars.`
      : `${MISSIONS[currentMission].name} ended. Score ${world.state.score}.`);
    if (won) audio.win();
  }

  function togglePause() {
    if (screen === SCREEN_PLAY) {
      setScreen(SCREEN_PAUSED);
      announce('Game paused.');
    } else if (screen === SCREEN_PAUSED) {
      setScreen(SCREEN_PLAY);
      announce('Game resumed.');
    }
  }

  function spawnCartAtCursor() {
    const m = input.mouse();
    const pos = renderer.screenToWorld(m.x, m.y);
    const x = pos.x > 40 && pos.x < 1240 ? pos.x : 220;
    const y = pos.y > 100 && pos.y < 640 ? pos.y : 480;
    const cart = world.spawnCart(x, y);
    if (cart) {
      world.setMessage('Cart away! Build it a road — or a ramp.');
      audio.click();
    }
  }

  function handleKeys(keys) {
    for (const raw of keys) {
      const key = String(raw);
      if (screen === SCREEN_TITLE) {
        const digit = key.replace(/^Digit/, '');
        const index = Number(digit) - 1;
        if (/^[1-9]$/.test(digit) && MISSION_ORDER[index]) {
          currentMission = MISSION_ORDER[index];
          announce(`${MISSIONS[currentMission].name} selected. ${missionBlurb(currentMission)}`);
        }
        continue;
      }
      const lower = key.toLowerCase();
      if (/^(digit)?[1-9]$/.test(lower) || lower === 'digit0' || lower === '0') {
        const digit = lower.replace('digit', '');
        const index = digit === '0' ? 9 : Number(digit) - 1;
        if (index >= 0 && index < TOOLS.length) {
          input.setTool(TOOLS[index]);
          audio.click();
        }
      } else if (key === 'Delete' || key === 'Backspace') {
        input.setTool('erase');
      } else if (lower === 'keym') {
        audio.toggleMute();
      }
    }
  }

  function placePoint(tool, x, y) {
    switch (tool) {
      case 'ball': world.buildBall(x, y, 18, 'ball'); break;
      case 'box': world.buildBox(x, y, 38, 'box'); break;
      case 'wheel': world.buildWheel(x, y, 22); break;
      case 'wreck': world.spawnWreckingBall(x, y); break;
      case 'bomb': world.detonateBomb(x, y); break;
      case 'erase': world.eraseAt(x, y, 48); break;
      case 'grab': grabbed = world.grabAt(x, y, 52); break;
      default: break;
    }
  }

  function placeLine(tool, x1, y1, x2, y2) {
    switch (tool) {
      case 'beam': world.buildBeam(x1, y1, x2, y2, 'beam'); break;
      case 'steel': world.buildBeam(x1, y1, x2, y2, 'steel'); break;
      case 'plank': world.buildPlank(x1, y1, x2, y2); break;
      case 'rope': world.buildRope(x1, y1, x2, y2); break;
      case 'spring': world.buildSpring(x1, y1, x2, y2); break;
      default: break;
    }
  }

  function gust() {
    windDir *= -1;
    world.triggerWind(windDir);
    world.setMessage(windDir > 0 ? 'GUST FROM THE LEFT!' : 'GUST FROM THE RIGHT!');
  }

  function handleActions(actions) {
    if (actions & ACTION_TOOL_NEXT) {
      input.cycleTool(1);
      audio.click();
    }
    if (actions & ACTION_PAUSE) togglePause();
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) retryBlueprint();
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startMission(currentMission);
      else if (screen === SCREEN_PAUSED) togglePause();
      else if (screen === SCREEN_PLAY) spawnCartAtCursor();
    }
    if (screen === SCREEN_PLAY) {
      if (actions & ACTION_QUAKE) {
        world.triggerQuake(BUILD.quakeStrength);
        world.setMessage('QUAKE!');
        audio.boom();
      }
      if (actions & ACTION_WIND) gust();
      if (actions & ACTION_UNDO) {
        world.undoLast();
        audio.click();
      }
      if (actions & ACTION_SLOWMO) {
        slowmoHeld = !slowmoHeld;
        world.setMessage(slowmoHeld ? 'SLOW MOTION — watch it fall properly.' : 'Full speed.');
      }
    }
  }

  // Returns the drag ghost for this frame, or null.
  function handleMouse() {
    const mouse = input.mouse();
    const pos = renderer.screenToWorld(mouse.x, mouse.y);
    const clicked = input.consumeClick();
    const released = input.consumeRelease();

    if (screen === SCREEN_TITLE) {
      if (clicked) {
        const hit = renderer.hitTest(pos.x, pos.y);
        if (hit && hit.type === 'start') {
          startMission(currentMission);
        } else if (hit && hit.type === 'mission' && MISSION_ORDER.includes(hit.id)) {
          currentMission = hit.id;
          announce(`${MISSIONS[currentMission].name} selected. ${missionBlurb(currentMission)}`);
        }
      }
      return null;
    }

    if (screen === SCREEN_OVER) {
      if (clicked) {
        const hit = renderer.hitTest(pos.x, pos.y);
        if (hit && hit.type === 'restart') retryBlueprint();
      }
      return null;
    }

    if (screen === SCREEN_PAUSED) {
      if (clicked) {
        const hit = renderer.hitTest(pos.x, pos.y);
        if (hit && hit.type === 'resume') togglePause();
      }
      return null;
    }

    if (screen !== SCREEN_PLAY) return null;

    // Toolbar clicks (the renderer records them as hit regions).
    if (clicked) {
      const hit = renderer.hitTest(pos.x, pos.y);
      if (hit && hit.type === 'tool') {
        input.setTool(hit.id);
        audio.click();
        return null;
      }
      if (hit && hit.type === 'pause') {
        togglePause();
        return null;
      }
    }

    world.snap = !input.isDown('ShiftLeft') && !input.isDown('ShiftRight');
    const tool = input.selectedTool();

    if (clicked) {
      audio.unlock();
      if (['beam', 'plank', 'steel', 'rope', 'spring'].includes(tool)) {
        dragStart = pos;
      } else {
        placePoint(tool, pos.x, pos.y);
      }
    }
    if (mouse.down && tool === 'erase') world.eraseAt(pos.x, pos.y, 48);
    if (mouse.down && tool === 'grab' && grabbed) world.dragTo(grabbed, pos.x, pos.y);
    if (released) {
      if (dragStart) placeLine(tool, dragStart.x, dragStart.y, pos.x, pos.y);
      dragStart = null;
      grabbed = null;
    }
    if (dragStart && mouse.down) {
      return { x1: dragStart.x, y1: dragStart.y, x2: pos.x, y2: pos.y, kind: tool };
    }
    return null;
  }

  function processWorldEvents() {
    let breaks = 0;
    for (const ev of world.takeWorldEvents()) {
      if (ev.type === 'impact') {
        audio.thud(ev.strength || 1);
        shake = Math.max(shake, Math.min(18, (ev.strength || 1) * 0.035));
      } else if (ev.type === 'break') {
        breaks++;
        audio.crack();
        shake = Math.max(shake, 3);
      } else if (ev.type === 'explosion' || ev.type === 'quake') {
        audio.boom();
        shake = Math.max(shake, ev.type === 'explosion' ? 12 : 9);
      } else if (ev.type === 'wind') {
        audio.windLoop(true);
      } else if (ev.type === 'win') {
        finishMission(true);
      }
    }
    // A big collapse earns a beat of cinematic slow motion.
    if (breaks >= 3) slowmoT = Math.max(slowmoT, 0.7);
  }

  function frame(now) {
    if (!lastFrame) lastFrame = now;
    const elapsed = Math.min(BUILD.maxFrame, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;

    const actions = input.takeActions() | 0;
    handleKeys(input.takeKeys());
    handleActions(actions);

    const ghost = handleMouse();
    if (screen === SCREEN_PLAY) {
      persistBlueprint();
      slowmoT = Math.max(0, slowmoT - elapsed);
      const timeScale = (slowmoHeld || slowmoT > 0) ? 0.3 : 1;
      accumulator += elapsed * timeScale;
      while (accumulator >= STEP) {
        world.step(STEP);
        accumulator -= STEP;
        if (currentMission === 'free') {
          freeWindTimer += STEP;
          if (freeWindTimer >= 25) {
            freeWindTimer -= 25;
            gust();
          }
        }
        if (world.state.won) {
          finishMission(true);
          break;
        }
        if (screen !== SCREEN_PLAY) break;
      }
    } else {
      accumulator = 0;
    }

    processWorldEvents();
    const windOn = Number(world.state.windT) > 0;
    if (windOn !== windWasOn) {
      audio.windLoop(windOn);
      windWasOn = windOn;
    }
    shake = Math.max(0, shake - elapsed * 18);

    renderer.draw(world, screen, {
      tool: input.selectedTool(),
      ghost,
      hover: null,
      message: world.state.message || '',
      score: world.state.score,
      best,
      stars: world.state.stars,
      scrap: world.state.scrap,
      budget: world.state.budget,
      peakStress: world.state.peakStress,
      slowmo: slowmoHeld || slowmoT > 0,
      time: world.state.time,
      mission: currentMission,
      shake,
      windT: world.state.windT,
      quakeT: world.state.quakeT,
      won: world.state.won,
      muted: audio.muted,
    });

    requestAnimationFrame(frame);
  }

  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    if (screen === SCREEN_PLAY) {
      const pos = renderer.screenToWorld(ev.clientX, ev.clientY);
      world.eraseAt(pos.x, pos.y, 52);
    }
  });
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  window.addEventListener('keydown', () => audio.unlock(), { once: true });

  requestAnimationFrame(frame);
}
