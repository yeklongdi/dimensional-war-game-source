/** 2× 精细像素缓冲舞台：统一管理离屏双缓冲合成、虚拟时钟步进与 FeedbackCue 路由。 */
import type { FeedbackCue } from '../../battle/feedback.js';
import { paletteFor } from './core-color.js';
import { clearFrame, compositeFrame, createFrame, PixelPainter, type PixelFrame } from './core-painter.js';
import type { PixelFxInstance } from './core-sim.js';
import { createClawSwipe, createFistImpact, createRangedTracer, createSwordSlash } from './fx-melee.js';
import { createArcaneMissile, createFireJet, createFrostBurst, createLightningArc, createRadiantBurst, createToxicSplash } from './fx-spells.js';
import { createCritBurst, createDownDissolve, createHealPillar, createWardShield } from './fx-status.js';

export const PIXEL_SCALE = 2;

export type FxAnchor = {
  x: number;
  y: number;
  footY?: number;
  radius: number;
  name: string;
};

export type AnchorPoints = {
  handX: number;
  handY: number;
  torsoX: number;
  torsoY: number;
  footX: number;
  footY: number;
};

/**
 * 计算浮现小人（或传统棋子回退）在 fxLayer 逻辑空间中的手部／躯干／脚底三类锚点。
 * 当提供 footY（BattleChoreography 模式）时，保证所有出招严格从小人手部发出、命中对方小人躯干。
 */
export function resolvePersonAnchors(actor: FxAnchor, towards?: FxAnchor): AnchorPoints {
  const footX = actor.x;
  const footY = actor.footY !== undefined ? actor.footY - 2 : actor.y + 18;
  const torsoX = actor.x;
  const torsoY = actor.footY !== undefined ? actor.footY - 36 : actor.y;
  const dx = towards ? towards.x - actor.x : 1;
  const dir = dx < 0 ? -1 : 1;
  const handOffset = actor.footY !== undefined ? 20 : 12;
  const handX = actor.x + dir * handOffset;
  const handY = actor.footY !== undefined ? actor.footY - 40 : actor.y - 4;
  return { handX, handY, torsoX, torsoY, footX, footY };
}

export class PixelFxStage {
  private instances: PixelFxInstance[] = [];
  private frame: PixelFrame = createFrame(336, 282);
  private painter: PixelPainter = new PixelPainter(this.frame);
  private offscreen?: HTMLCanvasElement;
  private offCtx?: CanvasRenderingContext2D | null;
  private imageData?: ImageData;
  private fallbackRgba?: Uint8ClampedArray;
  private lastNow?: number;

  hasActive(): boolean {
    return this.instances.length > 0;
  }

  activeCount(): number {
    return this.instances.length;
  }

  clear(): void {
    this.instances = [];
    this.lastNow = undefined;
    clearFrame(this.frame);
  }

  /** 将一条结构化战斗表现指令路由为对应的 pixelfx 实例，严格锚定到小人坐标。 */
  spawnFromCue(cue: FeedbackCue, actor: FxAnchor | undefined, target: FxAnchor | undefined, now: number): void {
    if (this.lastNow === undefined) this.lastNow = now;
    const seed = cue.seq * 2654435761 + 17;

    if (cue.kind === 'swing') {
      if (!actor || !target) return;
      const a = resolvePersonAnchors(actor, target);
      const b = resolvePersonAnchors(target, actor);
      const spec = {
        sx: a.handX / PIXEL_SCALE, sy: a.handY / PIXEL_SCALE,
        tx: b.torsoX / PIXEL_SCALE, ty: b.torsoY / PIXEL_SCALE,
        ramp: paletteFor(cue.element, cue.style),
        seed, hit: cue.hit, critical: cue.critical,
      };
      if (cue.style === 'fist') { this.instances.push(createFistImpact(spec)); return; }
      if (cue.style === 'ranged') { this.instances.push(createRangedTracer(spec)); return; }
      if (cue.style === 'melee') {
        this.instances.push(cue.element === 'necrotic' ? createClawSwipe(spec) : createSwordSlash(spec));
        return;
      }
      // spell 起手弹道按元素路由
      this.spawnSpell(cue.element, spec);
      return;
    }

    if (!target) return;
    const b = resolvePersonAnchors(target, actor);
    const a = actor ? resolvePersonAnchors(actor, target) : b;

    if (cue.kind === 'impact') {
      if (cue.reduction === 'immune') {
        this.instances.push(createWardShield(b.torsoX / PIXEL_SCALE, b.torsoY / PIXEL_SCALE, b.footY / PIXEL_SCALE, true, seed));
        return;
      }
      const spec = {
        sx: a.handX / PIXEL_SCALE, sy: a.handY / PIXEL_SCALE,
        tx: b.torsoX / PIXEL_SCALE, ty: b.torsoY / PIXEL_SCALE,
        ramp: paletteFor(cue.element, cue.style),
        seed: seed + 13, hit: true, critical: cue.critical,
      };
      if (cue.style === 'spell') {
        this.spawnSpell(cue.element, spec);
      } else if (cue.element === 'necrotic') {
        this.instances.push(createClawSwipe(spec));
      } else if (cue.style === 'fist') {
        this.instances.push(createFistImpact(spec));
      } else if (cue.element !== 'physical') {
        this.spawnSpell(cue.element, spec);
      } else {
        this.instances.push(createRadiantBurst(spec));
      }
      if (cue.critical) {
        this.instances.push(createCritBurst(b.torsoX / PIXEL_SCALE, b.torsoY / PIXEL_SCALE, spec.ramp, seed + 53));
      }
      return;
    }

    if (cue.kind === 'heal') {
      this.instances.push(createHealPillar(b.footX / PIXEL_SCALE, b.footY / PIXEL_SCALE, seed));
      return;
    }
    if (cue.kind === 'ward') {
      this.instances.push(createWardShield(b.torsoX / PIXEL_SCALE, b.torsoY / PIXEL_SCALE, b.footY / PIXEL_SCALE, true, seed));
      return;
    }
    if (cue.kind === 'save') {
      this.instances.push(createWardShield(b.torsoX / PIXEL_SCALE, b.torsoY / PIXEL_SCALE, b.footY / PIXEL_SCALE, cue.success, seed));
      return;
    }
    // down
    this.instances.push(createDownDissolve(b.torsoX / PIXEL_SCALE, b.torsoY / PIXEL_SCALE, b.footY / PIXEL_SCALE, seed));
  }

