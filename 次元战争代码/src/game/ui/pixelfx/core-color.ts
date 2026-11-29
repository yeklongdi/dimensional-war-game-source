/** 32 位 RGBA 色彩打包与 Hue-shifted 像素色带（兼容 ImageData 小端字节序）。 */
import type { FxElement, HitStyle } from '../../battle/feedback.js';
import { clamp } from './core-math.js';

export type ColorU32 = number;
export type ColorRamp = readonly ColorU32[];

export function rgb(r: number, g: number, b: number, a = 255): ColorU32 {
  return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
}

export const red = (c: ColorU32): number => c & 255;
export const green = (c: ColorU32): number => (c >>> 8) & 255;
export const blue = (c: ColorU32): number => (c >>> 16) & 255;

export function hex(code: string): ColorU32 {
  let s = code.startsWith('#') ? code.slice(1) : code;
  if (s.length === 3) s = `${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`;
  const v = parseInt(s.slice(0, 6), 16);
  return rgb((v >> 16) & 255, (v >> 8) & 255, v & 255);
}

export function mixColor(a: ColorU32, b: ColorU32, t: number): ColorU32 {
  const u = clamp(t);
  return rgb(
    red(a) + (red(b) - red(a)) * u,
    green(a) + (green(b) - green(a)) * u,
    blue(a) + (blue(b) - blue(a)) * u,
  );
}

export function ramp(hexList: readonly string[]): ColorRamp {
  return hexList.map(hex);
}

/** 像素画硬色阶查表（不做平滑过渡，保持清晰色块）。 */
export function atRamp(r: ColorRamp, t: number): ColorU32 {
  const idx = clamp(Math.floor(t * r.length), 0, r.length - 1);
  return r[idx]!;
}

/** 光照缓冲平滑色阶查表（仅用于加法辉光）。 */
export function blendRamp(r: ColorRamp, t: number): ColorU32 {
  const x = clamp(t) * (r.length - 1);
  const i = Math.min(r.length - 2, Math.floor(x));
  return mixColor(r[i]!, r[i + 1]!, x - i);
}

export const WHITE = hex('#ffffff');
export const SMOKE_RAMP = ramp(['#0e0c12', '#1d1a22', '#2e2a35', '#433e4b', '#5c5664', '#7b7484']);
export const DUST_RAMP = ramp(['#1c1610', '#33281c', '#4f3f2c', '#6e5a40', '#927a58', '#b89f78', '#dcc8a2']);
export const HEAL_RAMP = ramp(['#08201a', '#0f3f2c', '#17663e', '#24924e', '#3ec466', '#7ee88a', '#c8ffc4', '#ffffff']);
export const WARD_RAMP = ramp(['#0a1630', '#16356b', '#265fa8', '#4294dc', '#7cc8ff', '#cceeff', '#ffffff']);
export const CRIT_RAMP = ramp(['#3a0e10', '#9e2618', '#e6601e', '#ffab30', '#ffe47a', '#ffffff']);
export const FIST_RAMP = ramp(['#241c14', '#524030', '#8c7254', '#c9ae88', '#f0dec0', '#ffffff']);

/** 全量 11 种战斗元素色带（参考 patch-gg/pixelfx PAL，暗部偏深冷、高光偏暖白）。 */
export const ELEMENT_PALETTES: Record<FxElement, ColorRamp> = {
  physical: ramp(['#1c2230', '#2e3648', '#4a5468', '#6e7a90', '#9aa6ba', '#d0d8e6', '#ffffff']),
  fire: ramp(['#1f0b10', '#4a1118', '#8c1d1c', '#cc3a1a', '#f2701f', '#ffae35', '#ffe27a', '#fff8d6']),
  cold: ramp(['#0c1430', '#162c5c', '#1f4f94', '#2f7fcc', '#58b4ec', '#9bdcff', '#d8f4ff', '#ffffff']),
  lightning: ramp(['#0a0f2e', '#172a78', '#2550d0', '#3f8cff', '#7cc8ff', '#c8f0ff', '#ffffff']),
  thunder: ramp(['#140a26', '#2b185c', '#4c329e', '#7658d8', '#a890ff', '#dcd2ff', '#ffffff']),
  acid: ramp(['#0d1a0c', '#173a14', '#2d6e18', '#52a81e', '#86db34', '#c2ff68', '#eeffb8']),
  poison: ramp(['#0c1710', '#163620', '#235c2c', '#3b8836', '#65b848', '#9ee06e', '#d6ffad']),
  force: ramp(['#140a26', '#2b1252', '#481c88', '#6b2cc0', '#9a48ec', '#c684ff', '#ecc8ff', '#ffffff']),
  necrotic: ramp(['#050308', '#0f0a18', '#1c1230', '#2c1a4a', '#432468', '#66369c', '#985cd0', '#d0a8ff']),
  radiant: ramp(['#2a1c08', '#5a3e10', '#9a6c18', '#d8a428', '#ffd84a', '#fff09a', '#fffbe6', '#ffffff']),
  psychic: ramp(['#1a0516', '#3d0a33', '#701560', '#b0228f', '#f53cd1', '#ff86e6', '#ffd2f6', '#ffffff']),
};

export function paletteFor(element: FxElement, style?: HitStyle): ColorRamp {
  if (element === 'physical' && style === 'fist') return FIST_RAMP;
  return ELEMENT_PALETTES[element];
}
