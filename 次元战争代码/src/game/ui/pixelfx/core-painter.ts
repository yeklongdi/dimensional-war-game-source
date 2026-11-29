/** 双缓冲像素画笔（color 颜色缓冲 + light 加法辉光缓冲）与透明画布合成器。 */
import { clamp } from './core-math.js';
import type { ColorU32 } from './core-color.js';

// 4×4 有序 Bayer 抖动阈值：用于硬像素渐隐，避免普通渐变模糊感。
const BAYER: readonly number[] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);

export type PixelFrame = {
  w: number;
  h: number;
  color: Uint32Array;
  light: Uint32Array;
};

export function createFrame(w: number, h: number): PixelFrame {
  const safeW = Math.max(1, w | 0);
  const safeH = Math.max(1, h | 0);
  return {
    w: safeW,
    h: safeH,
    color: new Uint32Array(safeW * safeH),
    light: new Uint32Array(safeW * safeH),
  };
}

export function clearFrame(frame: PixelFrame): void {
  frame.color.fill(0);
  frame.light.fill(0);
}

/**
 * 将 color + light 双缓冲合成为透明背景 RGBA 字节流（Uint8ClampedArray）。
 * 还原 patch-gg/pixelfx 透明合成算法：辉光在深色底图上自然呈现加法发光边缘。
 */
export function compositeFrame(frame: PixelFrame, out: Uint8ClampedArray, lightK = 1): Uint8ClampedArray {
  const n = frame.w * frame.h;
  const C = frame.color;
  const L = frame.light;
  for (let i = 0; i < n; i++) {
    const c = C[i]!;
    const l = L[i]! & 0xffffff;
    if (!c && !l) {
      const j = i * 4;
      out[j] = 0; out[j + 1] = 0; out[j + 2] = 0; out[j + 3] = 0;
      continue;
    }
    let r = c & 255;
    let g = (c >>> 8) & 255;
    let b = (c >>> 16) & 255;
    let a = c >>> 24;
    if (l) {
      const lr = (l & 255) * lightK;
      const lg = ((l >>> 8) & 255) * lightK;
      const lb = ((l >>> 16) & 255) * lightK;
      if (a < 255) {
        const pa = a / 255;
        const pr = r * pa + lr;
        const pg = g * pa + lg;
        const pb = b * pa + lb;
        const na = Math.min(1, Math.max(pa, Math.max(lr, lg, lb) / 255));
        if (na > 0) {
          r = Math.min(255, pr / na);
          g = Math.min(255, pg / na);
          b = Math.min(255, pb / na);
          a = na * 255;
        }
      } else {
        r = Math.min(255, r + lr);
        g = Math.min(255, g + lg);
        b = Math.min(255, b + lb);
      }
    }
    const j = i * 4;
    out[j] = r;
    out[j + 1] = g;
    out[j + 2] = b;
    out[j + 3] = a;
  }
  return out;
}

export class PixelPainter {
  readonly frame: PixelFrame;
  fade = 1;
  lightK = 1;

  constructor(frame: PixelFrame) {
    this.frame = frame;
  }

  reset(): this {
    this.fade = 1;
    this.lightK = 1;
    return this;
  }

  /** 写入硬像素（a < 1 时走 4×4 Bayer 抖动，保持像素锐利边缘）。 */
  put(sx: number, sy: number, color: ColorU32, alpha = 1): void {
    if (!color) return;
    const a = alpha * this.fade;
    if (a <= 0) return;
    const x = Math.floor(sx);
    const y = Math.floor(sy);
    if (x < 0 || y < 0 || x >= this.frame.w || y >= this.frame.h) return;
    if (a < 1 && a <= BAYER[((y & 3) << 2) | (x & 3)]!) return;
    this.frame.color[y * this.frame.w + x] = color;
  }

  /** 写入半透明像素（用于黑烟、毒雾、光柱等柔和体积，避免棋盘格伪影）。 */
  blendPx(sx: number, sy: number, color: ColorU32, alpha: number): void {
    const a = clamp(alpha * this.fade);
    if (!color || a <= 0.004) return;
    const x = Math.floor(sx);
    const y = Math.floor(sy);
    if (x < 0 || y < 0 || x >= this.frame.w || y >= this.frame.h) return;
    const idx = y * this.frame.w + x;
    const dst = this.frame.color[idx]!;
    const da = (dst >>> 24) / 255;
    const oa = a + da * (1 - a);
    const k = a / oa;
    const ch = (shift: number) => Math.round(((color >>> shift) & 255) * k + ((dst >>> shift) & 255) * (1 - k)) & 255;
    this.frame.color[idx] = (((Math.round(oa * 255) & 255) << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0;
  }

  /** 向 light 缓冲叠加加法辉光。 */
  addLight(sx: number, sy: number, color: ColorU32, k = 1): void {
    const strength = k * this.fade * this.lightK;
    if (!color || strength <= 0.004) return;
    const x = Math.floor(sx);
    const y = Math.floor(sy);
    if (x < 0 || y < 0 || x >= this.frame.w || y >= this.frame.h) return;
    const idx = y * this.frame.w + x;
    const dst = this.frame.light[idx]!;
    const r = Math.min(255, (dst & 255) + (color & 255) * strength) | 0;
    const g = Math.min(255, ((dst >>> 8) & 255) + ((color >>> 8) & 255) * strength) | 0;
    const b = Math.min(255, ((dst >>> 16) & 255) + ((color >>> 16) & 255) * strength) | 0;
    this.frame.light[idx] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }

  /** 实心像素圆（支持抖动 alpha）。 */
  circle(cx: number, cy: number, r: number, color: ColorU32, alpha = 1): void {
    if (r < 0.6) { this.put(cx, cy, color, alpha); return; }
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        if (dx * dx + dy * dy <= r2) this.put(x, y, color, alpha);
      }
    }
  }

