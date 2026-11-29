/** 原型 11–14：重击星爆、治疗光柱、护盾／豁免法阵、倒地消散（2× 像素缓冲坐标）。 */
import { clamp, ease, mulberry32, range, TAU } from './core-math.js';
import { atRamp, CRIT_RAMP, HEAL_RAMP, SMOKE_RAMP, WARD_RAMP, WHITE, type ColorRamp } from './core-color.js';
import { makeTimedFx, ParticlePool, type PixelFxInstance } from './core-sim.js';

/** 11. 天然 20 重击星爆（参考 impacts/critical-hit）：白热冲击核 + 放射速度线 + 高密度火星。 */
export function createCritBurst(x: number, y: number, ramp: ColorRamp, seed: number): PixelFxInstance {
  const rng = mulberry32(seed);
  const pool = new ParticlePool();
  const rays = Array.from({ length: 10 }, (_, i) => ({
    angle: (i / 10) * TAU + range(rng, -0.18, 0.18),
    len: range(rng, 14, 24),
  }));

  for (let i = 0; i < 20; i++) {
    const a = rng() * TAU;
    const spd = range(rng, 38, 92);
    pool.add({
      kind: 'spark',
      x, y,
      vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 8,
      ax: 0, ay: 45, drag: 1.8,
      age: 0, delay: range(rng, 0, 0.05), life: range(rng, 0.24, 0.48),
      r0: range(rng, 1.1, 1.9), r1: 0.4,
      ramp: CRIT_RAMP, alpha: 1, glow: 0.8,
    });
  }

  return makeTimedFx(0.36, (p, _t, u) => {
    const prog = ease.outExpo(u);
    const fade = 1 - u;
    if (u < 0.22) {
      p.circle(x, y, (1 - u / 0.22) * 9, WHITE, 1);
      p.glow(x, y, 22, atRamp(CRIT_RAMP, 0.8), (1 - u / 0.22) * 0.95);
    }
    p.ellipseRing(x, y, 4 + prog * 22, 4 + prog * 22, 2.2 * fade + 0.5, u < 0.2 ? WHITE : atRamp(ramp, 0.85), fade);
    for (const ray of rays) {
      const r0 = 4 + prog * ray.len * 0.55;
      const r1 = 6 + prog * ray.len;
      p.beam(
        x + Math.cos(ray.angle) * r0, y + Math.sin(ray.angle) * r0,
        x + Math.cos(ray.angle) * r1, y + Math.sin(ray.angle) * r1,
        1.6 * fade + 0.5, u < 0.25 ? WHITE : atRamp(CRIT_RAMP, 0.78), fade,
      );
    }
  }, pool);
}

/** 12. 治疗光柱与上升星粒（参考 holy/heal + healing-ring）：锚定小人脚底光圈。 */
export function createHealPillar(footX: number, footY: number, seed: number): PixelFxInstance {
  const rng = mulberry32(seed);
  const pool = new ParticlePool();

  for (let i = 0; i < 16; i++) {
    pool.add({
      kind: 'spark',
      x: footX + range(rng, -13, 13),
      y: footY - range(rng, 0, 8),
      vx: range(rng, -6, 6),
      vy: -range(rng, 24, 52),
      ax: 0, ay: -8, drag: 0.8,
      age: 0, delay: range(rng, 0, 0.22), life: range(rng, 0.32, 0.56),
      r0: range(rng, 1.0, 1.6), r1: 0.5,
      ramp: HEAL_RAMP, alpha: 1, glow: 0.75,
    });
  }

  return makeTimedFx(0.5, (p, _t, u) => {
    const fade = u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8;
    const prog = ease.outCubic(u);
    // 脚底扩散法阵双环
    p.ellipseRing(footX, footY, 8 + prog * 11, 3 + prog * 4, 1.4, atRamp(HEAL_RAMP, 0.82), fade);
    p.ellipseRing(footX, footY - prog * 18, 10 - prog * 3, 3.5, 1.1, WHITE, fade * 0.85);
    // 柔和上升光柱
    for (let y = 0; y < 28; y += 3) {
      const hFade = fade * (1 - y / 28) * 0.32;
      p.smokeDisc(footX, footY - y, 7 - y * 0.14, atRamp(HEAL_RAMP, 0.7), hFade);
    }
    p.glow(footX, footY - 12, 16, atRamp(HEAL_RAMP, 0.75), fade * 0.65);
  }, pool);
}

