/** 确定性数学、缓动、伪随机与值噪声工具（禁用 Math.random，确保同 seq 形态可复现）。 */

export const TAU = Math.PI * 2;

export function clamp(v: number, lo = 0, hi = 1): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1));
  return t * t * (3 - 2 * t);
}

/** 常用打击节奏缓动：快入慢出（用于挥砍、爆裂、冲击波）。 */
export const ease = {
  outQuad: (t: number): number => {
    const u = clamp(t);
    return 1 - (1 - u) * (1 - u);
  },
  outCubic: (t: number): number => {
    const u = clamp(t);
    return 1 - Math.pow(1 - u, 3);
  },
  outQuart: (t: number): number => {
    const u = clamp(t);
    return 1 - Math.pow(1 - u, 4);
  },
  outExpo: (t: number): number => {
    const u = clamp(t);
    return u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
  },
  inQuad: (t: number): number => {
    const u = clamp(t);
    return u * u;
  },
};

export type Rng = () => number;

/** Mulberry32 确定性随机数生成器（0..1）。 */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function range(rng: Rng, lo: number, hi: number): number {
  return lo + (hi - lo) * rng();
}

/** 二维整数网格确定性哈希（0..1）。 */
export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 平滑二维值噪声（0..1），用于火焰波动与烟雾轮廓。 */
export function noise2(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/** 2 层分形噪声（0..1）。 */
export function fbm2(x: number, y: number, seed = 0): number {
  return noise2(x, y, seed) * 0.67 + noise2(x * 2.03, y * 2.03, seed + 31) * 0.33;
}
