/** 原型 5–10：火焰喷射、冰晶爆裂、分叉电弧、奥术飞弹、毒酸飞溅与光耀星芒（2× 像素缓冲坐标）。 */
import { clamp, ease, mulberry32, range, TAU } from './core-math.js';
import { atRamp, SMOKE_RAMP, WHITE } from './core-color.js';
import { makeTimedFx, ParticlePool, type PixelFxInstance } from './core-sim.js';
import type { DirectionalSpec } from './fx-melee.js';

/** 5. 火焰喷射与爆燃（参考 fire/fire-breath + fire/fireball）：白热喷流 + 落点爆炸 + 黑烟与飞散火星。 */
export function createFireJet(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();
  const dx = spec.tx - spec.sx, dy = spec.ty - spec.sy;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist, uy = dy / dist;
  const travel = 0.2;
  const jetCount = spec.critical ? 58 : 38;

  for (let i = 0; i < jetCount; i++) {
    const delay = range(rng, 0, 0.16);
    const spd = (dist / travel) * range(rng, 0.72, 1.18);
    const spread = range(rng, -18, 18) * (spec.critical ? 1.25 : 1);
    pool.add({
      kind: 'flame',
      x: spec.sx + range(rng, -2, 2),
      y: spec.sy + range(rng, -2, 2),
      vx: ux * spd - uy * spread,
      vy: uy * spd + ux * spread,
      ax: 0, ay: -22, drag: 1.6,
      age: 0, delay, life: range(rng, 0.18, 0.34),
      r0: range(rng, 2.2, spec.critical ? 4.4 : 3.5), r1: 0.7,
      ramp: spec.ramp, alpha: 1, glow: 0.42,
    });
  }

  // 落点黑烟（自然淡出，不阻塞操作）与余烬火星
  const smokeCount = spec.critical ? 20 : 12;
  for (let i = 0; i < smokeCount; i++) {
    const a = rng() * TAU;
    const spd = range(rng, 8, 28);
    pool.add({
      kind: 'smoke',
      x: spec.tx + range(rng, -7, 7),
      y: spec.ty + range(rng, -7, 7),
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - range(rng, 10, 22),
      ax: 0, ay: -10, drag: 1.8,
      age: 0, delay: range(rng, 0.1, 0.24), life: range(rng, 0.42, 0.72),
      r0: range(rng, 2.6, 4.4), r1: range(rng, 5.2, 8.2),
      ramp: SMOKE_RAMP, alpha: 0.68, glow: 0,
    });
  }
  const emberCount = spec.critical ? 24 : 14;
  for (let i = 0; i < emberCount; i++) {
    const a = rng() * TAU;
    const spd = range(rng, 22, spec.critical ? 72 : 52);
    pool.add({
      kind: 'spark',
      x: spec.tx + range(rng, -5, 5),
      y: spec.ty + range(rng, -5, 5),
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - range(rng, 6, 20),
      ax: 0, ay: 34, drag: 1.3,
      age: 0, delay: range(rng, 0.1, 0.22), life: range(rng, 0.32, 0.62),
      r0: range(rng, 0.9, 1.5), r1: 0.4,
      ramp: spec.ramp, alpha: 1, glow: 0.65,
    });
  }

  return makeTimedFx(0.36, (p, t) => {
    if (t < 0.14) {
      p.sparkle(spec.sx, spec.sy, (1 - t / 0.14) * 5, WHITE, atRamp(spec.ramp, 0.8), 0.7);
    }
    if (t >= 0.1 && t < 0.32) {
      const bu = (t - 0.1) / 0.22;
      const r = (1 - bu) * (spec.critical ? 14 : 10);
      p.circle(spec.tx, spec.ty, r, bu < 0.3 ? WHITE : atRamp(spec.ramp, 0.85), 1 - bu * 0.6);
      p.glow(spec.tx, spec.ty, r + 10, atRamp(spec.ramp, 0.72), (1 - bu) * 0.85);
    }
  }, pool);
}

