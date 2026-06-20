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
