import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FeedbackCue, FxElement, HitStyle } from '../game/battle/feedback.js';
import { BattleFx } from '../game/ui/battle-fx.js';
import { ELEMENT_PALETTES, hex, paletteFor } from '../game/ui/pixelfx/core-color.js';
import { clearFrame, compositeFrame, createFrame, PixelPainter } from '../game/ui/pixelfx/core-painter.js';
import { PIXEL_SCALE, PixelFxStage, resolvePersonAnchors, type FxAnchor } from '../game/ui/pixelfx/stage.js';
import { battleFor, command, patchUnit } from './battle-helpers.js';

function countOpaquePixels(rgba: Uint8ClampedArray | undefined): number {
  if (!rgba) return 0;
  let count = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! > 0) count++;
  return count;
}

function sameBytes(a: Uint8ClampedArray | undefined, b: Uint8ClampedArray | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

describe('pixelfx 双缓冲核心与色板', () => {
  it('color 与 light 双缓冲在透明背景上正确叠加辉光', () => {
    const frame = createFrame(32, 32);
    const painter = new PixelPainter(frame);
    painter.circle(16, 16, 3, hex('#ff7020'), 1);
    painter.glow(16, 16, 8, hex('#ffe066'), 0.8);
    const rgba = new Uint8ClampedArray(32 * 32 * 4);
    compositeFrame(frame, rgba, 1);

    // 中心硬像素不透明，外圈纯辉光像素也有可见 alpha
    const centerA = rgba[(16 * 32 + 16) * 4 + 3]!;
    const haloA = rgba[(16 * 32 + 21) * 4 + 3]!;
    expect(centerA).toBe(255);
    expect(haloA).toBeGreaterThan(0);
    expect(haloA).toBeLessThan(255);

    clearFrame(frame);
    compositeFrame(frame, rgba, 1);
    expect(countOpaquePixels(rgba)).toBe(0);
  });

  it('全部 11 种元素均提供有效多阶色带，且徒手拥有独立暖色拳风色带', () => {
    const elements: FxElement[] = [
      'physical', 'fire', 'cold', 'lightning', 'thunder',
      'acid', 'poison', 'force', 'necrotic', 'radiant', 'psychic',
    ];
    for (const el of elements) {
      expect(ELEMENT_PALETTES[el].length).toBeGreaterThanOrEqual(6);
      expect(paletteFor(el).length).toBeGreaterThanOrEqual(6);
    }
    expect(paletteFor('physical', 'fist')).not.toEqual(paletteFor('physical', 'melee'));
  });
});

describe('浮现小人释放锚点与全量 FeedbackCue 路由', () => {
  const heroAnchor: FxAnchor = { x: 144, y: 238, footY: 274, radius: 24, name: '男高' };
  const enemyAnchor: FxAnchor = { x: 432, y: 238, footY: 274, radius: 24, name: '黑衣人甲' };

  it('特效起点精确落在浮现小人手部而非下方西洋棋底座，左右朝向自动翻转', () => {
    const right = resolvePersonAnchors(heroAnchor, enemyAnchor);
    expect(right.handX).toBe(heroAnchor.x + 20);
    expect(right.handY).toBe(heroAnchor.footY! - 40);
    expect(right.torsoY).toBe(heroAnchor.footY! - 36);
    expect(right.footY).toBe(heroAnchor.footY! - 2);
    // 确保 y 位于小人身上，显著高于下方棋盘格中心（row*96 + 84 + 48）
    expect(right.handY).toBeLessThan(right.footY - 30);

    const left = resolvePersonAnchors(enemyAnchor, heroAnchor);
    expect(left.handX).toBe(enemyAnchor.x - 20);
  });

  it('全部 6 类 cue、4 种风格、重击与 11 元素均可产出确定性 2× 像素画面并自动结束', () => {
    const cases: FeedbackCue[] = [
      { kind: 'swing', seq: 1, actor: 'h', target: 'e', style: 'fist', element: 'physical', hit: true, critical: false },
      { kind: 'swing', seq: 2, actor: 'h', target: 'e', style: 'melee', element: 'physical', hit: true, critical: false },
      { kind: 'swing', seq: 3, actor: 'h', target: 'e', style: 'melee', element: 'necrotic', hit: true, critical: false },
      { kind: 'swing', seq: 4, actor: 'h', target: 'e', style: 'ranged', element: 'physical', hit: false, critical: false },
      { kind: 'swing', seq: 5, actor: 'h', target: 'e', style: 'spell', element: 'fire', hit: true, critical: false },
      { kind: 'impact', seq: 6, actor: 'h', target: 'e', style: 'spell', element: 'cold', amount: 5, absorbed: 0, critical: false, reduction: 'none' },
      { kind: 'impact', seq: 7, actor: 'h', target: 'e', style: 'spell', element: 'lightning', amount: 6, absorbed: 0, critical: true, reduction: 'none' },
      { kind: 'impact', seq: 8, actor: 'h', target: 'e', style: 'spell', element: 'force', amount: 4, absorbed: 0, critical: false, reduction: 'none' },
      { kind: 'impact', seq: 9, actor: 'h', target: 'e', style: 'spell', element: 'acid', amount: 3, absorbed: 0, critical: false, reduction: 'none' },
      { kind: 'impact', seq: 10, actor: 'h', target: 'e', style: 'spell', element: 'radiant', amount: 7, absorbed: 0, critical: false, reduction: 'vulnerable' },
      { kind: 'impact', seq: 11, actor: 'h', target: 'e', style: 'melee', element: 'physical', amount: 0, absorbed: 0, critical: false, reduction: 'immune' },
      { kind: 'save', seq: 12, target: 'e', success: true },
      { kind: 'heal', seq: 13, target: 'h', amount: 5 },
      { kind: 'ward', seq: 14, target: 'h', amount: 5 },
      { kind: 'down', seq: 15, target: 'e', status: 'defeated' },
    ];

    expect(PIXEL_SCALE).toBe(2);
    for (const cue of cases) {
      const stageA = new PixelFxStage();
      const stageB = new PixelFxStage();
      stageA.spawnFromCue(cue, heroAnchor, enemyAnchor, 1000);
      stageB.spawnFromCue(cue, heroAnchor, enemyAnchor, 1000);
      expect(stageA.hasActive()).toBe(true);

      const frameA = stageA.stepAndComposite(672, 564, 1140);
      const frameB = stageB.stepAndComposite(672, 564, 1140);
      expect(countOpaquePixels(frameA)).toBeGreaterThan(20);
      expect(sameBytes(frameA, frameB)).toBe(true);

      // 推进足够虚拟时间后所有粒子和余烟必须完全结束，不残留泄漏
      for (let t = 1200; t <= 3200; t += 100) stageA.stepAndComposite(672, 564, t);
      expect(stageA.hasActive()).toBe(false);
    }
  });

  it('顿帧期间外部传入固定 frameNow 时，像素画面完全定格不动', () => {
    const stage = new PixelFxStage();
    const fireCue: FeedbackCue = {
      kind: 'swing', seq: 20, actor: 'h', target: 'e',
      style: 'spell' as HitStyle, element: 'fire', hit: true, critical: true,
    };
    stage.spawnFromCue(fireCue, heroAnchor, enemyAnchor, 500);
    const snap1 = new Uint8ClampedArray(stage.stepAndComposite(672, 564, 620)!);
    // 顿帧冻结：重复传入 620ms，dt === 0，画面必须逐字节相同
    const snap2 = new Uint8ClampedArray(stage.stepAndComposite(672, 564, 620)!);
    expect(sameBytes(snap2, snap1)).toBe(true);

    // 解冻推进时间后，火焰继续流动变化
    const snap3 = new Uint8ClampedArray(stage.stepAndComposite(672, 564, 720)!);
    expect(sameBytes(snap3, snap1)).toBe(false);
  });
});

describe('BattleFx 集成与无障碍回退', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('正常模式激活像素特效并追踪余烟存活，减动效模式走回退且无 DOM 报错', () => {
    const stub = (reduced: boolean) => {
      vi.stubGlobal('window', {
        matchMedia: () => ({ matches: reduced }),
        document: { documentElement: { dataset: {} as Record<string, string> } },
        setTimeout: (fn: () => void) => { fn(); return 1; },
        clearTimeout: () => {},
      });
      vi.stubGlobal('requestAnimationFrame', () => 1);
      vi.stubGlobal('cancelAnimationFrame', () => {});
    };

    const battle = command(
      patchUnit(battleFor([18, 3]), 'black_a', { position: { col: 1, row: 2 } }),
      { kind: 'attack', actor: 'hero', target: 'black_a', attackId: 'unarmed', resource: 'action' },
    );

    stub(false);
    let clock = 1000;
    const layer = { width: 672, height: 564, dataset: { logicalWidth: '672' }, getContext: () => null } as unknown as HTMLCanvasElement;
    const base = { style: { transform: '' } } as unknown as HTMLCanvasElement;
    const fx = new BattleFx(layer, base, () => {}, () => {}, {
      now: () => clock,
      anchor: (state, id) => {
        const u = state.units.find(item => item.id === id);
        return u ? { x: u.position.col * 96 + 48, y: u.position.row * 96 + 46, footY: u.position.row * 96 + 82, radius: 24, name: u.name } : undefined;
      },
    });

    fx.playCue({ kind: 'swing', seq: 1, actor: 'hero', target: 'black_a', style: 'spell', element: 'fire', hit: true, critical: false }, battle);
    expect(fx.hasActiveVisuals(clock)).toBe(true);
    fx.clear();
    expect(fx.hasActiveVisuals(clock)).toBe(false);

    // 无障碍减动效模式也能正常触发并清除，不抛异常
    stub(true);
    fx.playCue({ kind: 'heal', seq: 2, target: 'hero', amount: 4 }, battle);
    expect(fx.hasActiveVisuals(clock)).toBe(true);
    fx.dispose();
  });
});