/** 6. 冰锥与冰晶爆裂（参考 ice/ice-lance + frost-nova）：棱角冰矛 + 放射冰晶碎片。 */
export function createFrostBurst(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();
  const flight = 0.17;
  const shardCount = spec.critical ? 20 : 12;

  for (let i = 0; i < shardCount; i++) {
    const a = (i / shardCount) * TAU + range(rng, -0.2, 0.2);
    const spd = range(rng, 24, spec.critical ? 68 : 48);
    pool.add({
      kind: 'shard',
      x: spec.tx, y: spec.ty,
      vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      ax: 0, ay: 18, drag: 2.4,
      age: 0, delay: flight * 0.8, life: range(rng, 0.26, 0.48),
      r0: range(rng, 1.8, 3.0), r1: 0.6,
      ramp: spec.ramp, alpha: 1, glow: 0.55,
    });
  }

  return makeTimedFx(0.42, (p, t) => {
    const u = clamp(t / flight);
    if (u <= 1) {
      const hx = spec.sx + (spec.tx - spec.sx) * u;
      const hy = spec.sy + (spec.ty - spec.sy) * u;
      const tx = spec.sx + (spec.tx - spec.sx) * clamp(u - 0.32);
      const ty = spec.sy + (spec.ty - spec.sy) * clamp(u - 0.32);
      p.beam(tx, ty, hx, hy, 3.2, atRamp(spec.ramp, 0.62), 0.9);
      p.line(tx, ty, hx, hy, WHITE, 1);
      p.glow(hx, hy, 7, atRamp(spec.ramp, 0.78), 0.65);
    }
    if (t >= flight * 0.75) {
      const bu = clamp((t - flight * 0.75) / 0.28);
      const fade = 1 - bu;
      const r = 4 + ease.outQuart(bu) * (spec.critical ? 18 : 13);
      p.ellipseRing(spec.tx, spec.ty, r, r * 0.68, 1.6, bu < 0.25 ? WHITE : atRamp(spec.ramp, 0.8), fade);
      if (bu < 0.45) p.sparkle(spec.tx, spec.ty, (1 - bu / 0.45) * 8, WHITE, atRamp(spec.ramp, 0.85), 0.75);
    }
  }, pool);
}

/** 7. 锯齿分叉电弧（参考 lightning/chain-lightning）：主干高压折线 + 分叉支弧 + 闪烁电花。 */
export function createLightningArc(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();
  const dx = spec.tx - spec.sx, dy = spec.ty - spec.sy;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist, ny = dx / dist;

  for (let i = 0; i < (spec.critical ? 18 : 11); i++) {
    const a = rng() * TAU;
    pool.add({
      kind: 'spark',
      x: spec.tx, y: spec.ty,
      vx: Math.cos(a) * range(rng, 32, 78), vy: Math.sin(a) * range(rng, 32, 78),
      ax: 0, ay: 30, drag: 3.0,
      age: 0, delay: range(rng, 0, 0.08), life: range(rng, 0.16, 0.32),
      r0: 1.1, r1: 0.4, ramp: spec.ramp, alpha: 1, glow: 0.75,
    });
  }

  return makeTimedFx(0.3, (p, t, u) => {
    const flickerStep = Math.floor(t * 28);
    const frng = mulberry32(spec.seed + flickerStep * 97);
    const fade = u > 0.55 ? 1 - (u - 0.55) / 0.45 : 1;
    const segs = Math.max(5, Math.min(11, Math.round(dist / 10)));
    let px = spec.sx, py = spec.sy;
    const edgeCol = atRamp(spec.ramp, 0.65);

    for (let i = 1; i <= segs; i++) {
      const f = i / segs;
      const jitter = i === segs ? 0 : (frng() - 0.5) * (spec.critical ? 14 : 10);
      const qx = spec.sx + dx * f + nx * jitter;
      const qy = spec.sy + dy * f + ny * jitter;
      p.beam(px, py, qx, qy, 2.8, edgeCol, fade * 0.85);
      p.line(px, py, qx, qy, WHITE, fade);
      p.glow(qx, qy, 5, edgeCol, 0.45 * fade);
      // 随机分叉支弧
      if (i > 1 && i < segs && frng() > 0.52) {
        const bx = qx + (frng() - 0.5) * 14;
        const by = qy + (frng() - 0.5) * 14;
        p.line(qx, qy, bx, by, atRamp(spec.ramp, 0.85), fade * 0.8);
      }
      px = qx; py = qy;
    }
    p.sparkle(spec.tx, spec.ty, (1 - u) * 7, WHITE, edgeCol, 0.8);
  }, pool);
}

/** 8. 奥术飞弹（参考 arcane/arcane-missiles）：弧线贝塞尔光弹 + 尾迹星屑 + 落点法爆。 */
export function createArcaneMissile(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();
  const dx = spec.tx - spec.sx, dy = spec.ty - spec.sy;
  const dist = Math.hypot(dx, dy) || 1;
  const bend = (rng() > 0.5 ? 1 : -1) * range(rng, 16, 28);
  const mx = (spec.sx + spec.tx) * 0.5 - (dy / dist) * bend;
  const my = (spec.sy + spec.ty) * 0.5 + (dx / dist) * bend;
  const flight = 0.22;

  for (let i = 0; i < 12; i++) {
    const a = rng() * TAU;
    pool.add({
      kind: 'spark',
      x: spec.tx, y: spec.ty,
      vx: Math.cos(a) * range(rng, 24, 58), vy: Math.sin(a) * range(rng, 24, 58),
      ax: 0, ay: 0, drag: 2.8,
      age: 0, delay: flight * 0.9, life: range(rng, 0.18, 0.34),
      r0: 1.2, r1: 0.4, ramp: spec.ramp, alpha: 1, glow: 0.7,
    });
  }

  const curve = (u: number) => {
    const inv = 1 - u;
    return {
      x: inv * inv * spec.sx + 2 * inv * u * mx + u * u * spec.tx,
      y: inv * inv * spec.sy + 2 * inv * u * my + u * u * spec.ty,
    };
  };

  return makeTimedFx(0.38, (p, t) => {
    const u = clamp(t / flight);
    if (t < flight + 0.06) {
      const head = curve(u);
      for (let i = 1; i <= 10; i++) {
        const tu = clamp(u - i * 0.045);
        const pt = curve(tu);
        const a = (1 - i / 11) * (t > flight ? 1 - (t - flight) / 0.06 : 1);
        p.circle(pt.x, pt.y, Math.max(0.7, 2.5 - i * 0.2), atRamp(spec.ramp, 1 - i * 0.07), a);
      }
      if (t <= flight) {
        p.circle(head.x, head.y, 2.8, WHITE, 1);
        p.glow(head.x, head.y, 8, atRamp(spec.ramp, 0.8), 0.75);
      }
    }
    if (t >= flight * 0.85) {
      const bu = clamp((t - flight * 0.85) / 0.18);
      p.ellipseRing(spec.tx, spec.ty, 3 + bu * 12, 3 + bu * 12, 1.5, atRamp(spec.ramp, 0.85), 1 - bu);
      if (bu < 0.4) p.sparkle(spec.tx, spec.ty, (1 - bu / 0.4) * 6, WHITE, atRamp(spec.ramp, 0.8), 0.75);
    }
  }, pool);
}

