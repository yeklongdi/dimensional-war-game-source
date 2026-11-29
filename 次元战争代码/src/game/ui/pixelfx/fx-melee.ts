/** 原型 1–4：近战挥砍、徒手拳风、暗蚀利爪与远程曳光弹道（2× 像素缓冲坐标）。 */
import { clamp, ease, mulberry32, range, TAU } from './core-math.js';
import { atRamp, DUST_RAMP, SMOKE_RAMP, WHITE, type ColorRamp } from './core-color.js';
import { makeTimedFx, ParticlePool, type PixelFxInstance } from './core-sim.js';

export type DirectionalSpec = {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  ramp: ColorRamp;
  seed: number;
  hit: boolean;
  critical?: boolean;
};

/** 1. 剑光弧形斩击（参考 melee/sword-slash + double-slash）：白热起手 + 弯月色带 + 刀尖甩星。 */
export function createSwordSlash(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();
  const dx = spec.tx - spec.sx, dy = spec.ty - spec.sy;
  const baseAngle = Math.atan2(dy, dx);
  const cx = spec.hit ? spec.sx * 0.28 + spec.tx * 0.72 : spec.sx * 0.45 + spec.tx * 0.55;
  const cy = spec.hit ? spec.sy * 0.28 + spec.ty * 0.72 : spec.sy * 0.45 + spec.ty * 0.55;
  const radius = spec.critical ? 24 : 19;
  const sweepSign = rng() > 0.5 ? 1 : -1;
  const sparkCount = spec.hit ? (spec.critical ? 18 : 11) : 5;

  for (let i = 0; i < sparkCount; i++) {
    const a = baseAngle + sweepSign * range(rng, -0.8, 0.9);
    const spd = range(rng, 26, spec.critical ? 84 : 62);
    pool.add({
      kind: 'spark',
      x: cx + Math.cos(a) * radius * 0.85,
      y: cy + Math.sin(a) * radius * 0.85,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - range(rng, 4, 16),
      ax: 0, ay: 65, drag: 2.2,
      age: 0, delay: range(rng, 0.03, 0.12), life: range(rng, 0.16, 0.34),
      r0: range(rng, 0.9, 1.5), r1: 0.4,
      ramp: spec.ramp, alpha: 1, glow: 0.55,
    });
  }

  return makeTimedFx(0.32, (p, _t, u) => {
    const prog = ease.outExpo(u);
    const fade = u > 0.42 ? 1 - (u - 0.42) / 0.58 : 1;
    if (fade <= 0) return;
    const startA = baseAngle - sweepSign * 1.35;
    const headA = startA + sweepSign * 2.55 * prog;
    const tailA = startA + sweepSign * 2.55 * clamp((u - 0.12) / 0.88);
    const steps = 22;
    const whiteFlash = u < 0.16;

    for (let i = 0; i < steps; i++) {
      const f = i / (steps - 1);
      const a0 = tailA + (headA - tailA) * f;
      const a1 = tailA + (headA - tailA) * Math.min(1, f + 1 / steps);
      const thick = (1 + Math.sin(f * Math.PI) * (spec.critical ? 4.6 : 3.4)) * fade;
      const x0 = cx + Math.cos(a0) * radius, y0 = cy + Math.sin(a0) * radius;
      const x1 = cx + Math.cos(a1) * radius, y1 = cy + Math.sin(a1) * radius;
      const col = whiteFlash ? WHITE : atRamp(spec.ramp, clamp(0.3 + f * 0.7));
      p.beam(x0, y0, x1, y1, thick, col, fade);
      if (f > 0.65 && u < 0.55) {
        p.glow(x1, y1, thick + 3.5, col, 0.32 * fade);
      }
    }
    if (u < 0.26) {
      const tx = cx + Math.cos(headA) * radius;
      const ty = cy + Math.sin(headA) * radius;
      p.sparkle(tx, ty, spec.critical ? 6 : 4, WHITE, atRamp(spec.ramp, 0.85), 0.7);
    }
  }, pool);
}

