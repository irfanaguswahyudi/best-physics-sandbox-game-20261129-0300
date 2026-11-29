// Particle effects: dust, splinters, explosion flashes, sparks and
// wind streaks, plus the camera shake they cause. Split out of the
// renderer so each file keeps one clear job: this one owns everything
// that is born, drifts and dies between frames.
import { FIELD, MATERIALS } from './config.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

export function createEffects({ ctx, line, dot, nextRand }) {
  const effects = [];
  let shake = 0;

  // ---- effects (dust, splinters, explosion, wind streaks) ----
  function addEffect(e) {
    if (effects.length >= 300) effects.shift();
    effects.push({ ...e, maxLife: e.life });
  }

  function spawnDust(x, y, n = 8) {
    for (let i = 0; i < Math.min(60, n); i++) {
      addEffect({
        kind: 'dust', x, y,
        vx: (nextRand() - 0.5) * 95, vy: -15 - nextRand() * 65,
        size: 3 + nextRand() * 9, life: 0.45 + nextRand() * 0.65,
        color: nextRand() > 0.5 ? '#d5ae88' : '#9c817b',
      });
    }
  }

  function spawnSplinters(x, y, color = '#dba56d', n = 10) {
    for (let i = 0; i < Math.min(60, n); i++) {
      addEffect({
        kind: 'chip', x, y,
        vx: (nextRand() - 0.5) * 300, vy: -40 - nextRand() * 210,
        size: 3 + nextRand() * 7, life: 0.4 + nextRand() * 0.7, color,
        angle: nextRand() * Math.PI, spin: (nextRand() - 0.5) * 15,
      });
    }
  }

  function spawnExplosion(x, y) {
    addEffect({ kind: 'flash', x, y, vx: 0, vy: 0, size: 145, life: 0.28, color: '#fff5b0' });
    for (let i = 0; i < 30; i++) {
      const a = nextRand() * Math.PI * 2;
      const sp = 35 + nextRand() * 130;
      addEffect({
        kind: 'smoke', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 65,
        size: 14 + nextRand() * 25, life: 0.7 + nextRand() * 0.9, color: '#343447',
      });
    }
    for (let i = 0; i < 42; i++) {
      const a = nextRand() * Math.PI * 2;
      const sp = 110 + nextRand() * 430;
      addEffect({
        kind: 'spark', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        size: 2 + nextRand() * 3, life: 0.2 + nextRand() * 0.65, color: '#ffd17d',
      });
    }
    spawnDust(x, y, 15);
    shake = Math.max(shake, 12);
  }

  function receiveEvent(ev) {
    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return;
    const s = Math.max(0, num(ev.strength, 1));
    if (ev.type === 'explosion') spawnExplosion(ev.x, ev.y);
    else if (ev.type === 'break') {
      const mat = MATERIALS[ev.material] ?? MATERIALS.beam;
      spawnSplinters(ev.x, ev.y, mat.color, 9);
      spawnDust(ev.x, ev.y, 4);
      shake = Math.max(shake, 2);
    } else if (ev.type === 'impact') {
      spawnDust(ev.x, ev.y, clamp(Math.round(3 + Math.sqrt(s)), 3, 16));
      shake = Math.max(shake, Math.min(5, Math.sqrt(s) * 0.16));
    }
  }

  function update(dt, windy) {
    shake *= Math.exp(-10 * dt);
    if (windy && dt > 0) {
      for (let i = 0; i < 2; i++) {
        addEffect({
          kind: 'wind', x: nextRand() * FIELD.width, y: 115 + nextRand() * 480,
          vx: 310 + nextRand() * 160, vy: -7, size: 22 + nextRand() * 45,
          life: 0.3 + nextRand() * 0.6, color: '#ffead3',
        });
      }
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      e.life -= dt;
      if (e.life <= 0) { effects.splice(i, 1); continue; }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.kind === 'chip' || e.kind === 'spark') e.vy += 380 * dt;
      if (e.kind === 'dust' || e.kind === 'smoke') {
        e.vx *= Math.exp(-1.6 * dt);
        e.vy -= 8 * dt;
      }
      if (e.angle !== undefined) e.angle += (e.spin || 0) * dt;
    }
  }

  function draw() {
    for (const e of effects) {
      const life = e.life / e.maxLife;
      ctx.save();
      ctx.globalAlpha = life * (e.kind === 'dust' ? 0.5 : 0.85);
      if (e.kind === 'chip') {
        ctx.translate(e.x, e.y);
        ctx.rotate(e.angle || 0);
        ctx.fillStyle = e.color;
        ctx.fillRect(-e.size / 2, -1.3, e.size, 2.6);
      } else if (e.kind === 'wind') {
        line(e.x, e.y, e.x - e.size, e.y + 2, e.color, 1.4);
      } else if (e.kind === 'spark') {
        ctx.globalCompositeOperation = 'lighter';
        line(e.x, e.y, e.x - e.vx * 0.025, e.y - e.vy * 0.025, e.color, 2);
      } else if (e.kind === 'flash') {
        ctx.globalCompositeOperation = 'lighter';
        const r = e.size * (1.2 - life);
        const glow = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
        glow.addColorStop(0, '#fffce9');
        glow.addColorStop(0.35, 'rgba(255,188,96,0.8)');
        glow.addColorStop(1, 'rgba(255,96,32,0)');
        dot(e.x, e.y, r, glow);
      } else {
        dot(e.x, e.y, e.size * (1.8 - life * 0.8), e.color);
      }
      ctx.restore();
    }
  }

  return {
    spawnDust, spawnSplinters, spawnExplosion, receiveEvent,
    update, draw,
    getShake: () => shake,
    clear() { effects.length = 0; shake = 0; },
  };
}