/** 9. 毒酸飞溅与腐蚀烟雾（参考 nature/acid-splash + poison-cloud）：溅射液滴 + 滞留绿雾。 */
export function createToxicSplash(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();

  for (let i = 0; i < 14; i++) {
    const a = rng() * TAU;
    pool.add({
      kind: 'smoke',
      x: spec.tx + range(rng, -8, 8),
      y: spec.ty + range(rng, -6, 6),
      vx: Math.cos(a) * range(rng, 8, 22),
      vy: Math.sin(a) * range(rng, 6, 16) - 10,
      ax: 0, ay: -8, drag: 2.2,
      age: 0, delay: range(rng, 0.02, 0.14), life: range(rng, 0.36, 0.65),
      r0: range(rng, 2.4, 4.2), r1: range(rng, 4.5, 7.2),
      ramp: spec.ramp, alpha: 0.58, glow: 0.2,
    });
  }
  for (let i = 0; i < 14; i++) {
    const a = rng() * TAU;
    pool.add({
      kind: 'flame',
      x: spec.tx, y: spec.ty,
      vx: Math.cos(a) * range(rng, 20, 52),
      vy: Math.sin(a) * range(rng, 20, 48) - 16,
      ax: 0, ay: 85, drag: 1.2,
      age: 0, delay: range(rng, 0, 0.08), life: range(rng, 0.22, 0.38),
      r0: range(rng, 1.4, 2.4), r1: 0.6,
      ramp: spec.ramp, alpha: 1, glow: 0.45,
    });
  }

  return makeTimedFx(0.32, (p, _t, u) => {
    const fade = 1 - u;
    p.ellipseRing(spec.tx, spec.ty + 4, 4 + ease.outQuart(u) * 14, 2 + ease.outQuart(u) * 7, 1.6, atRamp(spec.ramp, 0.8), fade);
    p.glow(spec.tx, spec.ty, 12, atRamp(spec.ramp, 0.7), 0.5 * fade);
  }, pool);
}

/** 10. 光耀／雷鸣／心灵脉冲星爆（参考 holy/blessing + arcane/arcane-beam）：多层星芒 + 扩张脉冲环。 */
export function createRadiantBurst(spec: DirectionalSpec): PixelFxInstance {
  const rng = mulberry32(spec.seed);
  const pool = new ParticlePool();

  for (let i = 0; i < (spec.critical ? 18 : 12); i++) {
    const a = (i / 12) * TAU + range(rng, -0.15, 0.15);
    pool.add({
      kind: 'spark',
      x: spec.tx, y: spec.ty,
      vx: Math.cos(a) * range(rng, 26, 62),
      vy: Math.sin(a) * range(rng, 26, 62),
      ax: 0, ay: -6, drag: 2.5,
      age: 0, delay: range(rng, 0, 0.06), life: range(rng, 0.22, 0.42),
      r0: range(rng, 1.0, 1.7), r1: 0.4,
      ramp: spec.ramp, alpha: 1, glow: 0.7,
    });
  }

  return makeTimedFx(0.34, (p, _t, u) => {
    const prog = ease.outExpo(u);
    const fade = 1 - u;
    const r = 4 + prog * (spec.critical ? 20 : 15);
    p.ellipseRing(spec.tx, spec.ty, r, r, 1.8 * fade + 0.6, u < 0.2 ? WHITE : atRamp(spec.ramp, 0.8), fade);
    p.sparkle(spec.tx, spec.ty, (1 - u * 0.7) * (spec.critical ? 12 : 8.5), WHITE, atRamp(spec.ramp, 0.85), 0.8 * fade);
    if (u < 0.35) {
      p.beam(spec.sx, spec.sy, spec.tx, spec.ty, (1 - u / 0.35) * 3.0, atRamp(spec.ramp, 0.82), (1 - u / 0.35) * 0.8);
    }
  }, pool);
}