/** 2. 徒手拳风与武术冲击（参考 impacts/blunt-hit）：定向拳压弧 + 扩散尘雾 + 脆裂星芒。 */
export function createFistImpact(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();
  const dx = spec.tx - spec.sx, dy = spec.ty - spec.sy;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist, uy = dy / dist;
  const baseAngle = Math.atan2(dy, dx);
  const hx = spec.hit ? spec.tx - ux * 4 : spec.sx + ux * Math.min(26, dist * 0.65);
  const hy = spec.hit ? spec.ty - uy * 4 : spec.sy + uy * Math.min(26, dist * 0.65);

  const dustCount = spec.hit ? (spec.critical ? 14 : 9) : 5;
  for (let i = 0; i < dustCount; i++) {
    const a = baseAngle + range(rng, -1.25, 1.25);
    const spd = range(rng, 18, 54);
    pool.add({
      kind: 'smoke',
      x: hx + range(rng, -3, 3),
      y: hy + range(rng, -3, 3),
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - range(rng, 4, 12),
      ax: 0, ay: -8, drag: 3.5,
      age: 0, delay: range(rng, 0, 0.05), life: range(rng, 0.22, 0.42),
      r0: range(rng, 2, 3.4), r1: range(rng, 4.2, 6.2),
      ramp: DUST_RAMP, alpha: 0.55, glow: 0,
    });
  }
  if (spec.hit) {
    for (let i = 0; i < (spec.critical ? 14 : 8); i++) {
      const a = baseAngle + range(rng, -1.4, 1.4);
      const spd = range(rng, 35, 82);
      pool.add({
        kind: 'spark',
        x: hx, y: hy,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        ax: 0, ay: 40, drag: 2.5,
        age: 0, delay: 0, life: range(rng, 0.14, 0.28),
        r0: range(rng, 0.8, 1.4), r1: 0.4,
        ramp: spec.ramp, alpha: 1, glow: 0.5,
      });
    }
  }

  return makeTimedFx(0.28, (p, _t, u) => {
    const prog = ease.outQuart(u);
    const fade = 1 - u;
    // 拳风推进压缩弧
    const r = 4 + prog * (spec.critical ? 18 : 13);
    const segs = 10;
    const col = u < 0.2 ? WHITE : atRamp(spec.ramp, 0.78);
    for (let i = 0; i < segs; i++) {
      const a0 = baseAngle - 0.95 + (1.9 * i) / segs;
      const a1 = baseAngle - 0.95 + (1.9 * (i + 1)) / segs;
      p.beam(
        hx + Math.cos(a0) * r * 0.7, hy + Math.sin(a0) * r,
        hx + Math.cos(a1) * r * 0.7, hy + Math.sin(a1) * r,
        Math.max(1, (3.2 - u * 2.2)), col, fade,
      );
    }
    if (spec.hit && u < 0.35) {
      p.sparkle(hx, hy, (1 - u / 0.35) * (spec.critical ? 8 : 5.5), WHITE, atRamp(spec.ramp, 0.8), 0.75);
    }
  }, pool);
}

/** 3. 暗蚀三道爪击（参考 melee/claw-swipe + shadow/shadow-flames）：三轨弯痕 + 黑紫烟雾。 */
export function createClawSwipe(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();
  const dx = spec.tx - spec.sx;
  const dir = dx >= 0 ? 1 : -1;
  const cx = spec.hit ? spec.tx : spec.sx * 0.4 + spec.tx * 0.6;
  const cy = spec.hit ? spec.ty : spec.sy * 0.4 + spec.ty * 0.6;
  const offsets = [-6, 0, 6];

  for (let i = 0; i < 16; i++) {
    const a = rng() * TAU;
    const spd = range(rng, 10, 34);
    pool.add({
      kind: 'smoke',
      x: cx + range(rng, -9, 9),
      y: cy + range(rng, -9, 9),
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 10,
      ax: 0, ay: -12, drag: 2.0,
      age: 0, delay: range(rng, 0.04, 0.16), life: range(rng, 0.34, 0.6),
      r0: range(rng, 2.2, 4.0), r1: range(rng, 4.5, 7.0),
      ramp: SMOKE_RAMP, alpha: 0.72, glow: 0,
    });
  }
  for (let i = 0; i < 10; i++) {
    const a = rng() * TAU;
    pool.add({
      kind: 'spark',
      x: cx + range(rng, -8, 8), y: cy + range(rng, -8, 8),
      vx: Math.cos(a) * range(rng, 20, 48), vy: Math.sin(a) * range(rng, 20, 48) - 8,
      ax: 0, ay: -6, drag: 1.8,
      age: 0, delay: range(rng, 0.02, 0.12), life: range(rng, 0.22, 0.4),
      r0: 1.2, r1: 0.4, ramp: spec.ramp, alpha: 1, glow: 0.65,
    });
  }

  return makeTimedFx(0.38, (p, _t, u) => {
    const prog = ease.outQuart(u);
    const fade = u > 0.48 ? 1 - (u - 0.48) / 0.52 : 1;
    if (fade <= 0) return;
    const flash = u < 0.16;
    for (const off of offsets) {
      const span = 18;
      const x0 = cx - dir * span * 0.55 + off * 0.35;
      const y0 = cy - span * 0.55 + off;
      const x1 = x0 + dir * span * prog;
      const y1 = y0 + span * prog;
      const col = flash ? WHITE : atRamp(spec.ramp, 0.72);
      const edge = atRamp(spec.ramp, 0.22);
      p.beam(x0, y0, x1, y1, 3.2 * fade, edge, fade * 0.9);
      p.beam(x0, y0, x1, y1, 1.5 * fade, col, fade);
      if (u < 0.5) p.glow(x1, y1, 5.5, atRamp(spec.ramp, 0.8), 0.45 * fade);
    }
  }, pool);
}

