import { describe, it, expect } from 'vitest';
import { buildFocus, moveFocus, tabOrder, clampFocus, type RawFocus } from '../src/focus';

// 棋盘式布局:两行三列,用于验证方向导航。
function grid(): RawFocus[] {
  const W = 100, H = 60, gap = 20;
  const out: RawFocus[] = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      out.push({ id: `${r}-${c}`, x: c * (W + gap), y: r * (H + gap), w: W, h: H });
    }
  }
  return out;
}

describe('moveFocus 方向导航', () => {
  it('右移选同行右邻', () => {
    const items = buildFocus(grid());
    expect(moveFocus(items, 0, 'right')).toBe(1);
    expect(moveFocus(items, 1, 'right')).toBe(2);
  });
  it('最右端再右 → 原地(无候选)', () => {
    const items = buildFocus(grid());
    expect(moveFocus(items, 2, 'right')).toBe(2);
  });
  it('左移选同行左邻', () => {
    const items = buildFocus(grid());
    expect(moveFocus(items, 2, 'left')).toBe(1);
  });
  it('下移跨到下行同列', () => {
    const items = buildFocus(grid());
    // 0-0 (index 0) 下方是 1-0 (index 3)
    expect(moveFocus(items, 0, 'down')).toBe(3);
    // 0-2 (index 2) 下方是 1-2 (index 5)
    expect(moveFocus(items, 2, 'down')).toBe(5);
  });
  it('上移跨到上行同列', () => {
    const items = buildFocus(grid());
    expect(moveFocus(items, 5, 'up')).toBe(2);
    expect(moveFocus(items, 3, 'up')).toBe(0);
  });
  it('空列表 → -1', () => {
    expect(moveFocus(buildFocus([]), 0, 'right')).toBe(-1);
  });
  it('越界 index → 0', () => {
    const items = buildFocus(grid());
    expect(moveFocus(items, -1, 'right')).toBe(0);
    expect(moveFocus(items, 999, 'right')).toBe(0);
  });
});

describe('tabOrder 阅读顺序', () => {
  it('正向 = 先行后列', () => {
    const items = buildFocus(grid());
    // 0-0 → 0-1 → 0-2 → 1-0 → 1-1 → 1-2 → 0-0
    expect(tabOrder(items, 0, true)).toBe(1);
    expect(tabOrder(items, 2, true)).toBe(3);
    expect(tabOrder(items, 5, true)).toBe(0); // 回卷
  });
  it('反向回卷', () => {
    const items = buildFocus(grid());
    expect(tabOrder(items, 0, false)).toBe(5);
    expect(tabOrder(items, 3, false)).toBe(2);
  });
  it('空列表 → -1', () => {
    expect(tabOrder(buildFocus([]), 0, true)).toBe(-1);
  });
});

describe('clampFocus', () => {
  it('正常范围不变', () => {
    const items = buildFocus(grid());
    expect(clampFocus(items, 2)).toBe(2);
  });
  it('负数 → 0', () => {
    const items = buildFocus(grid());
    expect(clampFocus(items, -1)).toBe(0);
  });
  it('超界 → 末项', () => {
    const items = buildFocus(grid());
    expect(clampFocus(items, 999)).toBe(items.length - 1);
  });
  it('空列表 → -1', () => {
    expect(clampFocus(buildFocus([]), 0)).toBe(-1);
  });
});

describe('moveFocus 同行优先(设置面板场景)', () => {
  // 复刻设置面板几何:静音/减少动效 同行,放弃 在下方且横向更近。
  // 从「静音」向右应到「减少动效」,而非斜下方更近的「放弃」。
  const settings: RawFocus[] = [
    { id: 'volume', x: 440, y: 270, w: 400, h: 24 }, // cx640 cy282
    { id: 'mute', x: 440, y: 335, w: 180, h: 44 },   // cx530 cy357
    { id: 'motion', x: 660, y: 335, w: 180, h: 44 }, // cx750 cy357
    { id: 'abandon', x: 440, y: 410, w: 400, h: 44 },// cx640 cy432
  ];
  it('从静音向右 → 减少动效(不跳斜下方的放弃)', () => {
    const items = buildFocus(settings);
    const mute = items.findIndex((it) => it.id === 'mute');
    const next = moveFocus(items, mute, 'right');
    expect(items[next].id).toBe('motion');
  });
  it('从减少动效向左 → 静音', () => {
    const items = buildFocus(settings);
    const motion = items.findIndex((it) => it.id === 'motion');
    const next = moveFocus(items, motion, 'left');
    expect(items[next].id).toBe('mute');
  });
  it('从静音向下 → 放弃', () => {
    const items = buildFocus(settings);
    const mute = items.findIndex((it) => it.id === 'mute');
    const next = moveFocus(items, mute, 'down');
    expect(items[next].id).toBe('abandon');
  });
});

describe('buildFocus 中心与形状', () => {
  it('cx/cy 为矩形中心', () => {
    const items = buildFocus([{ id: 'a', x: 10, y: 20, w: 100, h: 60 }]);
    expect(items[0].cx).toBe(60);
    expect(items[0].cy).toBe(50);
  });
  it('缺省 shape = rect', () => {
    const items = buildFocus([{ id: 'a', x: 0, y: 0, w: 10, h: 10 }]);
    expect(items[0].shape).toBe('rect');
  });
  it('circle shape 透传', () => {
    const items = buildFocus([{ id: 'a', x: 0, y: 0, w: 10, h: 10, shape: 'circle' }]);
    expect(items[0].shape).toBe('circle');
  });
});
