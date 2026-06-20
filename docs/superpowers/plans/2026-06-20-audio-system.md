# 快门末世 — 音频系统 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 给当前全静音的游戏加上程序化音频(WebAudio 合成,零资产)—— 事件音效(SFX)+ 按阶段切换的氛围 BGM(战斗床张力随危险缩放),自带可持久化的主音量/静音。

**Architecture:** 方法 B —— 新增 `src/audio.ts` 导出 `AudioEngine`,`game.ts` 紧贴既有 `fx` 调用点与 phase 切换处调用。引擎对 `AudioContext` 与存储做**依赖注入**(测试注入 fake;缺失时降级为 no-op),与既有 `fx.ts` 的 `create*`+动作函数 模式同构。纯新增,现有 280 测试零回归。

**Tech Stack:** TypeScript(strict,ES2020)+ Vite + vitest(node 环境,无 DOM)+ WebAudio API。

## Global Constraints

- **纯新增**:`src/game.ts` 仅新增调用,不改既有逻辑 / 相位 / 渲染;现有 280 测试零回归。
- **零外部音频资产**:全部 WebAudio 合成(`OscillatorNode`/`BufferSource`/`BiquadFilter`/`GainNode`)。
- **可测试性**:`AudioContext` 与 `SettingsStorage` 经 `createAudio`/`loadSettings` 参数注入;node 测试环境无 `window`/`localStorage`/`AudioContext`,缺失时**降级 no-op,不抛错**。
- **改动面**:仅 `src/audio.ts`(新)、`tests/audio.test.ts`(新)、`src/game.ts`(接线)。
- **TDD**:Task 1-4 先红后绿(注入 fake 的纯逻辑测试);Task 5 集成,靠 `tsc --noEmit` + `npm run build` + dev/Playwright 听觉核对。
- **类型一致**:`SfxName`(14 种,无 `advance`)、`BgmPhase = 'map'|'combat'|'campfire'|'shop'|'event'|'none'`、`AudioSettings = {volume:number; muted:boolean}`(volume 0..1)。
- localStorage key:`'sa.audio'`;默认 `{volume:0.6, muted:false}`。

## File Structure

- `src/audio.ts`(新):类型 + 设置持久化 + `createAudio` 工厂 + `AudioEngineImpl` + SFX 合成 + BGM 床管理 + 张力。
- `tests/audio.test.ts`(新):`FakeAudioContext` + `FakeStorage` + 各任务行为测试。
- `src/game.ts`(改):实例化引擎 + 在既有调用点接线(Task 5)。

## Pre-flight:分支

```bash
cd /e/claude/shutter-apocalypse
git checkout -b feature/audio-system   # 从当前 HEAD(feature/pixel-art-narrative)起栈式分支
```
> 音频只挂 `game.ts` 既有 fx 调用点,与叙事代码不冲突;栈在 narrative 之上,合并顺序后定(narrative → master,再 audio → master)。

---

## Task 1: 类型 + 设置持久化 + 引擎骨架(unlock guard + no-op 降级 + 主音量/静音)

**Files:**
- Create: `src/audio.ts`
- Test: `tests/audio.test.ts`

**Interfaces:**
- Produces: `AudioSettings`、`SfxName`、`BgmPhase`、`SettingsStorage`、`AudioEngine`(接口)、`createAudio(opts)`、`loadSettings(storage?)`、`saveSettings(s, storage?)`。后续任务复用这些类型与 `AudioEngineImpl`。

