import type { FeedbackCue, HitStyle } from './feedback.js';

/** 表现指令到本地音效 id 的映射；音量为 0 时由 AudioController 自然静音。 */
const elementSfx: Record<string, string> = {
  fire: 'fx_fire', cold: 'fx_frost', lightning: 'fx_spark', thunder: 'fx_spark',
  acid: 'fx_acid', poison: 'fx_acid', force: 'fx_force', necrotic: 'fx_necrotic',
  radiant: 'fx_radiant', psychic: 'fx_force',
};
const swings: Record<HitStyle, string> = { fist: 'fx_punch', melee: 'fx_sword_swing', ranged: 'fx_arrow', spell: 'fx_cast' };
const impacts: Record<HitStyle, string> = { fist: 'fx_fist_impact', melee: 'fx_sword_impact', ranged: 'fx_arrow_impact', spell: 'fx_force' };

export function sfxFor(cue: FeedbackCue): string | undefined {
  switch (cue.kind) {
    case 'swing':
      if (!cue.hit) return cue.style === 'spell' ? 'fx_cast' : 'fx_whiff';
      return swings[cue.style];
    case 'impact': return cue.critical ? 'fx_crit' : elementSfx[cue.element] ?? impacts[cue.style];
    case 'save': return cue.success ? 'fx_save' : 'fx_fail';
    case 'heal': return 'fx_heal';
    case 'ward': return 'fx_ward';
    case 'down': return 'fx_down';
  }
}