/** 13. 护盾／豁免法阵（参考 holy/divine-shield + scifi/force-field）：小人躯干与脚底环绕六角护罩。 */
export function createWardShield(
  centerX: number,
  centerY: number,
  footY: number,
  successStyle: boolean,
  seed: number,
): PixelFxInstance {
  const rng = mulberry32(seed);
  const pool = new ParticlePool();
  const ramp = successStyle ? WARD_RAMP : SMOKE_RAMP;

  for (let i = 0; i < (successStyle ? 12 : 6); i++) {
    const a = (i / 12) * TAU;
    pool.add({
      kind: 'spark',
      x: centerX + Math.cos(a) * 10,
      y: centerY + Math.sin(a) * 12,
      vx: Math.cos(a) * range(rng, 10, 26),
      vy: Math.sin(a) * range(rng, 8, 20) - 6,
      ax: 0, ay: -5, drag: 2.2,
      age: 0, delay: range(rng, 0, 0.1), life: range(rng, 0.24, 0.42),
      r0: 1.1, r1: 0.4,
      ramp, alpha: 1, glow: successStyle ? 0.7 : 0.25,
    });
  }

  return makeTimedFx(0.46, (p, _t, u) => {
    const prog = ease.outQuart(u);
    const fade = u < 0.18 ? u / 0.18 : 1 - (u - 0.18) / 0.82;
    const rx = 9 + prog * 6;
    const ry = 13 + prog * 6;
    // 六边形护盾轮廓
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2;
      pts.push([centerX + Math.cos(a) * rx, centerY + Math.sin(a) * ry]);
    }
    const edge = u < 0.2 ? WHITE : atRamp(ramp, 0.82);
    for (let i = 0; i < 6; i++) {
      const a = pts[i]!, b = pts[(i + 1) % 6]!;
      p.beam(a[0], a[1], b[0], b[1], 1.5, edge, fade);
    }
    p.ellipseRing(centerX, footY, 9 + prog * 9, 3.2 + prog * 2.5, 1.3, atRamp(ramp, 0.72), fade * 0.9);
    if (successStyle) p.glow(centerX, centerY, 17, atRamp(ramp, 0.75), fade * 0.65);
  }, pool);
}

/** 14. 倒地／击败像素烟尘消散（参考 spawn/dissolve-burn + spawn/poof）：锚定小人脚底与躯干。 */
export function createDownDissolve(centerX: number, centerY: number, footY: number, seed: number): PixelFxInstance {
  const rng = mulberry32(seed);
  const pool = new ParticlePool();

  for (let i = 0; i < 18; i++) {
    const a = rng() * TAU;
    pool.add({
      kind: 'smoke',
      x: centerX + range(rng, -10, 10),
      y: footY - range(rng, 2, 18),
      vx: Math.cos(a) * range(rng, 10, 28),
      vy: -range(rng, 6, 20),
      ax: 0, ay: -8, drag: 1.8,
      age: 0, delay: range(rng, 0, 0.16), life: range(rng, 0.38, 0.68),
      r0: range(rng, 2.5, 4.5), r1: range(rng, 5.0, 8.0),
      ramp: SMOKE_RAMP, alpha: 0.72, glow: 0,
    });
  }
  for (let i = 0; i < 10; i++) {
    pool.add({
      kind: 'spark',
      x: centerX + range(rng, -9, 9),
      y: centerY + range(rng, -8, 10),
      vx: range(rng, -14, 14),
      vy: -range(rng, 16, 36),
      ax: 0, ay: -6, drag: 1.5,
      age: 0, delay: range(rng, 0.04, 0.18), life: range(rng, 0.28, 0.5),
      r0: 1.0, r1: 0.4,
      ramp: CRIT_RAMP, alpha: 0.9, glow: 0.5,
    });
  }

  return makeTimedFx(0.42, (p, _t, u) => {
    const fade = 1 - u;
    const r = 6 + ease.outQuart(u) * 14;
    p.ellipseRing(centerX, footY, r, r * 0.35, 1.6, atRamp(SMOKE_RAMP, 0.7), fade * 0.85);
    if (u < 0.25) {
      p.glow(centerX, centerY, 12, WHITE, (1 - u / 0.25) * 0.45);
    }
  }, pool);
}

export function normalizeProgress(t: number, duration: number): number {
  return clamp(t / Math.max(0.001, duration));
}