- [ ] **Step 1: 写失败测试 `tests/audio.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { createAudio, loadSettings, saveSettings, type AudioSettings } from '../src/audio';

// ── 测试用 fake:存储(避免依赖 node 环境的 localStorage)──
function fakeStorage(): { getItem(k: string): string | null; setItem(k: string, v: string): void } {
  const m = new Map<string, string>();
  return { getItem: (k) => m.has(k) ? m.get(k)! : null, setItem: (k, v) => { m.set(k, v); } };
}

// ── 测试用 fake:AudioContext(见 Task 2 起扩展;Task 1 只需 resume/destination/createGain)──
function fakeParam(initial = 0) {
  return {
    value: initial,
    setValueAtTime(this: any, v: number) { this.value = v; },
    linearRampToValueAtTime(this: any, v: number) { this.value = v; },
    exponentialRampToValueAtTime(this: any, v: number) { this.value = v; },
  };
}
function fakeAudioContext(): any {
  return {
    currentTime: 0, sampleRate: 44100, state: 'suspended',
    destination: {}, resumeCount: 0,
    counts: { osc: 0, gain: 0, source: 0, filter: 0, buffer: 0 },
    resume() { this.state = 'running'; this.resumeCount++; return Promise.resolve(); },
    createGain() { this.counts.gain++; return { gain: fakeParam(1), connect() { return this; }, disconnect() {} }; },
    createOscillator() { this.counts.osc++; return { frequency: fakeParam(440), type: 'sine', connect() { return this; }, disconnect() {}, start() {}, stop() {} }; },
    createBufferSource() { this.counts.source++; return { buffer: null, playbackRate: fakeParam(1), connect() { return this; }, disconnect() {}, start() {}, stop() {} }; },
    createBiquadFilter() { this.counts.filter++; return { frequency: fakeParam(1000), type: 'lowpass', Q: fakeParam(1), connect() { return this; }, disconnect() {} }; },
    createBuffer(ch: number, len: number, r: number) { this.counts.buffer++; return { numberOfChannels: ch, length: len, sampleRate: r, getChannelData: () => new Array(len).fill(0) }; },
  };
}

describe('设置持久化', () => {
  it('缺省值', () => {
    expect(loadSettings(fakeStorage())).toEqual({ volume: 0.6, muted: false });
  });
  it('round-trip', () => {
    const s = fakeStorage();
    saveSettings({ volume: 0.3, muted: true }, s);
    expect(loadSettings(s)).toEqual({ volume: 0.3, muted: true });
  });
  it('坏 JSON → 缺省', () => {
    const s = fakeStorage(); s.setItem('sa.audio', '{not json');
    expect(loadSettings(s)).toEqual({ volume: 0.6, muted: false });
  });
  it('字段类型错 → 该字段用缺省(volume clamp)', () => {
    const s = fakeStorage(); s.setItem('sa.audio', JSON.stringify({ volume: 5, muted: 'x' }));
    expect(loadSettings(s)).toEqual({ volume: 0.6, muted: false });
  });
});

describe('引擎骨架 + unlock guard + 降级', () => {
  it('AudioContext 构造抛错 → no-op 引擎,不抛', () => {
    const a = createAudio({ audioCtxFactory: () => { throw new Error('nope'); } });
    expect(() => a.playSfx('shutter')).not.toThrow();
    expect(() => a.setBgmPhase('combat')).not.toThrow();
    expect(a.getSettings()).toEqual({ volume: 0.6, muted: false });
  });
  it('unlock() 前 playSfx 不产生节点', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx });
    a.playSfx('shutter');
    expect(ctx.counts.gain).toBe(0);
    a.unlock();
    expect(ctx.resumeCount).toBe(1);
  });
  it('setVolume 改 master gain 并持久化', () => {
    const s = fakeStorage();
    const a = createAudio({ audioCtx: fakeAudioContext(), storage: s });
    a.setVolume(0.25);
    expect((a as any).__masterForTest().gain.value).toBe(0.25);
    expect(loadSettings(s)).toEqual({ volume: 0.25, muted: false });
  });
  it('setMuted true → master gain 0(无声);false → 恢复 volume', () => {
    const s = fakeStorage();
    const a = createAudio({ audioCtx: fakeAudioContext(), storage: s, settings: { volume: 0.5, muted: false } });
    expect((a as any).__masterForTest().gain.value).toBe(0.5);
    a.setMuted(true);
    expect((a as any).__masterForTest().gain.value).toBe(0);
    expect(loadSettings(s)).toEqual({ volume: 0.5, muted: true });
    a.setMuted(false);
    expect((a as any).__masterForTest().gain.value).toBe(0.5);
  });
});
```

- [ ] **Step 2: 运行测试,确认失败**

Run: `npx vitest run tests/audio.test.ts`
Expected: FAIL(`src/audio.ts` 不存在 / 导出未定义)。

- [ ] **Step 3: 写 `src/audio.ts` 最小实现**

