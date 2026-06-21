import { CombatState, CombatPhase } from './state';
import { Card, CardType } from './cards/types';
import { Intent, IntentType } from './enemies/intent';
import { isOverexposed } from './exposure';
import { drawSprite, SPRITES } from './sprites';
import { roundRect, roundRectTop, outlinedText } from './ui';

export const CARD_W = 130;
export const CARD_H = 182;
export const HAND_GAP = 18;
export const ENEMY_W = 130;
export const ENEMY_H = 150;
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

// 通用文本描边/投影色(暗调 HUD 在动态背景上一律带描边,保证可读)。
const OUTLINE = 'rgba(0,0,0,0.85)';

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

/** 第 i 个敌人的包围盒(左上角 + 宽高),供焦点环 / 命中共用。 */
export function enemyRect(canvas: HTMLCanvasElement, n: number, i: number): { x: number; y: number; w: number; h: number } {
  const { x, y } = enemyPositions(canvas, n)[i];
  return { x: x - ENEMY_W / 2, y: y - ENEMY_H / 2, w: ENEMY_W, h: ENEMY_H };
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

/** 第 i 张手牌的基础包围盒(未悬停抬起时的位置),供焦点环使用。 */
export function handCardRect(state: CombatState, canvas: HTMLCanvasElement, i: number): { x: number; y: number; w: number; h: number } {
  const L = layout(canvas);
  const n = state.hand.length;
  const startX = L.handStartX(n);
  return { x: startX + i * (CARD_W + HAND_GAP), y: L.handBaseY, w: CARD_W, h: CARD_H };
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

/**
 * 完整战斗渲染(兼容入口)。game.ts 实际拆成 world(可震)+ hud(不震)两遍调用。
 * 见 game-ui-design: motion-sickness-trigger — UI 控制层不应随震屏抖动。
 */
export function render(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  state: CombatState,
  hoverIndex: number,
  selectedEnemy: number,
  time = 0,
): void {
  renderCombatWorld(ctx, canvas, state, selectedEnemy);
  renderCombatHud(ctx, canvas, state, hoverIndex, time);
}

/** 世界层:背景 + 敌人(受震屏影响)。 */
export function renderCombatWorld(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  state: CombatState,
  selectedEnemy: number,
): void {
  drawBackground(ctx, canvas);
  drawEnemies(ctx, canvas, state, selectedEnemy);
}

/** HUD/控制层:低血警示 + 玩家面板 + 结束回合 + 手牌(不随震屏抖动)。 */
export function renderCombatHud(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  state: CombatState,
  hoverIndex: number,
  time: number,
): void {
  drawLowHpVignette(ctx, canvas, state, time);
  drawPlayerPanel(ctx, canvas, state, time);
  drawEndTurnButton(ctx, canvas, state);
  drawHand(ctx, canvas, state, hoverIndex);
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

// ── 低血量红色暗角脉冲(HUD 层首绘,提醒危险但不遮挡控件) ──
function drawLowHpVignette(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState, t: number): void {
  const ratio = state.playerMaxHp > 0 ? Math.max(0, state.playerHp) / state.playerMaxHp : 1;
  if (ratio >= 0.3 || ratio <= 0) return; // 仅 0~30% 触发
  const pulse = 0.5 + 0.5 * Math.sin(t * 4); // 危险时心跳节律
  const alpha = 0.10 + 0.12 * pulse;
  const rg = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.height * 0.3, canvas.width / 2, canvas.height / 2, canvas.width * 0.65);
  rg.addColorStop(0, 'rgba(0,0,0,0)');
  rg.addColorStop(1, `rgba(200,30,30,${alpha})`);
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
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

    // 敌人符号(像素 sprite 立绘;dead 不画 sprite,保留褪色灰框即可)
    const enemySprite = SPRITES['enemy_' + e.id];
    if (!dead) {
      if (enemySprite) {
        drawSprite(ctx, enemySprite, x, y, 4); // 24×24 → 96×96,几何居中
      } else {
        // fallback:未知敌人沿用 emoji 立绘
        outlinedText(ctx, enemyGlyph(e.id), x, y + 8, {
          font: '46px "Segoe UI Emoji", monospace', fill: '#c9a', align: 'center', outline: 'rgba(0,0,0,0.5)', outlineWidth: 4,
        });
      }
    }

    // 名字
    outlinedText(ctx, e.name, x, y - h / 2 - 30, {
      font: '17px monospace', fill: dead ? '#555' : C.ink, align: 'center', outline: OUTLINE,
    });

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
    outlinedText(ctx, `${Math.max(0, e.hp)} / ${e.maxHp}`, x, barY + 30, {
      font: '12px monospace', fill: '#fff', align: 'center', outline: OUTLINE, outlineWidth: 3,
    });

    // 状态徽章(易伤/虚弱/灼烧;>0 才画)。位于 HP 文本(barY+30)之下、敌人卡身底(barY+22)之外的安全行。
    if (!dead) {
      const s = e.status;
      let sbx = barX; const sby = barY + 44;
      ctx.textAlign = 'left';
      const drawEStat = (icon: string, n: number, color: string) => {
        if (n <= 0) return;
        const label = `${icon}${n}`;
        outlinedText(ctx, label, sbx, sby, {
          font: 'bold 12px "Segoe UI Emoji", monospace', fill: color, outline: OUTLINE, outlineWidth: 3,
        });
        sbx += ctx.measureText(label).width + 10;
      };
      drawEStat('💥', s.vulnerable, '#ffb060');
      drawEStat('😵', s.weak, '#9ab4c0');
      drawEStat('🔥', s.burn, '#ff6a4a');
      ctx.textAlign = 'left';
    }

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
  outlinedText(ctx, icon, x, y, {
    font: '16px "Segoe UI Emoji", monospace', fill: color, align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 3,
  });
  outlinedText(ctx, String(n), x + 16, y, {
    font: 'bold 13px monospace', fill: '#fff', align: 'center', outline: OUTLINE,
  });
}

/** 意图徽章:颜色 + 像素 sprite/emoji 图标 + 方向箭头冗余编码(攻击 ▲ / 防御 ▼)。 */
function drawIntent(ctx: CanvasRenderingContext2D, intent: Intent, x: number, y: number): void {
  let icon = '·', color = C.dim, label = '';
  // 方向箭头:攻击上指(袭来)、防御下指(收敛);蓄力/沉睡无箭头。冗余编码破除「仅靠颜色」。
  let arrow = '';
  switch (intent.type) {
    case IntentType.Attack: icon = '⚔'; color = '#ff6b6b'; label = String(intent.amount); arrow = '▲'; break;
    case IntentType.Defend: icon = '🛡'; color = '#6bb6ff'; label = String(intent.amount); arrow = '▼'; break;
    case IntentType.Charge: icon = '⚡'; color = '#ffd24a'; label = String(intent.amount); break;
    case IntentType.Sleep: icon = '💤'; color = '#888'; break;
  }
  // 徽章底
  ctx.fillStyle = 'rgba(10,10,18,0.7)';
  ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.stroke();
  // 中央图标:优先像素 sprite(12×12 → 24×24),fallback emoji
  const intentSprite = SPRITES['intent_' + intent.type];
  if (intentSprite) {
    drawSprite(ctx, intentSprite, x, y, 2);
  } else {
    outlinedText(ctx, icon, x, y + 7, {
      font: '22px "Segoe UI Emoji", monospace', fill: color, align: 'center', outline: 'rgba(0,0,0,0.5)', outlineWidth: 3,
    });
  }
  if (label) {
    // 箭头 + 数值(形状 + 颜色双重编码)
    const text = arrow ? `${arrow} ${label}` : label;
    outlinedText(ctx, text, x, y + 26, {
      font: 'bold 14px monospace', fill: '#fff', align: 'center', outline: OUTLINE,
    });
  }
  ctx.textAlign = 'left';
}

// ── 玩家面板:能量球 + 血条 + 护盾 + 牌堆 ──────────────────
function drawPlayerPanel(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: CombatState, t: number): void {
  const cy = canvas.height - 100;
  // 能量球(快门):左下圆
  const ex = 80, ey = cy + 18, er = 46;
  const eg = ctx.createRadialGradient(ex - 12, ey - 12, 6, ex, ey, er);
  eg.addColorStop(0, '#ffd98a'); eg.addColorStop(0.6, C.amber); eg.addColorStop(1, C.amberDark);
  ctx.fillStyle = eg;
  ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.stroke();
  outlinedText(ctx, String(state.shutter), ex, ey + 12, {
    font: 'bold 34px monospace', fill: '#1a1208', align: 'center', shadow: 'rgba(0,0,0,0.25)',
  });
  outlinedText(ctx, `/ ${state.maxShutter}`, ex, ey + 30, {
    font: '11px monospace', fill: '#1a1208', align: 'center',
  });

  // 血条(能量球右侧);低血量边框红脉冲
  const bx = 150, by = cy - 6, bw = 170, bh = 22;
  const hpRatio = Math.max(0, state.playerHp) / state.playerMaxHp;
  const lowHp = hpRatio < 0.3 && hpRatio > 0;
  const pulse = lowHp ? (0.5 + 0.5 * Math.sin(t * 6)) : 0;
  ctx.fillStyle = C.bloodDark;
  roundRect(ctx, bx, by, bw, bh, 8); ctx.fill();
  const hg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  hg.addColorStop(0, lowHp ? '#ff3a2a' : '#ff6a5a'); hg.addColorStop(1, C.blood);
  ctx.fillStyle = hg;
  roundRect(ctx, bx, by, Math.max(0, bw * hpRatio), bh, 8); ctx.fill();
  ctx.strokeStyle = lowHp ? `rgba(255,60,60,${0.5 + 0.5 * pulse})` : '#5a2020';
  ctx.lineWidth = lowHp ? 3 : 2;
  roundRect(ctx, bx, by, bw, bh, 8); ctx.stroke();
  outlinedText(ctx, `HP ${Math.max(0, state.playerHp)} / ${state.playerMaxHp}`, bx + bw / 2, by + 16, {
    font: 'bold 14px monospace', fill: '#fff', align: 'center', outline: OUTLINE,
  });

  // 护盾
  if (state.playerBlock > 0) {
    outlinedText(ctx, `🛡 ${state.playerBlock}`, bx, by + 44, {
      font: 'bold 18px "Segoe UI Emoji", monospace', fill: C.shield, outline: OUTLINE,
    });
  }
  outlinedText(ctx, `回合 ${state.turn}`, bx + 110, by + 44, {
    font: '13px monospace', fill: C.dim, outline: 'rgba(0,0,0,0.6)',
  });

  // 牌堆(抽 / 弃)
  drawPile(ctx, bx, by + 64, '📥', state.drawPile.length, '#9cf');
  drawPile(ctx, bx + 90, by + 64, '📤', state.discardPile.length, '#c9a');

  // 独立的状态行(by+88),避开牌堆(by+64,18px 字号)与护盾/回合(by+44)。
  const ps = state.playerStatus;
  let psx = bx; const psy = by + 88;
  ctx.textAlign = 'left';
  const drawPStat = (icon: string, n: number, color: string) => {
    if (n <= 0) return;
    outlinedText(ctx, `${icon}${n}`, psx, psy, {
      font: 'bold 16px "Segoe UI Emoji", monospace', fill: color, outline: OUTLINE, outlineWidth: 3,
    });
    psx += 44;
  };
  drawPStat('💪', ps.strength, '#ffd24a');
  drawPStat('💥', ps.vulnerable, '#ffb060');
  drawPStat('😵', ps.weak, '#9ab4c0');
  ctx.textAlign = 'left';
}

function drawPile(ctx: CanvasRenderingContext2D, x: number, y: number, icon: string, n: number, color: string): void {
  outlinedText(ctx, icon, x, y, {
    font: '18px "Segoe UI Emoji", monospace', fill: color, outline: 'rgba(0,0,0,0.6)', outlineWidth: 3,
  });
  outlinedText(ctx, String(n), x + 26, y, {
    font: 'bold 15px monospace', fill: C.ink, outline: OUTLINE,
  });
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
  outlinedText(ctx, '结束回合 ▶', b.x + b.w / 2, b.y + b.h / 2 + 7, {
    font: 'bold 19px monospace', fill: active ? '#fff' : '#666', align: 'center', outline: OUTLINE,
  });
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
  outlinedText(ctx, String(card.cost), cx, cy + 6, {
    font: 'bold 18px monospace', fill: '#1a1208', align: 'center',
  });

  // 中央类型符号:优先像素 sprite(12×12 → 48×48),fallback emoji
  const typeSprite = SPRITES['type_' + card.type];
  if (typeSprite) {
    drawSprite(ctx, typeSprite, x + CARD_W / 2, y + 78, 4);
  } else {
    outlinedText(ctx, typeGlyph(card.type), x + CARD_W / 2 + 16, y + 78, {
      font: '40px "Segoe UI Emoji", monospace', fill: playable ? accent : '#555', align: 'center', outline: 'rgba(0,0,0,0.5)', outlineWidth: 3,
    });
  }

  // 卡名
  outlinedText(ctx, card.name, x + 44, y + 30, {
    font: 'bold 15px monospace', fill: playable ? C.ink : '#777', outline: 'rgba(0,0,0,0.7)',
  });

  // 描述(描边换行,保证卡面文字可读)
  wrapOutlinedText(ctx, card.description, x + 12, y + 116, CARD_W - 24, 16, playable ? '#b8bdc8' : '#555');

  // 照片牌 EV(曝光值)可视化:一排小圆点 + 文字
  if (card.type === CardType.Photo) {
    const ev = typeof card.exposure === 'number' ? card.exposure : 0;
    const max = typeof card.maxExposure === 'number' ? card.maxExposure : 0;
    const dotR = 3.5;
    const dotGap = 11;
    const dotsW = max > 1 ? (max - 1) * dotGap : 0;
    const dotsX = x + CARD_W / 2 - dotsW / 2;
    const dotsY = y + CARD_H - 30;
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
    outlinedText(ctx, over ? '过曝' : `EV ${ev}/${max}`, x + CARD_W / 2, dotsY + 18, {
      font: 'bold 11px monospace',
      fill: over ? '#7a3a3a' : (ev < max ? '#e6a23c' : '#4ab8ff'),
      align: 'center', outline: 'rgba(0,0,0,0.6)',
    });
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

// ── 胜负遮罩已移除:战斗胜负由顶层 FSM 经 finishCombat → screens.drawRunEnd 统一处理 ──

// ── 文本工具 ─────────────────────────────────────────────
/** 描边换行文本(逐字宽度断行),替代裸 wrapText 以保证描述可读。 */
function wrapOutlinedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, fill: string): void {
  let line = '';
  let yy = y;
  ctx.font = '12px monospace';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      outlinedText(ctx, line, x, yy, { font: '12px monospace', fill, outline: 'rgba(0,0,0,0.6)', outlineWidth: 2 });
      yy += lh;
      line = ch;
    } else {
      line += ch;
    }
  }
  outlinedText(ctx, line, x, yy, { font: '12px monospace', fill, outline: 'rgba(0,0,0,0.6)', outlineWidth: 2 });
}
