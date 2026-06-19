import { CombatState, CombatPhase } from './state';
import { Card, CardType } from './cards/types';
import { Intent, IntentType } from './enemies/intent';
import { isOverexposed } from './exposure';

export const CARD_W = 130;
export const CARD_H = 182;
const HAND_GAP = 18;
const ENEMY_W = 130;
const ENEMY_H = 150;
const ENEMY_GAP = 250;

// ── 调色板(末世摄影师:暗调 + 琥珀暗房灯 + 青色高光) ──
const C = {
  bg0: '#0a0a14', bg1: '#1a1828',
  amber: '#e6a23c', amberDark: '#7a4a10',
  blood: '#e23b3b', bloodDark: '#3a0d0d',
  shield: '#4ab8ff', charge: '#ffd24a',
  ink: '#dfe4ee', dim: '#7b8190',
  attack: '#d94436', skill: '#3d7fd6', power: '#d8a534', photo: '#b06bd6',
};

export interface Layout {
  handBaseY: number;
  handStartX: (n: number) => number;
}

export function layout(canvas: HTMLCanvasElement): Layout {
  return {
    handBaseY: canvas.height - CARD_H - 14,
    handStartX: (n: number) => (canvas.width - (n * CARD_W + (n - 1) * HAND_GAP)) / 2,
  };
}

export function enemyPositions(canvas: HTMLCanvasElement, n: number): { x: number; y: number }[] {
  const totalW = (n - 1) * ENEMY_GAP;
  const startX = canvas.width / 2 - totalW / 2;
  const y = 215;
  return Array.from({ length: n }, (_, i) => ({ x: startX + i * ENEMY_GAP, y }));
}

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

export function hitTestHand(state: CombatState, canvas: HTMLCanvasElement, mx: number, my: number): number {
  const L = layout(canvas);
  const n = state.hand.length;
  const startX = L.handStartX(n);
  for (let i = 0; i < n; i++) {
    const x = startX + i * (CARD_W + HAND_GAP);
    if (mx >= x && mx <= x + CARD_W && my >= L.handBaseY - 34 && my <= L.handBaseY + CARD_H) {
      return i;
    }
  }
  return -1;
}

export function endTurnButton(canvas: HTMLCanvasElement) {
  return { x: canvas.width - 180, y: canvas.height - 74, w: 160, h: 56 };
}

/** 胜负/再来一局按钮(画面居中)。 */
export function restartButton(canvas: HTMLCanvasElement) {
  return { x: canvas.width / 2 - 110, y: canvas.height / 2 + 30, w: 220, h: 54 };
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
  drawPlayerPanel(ctx, canvas, state);
  drawEndTurnButton(ctx, canvas, state);
  drawHand(ctx, canvas, state, hoverIndex);
  drawPhaseBanner(ctx, canvas, state);
}

// ── 背景:渐变 + 暗角 + 扫描线 ─────────────────────────────
function drawBackground(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, C.bg1);
  g.addColorStop(1, C.bg0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 暗角(径向)
  const rg = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 200, canvas.width / 2, canvas.height / 2, canvas.width * 0.7);
  rg.addColorStop(0, 'rgba(0,0,0,0)');
  rg.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 扫描线(轻微胶片质感)
  ctx.fillStyle = 'rgba(255,255,255,0.015)';
  for (let y = 0; y < canvas.height; y += 3) ctx.fillRect(0, y, canvas.width, 1);
}

