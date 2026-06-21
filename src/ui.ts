// src/ui.ts
// 共享 UI 原语:圆角矩形、带描边/阴影的可读文本、焦点环。
// 供 render.ts / screens.ts / fx.ts 复用,统一「末世暗调」的可读性与焦点语言。
// 参见 game-ui-design skill: no-text-outline-or-shadow(readability)、
// controller-first navigation(焦点指示需高对比 + 动画 + 适配任意背景)。

/** 圆角矩形路径(仅构造 path,不填充/不描边)。调用方自行 fill()/stroke()。 */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** 仅顶部圆角的填充条(卡片色条 / 进度条顶部圆角)。会执行 fill()。 */
export function roundRectTop(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.fill();
}

export interface TextOpts {
  font: string;
  fill: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  /** 描边色;传则描边(默认宽度 3px,lineJoin=round)。HUD 文本建议传黑色描边。 */
  outline?: string;
  outlineWidth?: number;
  /** 投影色;传则向下 2px 轻模糊投影,增强景深与任意背景下的可读性。 */
  shadow?: string;
}

/**
 * 高可读文本:可选投影 → 描边 → 填充。
 * 默认 alphabetic 基线,与既有裸 fillText 的坐标语义一致(无需全量改坐标)。
 * 复位 lineJoin/lineWidth,避免污染后续几何描边。
 */
export function outlinedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextOpts): void {
  ctx.font = o.font;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'alphabetic';
  ctx.lineJoin = 'round';
  // 投影(向下偏移 + 轻模糊):先画一次填充产生阴影
  if (o.shadow) {
    ctx.save();
    ctx.shadowColor = o.shadow;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;
    ctx.shadowBlur = 3;
    ctx.fillStyle = o.fill;
    ctx.fillText(text, x, y);
    ctx.restore();
  }
  // 描边
  if (o.outline && (o.outlineWidth ?? 3) > 0) {
    ctx.lineWidth = o.outlineWidth ?? 3;
    ctx.strokeStyle = o.outline;
    ctx.strokeText(text, x, y);
  }
  // 填充
  ctx.fillStyle = o.fill;
  ctx.fillText(text, x, y);
  // 复位(避免影响后续 roundRect 等几何描边)
  ctx.lineJoin = 'miter';
  ctx.lineWidth = 1;
}

export type FocusShape = 'rect' | 'circle';

export interface FocusRect {
  x: number; y: number; w: number; h: number;
}

/**
 * 焦点指示:脉冲描边 + 外发光,形状自适应 rect/circle。
 * 满足 skill 焦点指示三要求:高对比描边 + 动画(脉冲)+ 适配任意背景(发光)。
 * @param t 单调时间(秒),用于脉冲相位。
 */
export function drawFocusRing(
  ctx: CanvasRenderingContext2D,
  r: FocusRect,
  shape: FocusShape,
  t: number,
  color = '#ffd24a',
): void {
  const pulse = 0.5 + 0.5 * Math.sin(t * 6); // 0..1
  const pad = 6 + pulse * 3;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 12 + pulse * 10;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  if (shape === 'circle') {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const rad = Math.max(r.w, r.h) / 2 + pad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    roundRect(ctx, r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2, 14);
    ctx.stroke();
  }
  ctx.restore();
}
