import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  loadDisplay,
  saveDisplay,
  effectiveReduceMotion,
  prefersReducedMotion,
  type DisplayStorage,
} from '../src/display';

function fakeStorage(): DisplayStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => { m.set(k, v); },
  };
}

describe('display 设置持久化', () => {
  it('round-trip', () => {
    const s = fakeStorage();
    saveDisplay({ reduceMotion: true }, s);
    expect(loadDisplay(s)).toEqual({ reduceMotion: true });
  });
  it('坏 JSON → 跟随系统偏好', () => {
    const s = fakeStorage();
    s.setItem('sa.display', '{not json');
    expect(loadDisplay(s)).toEqual({ reduceMotion: prefersReducedMotion() });
  });
  it('字段类型错 → 跟随系统偏好', () => {
    const s = fakeStorage();
    s.setItem('sa.display', JSON.stringify({ reduceMotion: 'x' }));
    expect(loadDisplay(s)).toEqual({ reduceMotion: prefersReducedMotion() });
  });
});

describe('effectiveReduceMotion', () => {
  it('用户开 → 真', () => {
    expect(effectiveReduceMotion({ reduceMotion: true })).toBe(true);
  });
  it('用户关 但系统要减少 → 仍真(系统永远受尊重)', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(effectiveReduceMotion({ reduceMotion: false })).toBe(true);
    vi.unstubAllGlobals();
  });
  it('用户关 且系统也不要 → 假', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(effectiveReduceMotion({ reduceMotion: false })).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('prefersReducedMotion 容错', () => {
  beforeEach(() => { vi.unstubAllGlobals(); });
  afterEach(() => { vi.unstubAllGlobals(); });
  it('无 matchMedia → false(不抛)', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });
  it('matchMedia 抛错 → false(不抛)', () => {
    vi.stubGlobal('matchMedia', () => { throw new Error('denied'); });
    expect(prefersReducedMotion()).toBe(false);
  });
});
