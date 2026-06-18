import { CombatState, CombatPhase } from './state';
import { Card, CardType } from './cards/types';
import { Intent, IntentType } from './enemies/intent';

export const CARD_W = 120;
export const CARD_H = 170;
const HAND_GAP = 20;
const ENEMY_W = 120;
const ENEMY_H = 120;
const ENEMY_GAP = 240;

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

/** 多敌人居中排列的位置(每个敌人中心点)。 */
export function enemyPositions(canvas: HTMLCanvasElement, n: number): { x: number; y: number }[] {
  const totalW = (n - 1) * ENEMY_GAP;
  const startX = canvas.width / 2 - totalW / 2;
  const y = 230;
  return Array.from({ length: n }, (_, i) => ({ x: startX + i * ENEMY_GAP, y }));
}

/** 返回鼠标所在的敌人 index(含已死),否则 -1。 */
export function hitTestEnemy(state: CombatState, canvas: HTMLCanvasElement, mx: number, my: number): number {
  const pos = enemyPositions(canvas, state.enemies.length);
  for (let i = 0; i < state.enemies.length; i++) {
    const { x, y } = pos[i];
    if (mx >= x - ENEMY_W / 2 && mx <= x + ENEMY_W / 2 && my >= y - ENEMY_H / 2 && my <= y + ENEMY_H / 2) {
      return i;
    }
  }
  return -1;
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
  selectedEnemy: number,
): void {
  drawBackground(ctx, canvas);
  drawEnemies(ctx, canvas, state, selectedEnemy);
  drawHud(ctx, canvas, state);
  drawEndTurnButton(ctx, canvas, state);
  drawHand(ctx, canvas, state, hoverIndex);
  drawPhaseBanner(ctx, canvas, state);
}

function drawBackground(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, '#17171f');
  g.addColorStop(1, '#08080c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawEnemies(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState, selectedEnemy: number): void {
  const pos = enemyPositions(canvas, state.enemies.length);
  ctx.textAlign = 'center';
  state.enemies.forEach((e, i) => {
    const { x, y } = pos[i];
    const dead = e.hp <= 0;
    const selected = selectedEnemy === i && !dead;

    if (selected) {
      ctx.fillStyle = 'rgba(120,170,255,0.16)';
      ctx.fillRect(x - ENEMY_W / 2 - 8, y - ENEMY_H / 2 - 8, ENEMY_W + 16, ENEMY_H + 16);
    }
    ctx.fillStyle = dead ? '#1a1a1a' : '#3a2a2a';
    ctx.fillRect(x - ENEMY_W / 2, y - ENEMY_H / 2, ENEMY_W, ENEMY_H);
    ctx.strokeStyle = dead ? '#3a3a3a' : (selected ? '#8af' : '#7a4a4a');
    ctx.lineWidth = selected ? 3 : 2;
    ctx.strokeRect(x - ENEMY_W / 2, y - ENEMY_H / 2, ENEMY_W, ENEMY_H);

    ctx.fillStyle = dead ? '#666' : '#e88';
    ctx.font = '20px monospace';
    ctx.fillText(e.name, x, y - ENEMY_H / 2 - 28);

    if (!dead) drawIntent(ctx, e.intent, x, y - ENEMY_H / 2 - 60);

    // HP 条
    const hpRatio = Math.max(0, e.hp) / e.maxHp;
    ctx.fillStyle = '#400';
    ctx.fillRect(x - ENEMY_W / 2, y + ENEMY_H / 2 + 8, ENEMY_W, 10);
    ctx.fillStyle = dead ? '#333' : '#e44';
    ctx.fillRect(x - ENEMY_W / 2, y + ENEMY_H / 2 + 8, ENEMY_W * hpRatio, 10);
    ctx.fillStyle = '#fff';
    ctx.font = '14px monospace';
    ctx.fillText(`${Math.max(0, e.hp)}/${e.maxHp}`, x, y + ENEMY_H / 2 + 32);

    if (e.block > 0) {
      ctx.fillStyle = '#5af';
      ctx.fillText(`🛡${e.block}`, x + ENEMY_W / 2 - 24, y - ENEMY_H / 2 + 16);
    }
    if (e.charge > 0) {
      ctx.fillStyle = '#fc4';
      ctx.fillText(`⚡${e.charge}`, x - ENEMY_W / 2 + 24, y - ENEMY_H / 2 + 16);
    }
  });
  ctx.textAlign = 'left';
}

function drawIntent(ctx: CanvasRenderingContext2D, intent: Intent, x: number, y: number): void {
  let icon = '·', color = '#ccc', label = '';
  switch (intent.type) {
    case IntentType.Attack: icon = '⚔'; color = '#ff6b6b'; label = String(intent.amount); break;
    case IntentType.Defend: icon = '🛡'; color = '#6bb6ff'; label = String(intent.amount); break;
    case IntentType.Charge: icon = '⚡'; color = '#ffd24a'; label = String(intent.amount); break;
    case IntentType.Sleep: icon = '💤'; color = '#999'; break;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.font = '26px "Segoe UI Emoji", "Apple Color Emoji", monospace';
  ctx.fillText(icon, x, y);
  if (label) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(label, x, y + 20);
  }
  ctx.textAlign = 'left';
}

function drawHud(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState): void {
  ctx.fillStyle = '#cfcfcf';
  ctx.font = '22px monospace';
  ctx.fillText(`HP ${state.playerHp}/${state.playerMaxHp}`, 32, canvas.height - 78);
  ctx.fillText(`快门 ${state.shutter}/${state.maxShutter}`, 32, canvas.height - 48);
  ctx.fillText(`回合 ${state.turn}`, 220, canvas.height - 48);
  ctx.fillText(`抽 ${state.drawPile.length} / 弃 ${state.discardPile.length}`, 220, canvas.height - 78);
  if (state.playerBlock > 0) {
    ctx.fillStyle = '#5af';
    ctx.fillText(`🛡${state.playerBlock}`, 400, canvas.height - 78);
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