// ── 敌人 ─────────────────────────────────────────────────
function drawEnemies(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState, selectedEnemy: number): void {
  const pos = enemyPositions(canvas, state.enemies.length);
  state.enemies.forEach((e, i) => {
    const { x, y } = pos[i];
    const dead = e.hp <= 0;
    const selected = selectedEnemy === i && !dead;
    const w = ENEMY_W, h = ENEMY_H;

    if (selected) {
      ctx.fillStyle = 'rgba(74,184,255,0.16)';
      roundRect(ctx, x - w / 2 - 10, y - h / 2 - 10, w + 20, h + 20, 14);
      ctx.fill();
    }

    // 敌人主体(暗色圆角 + 描边)
    const body = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
    body.addColorStop(0, dead ? '#202024' : '#4a2f3a');
    body.addColorStop(1, dead ? '#0e0e12' : '#2a1822');
    ctx.fillStyle = body;
    roundRect(ctx, x - w / 2, y - h / 2, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = dead ? '#333' : (selected ? C.shield : '#7a3a4a');
    ctx.lineWidth = selected ? 3 : 2;
    roundRect(ctx, x - w / 2, y - h / 2, w, h, 12);
    ctx.stroke();

    // 敌人符号(简化立绘:中央大字符号)
    ctx.textAlign = 'center';
    ctx.fillStyle = dead ? '#444' : '#c9a';
    ctx.font = '46px "Segoe UI Emoji", monospace';
    ctx.fillText(enemyGlyph(e.id), x, y + 8);

    // 名字
    ctx.fillStyle = dead ? '#555' : C.ink;
    ctx.font = '17px monospace';
    ctx.fillText(e.name, x, y - h / 2 - 30);

    // 意图(头顶)
    if (!dead) drawIntent(ctx, e.intent, x, y - h / 2 - 58);

    // HP 条
    const barW = w - 16, barX = x - barW / 2, barY = y + h / 2 - 22;
    ctx.fillStyle = C.bloodDark;
    roundRect(ctx, barX, barY, barW, 12, 6); ctx.fill();
    const hpRatio = Math.max(0, e.hp) / e.maxHp;
    if (!dead) {
      const hg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      hg.addColorStop(0, '#ff5a4a'); hg.addColorStop(1, C.blood);
      ctx.fillStyle = hg;
      roundRect(ctx, barX, barY, Math.max(0, barW * hpRatio), 12, 6); ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.font = '12px monospace';
    ctx.fillText(`${Math.max(0, e.hp)} / ${e.maxHp}`, x, barY + 30);

    // 护盾 / 蓄力 角标
    if (e.block > 0) drawBadge(ctx, x - w / 2 + 16, y - h / 2 + 16, '🛡', e.block, C.shield);
    if (e.charge > 0) drawBadge(ctx, x + w / 2 - 16, y - h / 2 + 16, '⚡', e.charge, C.charge);
  });
  ctx.textAlign = 'left';
}

function enemyGlyph(id: string): string {
  switch (id) {
    case 'faded_echo': return '👤';
    case 'negative_wraith': return '🌫';
    case 'overexposed_titan': return '🗿';
    case 'lightleak_phantom': return '👻';
    case 'darkroom_tyrant': return '👁';
    default: return '▢';
  }
}

function drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, icon: string, n: number, color: string): void {
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.font = '16px "Segoe UI Emoji", monospace';
  ctx.fillText(icon, x, y);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(String(n), x + 16, y);
  ctx.textAlign = 'left';
}

function drawIntent(ctx: CanvasRenderingContext2D, intent: Intent, x: number, y: number): void {
  let icon = '·', color = C.dim, label = '';
  switch (intent.type) {
    case IntentType.Attack: icon = '⚔'; color = '#ff6b6b'; label = String(intent.amount); break;
    case IntentType.Defend: icon = '🛡'; color = '#6bb6ff'; label = String(intent.amount); break;
    case IntentType.Charge: icon = '⚡'; color = '#ffd24a'; label = String(intent.amount); break;
    case IntentType.Sleep: icon = '💤'; color = '#888'; break;
  }
  // 徽章底
  ctx.fillStyle = 'rgba(10,10,18,0.7)';
  ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.font = '22px "Segoe UI Emoji", monospace';
  ctx.fillText(icon, x, y + 7);
  if (label) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(label, x, y + 26);
  }
  ctx.textAlign = 'left';
}