/** 4. 远程曳光弹道（参考 projectiles/bullet-tracer + arrow）：枪口闪光 + 高速弹痕 + 落点火星。 */
export function createRangedTracer(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();
  const dx = spec.tx - spec.sx, dy = spec.ty - spec.sy;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist, uy = dy / dist;
  // 未命中时朝垂直方向擦身偏斜
  const missOff = spec.hit ? 0 : (rng() > 0.5 ? 1 : -1) * 14;
  const ex = spec.tx - uy * missOff;
  const ey = spec.ty + ux * missOff;
  const flight = 0.16;

  // 发射口火花与淡烟
  for (let i = 0; i < 6; i++) {
    const spread = range(rng, -0.55, 0.55);
    const a = Math.atan2(ey - spec.sy, ex - spec.sx) + spread;
    const spd = range(rng, 22, 52);
    pool.add({
      kind: 'spark',
      x: spec.sx, y: spec.sy,
      vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      ax: 0, ay: 35, drag: 3.0,
      age: 0, delay: 0, life: range(rng, 0.1, 0.2),
      r0: 1.0, r1: 0.4, ramp: spec.ramp, alpha: 1, glow: 0.5,
    });
  }
  if (spec.hit) {
    for (let i = 0; i < (spec.critical ? 14 : 8); i++) {
      const a = Math.atan2(spec.sy - ey, spec.sx - ex) + range(rng, -1.1, 1.1);
      const spd = range(rng, 28, 72);
      pool.add({
        kind: 'spark',
        x: ex, y: ey,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 6,
        ax: 0, ay: 75, drag: 1.6,
        age: 0, delay: flight * 0.85, life: range(rng, 0.16, 0.32),
        r0: 1.1, r1: 0.4, ramp: spec.ramp, alpha: 1, glow: 0.6,
      });
    }
  }

  return makeTimedFx(flight + 0.14, (p, t) => {
    const u = clamp(t / flight);
    if (t < 0.08) {
      p.sparkle(spec.sx, spec.sy, (1 - t / 0.08) * 5, WHITE, atRamp(spec.ramp, 0.85), 0.7);
    }
    if (u <= 1) {
      const tailU = clamp(u - 0.38);
      const x0 = spec.sx + (ex - spec.sx) * tailU;
      const y0 = spec.sy + (ey - spec.sy) * tailU;
      const x1 = spec.sx + (ex - spec.sx) * u;
      const y1 = spec.sy + (ey - spec.sy) * u;
      p.beam(x0, y0, x1, y1, 2.6, atRamp(spec.ramp, 0.65), 0.85);
      p.line(x0, y0, x1, y1, WHITE, 1);
      p.glow(x1, y1, 5, atRamp(spec.ramp, 0.9), 0.65);
    }
    if (spec.hit && t >= flight * 0.8 && t < flight + 0.12) {
      const bu = (t - flight * 0.8) / 0.14;
      p.sparkle(ex, ey, (1 - bu) * 5.5, WHITE, atRamp(spec.ramp, 0.85), 0.7);
    }
  }, pool);
}
