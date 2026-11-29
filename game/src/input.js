// Mouse + keyboard input for the canvas game. Pointer events cover mouse
// and touch; the renderer converts client coords to world coords.
import { TOOLS } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_TOOL_NEXT = 8;
export const ACTION_QUAKE = 16;
export const ACTION_WIND = 32;
export const ACTION_UNDO = 64;
export const ACTION_SLOWMO = 128;

export function createInput(canvas, renderer) {
  const mouse = { x: 0, y: 0, down: false, justDown: false, justUp: false, button: 0 };
  const held = new Set();
  const pressed = new Set();
  let toolIndex = 0;
  let wheelDelta = 0;

  function toWorld(clientX, clientY) {
    const p = renderer.screenToWorld(clientX, clientY);
    mouse.x = p.x;
    mouse.y = p.y;
  }

  canvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    canvas.setPointerCapture?.(ev.pointerId);
    toWorld(ev.clientX, ev.clientY);
    mouse.down = true;
    mouse.justDown = true;
    mouse.button = ev.button;
  });
  canvas.addEventListener('pointermove', (ev) => {
    toWorld(ev.clientX, ev.clientY);
  });
  canvas.addEventListener('pointerup', (ev) => {
    toWorld(ev.clientX, ev.clientY);
    mouse.down = false;
    mouse.justUp = true;
    mouse.button = ev.button;
  });
  canvas.addEventListener('pointercancel', () => {
    mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    wheelDelta += ev.deltaY > 0 ? 1 : -1;
  }, { passive: false });

  window.addEventListener('keydown', (ev) => {
    if (ev.repeat) return;
    held.add(ev.code);
    pressed.add(ev.code);
    if (ev.code === 'Space' || ev.code.startsWith('Arrow')) ev.preventDefault();
  });
  window.addEventListener('keyup', (ev) => held.delete(ev.code));
  window.addEventListener('blur', () => held.clear());

  function toolByIndex(i) {
    return TOOLS[((i % TOOLS.length) + TOOLS.length) % TOOLS.length];
  }

  return {
    mouse() {
      return mouse;
    },
    consumeClick() {
      const clicked = mouse.justDown;
      mouse.justDown = false;
      return clicked;
    },
    consumeRelease() {
      const released = mouse.justUp;
      mouse.justUp = false;
      return released;
    },
    selectedTool() {
      return toolByIndex(toolIndex);
    },
    setTool(id) {
      const i = TOOLS.indexOf(id);
      if (i >= 0) toolIndex = i;
    },
    cycleTool(dir = 1) {
      toolIndex = (toolIndex + dir + TOOLS.length) % TOOLS.length;
      return toolByIndex(toolIndex);
    },
    isDown(code) {
      return held.has(code);
    },
    takeKeys() {
      const keys = [...pressed];
      pressed.clear();
      return keys;
    },
    takeActions() {
      let actions = 0;
      for (const code of pressed) {
        if (code === 'Space' || code === 'Enter') actions |= ACTION_CONFIRM;
        if (code === 'KeyP' || code === 'Escape') actions |= ACTION_PAUSE;
        if (code === 'KeyR') actions |= ACTION_RESTART;
        if (code === 'Tab' || code === 'KeyQ') actions |= ACTION_TOOL_NEXT;
        if (code === 'KeyX') actions |= ACTION_QUAKE;
        if (code === 'KeyC') actions |= ACTION_WIND;
        if (code === 'KeyZ' || code === 'KeyU') actions |= ACTION_UNDO;
        if (code === 'KeyS') actions |= ACTION_SLOWMO;
      }
      // pressed is cleared by takeKeys() (the single consumer); takeActions
      // only reads, so one frame's keys feed both actions and tool keys.
      if (wheelDelta !== 0) {
        toolIndex = (toolIndex + (wheelDelta > 0 ? 1 : -1) + TOOLS.length) % TOOLS.length;
        wheelDelta = 0;
      }
      return actions;
    },
  };
}
