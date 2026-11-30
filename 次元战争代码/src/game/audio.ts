import { bgmBindings, sfxBindings } from './story/config.js';
import type { Settings } from './settings.js';

type Failure = (id: string, message: string) => void;
type Voice = { sound: HTMLAudioElement; id: string; priority: number };
const maxVoices = 8;
const priority: Readonly<Record<string, number>> = {
  ui_click: 0, fx_select: 0, fx_whiff: 0,
  fx_down: 3, fx_crit: 3, fx_heal: 2, fx_ward: 2, daily_advance: 2, ui_confirm: 2,
  sfx_metal_collision: 2,
};

/** 音频是 IO 适配器；剧情中的音乐 id 仍由 GameState 管理。 */
export class AudioController {
  readonly element = document.createElement('audio');
  private unlocked = false;
  private generation = 0;
  private desiredId = '';
  private desiredUrl = '';
  private readonly pool: HTMLAudioElement[] = [];
  private readonly active = new Map<HTMLAudioElement, Voice>();
  private readonly fail: Failure;
  private disposed = false;
  private bgmGain = 65;
  private sfxGain = 100;
  private envelope = 0;
  private duckGain = 1;
  private duckRevision = 0;

  constructor(fail: Failure) {
    this.fail = fail;
    this.element.loop = true;
    this.element.preload = 'auto';
    this.element.volume = 0;
    this.element.dataset.testid = 'bgm-player';
    this.element.dataset.audioState = 'locked';
  }

  unlock() {
    if (this.disposed) return;
    this.unlocked = true;
    if (this.element.getAttribute('src') && this.element.paused) void this.play(this.generation);
  }
  setSettings(settings: Settings) {
    this.bgmGain = settings.bgm; this.sfxGain = settings.sfx;
    if (!this.sfxGain && this.active.size) this.stopSfx();
    this.applyBgmVolume();
    for (const sound of this.active.keys()) sound.volume = this.sfxGain / 100;
  }

  private applyBgmVolume() {
    this.element.volume = this.envelope * this.duckGain * this.bgmGain / 100;
    this.element.dataset.actualVolume = String(this.element.volume);
    this.element.dataset.userVolume = String(this.bgmGain);
    this.element.dataset.envelope = String(this.envelope);
  }

  private clearDuck() {
    this.duckRevision++; this.duckGain = 1; this.applyBgmVolume();
  }