```ts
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
  if (Number.isNaN(v)) return DEFAULTS.volume;
  return Math.min(1, Math.max(0, v));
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
    if (ctx) {
      const master = ctx.createGain();
      master.gain.value = settings.muted ? 0 : settings.volume;
      master.connect(ctx.destination);
      this.master = master;
    }
  }

  unlock(): void {
    if (!this.ctx) return;
    this.unlocked = true;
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
    if (this.master && !this.settings.muted) this.master.gain.value = this.settings.volume;
    saveSettings(this.settings, this.storage);
  }

  setMuted(m: boolean): void {
    this.settings.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.settings.volume;
    saveSettings(this.settings, this.storage);
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  /** 仅测试用:暴露 master gain(断言 volume/mute 落点)。 */
  __masterForTest(): GainNode | null { return this.master; }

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
```

- [ ] **Step 4: 运行测试,确认通过**

Run: `npx vitest run tests/audio.test.ts`
Expected: PASS(全部用例)。

- [ ] **Step 5: 全量回归**

Run: `npx vitest run`
Expected: 280 + 新增 audio 用例全绿。

- [ ] **Step 6: tsc**

Run: `npx tsc --noEmit`
Expected: clean。

- [ ] **Step 7: 提交**

```bash
git add src/audio.ts tests/audio.test.ts
git commit -m "feat(audio): 引擎骨架 + 设置持久化 + unlock guard + AudioContext 降级 (Task 1)"
```

---

## Task 2: SFX 合成(14 种事件音,过 master gain,受 unlock 控制)

**Files:**
- Modify: `src/audio.ts`(实现 `synthSfx` + 接入 `playSfx`)
- Test: `tests/audio.test.ts`(追加 SFX 用例)

**Interfaces:**
- Consumes: Task 1 的 `AudioEngineImpl.playSfx`、`master`、`ctx`、`unlocked`。
- Produces: `synthSfx(ctx, out, name)`(模块内私有);`playSfx` 真正发声。

- [ ] **Step 1: 追加失败测试**

在 `tests/audio.test.ts` 末尾追加:

```ts
describe('SFX 合成', () => {
  const NAMES: import('../src/audio').SfxName[] = [
    'shutter', 'hit_enemy', 'hit_player', 'block', 'enemy_death',
    'capture', 'develop', 'rest', 'click', 'map_select', 'shop_buy', 'event', 'victory', 'defeat',
  ];
  for (const name of NAMES) {
    it(`unlock 后 ${name} 至少建 1 节点`, () => {
      const ctx = fakeAudioContext();
      const a = createAudio({ audioCtx: ctx });
      a.unlock();
      const before = ctx.counts.gain + ctx.counts.osc + ctx.counts.source;
      a.playSfx(name);
      const after = ctx.counts.gain + ctx.counts.osc + ctx.counts.source;
      expect(after).toBeGreaterThan(before);
    });
  }
  it('shutter 用到 buffer source(机械咔哒)', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx }); a.unlock();
    a.playSfx('shutter');
    expect(ctx.counts.source).toBeGreaterThanOrEqual(1);
  });
  it('block/click 等纯振荡器音无 buffer source', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx }); a.unlock();
    a.playSfx('click');
    expect(ctx.counts.osc).toBeGreaterThanOrEqual(1);
    expect(ctx.counts.source).toBe(0);
  });
});
```

- [ ] **Step 2: 运行测试,确认失败**

Run: `npx vitest run tests/audio.test.ts`
Expected: FAIL(Task 1 的 `playSfx` 是 no-op,节点计数不增)。

- [ ] **Step 3: 实现 `synthSfx` 并接入 `playSfx`**

在 `src/audio.ts` 中(类定义之前)加入合成辅助 + `synthSfx`:

```ts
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

/** capture 复用的纯快门声(不含 chime 尾)。 */
function synthShutterOnly(ctx: AudioContext, out: AudioNode, t: number): void {
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 0.02);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
  const g = ctx.createGain(); g.connect(out);
  src.connect(hp); hp.connect(g);
  g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  src.start(t); src.stop(t + 0.06);
}
```

把 `AudioEngineImpl.playSfx` 改为:

```ts
  playSfx(name: SfxName): void {
    if (!this.ctx || !this.unlocked || !this.master) return;
    synthSfx(this.ctx, this.master, name);
  }
```

- [ ] **Step 4: 运行测试,确认通过**

Run: `npx vitest run tests/audio.test.ts`
Expected: PASS(SFX 用例全绿)。

- [ ] **Step 5: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿;clean。

- [ ] **Step 6: 提交**

