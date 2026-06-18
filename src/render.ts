import { CombatState, CombatPhase } from './state';
import { Card, CardType } from './cards/types';

export const CARD_W = 120;
export const CARD_H = 170;

const HAND_GAP = 20;

export interface Layout {
  handBaseY: number;
  handStartX: (n: number) => number;
}

export function layout(canvas: HTMLCanvasElement): Layout {
  return {
    handBaseY: canvas.height - CARD_H - 12,
    handStartX: (n: number) => (canvas.width - (n * CARD_W + (n - 1) * HAND_GAP)) / 2,
  };
}

/** 返回鼠标所在手牌 index,否则 -1。 */
export function hitTestHand(state: CombatState, canvas: HTMLCanvasElement, mx: number, my: number): number {
  const L = layout(canvas);
  const n = state.hand.length;
  const startX = L.handStartX(n);
  for (let i = 0; i < n; i++) {
    const x = startX + i * (CARD_W + HAND_GAP);
    if (mx >= x && mx <= x + CARD_W && my >= L.handBaseY - 30 && my <= L.handBaseY + CARD_H) {
      return i;
    }
  }
  return -1;
}

export function endTurnButton(canvas: HTMLCanvasElement) {
  return { x: canvas.width - 170, y: canvas.height - 70, w: 150, h: 50 };
}

export function render(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  state: CombatState,
  hoverIndex: number,
): void {
  ctx.fillStyle = '#0e0e12';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawEnemies(ctx, state);
  drawHud(ctx, canvas, state);
  drawEndTurnButton(ctx, canvas, state);
  drawHand(ctx, canvas, state, hoverIndex);
  drawPhaseBanner(ctx, canvas, state);
}

function drawEnemies(ctx: CanvasRenderingContext2D, state: CombatState): void {
  ctx.textAlign = 'center';
  state.enemies.forEach((e, i) => {
    const x = 420 + i * 220;
    const y = 240;
    ctx.fillStyle = '#3a2a2a';
    ctx.fillRect(x - 60, y - 60, 120, 120);
    ctx.strokeStyle = '#7a4a4a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 60, y - 60, 120, 120);
    ctx.fillStyle = '#e88';
    ctx.font = '20px monospace';
    ctx.fillText(e.name, x, y - 78);
    ctx.fillStyle = '#fff';
    ctx.font = '18px monospace';
    ctx.fillText(`HP ${Math.max(0, e.hp)}/${e.maxHp}`, x, y + 92);
    if (e.block > 0) {
      ctx.fillStyle = '#5af';
      ctx.fillText(`🛡${e.block}`, x + 78, y - 50);
    }
  });
  ctx.textAlign = 'left';
}

function drawHud(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState): void {
  ctx.fillStyle = '#cfcfcf';
  ctx.font = '22px monospace';
  ctx.fillText(`HP ${state.playerHp}/${state.playerMaxHp}`, 32, canvas.height - 78);
  ctx.fillText(`快门 ${state.shutter}/${state.maxShutter}`, 32, canvas.height - 48);
  ctx.fillText(`回合 ${state.turn}`, 220, canvas.height - 48);
  if (state.playerBlock > 0) {
    ctx.fillStyle = '#5af';
    ctx.fillText(`🛡${state.playerBlock}`, 220, canvas.height - 78);
  }
}

function drawEndTurnButton(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState): void {
  const b = endTurnButton(canvas);
  const active = state.phase === CombatPhase.PlayerTurn;
  ctx.fillStyle = active ? '#4a4a6a' : '#333';
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = active ? '#8af' : '#555';
  ctx.lineWidth = 2;
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = active ? '#fff' : '#888';
  ctx.font = '18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('结束回合', b.x + b.w / 2, b.y + 32);
  ctx.textAlign = 'left';
}

function drawHand(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState, hoverIndex: number): void {
  const L = layout(canvas);
  const n = state.hand.length;
  const startX = L.handStartX(n);
  state.hand.forEach((card, i) => {
    const x = startX + i * (CARD_W + HAND_GAP);
    const y = hoverIndex === i ? L.handBaseY - 30 : L.handBaseY;
    drawCard(ctx, x, y, card, state.shutter >= card.cost);
  });
}

function drawCard(ctx: CanvasRenderingContext2D, x: number, y: number, card: Card, playable: boolean): void {
  ctx.fillStyle = playable ? '#1c1c24' : '#15151a';
  ctx.fillRect(x, y, CARD_W, CARD_H);
  ctx.strokeStyle = colorByType(card.type);
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, CARD_W, CARD_H);
  ctx.fillStyle = playable ? '#fff' : '#777';
  ctx.font = '16px monospace';
  ctx.fillText(card.name, x + 10, y + 28);
  ctx.fillStyle = playable ? '#9cf' : '#466';
  ctx.font = '20px monospace';
  ctx.fillText(`${card.cost}`, x + 10, y + CARD_H - 14);
  ctx.fillStyle = playable ? '#bbb' : '#555';
  ctx.font = '12px monospace';
  wrapText(ctx, card.description, x + 10, y + 56, CARD_W - 20, 16);
}

function colorByType(t: CardType): string {
  switch (t) {
    case CardType.Attack: return '#e55';
    case CardType.Skill: return '#5af';
    case CardType.Power: return '#cc5';
    case CardType.Photo: return '#c5c';
  }
}

function drawPhaseBanner(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState): void {
  if (state.phase === CombatPhase.Victory) {
    ctx.fillStyle = '#2e2';
    ctx.font = '40px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('胜利!残影已定格', canvas.width / 2, 120);
    ctx.textAlign = 'left';
  } else if (state.phase === CombatPhase.Defeat) {
    ctx.fillStyle = '#e33';
    ctx.font = '40px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('失败', canvas.width / 2, 120);
    ctx.textAlign = 'left';
  }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number): void {
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lh;
      line = ch;
    } else {
      line += ch;
    }
  }
  ctx.fillText(line, x, y);
}
