// src/sprite-paint.ts
// 极简「像素画绘制器」:在字符网格上用形状(填充椭圆/椭圆环/矩形/线)作画,
// 再导出为 Sprite.grid 所需的等宽字符串数组。
//
// 为什么用它:24×24 手写等宽字符串极易出错(逐格盲摆),而用形状原语组合
// 可得到干净轮廓 + 统一光源 + 均匀描边(pixel-art-sprites skill:轮廓优先、
// 统一左上光源、硬边、hue-shift 阴影)。尺寸由构造保证,过 sprites.test 维度断言。

export interface Painter {
  readonly w: number;
  readonly h: number;
  readonly cells: string[][];
}

export function painter(w: number, h: number): Painter {
  const cells: string[][] = [];
  for (let y = 0; y < h; y++) cells.push('.'.repeat(w).split(''));
  return { w, h, cells };
}

export function set(p: Painter, x: number, y: number, ch: string): void {
  if (x >= 0 && x < p.w && y >= 0 && y < p.h) p.cells[y][x] = ch;
}

export function fillRect(p: Painter, x: number, y: number, w: number, h: number, ch: string): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(p, i, j, ch);
}

/** 填充椭圆(中心 cx,cy;半径 rx,ry)。逐格判 (dx/rx)²+(dy/ry)²<=1。 */
export function fillEllipse(p: Painter, cx: number, cy: number, rx: number, ry: number, ch: string): void {
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const dx = (x + 0.5 - cx) / Math.max(0.5, rx);
      const dy = (y + 0.5 - cy) / Math.max(0.5, ry);
      if (dx * dx + dy * dy <= 1) set(p, x, y, ch);
    }
  }
}

/**
 * 同心偏移阴影:先画「影」色椭圆,再在其左上偏移处叠更小「中间色」,
 * 再更小「高光」—— 三层偏移椭圆读作「左上光源」体积感,避枕形阴影。
 * 最后外层描边(outR = baseR + 1)铺一圈 outline 色。
 */
export function shadedBall(
  p: Painter,
  cx: number, cy: number, rx: number, ry: number,
  outline: string, shadow: string, mid: string, high: string,
): void {
  // 描边:略大椭圆铺 outline
  fillEllipse(p, cx, cy, rx + 1, ry + 1, outline);
  // 影(底)
  fillEllipse(p, cx + 1, cy + 1, rx, ry, shadow);
  // 中间(左上偏移)
  fillEllipse(p, cx - 1, cy - 1, rx - 1.5, ry - 1.5, mid);
  // 高光(更左上、更小)
  fillEllipse(p, cx - 2.5, cy - 2.5, rx - 3.5, ry - 3.5, high);
}

/** Bresenham 直线。 */
export function line(p: Painter, x0: number, y0: number, x1: number, y1: number, ch: string): void {
  let dx = Math.abs(x1 - x0);
  let dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0, y = y0;
  for (;;) {
    set(p, x, y, ch);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

export function hline(p: Painter, x0: number, x1: number, y: number, ch: string): void {
  const a = Math.min(x0, x1), b = Math.max(x0, x1);
  for (let x = a; x <= b; x++) set(p, x, y, ch);
}

export function vline(p: Painter, x: number, y0: number, y1: number, ch: string): void {
  const a = Math.min(y0, y1), b = Math.max(y0, y1);
  for (let y = a; y <= b; y++) set(p, x, y, ch);
}

/** 导出为等宽字符串数组(Sprite.grid)。 */
export function toRows(p: Painter): string[] {
  return p.cells.map((row) => row.join(''));
}