// ── 玩家面板:能量球 + 血条 + 护盾 + 牌堆 ──────────────────
function drawPlayerPanel(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState): void {
  const cy = canvas.height - 100;
  // 能量球(快门):左下圆
  const ex = 80, ey = cy + 18, er = 46;
  const eg = ctx.createRadialGradient(ex - 12, ey - 12, 6, ex, ey, er);
  eg.addColorStop(0, '#ffd98a'); eg.addColorStop(0.6, C.amber); eg.addColorStop(1, C.amberDark);
  ctx.fillStyle = eg;
  ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#1a1208';
  ctx.font = 'bold 34px monospace'; ctx.textAlign = 'center';
  ctx.fillText(String(state.shutter), ex, ey + 12);
  ctx.font = '11px monospace'; ctx.fillStyle = '#1a1208';
  ctx.fillText(`/ ${state.maxShutter}`, ex, ey + 30);

  // 血条(能量球右侧)
  const bx = 150, by = cy - 6, bw = 170, bh = 22;
  ctx.fillStyle = C.bloodDark;
  roundRect(ctx, bx, by, bw, bh, 8); ctx.fill();
  const hpRatio = Math.max(0, state.playerHp) / state.playerMaxHp;
  const hg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  hg.addColorStop(0, '#ff6a5a'); hg.addColorStop(1, C.blood);
  ctx.fillStyle = hg;
  roundRect(ctx, bx, by, Math.max(0, bw * hpRatio), bh, 8); ctx.fill();
  ctx.strokeStyle = '#5a2020'; ctx.lineWidth = 2;
  roundRect(ctx, bx, by, bw, bh, 8); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center';
  ctx.fillText(`HP ${Math.max(0, state.playerHp)} / ${state.playerMaxHp}`, bx + bw / 2, by + 16);

  // 护盾
  ctx.textAlign = 'left';
  if (state.playerBlock > 0) {
    ctx.fillStyle = C.shield; ctx.font = 'bold 18px "Segoe UI Emoji", monospace';
    ctx.fillText(`🛡 ${state.playerBlock}`, bx, by + 44);
  }
  ctx.fillStyle = C.dim; ctx.font = '13px monospace';
  ctx.fillText(`回合 ${state.turn}`, bx + 110, by + 44);

  // 牌堆(抽 / 弃)
  drawPile(ctx, bx, by + 64, '📥', state.drawPile.length, '#9cf');
  drawPile(ctx, bx + 90, by + 64, '📤', state.discardPile.length, '#c9a');
}

function drawPile(ctx: CanvasRenderingContext2D, x: number, y: number, icon: string, n: number, color: string): void {
  ctx.textAlign = 'left';
  ctx.fillStyle = color; ctx.font = '18px "Segoe UI Emoji", monospace';
  ctx.fillText(icon, x, y);
  ctx.fillStyle = C.ink; ctx.font = 'bold 15px monospace';
  ctx.fillText(String(n), x + 26, y);
}

// ── 结束回合按钮 ──────────────────────────────────────────
function drawEndTurnButton(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState): void {
  const b = endTurnButton(canvas);
  const active = state.phase === CombatPhase.PlayerTurn;
  const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  g.addColorStop(0, active ? '#5a4a8a' : '#2a2a32');
  g.addColorStop(1, active ? '#3a2e5a' : '#1a1a20');
  ctx.fillStyle = g;
  roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.strokeStyle = active ? '#a8c4ff' : '#444'; ctx.lineWidth = 2;
  roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.stroke();
  ctx.fillStyle = active ? '#fff' : '#666';
  ctx.font = 'bold 19px monospace'; ctx.textAlign = 'center';
  ctx.fillText('结束回合 ▶', b.x + b.w / 2, b.y + b.h / 2 + 7);
  ctx.textAlign = 'left';
}

// ── 手牌 / 程序化卡牌美术 ─────────────────────────────────
function drawHand(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState, hoverIndex: number): void {
  const L = layout(canvas);
  const n = state.hand.length;
  const startX = L.handStartX(n);
  state.hand.forEach((card, i) => {
    const x = startX + i * (CARD_W + HAND_GAP);
    const y = hoverIndex === i ? L.handBaseY - 34 : L.handBaseY;
    const playable = state.shutter >= card.cost && !isOverexposed(card);
    drawCard(ctx, x, y, card, playable, hoverIndex === i);
  });
}