```bash
git add src/audio.ts tests/audio.test.ts
git commit -m "feat(audio): 14 种 SFX 合成(快门/闷击/护盾/捕获/显影/胜负 stinger 等)(Task 2)"
```

---

## Task 3: 氛围 BGM 床(按阶段切换 + 交叉淡出 + 幂等)

**Files:**
- Modify: `src/audio.ts`(`BgmBed` + `switchBed` + 接入 `setBgmPhase` + `dispose`)
- Test: `tests/audio.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `AudioEngineImpl`、`master`、`ctx`。
- Produces: `BgmBed`(含 `phase`、`stop()`);`setBgmPhase` 真正切床;Task 4 的 `setTension` 依赖战斗床上的 `lfo`/`filter`。

- [ ] **Step 1: 追加失败测试**

在 `tests/audio.test.ts` 的 `fakeAudioContext` 已能建 osc/gain/source/filter。追加:

```ts
describe('BGM 床管理', () => {
  it('进 combat 启动床节点(≥1 osc)', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx }); a.unlock();
    const before = ctx.counts.osc;
    a.setBgmPhase('combat');
    expect(ctx.counts.osc).toBeGreaterThan(before);
  });
  it('重复进同 phase 幂等(不叠层)', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx }); a.unlock();
    a.setBgmPhase('combat');
    const after1 = ctx.counts.osc + ctx.counts.gain;
    a.setBgmPhase('combat');
    const after2 = ctx.counts.osc + ctx.counts.gain;
    expect(after2).toBe(after1);
  });
  it('切到 none 后再进 combat 重建(非幂等跨阶段)', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx }); a.unlock();
    a.setBgmPhase('combat');
    const after1 = ctx.counts.osc;
    a.setBgmPhase('none');
    a.setBgmPhase('combat');
    expect(ctx.counts.osc).toBeGreaterThan(after1);
  });
  it('未 unlock 不启动床', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx });
    a.setBgmPhase('combat');
    expect(ctx.counts.osc).toBe(0);
  });
  it('dispose 后再调用安全(不抛)', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx }); a.unlock();
    a.setBgmPhase('combat');
    a.dispose();
    expect(() => a.playSfx('shutter')).not.toThrow();
    expect(() => a.setBgmPhase('map')).not.toThrow();
  });
});
```

- [ ] **Step 2: 运行测试,确认失败**

Run: `npx vitest run tests/audio.test.ts`
Expected: FAIL(Task 1 的 `setBgmPhase` 是 no-op)。

- [ ] **Step 3: 实现 `BgmBed` + `switchBed`,接入 `setBgmPhase`/`dispose`**

在 `src/audio.ts` 类定义之前加:

```ts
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
    for (const n of nodes) { try { (n as any).stop?.(tt + FADE + 0.02); } catch { /* not all stoppable */ } try { (n as any).disconnect?.(); } catch { /* */ } }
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
```

给 `AudioEngineImpl` 加字段与方法(替换 Task 1 的 no-op `setBgmPhase` 与 `dispose`):

```ts
  private bed: BgmBed | null = null;
  // ...
  setBgmPhase(phase: BgmPhase): void {
    if (!this.ctx || !this.unlocked || !this.master) return;
    if (this.bed && this.bed.phase === phase) return; // 幂等
    if (this.bed) { this.bed.stop(); this.bed = null; }
    this.bed = makeBed(this.ctx, this.master, phase);
  }

  dispose(): void {
    this.unlocked = false;
    if (this.bed) { this.bed.stop(); this.bed = null; }
  }
