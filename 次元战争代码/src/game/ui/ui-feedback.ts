/** 全局 UI 2× 像素点击特效（金色星芒 / 冰蓝细环 / 菱形科技）与方案 2 专用短音效联动层。 */
import type { ClickFxStyle } from '../settings.js';
import { reducedMotion } from './battle-fx.js';
import { mulberry32, TAU } from './pixelfx/core-math.js';
import { element } from './elements.js';

export type UiSfxId = 'ui_click' | 'ui_confirm' | 'ui_cancel' | 'ui_deny';

type ActiveClickFx = {
  x: number;
  y: number;
  style: Exclude<ClickFxStyle, 'off'>;
  born: number;
  life: number;
  motes: { angle: number; dist: number }[];
};

const PIXEL_SCALE = 2;
const PALETTES: Record<Exclude<ClickFxStyle, 'off'>, readonly [string, string, string]> = {
  gold: ['#fffbe6', '#ffe066', '#d8b45a'],
  ice: ['#ffffff', '#9be0ff', '#3b9be8'],
  diamond: ['#ffffff', '#e8c4ff', '#8b5cf6'],
};

/**
 * 根据被点击 DOM 节点的语义与状态，自动归类方案 2 四段专用 UI 音效。
 * 返回 undefined 时表示无需额外播放 UI 音效（例如点击无交互纯空白处或文本输入框内部选字）。
 */
export function classifyUiClickSfx(target: EventTarget | null): UiSfxId | undefined {
  if (!(target instanceof Element)) return undefined;
  const blocked = target.closest('button:disabled, [aria-disabled="true"], .locked, [data-locked="true"]');
  if (blocked) return 'ui_deny';

  const control = target.closest('button, select, input[type="range"], [role="button"], .level-card, .map-node');
  if (control) {
    const testid = (control instanceof HTMLElement ? control.dataset.testid : '') ?? '';
    const text = (control.textContent ?? '').trim();
    if (
      /cancel|back|close/.test(testid)
      || control.classList.contains('popup-close')
      || /^(取消|返回|关闭|放弃)/.test(text)
    ) {
      return 'ui_cancel';
    }
    if (
      /confirm|menu-new|menu-continue|slot-|choice-|option-/.test(testid)
      || control.classList.contains('level-card')
      || control.classList.contains('choice-button')
      || control.classList.contains('option-button')
      || /^(确认|开始|继续|读取|覆盖|进入)/.test(text)
    ) {
      return 'ui_confirm';
    }
    return 'ui_click';
  }
  // 剧情推进点击画面或战棋选格给予轻点反馈
  if (target.closest('.player-stage, .dialogue-box, .battle-hit-grid')) return 'ui_click';
  return undefined;
}

export class UiFeedbackLayer {
  private readonly canvas = element('canvas', 'ui-click-fx');
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly root: HTMLElement;
  private readonly onSfx: (id: UiSfxId) => void;
  private readonly onUnlock: () => void;
  private style: ClickFxStyle = 'gold';
  private clicks: ActiveClickFx[] = [];
  private seq = 1;
  private frame?: number;
  private disposed = false;

  constructor(root: HTMLElement, onSfx: (id: UiSfxId) => void, onUnlock: () => void) {
    this.root = root;
    this.onSfx = onSfx;
    this.onUnlock = onUnlock;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.dataset.uiFeedback = 'true';
    this.ctx = this.canvas.getContext('2d');
    this.root.append(this.canvas);
    this.syncSize();
    this.root.addEventListener('pointerdown', this.onPointerDown, true);
    window.addEventListener('resize', this.syncSize);
  }

  setStyle(style: ClickFxStyle): void {
    this.style = style;
    this.canvas.dataset.clickFxStyle = style;
    if (style === 'off') {
      this.clicks = [];
      this.clearCanvas();
    }
  }

  get currentStyle(): ClickFxStyle {
    return this.style;
  }

  /** 在指定控件中心立刻预览当前点击特效（供设置页切换样式时即时反馈）。 */
  previewOnSelector(selector: string): void {
    if (this.disposed || this.style === 'off' || reducedMotion()) return;
    const el = this.root.querySelector<HTMLElement>(selector);
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.spawn(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, this.style);
  }

  private syncSize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, Math.floor((window.innerWidth || 1280) / PIXEL_SCALE));
    const h = Math.max(1, Math.floor((window.innerHeight || 720) / PIXEL_SCALE));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (this.disposed || event.button !== 0) return;
    this.onUnlock();
    const sfx = classifyUiClickSfx(event.target);
    if (sfx) this.onSfx(sfx);
    if (this.style !== 'off' && !reducedMotion()) {
      this.spawn(event.clientX, event.clientY, this.style);
    }
  };

  /** 在视口坐标 (clientX, clientY) 处生成一次 2× 像素点击反馈。 */
  spawn(clientX: number, clientY: number, style: Exclude<ClickFxStyle, 'off'>): void {
    this.syncSize();
    const rng = mulberry32(this.seq++ * 2654435761 + Math.round(clientX * 7 + clientY * 13));
    const motes = Array.from({ length: 6 }, (_, i) => ({
      angle: (i / 6) * TAU + (rng() - 0.5) * 0.35,
      dist: 9 + rng() * 6,
    }));
    this.clicks.push({
      x: clientX / PIXEL_SCALE,
      y: clientY / PIXEL_SCALE,
      style,
      born: performance.now(),
      life: 260,
      motes,
    });
    if (this.frame === undefined) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.frame = undefined;
    if (this.disposed || !this.ctx) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.clicks = this.clicks.filter(item => now - item.born < item.life);
    for (const item of this.clicks) this.drawItem(ctx, item, now);
    if (this.clicks.length > 0) this.frame = requestAnimationFrame(this.tick);
  };

  private drawItem(ctx: CanvasRenderingContext2D, item: ActiveClickFx, now: number): void {
    const u = Math.max(0, Math.min(1, (now - item.born) / item.life));
    const ease = 1 - Math.pow(1 - u, 3);
    const pal = PALETTES[item.style];
    const col = u < 0.25 ? pal[0] : u < 0.65 ? pal[1] : pal[2];
    const px = (x: number, y: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
    };

    if (u < 0.45) {
      const arm = Math.round((1 - u / 0.45) * 5);
      for (let d = -arm; d <= arm; d++) {
        px(item.x + d, item.y, pal[0]);
        px(item.x, item.y + d, pal[0]);
      }
    }

    const rad = 2 + ease * 11;
    if (item.style === 'diamond') {
      const r = Math.round(rad);
      for (let i = 0; i <= r; i++) {
        px(item.x + i, item.y - (r - i), col);
        px(item.x + i, item.y + (r - i), col);
        px(item.x - i, item.y - (r - i), col);
        px(item.x - i, item.y + (r - i), col);
      }
    } else {
      const steps = Math.max(16, Math.round(rad * 6));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * TAU;
        px(item.x + Math.cos(a) * rad, item.y + Math.sin(a) * rad, col);
      }
    }

    if (item.style !== 'ice' || u < 0.75) {
      const moteColor = u < 0.5 ? pal[0] : pal[1];
      for (const m of item.motes) {
        const d = 2 + ease * m.dist;
        px(item.x + Math.cos(m.angle) * d, item.y + Math.sin(m.angle) * d, moteColor);
      }
    }
  }

  private clearCanvas(): void {
    if (this.frame !== undefined) { cancelAnimationFrame(this.frame); this.frame = undefined; }
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  dispose(): void {
    this.disposed = true;
    this.clearCanvas();
    this.root.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('resize', this.syncSize);
    this.canvas.remove();
  }
}
