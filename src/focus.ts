// src/focus.ts
// 纯几何的键盘 / 手柄方向导航:在焦点项列表里,从当前项沿指定方向找最近邻。
// 与 Canvas 解耦,可独立单测。
//
// 设计目标(见 game-ui-design skill: Controller-First Navigation):
//  - 方向键:在「目标方向半平面」内挑主轴距离最近、垂直偏移最小的项;
//  - Tab:按阅读顺序(先 y 后 x)循环;
//  - 形状仅用于绘制焦点环,不影响导航几何。

export type FocusShape = 'rect' | 'circle';

export interface FocusItem {
  /** 语义 id(由各场景给出,命中/激活时回查)。 */
  id: string;
  x: number; y: number; w: number; h: number;
  /** 中心(导航用,buildFocus 计算)。 */
  cx: number; cy: number;
  shape: FocusShape;
}

export type Dir = 'left' | 'right' | 'up' | 'down';

export interface RawFocus {
  id: string;
  x: number; y: number; w: number; h: number;
  shape?: FocusShape;
}

/** 把原始矩形列表组装成 FocusItem(补中心)。 */
export function buildFocus(items: RawFocus[]): FocusItem[] {
  return items.map((it) => ({
    id: it.id,
    x: it.x, y: it.y, w: it.w, h: it.h,
    cx: it.x + it.w / 2,
    cy: it.y + it.h / 2,
    shape: it.shape ?? 'rect',
  }));
}

/**
 * 从 index 沿 dir 找最佳邻居;列表空 → -1;无候选 → 原地不动。
 * 候选须严格落在目标方向半平面内(同向偏移)。
 * 评分:主轴距离为主;「同行/同列」(垂直偏移在容差内)的候选优先,
 * 跨行/跨列的候选大幅降权 —— 避免「向右」误跳到斜下方更近的项(如设置面板
 * 从「静音」向右却跳到「放弃」)。容差按两项半高取,适配不同控件尺寸。
 */
export function moveFocus(items: FocusItem[], index: number, dir: Dir): number {
  if (items.length === 0) return -1;
  if (index < 0 || index >= items.length) return 0;
  const cur = items[index];
  const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
  const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;

  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < items.length; i++) {
    if (i === index) continue;
    const it = items[i];
    const ox = it.cx - cur.cx;
    const oy = it.cy - cur.cy;
    if (dx !== 0 && Math.sign(ox) !== dx) continue;
    if (dy !== 0 && Math.sign(oy) !== dy) continue;
    const primary = dx !== 0 ? Math.abs(ox) : Math.abs(oy);
    const perp = dx !== 0 ? Math.abs(oy) : Math.abs(ox);
    // 同行/同列容差:取两项半高(纵向)或半宽(横向)的较小者 + 余量
    const tol = (dx !== 0 ? Math.min(cur.h, it.h) : Math.min(cur.w, it.w)) / 2 + 4;
    const sameLine = perp <= tol;
    // 同行/同列:perp 轻微计分;跨行/跨列:perp 重罚 + 固定惩罚,确保同行优先
    const score = primary + (sameLine ? perp * 0.3 : perp * 2 + 200);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best >= 0 ? best : index;
}

/** Tab / Shift+Tab:按阅读顺序(先 y 升序,再 x 升序)循环。空列表 → -1。 */
export function tabOrder(items: FocusItem[], index: number, forward: boolean): number {
  if (items.length === 0) return -1;
  const order = items
    .map((_, i) => i)
    .sort((a, b) => items[a].cy - items[b].cy || items[a].cx - items[b].cx);
  const start = index >= 0 && index < items.length ? index : order[0];
  const pos = order.indexOf(start);
  const next = (pos + (forward ? 1 : -1) + order.length) % order.length;
  return order[next];
}

/** 把 index clamp 到 [0,len-1];空列表 → -1。 */
export function clampFocus(items: FocusItem[], index: number): number {
  if (items.length === 0) return -1;
  if (index < 0) return 0;
  if (index >= items.length) return items.length - 1;
  return index;
}