  private spawnSpell(element: Extract<FeedbackCue, { kind: 'swing' | 'impact' }>['element'], spec: {
    sx: number; sy: number; tx: number; ty: number; ramp: ReturnType<typeof paletteFor>; seed: number; hit: boolean; critical?: boolean;
  }): void {
    switch (element) {
      case 'fire': this.instances.push(createFireJet(spec)); break;
      case 'cold': this.instances.push(createFrostBurst(spec)); break;
      case 'lightning': this.instances.push(createLightningArc(spec)); break;
      case 'force': this.instances.push(createArcaneMissile(spec)); break;
      case 'acid':
      case 'poison': this.instances.push(createToxicSplash(spec)); break;
      case 'necrotic': this.instances.push(createClawSwipe(spec)); break;
      default: this.instances.push(createRadiantBurst(spec)); break;
    }
  }

  /**
   * 仅推进并合成到帧缓冲（纯内存无 DOM 依赖，供单测和离屏渲染复用）。
   * 顿帧期间外部传入相同 frameNow -> dt = 0 -> 粒子自然定格。
   */
  stepAndComposite(logicalW: number, logicalH: number, frameNow: number): Uint8ClampedArray | undefined {
    const pw = Math.max(1, Math.ceil(logicalW / PIXEL_SCALE));
    const ph = Math.max(1, Math.ceil(logicalH / PIXEL_SCALE));
    if (this.frame.w !== pw || this.frame.h !== ph) {
      this.frame = createFrame(pw, ph);
      this.painter = new PixelPainter(this.frame);
      this.imageData = undefined;
      this.fallbackRgba = undefined;
      if (this.offscreen) {
        this.offscreen.width = pw;
        this.offscreen.height = ph;
      }
    }
    const dt = this.lastNow === undefined ? 0 : Math.max(0, (frameNow - this.lastNow) / 1000);
    this.lastNow = frameNow;
    if (!this.instances.length) return undefined;

    for (const fx of this.instances) fx.update(dt);
    this.instances = this.instances.filter(fx => !fx.done());
    if (!this.instances.length) return undefined;

    clearFrame(this.frame);
    this.painter.reset();
    for (const fx of this.instances) fx.draw(this.painter);

    const out = this.ensureRgbaBuffer(pw, ph);
    compositeFrame(this.frame, out, 1);
    return out;
  }

  /** 将 2× 像素缓冲关闭平滑缩放后叠画到主 fxLayer 上。 */
  render(ctx: CanvasRenderingContext2D, logicalW: number, logicalH: number, frameNow: number): void {
    const out = this.stepAndComposite(logicalW, logicalH, frameNow);
    if (!out) return;
    if (!this.offscreen || !this.offCtx || !this.imageData) return;
    this.offCtx.putImageData(this.imageData, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.offscreen, 0, 0, this.frame.w, this.frame.h, 0, 0, this.frame.w * PIXEL_SCALE, this.frame.h * PIXEL_SCALE);
    ctx.restore();
  }

  private ensureRgbaBuffer(pw: number, ph: number): Uint8ClampedArray {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      if (!this.offscreen) {
        this.offscreen = document.createElement('canvas');
        this.offscreen.width = pw;
        this.offscreen.height = ph;
        this.offCtx = this.offscreen.getContext('2d');
      }
      if (this.offCtx && !this.imageData) {
        this.imageData = this.offCtx.createImageData(pw, ph);
      }
      if (this.imageData) return this.imageData.data;
    }
    if (!this.fallbackRgba || this.fallbackRgba.length !== pw * ph * 4) {
      this.fallbackRgba = new Uint8ClampedArray(pw * ph * 4);
    }
    return this.fallbackRgba;
  }
}
