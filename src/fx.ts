/** Juice 特效系统:浮动文字(伤害/护盾/暴击/治疗飘字)、屏幕震动、全屏闪白。
 *  文本一律经 ui.outlinedText 描边/投影(见 game-ui-design: no-text-outline-or-shadow)。
 *  伤害数字按 kind 分级:暴击(黄/大/强弹出)、格挡(蓝)、治疗(绿/上浮)、普通(白红)。 */

import { outlinedText } from './ui';

export type FloatKind = 'damage' | 'crit' | 'block' | 'heal';

export interface FloatingText {
  x: number; y: number; text: string; color: string;
  life: number; maxLife: number; vy: number; size: number;
  kind: FloatKind;
}

export interface FxState {
  floats: FloatingText[];
  shake: number;
  flash: number;
  flashColor: string;
}

export function createFx(): FxState {
  return { floats: [], shake: 0, flash: 0, flashColor: '#fff' };
}

/** 生成飘字。kind 影响渲染分级(暴击/格挡/治疗/普通)。 */
export function spawnFloat(
  fx: FxState,
  x: number, y: number, text: string, color: string,
  size = 24, kind: FloatKind = 'damage',
): void {
  // 治疗上浮更快;其余向上缓飘
  const vy = kind === 'heal' ? -78 : -58;
  fx.floats.push({ x, y, text, color, life: 1.2, maxLife: 1.2, vy, size, kind });
}

export function spawnShake(fx: FxState, amount: number): void {
  fx.shake = Math.min(18, fx.shake + amount);
}

export function spawnFlash(fx: FxState, color: string, strength = 0.5): void {
  fx.flash = Math.min(1, fx.flash + strength);
  fx.flashColor = color;
}

export function updateFx(fx: FxState, dt: number): void {
  for (const f of fx.floats) {
    f.life -= dt;
    f.y += f.vy * dt;
  }
  fx.floats = fx.floats.filter((f) => f.life > 0);
  fx.shake = Math.max(0, fx.shake - dt * 32);
  fx.flash = Math.max(0, fx.flash - dt * 1.6);
}

/** 暴击额外水平抖动幅度(弹出时的微震)。 */
function critJitter(kind: FloatKind, age: number): number {
  if (kind !== 'crit') return 0;
  if (age > 0.18) return 0;
  return (1 - age / 0.18) * 6 * (Math.random() - 0.5) * 2;
}

export function drawFx(ctx: CanvasRenderingContext2D, fx: FxState, canvas: HTMLCanvasElement): void {
  drawFloats(ctx, fx);
  drawFlash(ctx, fx, canvas);
}

/** 世界层飘字(伤害/格挡/暴击/治疗)——随世界坐标,可与震屏同层。 */
export function drawFloats(ctx: CanvasRenderingContext2D, fx: FxState): void {
  for (const f of fx.floats) {
    const age = f.maxLife - f.life;
    // 弹出缩放:前 150ms 从 1.4 → 1.0(ease-out)
    const popT = Math.min(1, age / 0.15);
    const scale = 1 + (1 - popT) * (f.kind === 'crit' ? 0.7 : 0.4);
    const jx = critJitter(f.kind, age);
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.life / f.maxLife);
    ctx.translate(f.x + jx, f.y);
    ctx.scale(scale, scale);
    // 暴击:加粗描边 + 更大字号已在 size 里;治疗:绿色本就上浮
    outlinedText(ctx, f.text, 0, 0, {
      font: `bold ${f.size}px monospace`,
      fill: f.color,
      align: 'center',
      outline: f.kind === 'crit' ? '#3a2a00' : 'rgba(0,0,0,0.85)',
      outlineWidth: f.kind === 'crit' ? 5 : 4,
      shadow: 'rgba(0,0,0,0.6)',
    });
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

/** 屏幕层全屏闪光(受击红闪等)——屏幕空间,不随世界震屏。 */
export function drawFlash(ctx: CanvasRenderingContext2D, fx: FxState, canvas: HTMLCanvasElement): void {
  if (fx.flash > 0) {
    ctx.globalAlpha = fx.flash * 0.4;
    ctx.fillStyle = fx.flashColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
  }
}

/** 当前震屏偏移(基于 shake 强度的随机扰动)。reduceMotion 时调用方应直接传 0。 */
export function shakeOffset(fx: FxState): { x: number; y: number } {
  if (fx.shake <= 0) return { x: 0, y: 0 };
  return {
    x: (Math.random() - 0.5) * fx.shake,
    y: (Math.random() - 0.5) * fx.shake,
  };
}