function drawCard(ctx: CanvasRenderingContext2D, x: number, y: number, card: Card, playable: boolean, hovered: boolean): void {
  const accent = colorByType(card.type);
  // 阴影
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, x + 3, y + 5, CARD_W, CARD_H, 12); ctx.fill();
  // 卡身渐变
  const g = ctx.createLinearGradient(x, y, x, y + CARD_H);
  g.addColorStop(0, playable ? '#26242e' : '#16151a');
  g.addColorStop(1, playable ? '#14131a' : '#0d0d11');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, CARD_W, CARD_H, 12); ctx.fill();
  // 顶部色条
  ctx.fillStyle = playable ? accent : '#3a3a40';
  roundRectTop(ctx, x, y, CARD_W, 8, 12);
  // 描边
  ctx.strokeStyle = hovered ? '#fff' : (playable ? accent : '#444');
  ctx.lineWidth = hovered ? 3 : 2;
  roundRect(ctx, x, y, CARD_W, CARD_H, 12); ctx.stroke();

  // cost 球(左上)
  const cx = x + 22, cy = y + 26;
  ctx.fillStyle = playable ? '#e6a23c' : '#555';
  ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#1a1208'; ctx.font = 'bold 18px monospace'; ctx.textAlign = 'center';
  ctx.fillText(String(card.cost), cx, cy + 6);

  // 中央类型符号
  ctx.fillStyle = playable ? accent : '#555';
  ctx.font = '40px "Segoe UI Emoji", monospace';
  ctx.fillText(typeGlyph(card.type), x + CARD_W / 2 + 16, y + 78);

  // 卡名
  ctx.fillStyle = playable ? C.ink : '#777';
  ctx.font = 'bold 15px monospace'; ctx.textAlign = 'left';
  ctx.fillText(card.name, x + 44, y + 30);

  // 描述
  ctx.fillStyle = playable ? '#b8bdc8' : '#555';
  ctx.font = '12px monospace';
  wrapText(ctx, card.description, x + 12, y + 116, CARD_W - 24, 16);

  // 照片牌 EV(曝光值)可视化:一排小圆点 + 文字
  if (card.type === CardType.Photo) {
    const ev = typeof card.exposure === 'number' ? card.exposure : 0;
    const max = typeof card.maxExposure === 'number' ? card.maxExposure : 0;
    const dotR = 3.5;
    const dotGap = 11;
    const dotsW = max > 1 ? (max - 1) * dotGap : 0;
    const dotsX = x + CARD_W / 2 - dotsW / 2;
    const dotsY = y + CARD_H - 30;
    // 过曝 → 暗红/灰;有 EV → 琥珀;满 → 青
    const over = ev <= 0;
    for (let k = 0; k < max; k++) {
      const dx = dotsX + k * dotGap;
      const filled = k < ev;
      if (over) {
        ctx.fillStyle = '#5a3030';
      } else if (filled) {
        ctx.fillStyle = (ev < max) ? '#e6a23c' : '#4ab8ff';
      } else {
        ctx.fillStyle = '#3a3a44';
      }
      ctx.beginPath(); ctx.arc(dx, dotsY, dotR, 0, Math.PI * 2); ctx.fill();
    }
    // 文字标注
    ctx.textAlign = 'center';
    ctx.fillStyle = over ? '#7a3a3a' : (ev < max ? '#e6a23c' : '#4ab8ff');
    ctx.font = 'bold 11px monospace';
    ctx.fillText(over ? '过曝' : `EV ${ev}/${max}`, x + CARD_W / 2, dotsY + 18);
    ctx.textAlign = 'left';
  }
}

function typeGlyph(t: CardType): string {
  switch (t) {
    case CardType.Attack: return '🗡';
    case CardType.Skill: return '✦';
    case CardType.Power: return '🌟';
    case CardType.Photo: return '📷';
  }
}

function colorByType(t: CardType): string {
  switch (t) {
    case CardType.Attack: return C.attack;
    case CardType.Skill: return C.skill;
    case CardType.Power: return C.power;
    case CardType.Photo: return C.photo;
  }
}

// ── 胜负遮罩 + 再来一局 ──────────────────────────────────
function drawPhaseBanner(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState): void {
  if (state.phase !== CombatPhase.Victory && state.phase !== CombatPhase.Defeat) return;
  const won = state.phase === CombatPhase.Victory;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bw = 480, bh = 200;
  const bx = canvas.width / 2 - bw / 2, by = canvas.height / 2 - bh / 2 - 40;
  const g = ctx.createLinearGradient(bx, by, bx, by + bh);
  g.addColorStop(0, won ? '#1c2a1a' : '#2a1414');
  g.addColorStop(1, won ? '#0e160c' : '#160a0a');
  ctx.fillStyle = g;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.fill();
  ctx.strokeStyle = won ? '#5fe06a' : '#e25a5a'; ctx.lineWidth = 3;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#5fe06a' : '#e25a5a';
  ctx.font = 'bold 44px monospace';
  ctx.fillText(won ? '残影已定格' : '显影失败', canvas.width / 2, by + 70);
  ctx.fillStyle = C.dim; ctx.font = '16px monospace';
  ctx.fillText(won ? '敌人被永远封存进了底片' : '你的底片在光中褪色……', canvas.width / 2, by + 104);

  // 再来一局按钮
  const b = restartButton(canvas);
  const bg = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  bg.addColorStop(0, '#4a4a8a'); bg.addColorStop(1, '#2e2e5a');
  ctx.fillStyle = bg;
  roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.strokeStyle = '#a8c4ff'; ctx.lineWidth = 2;
  roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 20px monospace';
  ctx.fillText('再来一局 ↻', b.x + b.w / 2, b.y + b.h / 2 + 7);
  ctx.textAlign = 'left';
}

// ── 几何工具 ─────────────────────────────────────────────
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function roundRectTop(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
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
