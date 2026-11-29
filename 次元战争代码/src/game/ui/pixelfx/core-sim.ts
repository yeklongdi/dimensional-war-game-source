/** 精简 120Hz 固定子步长粒子模拟器与 PixelFxInstance 统一接口。 */
import { clamp } from './core-math.js';
import { atRamp, type ColorRamp, type ColorU32 } from './core-color.js';
import type { PixelPainter } from './core-painter.js';

export type ParticleKind = 'flame' | 'smoke' | 'spark' | 'shard';

export type SimParticle = {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  drag: number;
  age: number;
  delay: number;
  life: number;
  r0: number;
  r1: number;
  ramp: ColorRamp;
  alpha: number;
  glow: number;
};

export interface PixelFxInstance {
  update(dt: number): void;
  draw(p: PixelPainter): void;
  done(): boolean;
}

/**
 * 粒子池：统一驱动火焰团、半透明黑烟、高速火星与冰晶/碎屑，
 * 渲染顺序固定为 smoke(底) -> flame(中) -> shard/spark(顶)。
 */
export class ParticlePool {
  readonly items: SimParticle[] = [];

  add(p: SimParticle): void {
    this.items.push(p);
  }

  step(dt: number): void {
    for (const p of this.items) {
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }
      if (p.age >= p.life) continue;
      p.age += dt;
      const damp = p.drag > 0 ? Math.max(0, 1 - p.drag * dt) : 1;
      p.vx = (p.vx + p.ax * dt) * damp;
      p.vy = (p.vy + p.ay * dt) * damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  alive(): boolean {
    return this.items.some(p => p.delay > 0 || p.age < p.life);
  }

  draw(painter: PixelPainter): void {
    this.drawKind(painter, 'smoke');
    this.drawKind(painter, 'flame');
    this.drawKind(painter, 'shard');
    this.drawKind(painter, 'spark');
  }

  private drawKind(painter: PixelPainter, kind: ParticleKind): void {
    for (const p of this.items) {
      if (p.kind !== kind || p.delay > 0 || p.age >= p.life) continue;
      const u = clamp(p.age / p.life);
      const r = p.r0 + (p.r1 - p.r0) * u;
      if (kind === 'smoke') {
        const col = atRamp(p.ramp, clamp(0.18 + u * 0.45));
        const a = p.alpha * Math.sin(Math.min(1, u * 3) * (Math.PI / 2)) * (1 - u);
        painter.smokeDisc(p.x, p.y, Math.max(0.8, r), col, a);
        continue;
      }
      if (kind === 'flame') {
        // 火焰从白热核心冷却到深红边缘
        const col = atRamp(p.ramp, clamp(1 - u * 0.85));
        const a = u > 0.7 ? (1 - u) / 0.3 : 1;
        painter.circle(p.x, p.y, Math.max(0.6, r), col, a * p.alpha);
        if (p.glow > 0 && u < 0.65) {
          painter.glow(p.x, p.y, r + 3.5, col, p.glow * (1 - u / 0.65));
        }
        continue;
      }
      if (kind === 'shard') {
        const col = atRamp(p.ramp, clamp(0.95 - u * 0.55));
        const a = u > 0.65 ? (1 - u) / 0.35 : 1;
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const ux = p.vx / speed, uy = p.vy / speed;
        const len = Math.max(1.5, r * 2.2);
        painter.line(p.x - ux * len * 0.5, p.y - uy * len * 0.5, p.x + ux * len * 0.5, p.y + uy * len * 0.5, col, a * p.alpha);
        if (p.glow > 0) painter.addLight(p.x, p.y, col, p.glow * a);
        continue;
      }
      // spark：1px~2px 亮火花，带短暂速度拖尾
      const col = atRamp(p.ramp, clamp(1 - u * 0.5));
      const a = u > 0.55 ? (1 - u) / 0.45 : 1;
      painter.circle(p.x, p.y, Math.max(0.5, r), col, a * p.alpha);
      if (p.glow > 0) painter.addLight(p.x, p.y, col, p.glow * a);
    }
  }
}

/** 以 120Hz 固定子步长驱动任意模拟/时间线型特效，确保 1×/2×/4× 倍速结果一致。 */
export function makeTimedFx(
  duration: number,
  drawFn: (p: PixelPainter, t: number, u: number) => void,
  pool?: ParticlePool,
  extraStep?: (dt: number, t: number) => void,
): PixelFxInstance {
  let t = 0;
  return {
    update(dt: number) {
      if (dt <= 0) return;
      const clamped = Math.min(dt, 0.25);
      const steps = Math.max(1, Math.ceil(clamped * 120 - 1e-9));
      const h = clamped / steps;
      for (let i = 0; i < steps; i++) {
        t += h;
        extraStep?.(h, t);
        pool?.step(h);
      }
    },
    draw(p: PixelPainter) {
      drawFn(p, t, clamp(t / Math.max(0.001, duration)));
      pool?.draw(p);
    },
    done() {
      return t >= duration && !(pool?.alive() ?? false);
    },
  };
}

export function pickColor(ramp: ColorRamp, t: number): ColorU32 {
  return atRamp(ramp, t);
}