```

- [ ] **Step 4: 运行测试,确认通过**

Run: `npx vitest run tests/audio.test.ts`
Expected: PASS。

- [ ] **Step 5: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿;clean。

- [ ] **Step 6: 提交**

```bash
git add src/audio.ts tests/audio.test.ts
git commit -m "feat(audio): 氛围 BGM 床(5 阶段 + 交叉淡出 + 幂等 + 战斗低频脉冲 drone)(Task 3)"
```

---

## Task 4: 战斗床张力缩放(setTension 调 LFO 速率 + lowpass cutoff)

**Files:**
- Modify: `src/audio.ts`(实现 `setTension`)
- Test: `tests/audio.test.ts`

**Interfaces:**
- Consumes: Task 3 的战斗 `BgmBed.lfo` / `BgmBed.filter`。
- Produces:`setTension(t)` 把战斗床 LFO 速率与 lowpass cutoff 落到预期区间。

- [ ] **Step 1: 追加失败测试**

```ts
describe('张力缩放', () => {
  it('张力 0 → LFO 慢/cutoff 高;张力 1 → LFO 快/cutoff 低', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx }); a.unlock();
    a.setBgmPhase('combat');
    const bed = (a as any).__bedForTest();   // 仅测试用 getter(Step 3 加)
    expect(bed).toBeTruthy();
    a.setTension(0);
    const lfoLo = bed.lfo.frequency.value, cutLo = bed.filter.frequency.value;
    a.setTension(1);
    const lfoHi = bed.lfo.frequency.value, cutHi = bed.filter.frequency.value;
    expect(lfoHi).toBeGreaterThan(lfoLo);   // 危险 → 脉冲更快
    expect(cutHi).toBeLessThan(cutLo);      // 危险 → 更闷
  });
  it('非战斗态 setTension 不抛、无效', () => {
    const ctx = fakeAudioContext();
    const a = createAudio({ audioCtx: ctx }); a.unlock();
    a.setBgmPhase('campfire');
    expect(() => a.setTension(0.8)).not.toThrow();
  });
});
```

> `setTension` 直接改 `OscillatorNode.frequency.value` / `BiquadFilterNode.frequency.value`;`__bedForTest()` 是 Step 3 加的**仅测试用** getter,返回当前床,用以读 `lfo`/`filter` 参数。

- [ ] **Step 2: 运行测试,确认失败**

Run: `npx vitest run tests/audio.test.ts`
Expected: FAIL(`setTension` 是 no-op;`__bedForTest` 不存在)。

- [ ] **Step 3: 实现 `setTension` + 测试 getter**

把 `AudioEngineImpl.setTension` 与加 getter:

```ts
  setTension(t: number): void {
    if (!this.ctx || !this.bed || this.bed.phase !== 'combat') return;
    const tt = Math.min(1, Math.max(0, t));
    if (this.bed.lfo) this.bed.lfo.frequency.value = 0.5 + tt * 1.5;     // 0.5 → 2.0 Hz
    if (this.bed.filter) this.bed.filter.frequency.value = 800 - tt * 600; // 800 → 200 Hz
  }

  /** 仅测试用:暴露当前床。 */
  __bedForTest(): BgmBed | null { return this.bed; }
```

- [ ] **Step 4: 运行测试,确认通过**

Run: `npx vitest run tests/audio.test.ts`
Expected: PASS。

- [ ] **Step 5: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿;clean。

- [ ] **Step 6: 提交**

```bash
git add src/audio.ts tests/audio.test.ts
git commit -m "feat(audio): 战斗床张力缩放(低血/Boss → LFO 更快 + lowpass 更闷)(Task 4)"
```

---

## Task 5: `game.ts` 接线(集成,tsc + build + Playwright 听觉核对)

**Files:**
- Modify: `src/game.ts`(实例化引擎 + 既有调用点接线)
- 无单测(集成,参照 Plan 1 Task 6 / run-loop Task D 验证法)。

**Interfaces:**
- Consumes: Task 1-4 的 `createAudio`、`loadSettings`、`AudioEngine`。
- Produces:游戏发声(BGM 按 phase 切、SFX 在打牌/伤害/捕获/篝火/UI/胜负触发、战斗床张力随 HP/Boss 变)。

> 全部为**新增调用**,不改既有逻辑/相位/渲染顺序。下述每块给出**当前代码 → 改后代码**。

- [ ] **Step 1: import + 实例化**

当前(`game.ts:1-11` 附近的 import 末尾):

```ts
import { createFx, updateFx, drawFx, spawnFloat, spawnShake, spawnFlash, shakeOffset } from './fx';
import type { FxState } from './fx';
```

改为(在其后追加):

```ts
import { createAudio, loadSettings } from './audio';
import type { AudioEngine } from './audio';
```

当前(`game.ts:36`):

```ts
  const fx: FxState = createFx();
```

改为:

```ts
  const fx: FxState = createFx();
  const audio: AudioEngine = createAudio({ settings: loadSettings() });