  /** 半透明云雾圆盘（中心浓、边缘衰减，用于烟雾与光晕体积）。 */
  smokeDisc(cx: number, cy: number, r: number, color: ColorU32, alpha: number): void {
    if (r < 0.6) { this.blendPx(cx, cy, color, alpha); return; }
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const falloff = 1 - Math.sqrt(d2) / r;
        this.blendPx(x, y, color, alpha * falloff * (0.45 + 0.55 * falloff));
      }
    }
  }

  /** 径向加法辉光（仅写入 light 缓冲）。 */
  glow(cx: number, cy: number, r: number, color: ColorU32, strength = 0.6): void {
    if (r < 1 || strength <= 0.004) return;
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const falloff = 1 - Math.sqrt(d2) / r;
        this.addLight(x, y, color, strength * falloff * falloff);
      }
    }
  }

  /** 1px Bresenham 像素线段。 */
  line(x0: number, y0: number, x1: number, y1: number, color: ColorU32, alpha = 1): void {
    if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) return;
    let sx = Math.floor(x0), sy = Math.floor(y0);
    const ex = Math.floor(x1), ey = Math.floor(y1);
    const dx = Math.abs(ex - sx), dy = -Math.abs(ey - sy);
    const stepX = sx < ex ? 1 : -1, stepY = sy < ey ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.put(sx, sy, color, alpha);
      if (sx === ex && sy === ey) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; sx += stepX; }
      if (e2 <= dx) { err += dx; sy += stepY; }
    }
  }

  /** 带粗细的像素光束/刀刃线段。 */
  beam(x0: number, y0: number, x1: number, y1: number, width: number, color: ColorU32, alpha = 1): void {
    const r = width * 0.5;
    const dx = x1 - x0, dy = y1 - y0;
    const len2 = dx * dx + dy * dy || 1e-6;
    const minX = Math.floor(Math.min(x0, x1) - r);
    const maxX = Math.ceil(Math.max(x0, x1) + r);
    const minY = Math.floor(Math.min(y0, y1) - r);
    const maxY = Math.ceil(Math.max(y0, y1) + r);
    const r2 = r * r;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5 - x0;
        const py = y + 0.5 - y0;
        const t = clamp((px * dx + py * dy) / len2);
        const rx = px - dx * t;
        const ry = py - dy * t;
        if (rx * rx + ry * ry <= r2) this.put(x, y, color, alpha);
      }
    }
  }

  /** 像素椭圆环（用于脚底法阵、护盾与冲击波）。 */
  ellipseRing(cx: number, cy: number, rx: number, ry: number, thick: number, color: ColorU32, alpha = 1): void {
    const x0 = Math.floor(cx - rx - thick), x1 = Math.ceil(cx + rx + thick);
    const y0 = Math.floor(cy - ry - thick), y1 = Math.ceil(cy + ry + thick);
    const invRx = 1 / Math.max(1, rx), invRy = 1 / Math.max(1, ry);
    const band = thick / Math.max(1, Math.min(rx, ry));
    for (let y = y0; y <= y1; y++) {
      const ny = (y + 0.5 - cy) * invRy;
      for (let x = x0; x <= x1; x++) {
        const nx = (x + 0.5 - cx) * invRx;
        const d = Math.hypot(nx, ny);
        if (Math.abs(d - 1) <= band) this.put(x, y, color, alpha);
      }
    }
  }

  /** 十字像素星芒（用于高光、重击闪光、治疗星光）。 */
  sparkle(cx: number, cy: number, arm: number, color: ColorU32, lightColor = color, lightK = 0.5): void {
    const r = Math.max(1, Math.round(arm));
    for (let d = -r; d <= r; d++) {
      const a = 1 - Math.abs(d) / (r + 1);
      this.put(cx + d, cy, color, a);
      this.put(cx, cy + d, color, a);
    }
    this.glow(cx, cy, r + 3, lightColor, lightK);
  }
}
