import { describe, it, expect } from 'vitest';
import { volumeFromX } from '../src/screens';

describe('volumeFromX', () => {
  const x = 100;
  const w = 400;
  it('左端 → 0', () => {
    expect(volumeFromX(x, x, w)).toBe(0);
  });
  it('右端 → 1', () => {
    expect(volumeFromX(x + w, x, w)).toBe(1);
  });
  it('中点 → 0.5', () => {
    expect(volumeFromX(x + w / 2, x, w)).toBe(0.5);
  });
  it('越界左 → 0(clamp)', () => {
    expect(volumeFromX(x - 50, x, w)).toBe(0);
  });
  it('越界右 → 1(clamp)', () => {
    expect(volumeFromX(x + w + 50, x, w)).toBe(1);
  });
  it('sliderW <= 0 → 0(防除零)', () => {
    expect(volumeFromX(200, x, 0)).toBe(0);
  });
});