```

- [ ] **Step 2: resetRun 末尾回 BGM 到 map**

当前(`game.ts:38-45`):

```ts
  function resetRun(): void {
    run = newRun();
    selectedEnemy = 0;
    hoverIndex = -1;
    fx.floats = [];
    fx.shake = 0;
    fx.flash = 0;
  }
```

改为(末尾加一行):

```ts
  function resetRun(): void {
    run = newRun();
    selectedEnemy = 0;
    hoverIndex = -1;
    fx.floats = [];
    fx.shake = 0;
    fx.flash = 0;
    audio.setBgmPhase('map');
  }
```

- [ ] **Step 3: doPlayCard —— shutter / hit_enemy / block / enemy_death**

当前(`game.ts:66-83`,playCard 之后到 checkCombatEnd 之前):

```ts
    const r = playCard(state, idx, target);
    if (!r.ok) return;

    // Juice:伤害飘字 + 震屏 + 红闪
    if (state.enemies[target]) {
      const dmg = enemyHpBefore - state.enemies[target].hp;
      if (dmg > 0) {
        const tp = enemyPositions(canvas, state.enemies.length)[target];
        spawnFloat(fx, tp.x, tp.y - 30, `-${dmg}`, '#ff7a6a', 30);
        spawnShake(fx, 6);
        spawnFlash(fx, '#ff3030', 0.22);
      }
    }
    const blockGain = state.playerBlock - blockBefore;
    if (blockGain > 0) {
      spawnFloat(fx, 235, canvas.height - 70, `+${blockGain} 🛡`, '#5ac8ff', 22);
    }
    checkCombatEnd();
```

改为(插入 SFX 调用):

```ts
    const r = playCard(state, idx, target);
    if (!r.ok) return;
    audio.playSfx('shutter');

    // Juice:伤害飘字 + 震屏 + 红闪 + 音效
    if (state.enemies[target]) {
      const dmg = enemyHpBefore - state.enemies[target].hp;
      if (dmg > 0) {
        const tp = enemyPositions(canvas, state.enemies.length)[target];
        spawnFloat(fx, tp.x, tp.y - 30, `-${dmg}`, '#ff7a6a', 30);
        spawnShake(fx, 6);
        spawnFlash(fx, '#ff3030', 0.22);
        audio.playSfx('hit_enemy');
        if (state.enemies[target].hp <= 0) audio.playSfx('enemy_death');
      }
    }
    const blockGain = state.playerBlock - blockBefore;
    if (blockGain > 0) {
      spawnFloat(fx, 235, canvas.height - 70, `+${blockGain} 🛡`, '#5ac8ff', 22);
      audio.playSfx('block');
    }
    checkCombatEnd();
```

- [ ] **Step 4: doEndTurn —— hit_player**

当前(`game.ts:94-101`):

```ts
    const hpBefore = state.playerHp;
    endTurn(state);
    const dmg = hpBefore - state.playerHp;
    if (dmg > 0) {
      spawnFloat(fx, 235, canvas.height - 120, `-${dmg}`, '#ff5050', 32);
      spawnShake(fx, 10);
      spawnFlash(fx, '#ff0000', 0.4);
    }
```

改为(加一行):

```ts
    const hpBefore = state.playerHp;
    endTurn(state);
    const dmg = hpBefore - state.playerHp;
    if (dmg > 0) {
      spawnFloat(fx, 235, canvas.height - 120, `-${dmg}`, '#ff5050', 32);
      spawnShake(fx, 10);
      spawnFlash(fx, '#ff0000', 0.4);
      audio.playSfx('hit_player');
    }
```

- [ ] **Step 5: checkCombatEnd —— 胜负 stinger + 床收**

当前(`game.ts:106-111`):

```ts
  function checkCombatEnd(): void {
    const c = run.combat;
    if (c && (c.phase === CombatPhase.Victory || c.phase === CombatPhase.Defeat)) {
      finishCombat(run);
    }
  }
```

改为:

```ts
  function checkCombatEnd(): void {
    const c = run.combat;
    if (c && (c.phase === CombatPhase.Victory || c.phase === CombatPhase.Defeat)) {
      finishCombat(run);
      if (run.phase === RunPhase.Victory) { audio.playSfx('victory'); audio.setBgmPhase('none'); }
      else if (run.phase === RunPhase.Defeat) { audio.playSfx('defeat'); audio.setBgmPhase('none'); }
      else if (run.phase === RunPhase.Reward) { audio.setBgmPhase('none'); }
    }
  }
