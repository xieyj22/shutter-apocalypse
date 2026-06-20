// src/audio.ts
/** 程序化音频:事件音效(SFX)+ 氛围 BGM。WebAudio 合成,零资产。 */

export interface AudioSettings {
  volume: number;   // 0..1 主音量
  muted: boolean;
}

export type SfxName =
  | 'shutter' | 'hit_enemy' | 'hit_player' | 'block' | 'enemy_death'
  | 'capture' | 'develop' | 'rest' | 'click' | 'map_select'
  | 'shop_buy' | 'event' | 'victory' | 'defeat';

export type BgmPhase = 'map' | 'combat' | 'campfire' | 'shop' | 'event' | 'none';

/** 可注入的存储抽象(测试用 fake;默认 globalThis.localStorage)。 */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AudioEngine {
  unlock(): void;
  playSfx(name: SfxName): void;
  setBgmPhase(phase: BgmPhase): void;
  setTension(t: number): void;
  setVolume(v: number): void;
  setMuted(m: boolean): void;
  getSettings(): AudioSettings;
  dispose(): void;
}

const KEY = 'sa.audio';
const DEFAULTS: AudioSettings = { volume: 0.6, muted: false };

function clamp01(v: number): number {
  // 越界或 NaN 视为无效 → 用缺省(与 loadSettings 的「字段类型错→缺省」语义一致)。
  if (Number.isNaN(v) || v < 0 || v > 1) return DEFAULTS.volume;
  return v;
}

function globalStorage(): SettingsStorage {
  const g = globalThis as unknown as { localStorage?: SettingsStorage };
  return g.localStorage ?? { getItem: () => null, setItem: () => {} };
}

export function loadSettings(storage: SettingsStorage = globalStorage()): AudioSettings {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      volume: typeof p.volume === 'number' ? clamp01(p.volume) : DEFAULTS.volume,
      muted: typeof p.muted === 'boolean' ? p.muted : DEFAULTS.muted,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: AudioSettings, storage: SettingsStorage = globalStorage()): void {
  try { storage.setItem(KEY, JSON.stringify(s)); } catch { /* 配额/不可用:忽略 */ }
}

function defaultCtxFactory(): AudioContext {
  const g = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) throw new Error('AudioContext unavailable');
  return new Ctor();
}

export interface CreateAudioOpts {
  settings?: AudioSettings;
  audioCtx?: AudioContext;
  audioCtxFactory?: () => AudioContext;
  storage?: SettingsStorage;
}

class AudioEngineImpl implements AudioEngine {
  private ctx: AudioContext | null;
  private master: GainNode | null = null;
  private unlocked = false;
  private settings: AudioSettings;
  private storage: SettingsStorage;

  constructor(ctx: AudioContext | null, settings: AudioSettings, storage: SettingsStorage) {
    this.ctx = ctx;
    this.settings = { ...settings };
    this.storage = storage;
  }

  /** 懒创建 master gain(连接到 destination);engine 首次需要时调用。
   *  不在构造期创建,以便测试能在 unlock 前断言「playSfx 不产生任何 gain 节点」。 */
  private ensureMaster(): void {
    if (this.master || !this.ctx) return;
    const master = this.ctx.createGain();
    master.gain.value = this.settings.muted ? 0 : this.settings.volume;
    master.connect(this.ctx.destination);
    this.master = master;
  }

  unlock(): void {
    if (!this.ctx) return;
    this.unlocked = true;
    this.ensureMaster();
    void this.ctx.resume();
  }

  playSfx(_name: SfxName): void {
    if (!this.ctx || !this.unlocked || !this.master) return;
    // Task 2 实现 synthSfx。
  }

  setBgmPhase(_phase: BgmPhase): void {
    if (!this.ctx || !this.unlocked) return;
    // Task 3 实现床管理。
  }

  setTension(_t: number): void {
    // Task 4 实现(作用于战斗床)。
  }

  setVolume(v: number): void {
    this.settings.volume = clamp01(v);
    this.ensureMaster();
    if (this.master && !this.settings.muted) this.master.gain.value = this.settings.volume;
    saveSettings(this.settings, this.storage);
  }

  setMuted(m: boolean): void {
    this.settings.muted = m;
    this.ensureMaster();
    if (this.master) this.master.gain.value = m ? 0 : this.settings.volume;
    saveSettings(this.settings, this.storage);
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  /** 仅测试用:暴露 master gain(断言 volume/mute 落点)。 */
  __masterForTest(): GainNode | null {
    this.ensureMaster();
    return this.master;
  }

  dispose(): void {
    this.unlocked = false;
  }
}

export function createAudio(opts: CreateAudioOpts = {}): AudioEngine {
  const storage = opts.storage ?? globalStorage();
  const settings = opts.settings ?? loadSettings(storage);
  let ctx: AudioContext | null = null;
  try {
    ctx = opts.audioCtx ?? (opts.audioCtxFactory ?? defaultCtxFactory)();
  } catch {
    ctx = null;
  }
  return new AudioEngineImpl(ctx, settings, storage);
}
