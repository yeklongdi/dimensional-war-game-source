import { describe, expect, it } from 'vitest';
import { sfxBindings } from '../game/story/config.js';
import { clickFxLabels, clickFxStyles } from '../game/settings.js';
import { classifyUiClickSfx } from '../game/ui/ui-feedback.js';

function fakeElement(opts: {
  selectorMatch?: Record<string, unknown>;
  testid?: string;
  text?: string;
  classes?: string[];
}) {
  const cls = new Set(opts.classes ?? []);
  return {
    dataset: opts.testid ? { testid: opts.testid } : {},
    textContent: opts.text ?? '',
    classList: { contains: (name: string) => cls.has(name) },
    closest: (selector: string) => {
      if (opts.selectorMatch && selector in opts.selectorMatch) return opts.selectorMatch[selector];
      return null;
    },
  };
}

describe('方案 2 专用 UI 音效资源与点击特效配置', () => {
  it('四段方案 2 专用 UI 音效均已登记在 sfxBindings', () => {
    for (const id of ['ui_click', 'ui_confirm', 'ui_cancel', 'ui_deny'] as const) {
      expect(sfxBindings[id]).toMatch(new RegExp(`/assets/audio/sfx/${id}\\.wav$`));
    }
  });

  it('设置项完整提供金色星芒、冰蓝细环、菱形科技与关闭四种选项', () => {
    expect(clickFxStyles).toEqual(['gold', 'ice', 'diamond', 'off']);
    expect(clickFxLabels).toEqual({ gold: '金色星芒', ice: '冰蓝细环', diamond: '菱形科技', off: '关闭' });
  });

  it('点击语义路由正确区分禁用、取消、确认与普通轻点', () => {
    const FakeEl = class {};
    const origElement = globalThis.Element;
    const origHtml = globalThis.HTMLElement;
    (globalThis as { Element: unknown }).Element = FakeEl;
    (globalThis as { HTMLElement: unknown }).HTMLElement = FakeEl;
    try {
      const make = (opts: Parameters<typeof fakeElement>[0]) => Object.assign(new FakeEl(), fakeElement(opts));
      const blocked = make({ selectorMatch: { 'button:disabled, [aria-disabled="true"], .locked, [data-locked="true"]': {} } });
      expect(classifyUiClickSfx(blocked as unknown as EventTarget)).toBe('ui_deny');

      const cancelBtn = make({ testid: 'system-back', text: '返回' });
      cancelBtn.closest = (s: string) => (s.includes('button, select') ? cancelBtn : null);
      expect(classifyUiClickSfx(cancelBtn as unknown as EventTarget)).toBe('ui_cancel');

      const confirmBtn = make({ testid: 'system-confirm', text: '确认' });
      confirmBtn.closest = (s: string) => (s.includes('button, select') ? confirmBtn : null);
      expect(classifyUiClickSfx(confirmBtn as unknown as EventTarget)).toBe('ui_confirm');

      const plainBtn = make({ testid: 'setting-click-fx', text: '点击特效' });
      plainBtn.closest = (s: string) => (s.includes('button, select') ? plainBtn : null);
      expect(classifyUiClickSfx(plainBtn as unknown as EventTarget)).toBe('ui_click');

      const storyArea = make({});
      storyArea.closest = (s: string) => (s.includes('.player-stage') ? storyArea : null);
      expect(classifyUiClickSfx(storyArea as unknown as EventTarget)).toBe('ui_click');
    } finally {
      (globalThis as { Element: unknown }).Element = origElement;
      (globalThis as { HTMLElement: unknown }).HTMLElement = origHtml;
    }
  });
});
