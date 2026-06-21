import { describe, it, expect } from 'vitest';
import { rewardCardChoiceRect, rewardSkipCardRect, volumeFromX } from '../src/screens';

// 用一个假 canvas 提供 width/height
const fakeCanvas = { width: 1280, height: 720 } as unknown as HTMLCanvasElement;

describe('奖励屏选牌步命中几何', () => {
  it('rewardCardChoiceRect:3 张横向居中排列', () => {
    const r0 = rewardCardChoiceRect(fakeCanvas, 0, 3);
    const r1 = rewardCardChoiceRect(fakeCanvas, 1, 3);
    const r2 = rewardCardChoiceRect(fakeCanvas, 2, 3);
    expect(r0.x).toBeLessThan(r1.x);
    expect(r1.x).toBeLessThan(r2.x);
    expect(r0.w).toBeGreaterThan(0);
    expect(r0.y).toBe(r1.y);
    expect(r0.h).toBe(r1.h);
  });

  it('rewardCardChoiceRect:整组居中于画布', () => {
    const n = 3;
    const r0 = rewardCardChoiceRect(fakeCanvas, 0, n);
    const r2 = rewardCardChoiceRect(fakeCanvas, n - 1, n);
    const groupLeft = r0.x;
    const groupRight = r2.x + r2.w;
    const groupW = groupRight - groupLeft;
    // 左右留白相等 = 居中
    expect(groupLeft).toBeCloseTo((fakeCanvas.width - groupW) / 2, 5);
    expect(fakeCanvas.width - groupRight).toBeCloseTo(groupLeft, 5);
  });

  it('rewardSkipCardRect:跳过牌按钮几何有效且居中', () => {
    const s = rewardSkipCardRect(fakeCanvas);
    expect(s.w).toBeGreaterThan(0);
    expect(s.h).toBeGreaterThan(0);
    // 横向居中
    expect(s.x + s.w / 2).toBeCloseTo(fakeCanvas.width / 2, 5);
  });

  it('volumeFromX 仍可用(回归)', () => {
    expect(volumeFromX(100, 100, 400)).toBe(0);
  });
});