```

- [ ] **Step 6: click 入口 unlock + 各 phase 接线**

当前(`game.ts:114-116`):

```ts
  canvas.addEventListener('click', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    switch (run.phase) {
```

改为(加 unlock):

```ts
  canvas.addEventListener('click', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    audio.unlock();
    switch (run.phase) {
```

**6a. Map 分支** —— 当前(`game.ts:117-132`):

```ts
      case RunPhase.Map: {
        if (!run.seenPrologue) {
          if (hitTestPrologueButton(canvas, mx, my)) {
            run.seenPrologue = true;
          }
          return;
        }
        const id = hitTestMap(run, canvas, mx, my);
        if (id) {
          enterNode(run, id);
          if (isCombatPhase(run)) selectedEnemy = 0;
        }
        break;
      }
```

改为:

```ts
      case RunPhase.Map: {
        if (!run.seenPrologue) {
          if (hitTestPrologueButton(canvas, mx, my)) {
            run.seenPrologue = true;
            audio.playSfx('click');
          }
          return;
        }
        const id = hitTestMap(run, canvas, mx, my);
        if (id) {
          audio.playSfx('map_select');
          enterNode(run, id);
          if (isCombatPhase(run)) { selectedEnemy = 0; audio.setBgmPhase('combat'); }
          else if (run.phase === RunPhase.Campfire) audio.setBgmPhase('campfire');
          else if (run.phase === RunPhase.Shop) audio.setBgmPhase('shop');
          else if (run.phase === RunPhase.Event) audio.setBgmPhase('event');
        }
        break;
      }
```

**6b. Combat 分支结束回合按钮** —— 当前(`game.ts:138-141`):

```ts
        const b = endTurnButton(canvas);
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
          doEndTurn();
          return;
        }
```

改为:

```ts
        const b = endTurnButton(canvas);
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
          audio.playSfx('click');
          doEndTurn();
          return;
        }
```

**6c. Reward 捕获** —— 当前(`game.ts:152-157`):

```ts
      case RunPhase.Reward: {
        const h = hitTestReward(canvas, run, mx, my);
        if (!h) break;
        if (h.kind === 'capture') captureChoice(run, h.index);
        else skipCapture(run);
        break;
      }
```

改为:

```ts
      case RunPhase.Reward: {
        const h = hitTestReward(canvas, run, mx, my);
        if (!h) break;
        if (h.kind === 'capture') { captureChoice(run, h.index); audio.playSfx('capture'); }
        else skipCapture(run);
        break;
      }
```

**6d. Campfire** —— 当前(`game.ts:159-164`):

```ts
      case RunPhase.Campfire: {
        const a = hitTestCampfire(canvas, mx, my);
        if (a === 'develop') campfireDevelop(run);
        else if (a === 'rest') campfireRest(run);
        break;
      }
```

改为:

```ts
      case RunPhase.Campfire: {
        const a = hitTestCampfire(canvas, mx, my);
        if (a === 'develop') { campfireDevelop(run); audio.playSfx('develop'); }
        else if (a === 'rest') { campfireRest(run); audio.playSfx('rest'); }
        break;
      }
```

**6e. Shop 购买** —— 当前(`game.ts:165-178`):

```ts
      case RunPhase.Shop: {
        const h = hitTestShop(canvas, run, mx, my);
        if (!h) break;
        if (h.kind === 'buy') {
          const offer = ALL_RELICS.find(r => !run.relics.some(o => o.id === r.id));
          if (offer && run.films >= SHOP_RELIC_COST) {
            run.films -= SHOP_RELIC_COST;
            run.relics.push(offer);
          }
        } else {
          run.phase = RunPhase.Map;
        }
        break;
      }
```

改为(购买成功才响):

```ts
      case RunPhase.Shop: {
        const h = hitTestShop(canvas, run, mx, my);
        if (!h) break;
        if (h.kind === 'buy') {
          const offer = ALL_RELICS.find(r => !run.relics.some(o => o.id === r.id));
          if (offer && run.films >= SHOP_RELIC_COST) {
            run.films -= SHOP_RELIC_COST;
            run.relics.push(offer);
            audio.playSfx('shop_buy');
          }
        } else {
          run.phase = RunPhase.Map;
        }
        break;
      }
```

**6f. Event 选择** —— 当前(`game.ts:179-189`):

```ts
      case RunPhase.Event: {
        const i = hitTestEvent(canvas, run, mx, my);
        if (i === null) break;
        if (run.currentEvent && run.currentEvent.choices[i]) {
          run.currentEvent.choices[i].apply(run);
        }
        run.currentEvent = null;
        run.phase = RunPhase.Map;
        break;
      }
```

改为:

```ts
      case RunPhase.Event: {
        const i = hitTestEvent(canvas, run, mx, my);
        if (i === null) break;
        audio.playSfx('event');
        if (run.currentEvent && run.currentEvent.choices[i]) {
          run.currentEvent.choices[i].apply(run);
        }
        run.currentEvent = null;
        run.phase = RunPhase.Map;
        break;
      }
```

**6g. Victory/Defeat 重启** —— 当前(`game.ts:190-197`):

```ts
      case RunPhase.Victory:
      case RunPhase.Defeat: {
        const rb = restartButton(canvas);
        if (mx >= rb.x && mx <= rb.x + rb.w && my >= rb.y && my <= rb.y + rb.h) {
          resetRun();
        }
        break;
      }
```

改为:

```ts
      case RunPhase.Victory:
      case RunPhase.Defeat: {
        const rb = restartButton(canvas);
        if (mx >= rb.x && mx <= rb.x + rb.w && my >= rb.y && my <= rb.y + rb.h) {
          audio.playSfx('click');
          resetRun();
        }
        break;
      }
```

- [ ] **Step 7: frame() 战斗中推张力**

当前(`game.ts:223-225`):

```ts
    if (run.phase === RunPhase.Combat && run.combat) {
      render(ctx, canvas, run.combat, hoverIndex, selectedEnemy);
      drawFx(ctx, fx, canvas);
```

改为(渲染前推张力):

```ts
    if (run.phase === RunPhase.Combat && run.combat) {
      const c = run.combat;
      const lowHp = 1 - c.playerHp / c.playerMaxHp;
      const bossBoost = run.nodeId === run.map.boss.id ? 0.3 : 0;
      audio.setTension(Math.min(1, lowHp + bossBoost));
      render(ctx, canvas, run.combat, hoverIndex, selectedEnemy);
      drawFx(ctx, fx, canvas);
```

- [ ] **Step 8: 全量回归 + tsc + build**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: 全绿;clean;build 通过。

- [ ] **Step 9: dev / Playwright 听觉核对**

Run: `npm run dev`(浏览器开),核对:
- 首次点击(序章「继续」)后有声(autoplay 解锁);
- 打牌 = 快门咔哒;对敌伤害闷击;护盾闪烁;敌人死亡下行扫频;
- 进战斗 = 低频脉冲 drone,低血时更闷更紧;
- 篝火显影 = 嘶嘶;捕获 = 快门+chime;通关升序 / 死亡降序 stinger;
- (可选)控制台 `localStorage.setItem('sa.audio', JSON.stringify({volume:0,muted:true}))` 刷新 → 静音;改回 → 出声。

或用 Playwright headless 跑一段(参照既有 Plan 验证法),断言无控制台报错、`AudioContext` 被创建。

- [ ] **Step 10: 提交**

```bash
git add src/game.ts
git commit -m "feat(game): 音频接线——SFX 打牌/伤害/捕获/篝火/UI/胜负 + BGM 阶段切换 + 战斗张力 (Task 5)"
```

---

## 全 Plan 完成标准(Done Definition)

- `npx vitest run` 全绿(原 280 + 新增 audio 用例)。
- `npx tsc --noEmit` clean;`npm run build` 通过。
- `npm run dev` 全程有声:打牌快门 / 伤害闷击 / 护盾 / 捕获 / 篝火显影嘶嘶 / 胜负 stinger;战斗床随低血变闷;主音量/静音生效且刷新后保持。
- 5 个提交(Task 1-5),每个一 task,经 spec + quality 双 review。

## 已知偏离 / 待办(记录)

- 分轨音量(SFX / BGM 独立)留给「设置面板」子项目;本 plan 只一个 master 音量。
- 抽牌(`advance`)音未做(抽牌发生在 `combat.ts`,接线会越过「仅 `game.ts`」承诺;留给以后)。
- 张力公式(`1 - hp/maxHp` + Boss +0.3)为初值,手感在 dev 核对时微调。
