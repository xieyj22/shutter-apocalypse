/** Juice 特效系统:浮动文字(伤害/护盾飘字)、屏幕震动、全屏闪白。 */

export interface FloatingText {
  x: number; y: number; text: string; color: string;
  life: number; maxLife: number; vy: number; size: number;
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

export function spawnFloat(fx: FxState, x: number, y: number, text: string, color: string, size = 24): void {
  fx.floats.push({ x, y, text, color, life: 0.9, maxLife: 0.9, vy: -62, size });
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
  fx.floats = fx.floats.filter(f => f.life > 0);
  fx.shake = Math.max(0, fx.shake - dt * 50);
  fx.flash = Math.max(0, fx.flash - dt * 2.5);
}

export function drawFx(ctx: CanvasRenderingContext2D, fx: FxState, canvas: HTMLCanvasElement): void {
  for (const f of fx.floats) {
    ctx.globalAlpha = Math.min(1, f.life / f.maxLife);
    ctx.fillStyle = f.color;
    ctx.font = `bold ${f.size}px monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
  if (fx.flash > 0) {
    ctx.globalAlpha = fx.flash * 0.4;
    ctx.fillStyle = fx.flashColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
  }
}

/** 当前震屏偏移(基于 shake 强度的随机扰动)。 */
export function shakeOffset(fx: FxState): { x: number; y: number } {
  if (fx.shake <= 0) return { x: 0, y: 0 };
  return {
    x: (Math.random() - 0.5) * fx.shake,
    y: (Math.random() - 0.5) * fx.shake,
  };
}