  private duckForCollision() {
    if (!this.desiredUrl || this.element.paused || !this.bgmGain) return;
    const revision = ++this.duckRevision, start = performance.now(), initial = this.duckGain;
    const floor = 10 ** (-3.5 / 20);
    const frame = (now: number) => {
      if (revision !== this.duckRevision) return;
      const age = Math.max(0, now - start);
      this.duckGain = age < 55 ? initial + (floor - initial) * age / 55
        : floor + (1 - floor) * Math.min(1, Math.max(0, (age - 110) / 390));
      this.applyBgmVolume();
      if (age < 500) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  setBgm(id: string) {
    if (this.disposed) return;
    const url = bgmBindings[id] ?? '';
    this.desiredId = id;
    this.element.dataset.assetId = id;
    if (this.desiredUrl === url) return;
    this.desiredUrl = url;
    this.clearDuck();
    const generation = ++this.generation;
    void this.switchBgm(url, generation);
  }

  private async switchBgm(url: string, generation: number) {
    if (!this.element.paused) await this.fade(0, generation);
    if (generation !== this.generation) return;
    this.element.pause();
    this.envelope = 0; this.applyBgmVolume();
    if (!url) {
      this.element.removeAttribute('src');
      this.element.load();
      this.element.dataset.audioState = 'silent';
      return;
    }
    this.element.src = url;
    this.element.onerror = () => {
      if (!this.disposed && generation === this.generation) this.fail(this.desiredId, `音频 ${this.desiredId} 无法读取，静默处理。`);
    };
    this.element.load();
    if (this.unlocked) await this.play(generation);
  }

  private async play(generation: number) {
    try {
      await this.element.play();
      if (generation !== this.generation) return;
      this.element.dataset.audioState = 'playing';
      await this.fade(1, generation);
    } catch (error) {
      if (generation !== this.generation) return;
      if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError')) {
        this.element.dataset.audioState = 'waiting-for-gesture';
      } else {
        this.element.dataset.audioState = 'silent';
        this.fail(this.desiredId, `音频 ${this.desiredId} 播放失败，静默处理。`);
      }
    }
  }

  private fade(target: number, generation: number): Promise<void> {
    const initial = this.envelope;
    const start = performance.now();
    return new Promise(resolve => {
      const tick = (now: number) => {
        if (generation !== this.generation) return resolve();
        const progress = Math.min(1, (now - start) / 500);
        this.envelope = Math.max(0, Math.min(1, initial + (target - initial) * progress));
        this.applyBgmVolume();
        if (progress === 1) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  private takeVoice(url: string, rank: number) {
    const idle = this.pool.filter(sound => !this.active.has(sound));
    if (idle.length) return idle.find(sound => sound.getAttribute('src') === url) ?? idle[0];
    if (this.pool.length < maxVoices) {
      const sound = new Audio();
      this.pool.push(sound);
      return sound;
    }
    let oldest: Voice | undefined;
    for (const voice of this.active.values()) {
      if (!oldest || voice.priority < oldest.priority) oldest = voice;
    }
    if (!oldest || oldest.priority > rank) return;
    this.release(oldest); oldest.sound.pause();
    return oldest.sound;
  }

  private release(voice: Voice) {
    if (this.active.get(voice.sound) !== voice) return;
    this.active.delete(voice.sound);
    voice.sound.onended = null; voice.sound.onerror = null;
  }

  playSfx(id: string, speed = 1) {
    const url = sfxBindings[id];
    if (!url || !this.unlocked || !this.sfxGain || this.disposed || document.hidden) return;
    const rank = priority[id] ?? 1, sound = this.takeVoice(url, rank);
    if (!sound) return;
    const voice: Voice = { sound, id, priority: rank };
    this.active.set(sound, voice);
    if (sound.getAttribute('src') !== url || sound.error) sound.src = url;
    else sound.currentTime = 0;
    sound.playbackRate = speed; sound.preservesPitch = true; sound.volume = this.sfxGain / 100;
    sound.onended = () => { if (sound.ended) this.release(voice); };
    const failed = () => {
      if (this.active.get(sound) !== voice) return;
      this.release(voice);
      this.fail(id, `音效 ${id} 无法读取，静默处理。`);
    };
    sound.onerror = () => { if (sound.error) failed(); };
    void sound.play().then(() => {
      if (id === 'sfx_metal_collision' && this.active.get(sound) === voice) this.duckForCollision();
    }, () => { if (sound.error) failed(); else this.release(voice); });
  }

  stopSfx(keepConfirmation = false) {
    for (const voice of this.active.values()) {
      if (keepConfirmation && voice.id === 'ui_confirm') continue;
      this.release(voice); voice.sound.pause();
    }
    this.clearDuck();
  }
  resetSession(keepConfirmation = false) {
    this.generation++; this.stopSfx(keepConfirmation); this.desiredId = ''; this.desiredUrl = '';
    this.element.onerror = null; this.element.pause(); this.element.removeAttribute('src'); this.element.load();
    this.envelope = 0; this.applyBgmVolume(); this.element.dataset.assetId = ''; this.element.dataset.audioState = 'silent';
  }
  dispose() {
    this.disposed = true; this.generation++;
    this.stopSfx();
    for (const sound of this.pool) { sound.removeAttribute('src'); sound.load(); }
    this.pool.length = 0;
    this.element.pause(); this.element.removeAttribute('src'); this.element.load(); this.element.remove();
  }
}
