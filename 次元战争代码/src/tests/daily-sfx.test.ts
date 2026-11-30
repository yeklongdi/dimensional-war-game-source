import { describe, expect, it } from 'vitest';
import type { LocationId } from '../content/map-locations.js';
import { startLoop } from '../game/loop/progress.js';
import { finishLoopStory, loopToken, reduceLoopRoute, showLoop } from '../game/loop/route.js';
import type { LoopCheckpoint, LoopIntent } from '../game/loop/types.js';
import { emptyState } from '../game/state.js';
import type { GameState, Transition } from '../game/state.js';
import { storyLibrary } from '../game/story/library.js';

function city(slot: LoopCheckpoint['slot'] = 'after_school', location: LocationId = 'high_school') {
  const loop: LoopCheckpoint = { ...startLoop(42), phase: { kind: 'city' }, slot };
  const state = showLoop(emptyState(), loop).state;
  state.map = { ...state.map!, selected: location, popupOpen: true };
  return state;
}
const act = (state: GameState, intent: LoopIntent) =>
  reduceLoopRoute(state, { type: 'loop', token: loopToken(state), intent }, storyLibrary);
const cues = (transition: Transition) => transition.effects.filter(effect => effect.kind === 'sfx' && effect.id === 'daily_advance');

describe('耗时行动的日程提示', () => {
  it('日常、调查、打工和家中短休各响一次', () => {
    expect(cues(act(city(), { kind: 'event', id: 'social' }))).toHaveLength(1);
    expect(cues(act(city(), { kind: 'event', id: 'intel' }))).toHaveLength(1);
    expect(cues(act(city('evening', 'school_road'), { kind: 'event', id: 'job' }))).toHaveLength(1);
    expect(cues(act(city('after_school', 'grandma_home'), { kind: 'rest', rest: 'short' }))).toHaveLength(1);
  });
  it('购买、失败、过期请求和进入巡逻部署均不发时段音', () => {
    const state = city();
    expect(cues(act(state, { kind: 'buy', id: 'healing_potion' }))).toHaveLength(0);
    expect(cues(act(state, { kind: 'event', id: 'job' }))).toHaveLength(0);
    expect(cues(act(state, { kind: 'event', id: 'school_patrol' }))).toHaveLength(0);
    expect(cues(reduceLoopRoute(state, { type: 'loop', token: '旧', intent: { kind: 'skip_day' } }, storyLibrary))).toHaveLength(0);
  });
  it('长休进入过场时只响一次，过场读完跨日时不重复', () => {
    const night = act(city('night', 'grandma_home'), { kind: 'sleep' });
    expect(night.state.postPrologue?.phase).toEqual({ kind: 'interlude', moment: 'night' });
    expect(cues(night)).toHaveLength(1);
    const dawn = act(night.state, { kind: 'ack' });
    expect(dawn.state.postPrologue?.day).toBe(2); expect(cues(dawn)).toHaveLength(0);
  });
  it('有独立故事的活动只在实际扣除时段的那一端提示', () => {
    const state = city(); state.flags.prologue_4_complete = true;
    const enter = act(state, { kind: 'event', id: 'vtuber_bond1' });
    expect(enter.state.sceneId).toBe('v101'); expect(cues(enter)).toHaveLength(1);
    expect(cues(finishLoopStory(enter.state, storyLibrary))).toHaveLength(0);
    const late = city('night', 'old_warehouse');
    late.flags.thief_invitation_received = true; late.flags.prologue_4_complete = true;
    const thief = act(late, { kind: 'event', id: 'thief_bond1' });
    expect(thief.state.sceneId).toBe('t101'); expect(cues(thief)).toHaveLength(0);
    const done = { ...thief.state, sceneId: 't103', waiting: { kind: 'end' as const, token: '', origin: { nodeIndex: 0 } },
      postPrologue: { ...thief.state.postPrologue!, storyScene: 't103' as const } };
    expect(cues(finishLoopStory(done, storyLibrary))).toHaveLength(1);
  });
});
