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

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** 短振荡器 blip(用于 click/map_select/shop_buy/event/rest/block 等)。 */
function blip(ctx: AudioContext, out: AudioNode, freq: number, type: OscillatorType, peak: number, dur: number, delay = 0): void {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  o.connect(g); g.connect(out);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.start(t); o.stop(t + dur + 0.02);
}

/** capture 复用的纯快门声(不含 chime 尾)。 */
function synthShutterOnly(ctx: AudioContext, out: AudioNode, t: number): void {
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 0.02);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
  const g = ctx.createGain(); g.connect(out);
  src.connect(hp); hp.connect(g);
  g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  src.start(t); src.stop(t + 0.06);
}

function synthSfx(ctx: AudioContext, out: AudioNode, name: SfxName): void {
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.connect(out);
  switch (name) {
    case 'shutter': {
      synthShutterOnly(ctx, g, t);
      return;
    }
    case 'hit_enemy': {
      const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 0.12);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.12);
      src.connect(lp); lp.connect(g); o.connect(g);
      g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      src.start(t); src.stop(t + 0.15); o.start(t); o.stop(t + 0.15);
      return;
    }
    case 'hit_player': {
      const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 0.22);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.22);
      src.connect(lp); lp.connect(g); o.connect(g);
      g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      src.start(t); src.stop(t + 0.28); o.start(t); o.stop(t + 0.28);
      return;
    }
    case 'block': blip(ctx, g, 880, 'triangle', 0.28, 0.07); return;
    case 'enemy_death': {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.3);
      const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 0.25);
      o.connect(g); src.connect(g);
      g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      o.start(t); o.stop(t + 0.33); src.start(t); src.stop(t + 0.3);
      return;
    }
    case 'capture': {
      synthShutterOnly(ctx, g, t);
      blip(ctx, g, 990, 'sine', 0.3, 0.18, 0.02);
      return;
    }
    case 'develop': {
      const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 0.4);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; bp.Q.value = 0.7;
      src.connect(bp); bp.connect(g);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      src.start(t); src.stop(t + 0.42);
      return;
    }
    case 'rest': blip(ctx, g, 300, 'sine', 0.32, 0.22); return;
    case 'click': blip(ctx, g, 660, 'square', 0.22, 0.05); return;
    case 'map_select': blip(ctx, g, 520, 'triangle', 0.26, 0.08); return;
    case 'shop_buy': { blip(ctx, g, 740, 'triangle', 0.28, 0.09); blip(ctx, g, 990, 'triangle', 0.24, 0.09, 0.06); return; }
    case 'event': blip(ctx, g, 400, 'sine', 0.26, 0.14); return;
    case 'victory': {
      [523, 659, 784, 1047].forEach((f, i) => blip(ctx, g, f, 'triangle', 0.3, 0.22, i * 0.1));
      return;
    }
    case 'defeat': {
      [330, 262, 196, 147].forEach((f, i) => blip(ctx, g, f, 'sine', 0.32, 0.32, i * 0.14));
      return;
    }
  }
}

// ── 氛围 BGM 床(按阶段切换 + 交叉淡出 + 幂等)──
interface BgmBed {
  phase: BgmPhase;
  /** 拆除本床所有节点(gain ramp out + stop/disconnect)。 */
  stop: () => void;
  // ── 仅战斗床有:供 setTension 调 ──
  lfo?: OscillatorNode;
  lfoGain?: GainNode;
  filter?: BiquadFilterNode;
}

const FADE = 0.3;

function makeBed(ctx: AudioContext, out: AudioNode, phase: BgmPhase): BgmBed | null {
  if (phase === 'none') return null;
  const t = ctx.currentTime;
  const bedGain = ctx.createGain();
  bedGain.gain.setValueAtTime(0.0001, t);
  bedGain.gain.linearRampToValueAtTime(0.5, t + FADE); // 淡入
  bedGain.connect(out);
  const nodes: AudioNode[] = [bedGain];

  const stop = () => {
    const tt = ctx.currentTime;
    try {
      bedGain.gain.cancelScheduledValues(tt);
      bedGain.gain.setValueAtTime(Math.max(0.0001, bedGain.gain.value), tt);
      bedGain.gain.linearRampToValueAtTime(0.0001, tt + FADE);
    } catch { /* fake 无 ramp 队列也无所谓 */ }
    for (const n of nodes) {
      try { (n as any).stop?.(tt + FADE + 0.02); } catch { /* not all stoppable */ }
      try { (n as any).disconnect?.(); } catch { /* */ }
    }
  };

  if (phase === 'combat') {
    // 低频脉冲 drone:sine 55Hz + LFO 幅度调制 + lowpass(张力调 cutoff)
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 700;
    const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = 55;
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.8;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.35;
    lfo.connect(lfoGain); lfoGain.connect(bedGain.gain);
    osc.connect(filter); filter.connect(bedGain);
    osc.start(t); lfo.start(t);
    nodes.push(filter, osc, lfo, lfoGain);
    return { phase, stop, lfo, lfoGain, filter };
  }

  if (phase === 'campfire') {
    const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 90;
    osc.connect(bedGain); osc.start(t); nodes.push(osc);
    return { phase, stop };
  }

  // map / shop / event:极低增益持续 pad(单振荡器,不同音高)
  const freq = phase === 'map' ? 70 : phase === 'shop' ? 220 : 165;
  const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = freq;
  const padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 500;
  osc.connect(padFilter); padFilter.connect(bedGain); osc.start(t);
  nodes.push(osc, padFilter);
  return { phase, stop };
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
  private bed: BgmBed | null = null;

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

  playSfx(name: SfxName): void {
    if (!this.ctx || !this.unlocked || !this.master) return;
    synthSfx(this.ctx, this.master, name);
  }

  setBgmPhase(phase: BgmPhase): void {
    if (!this.ctx || !this.unlocked || !this.master) return;
    if (this.bed && this.bed.phase === phase) return; // 幂等
    if (this.bed) { this.bed.stop(); this.bed = null; }
    this.bed = makeBed(this.ctx, this.master, phase);
  }

  setTension(t: number): void {
    if (!this.ctx || !this.bed || this.bed.phase !== 'combat') return;
    const tt = Math.min(1, Math.max(0, t));
    if (this.bed.lfo) this.bed.lfo.frequency.value = 0.5 + tt * 1.5;     // 0.5 → 2.0 Hz
    if (this.bed.filter) this.bed.filter.frequency.value = 800 - tt * 600; // 800 → 200 Hz
  }

  /** 仅测试用:暴露当前床。 */
  __bedForTest(): BgmBed | null { return this.bed; }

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
    if (this.bed) { this.bed.stop(); this.bed = null; }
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
