import { RunPhase, type RunState } from './run';
import type { MapNode, MapGraph } from './map';
import { reachableFrom, findNode, NodeType } from './map';
import { ALL_RELICS } from './relics';
import { restartButton } from './render';
import { captureCard, CAPTUREABLE_IDS } from './capture';
import { isDevelopable } from './exposure';
import { drawSprite, SPRITES } from './sprites';
import { CardType, EffectType, Rarity, type Card } from './cards/types';
import { PROLOGUE, BOSS_INTRO, VICTORY_EPILOGUE, DEFEAT_EPILOGUE } from './story';
import type { AudioSettings } from './audio';
import type { DisplaySettings } from './display';
import { roundRect, roundRectTop, outlinedText } from './ui';

// ── 调色板(对齐 render.ts 末世暗调 + 琥珀/青高光) ──
const C = {
  bg0: '#0a0a14', bg1: '#1a1828',
  amber: '#e6a23c', amberDark: '#7a4a10',
  ink: '#dfe4ee', dim: '#7b8190',
  cyan: '#4ab8ff', blood: '#e23b3b',
  combat: '#d94436', elite: '#b06bd6', camp: '#e6a23c',
  shop: '#3d7fd6', event: '#5fe06a', boss: '#ff3b3b',
};
const OUTLINE = 'rgba(0,0,0,0.85)';

export const SHOP_RELIC_COST = 35;

// ── 几何工具(走 ui.ts,不再各文件重复) ──

function drawBackground(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, C.bg1);
  g.addColorStop(1, C.bg0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 暗角
  const rg = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 200, canvas.width / 2, canvas.height / 2, canvas.width * 0.7);
  rg.addColorStop(0, 'rgba(0,0,0,0)');
  rg.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawHUD(ctx: CanvasRenderingContext2D, _canvas: HTMLCanvasElement, run: RunState, y: number): void {
  outlinedText(ctx, `HP ${run.hp} / ${run.maxHp}`, 24, y, {
    font: 'bold 16px monospace', fill: C.ink, outline: OUTLINE,
  });
  outlinedText(ctx, `🎞 ${run.films}`, 180, y, {
    font: 'bold 16px monospace', fill: C.amber, outline: OUTLINE,
  });
  outlinedText(ctx, `✦ ${run.relics.length} 遗物`, 260, y, {
    font: 'bold 16px monospace', fill: C.cyan, outline: OUTLINE,
  });
  outlinedText(ctx, `📷 ${run.album.length}/${CAPTUREABLE_IDS.length} 图鉴`, 380, y, {
    font: 'bold 16px monospace', fill: C.dim, outline: OUTLINE,
  });
}

function btn(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  label: string, enabled: boolean, accent: string,
): { x: number; y: number; w: number; h: number } {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, enabled ? accent : '#2a2a32');
  g.addColorStop(1, enabled ? '#1a1a2a' : '#16161c');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = enabled ? '#fff' : '#444';
  ctx.lineWidth = enabled ? 2 : 1;
  roundRect(ctx, x, y, w, h, 12); ctx.stroke();
  outlinedText(ctx, label, x + w / 2, y + h / 2 + 7, {
    font: 'bold 19px monospace', fill: enabled ? '#fff' : '#666', align: 'center', outline: OUTLINE,
  });
  return { x, y, w, h };
}

function hitBtn(b: { x: number; y: number; w: number; h: number }, mx: number, my: number): boolean {
  return mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h;
}

// ── 节点类型 → 图标/颜色 ──
function nodeGlyph(t: NodeType): string {
  switch (t) {
    case NodeType.Combat: return '⚔';
    case NodeType.Elite: return '💀';
    case NodeType.Campfire: return '🔥';
    case NodeType.Shop: return '🏪';
    case NodeType.Event: return '❓';
    case NodeType.Boss: return '👑';
  }
}
function nodeColor(t: NodeType): string {
  switch (t) {
    case NodeType.Combat: return C.combat;
    case NodeType.Elite: return C.elite;
    case NodeType.Campfire: return C.camp;
    case NodeType.Shop: return C.shop;
    case NodeType.Event: return C.event;
    case NodeType.Boss: return C.boss;
  }
}

// ── 地图节点布局(胶片长廊版式:纵向 row0 顶,boss 底) ──
const MAP_TOP = 132;
const MAP_BOTTOM_PAD = 90;
export const NODE_R = 28;
const COL_GAP = 300;
const FILM_RAIL_W = 70;

function nodeCenter(canvas: HTMLCanvasElement, node: MapNode): { x: number; y: number } {
  const rows = 9; // rows[0..7] + boss 行 = 9 行视觉
  const usableH = canvas.height - MAP_TOP - MAP_BOTTOM_PAD;
  const rowSpan = usableH / (rows - 1);
  const y = MAP_TOP + node.row * rowSpan;
  const x = canvas.width / 2 + (node.col - 1) * COL_GAP;
  return { x, y };
}

/** 节点半径(Boss 更大)。供绘制 / 焦点 / 命中共用,保持一致。 */
function nodeRadius(node: MapNode): number {
  return node.type === NodeType.Boss ? NODE_R * 1.3 : NODE_R;
}

/** 地图节点焦点包围盒(circle 形状焦点环;Boss 节点更大)。 */
export function mapNodeRect(canvas: HTMLCanvasElement, node: MapNode): { x: number; y: number; w: number; h: number } {
  const { x, y } = nodeCenter(canvas, node);
  const r = nodeRadius(node);
  return { x: x - r, y: y - r, w: r * 2, h: r * 2 };
}

/** 当前深度标签(B1..B8 / 暗房深处)。nodeId 未知 → B1(将启程)。 */
function mapDepthLabel(run: RunState): string {
  const n = run.nodeId ? findNode(run.map, run.nodeId) : undefined;
  if (!n) return 'B1';
  if (n.type === NodeType.Boss) return '暗房深处';
  return `B${Math.min(8, n.row + 1)}/8`;
}

/** 胶片齿孔竖轨(左右各一,框住中央走廊,贴摄影/暗房主题)。 */
function drawFilmStrip(ctx: CanvasRenderingContext2D, x: number, yTop: number, yBot: number, w: number): void {
  const baseG = ctx.createLinearGradient(x, 0, x + w, 0);
  baseG.addColorStop(0, '#160d06');
  baseG.addColorStop(0.5, '#2e1d0e');
  baseG.addColorStop(1, '#160d06');
  ctx.fillStyle = baseG;
  roundRect(ctx, x, yTop, w, yBot - yTop, 8); ctx.fill();
  // 齿孔:居中一列圆角矩形
  const holeW = w * 0.46, holeH = 20, gap = 16;
  const hx = x + (w - holeW) / 2;
  ctx.fillStyle = '#070401';
  let hy = yTop + 12;
  while (hy + holeH <= yBot - 12) {
    roundRect(ctx, hx, hy, holeW, holeH, 4); ctx.fill();
    hy += holeH + gap;
  }
  ctx.strokeStyle = 'rgba(230,162,60,0.16)'; ctx.lineWidth = 1;
  roundRect(ctx, x + 1, yTop + 1, w - 2, yBot - yTop - 2, 7); ctx.stroke();
}

/** 深度渐变:底部暗房红光(safelight),强化「向深处下沉」。 */
function drawDepthGradient(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  const g = ctx.createLinearGradient(0, MAP_TOP, 0, canvas.height);
  g.addColorStop(0, 'rgba(20,12,30,0)');
  g.addColorStop(0.5, 'rgba(70,16,16,0.16)');
  g.addColorStop(1, 'rgba(150,24,24,0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, MAP_TOP, canvas.width, canvas.height - MAP_TOP);
}

/** 顶部状态面板(HP / 底片 / 遗物 / 图鉴),取代裸文本。 */
function drawStatsPanel(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState, py: number): void {
  const segs = [
    { icon: '❤', val: `${run.hp}/${run.maxHp}`, color: C.blood },
    { icon: '🎞', val: `${run.films}`, color: C.amber },
    { icon: '✦', val: `${run.relics.length}`, color: C.cyan },
    { icon: '📷', val: `${run.album.length}/${CAPTUREABLE_IDS.length}`, color: C.dim },
  ];
  const pw = 560, ph = 42;
  const px = Math.round((canvas.width - pw) / 2);
  // 面板:更明显的渐变底 + 亮琥珀边 + 顶高光,确保在暗背景上读得出来
  const pg = ctx.createLinearGradient(0, py, 0, py + ph);
  pg.addColorStop(0, 'rgba(40,32,56,0.95)');
  pg.addColorStop(1, 'rgba(18,14,26,0.95)');
  ctx.fillStyle = pg;
  roundRect(ctx, px, py, pw, ph, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(230,162,60,0.6)'; ctx.lineWidth = 2;
  roundRect(ctx, px, py, pw, ph, 12); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,210,140,0.25)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(px + 10, py + 1.5); ctx.lineTo(px + pw - 10, py + 1.5); ctx.stroke(); // 顶高光
  const segW = pw / segs.length;
  segs.forEach((s, i) => {
    const cx = px + segW * (i + 0.5);
    outlinedText(ctx, s.icon, cx - 32, py + ph / 2 + 7, {
      font: '19px "Segoe UI Emoji", monospace', fill: s.color, align: 'center', outline: OUTLINE,
    });
    outlinedText(ctx, s.val, cx + 12, py + ph / 2 + 7, {
      font: 'bold 17px monospace', fill: C.ink, align: 'center', outline: OUTLINE,
    });
    if (i > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px + segW * i, py + 9); ctx.lineTo(px + segW * i, py + ph - 9); ctx.stroke();
    }
  });
}

/** 画地图(胶片长廊版式)。 */
export function drawMap(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState, time = 0): void {
  drawBackground(ctx, canvas);
  drawDepthGradient(ctx, canvas);

  // 胶片竖轨框住走廊
  const railYTop = 86, railYBot = canvas.height - 26;
  drawFilmStrip(ctx, 22, railYTop, railYBot, FILM_RAIL_W);
  drawFilmStrip(ctx, canvas.width - 22 - FILM_RAIL_W, railYTop, railYBot, FILM_RAIL_W);

  // 标题 + 装饰线 + 深度副标题
  outlinedText(ctx, '末世地图', canvas.width / 2, 44, {
    font: 'bold 30px monospace', fill: C.ink, align: 'center', outline: OUTLINE,
  });
  ctx.strokeStyle = 'rgba(230,162,60,0.45)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(canvas.width / 2 - 96, 56); ctx.lineTo(canvas.width / 2 + 96, 56); ctx.stroke();
  outlinedText(ctx, `向暗房深处前进 · 深度 ${mapDepthLabel(run)}`, canvas.width / 2, 74, {
    font: '14px monospace', fill: C.amber, align: 'center', outline: OUTLINE,
  });

  // 状态面板
  drawStatsPanel(ctx, canvas, run, 84);

  const map: MapGraph = run.map;
  const reachable = new Set(reachableFrom(map, run.nodeId).map((n) => n.id));
  const allNodes: MapNode[] = [];
  for (const row of map.rows) for (const n of row) allNodes.push(n);
  allNodes.push(map.boss);

  // 1. 连线:可达段琥珀发光(宽低透明底 + 细亮线双层),不可达暗虚线
  for (const n of allNodes) {
    const targets = map.edges[n.id] ?? [];
    const a = nodeCenter(canvas, n);
    for (const tid of targets) {
      const t = findNode(map, tid);
      if (!t) continue;
      const b = nodeCenter(canvas, t);
      const lit = reachable.has(n.id) && reachable.has(tid);
      if (lit) {
        ctx.strokeStyle = 'rgba(230,162,60,0.18)'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,196,90,0.85)'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(90,90,110,0.22)'; ctx.lineWidth = 2;
        ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // 2. 节点 + 深度标 + Boss 处理
  for (const n of allNodes) {
    const { x, y } = nodeCenter(canvas, n);
    const isCurrent = n.id === run.nodeId;
    const isReachable = reachable.has(n.id);
    const isBoss = n.type === NodeType.Boss;
    const color = nodeColor(n.type);
    const r = nodeRadius(n);

    // 左侧深度标(Boss 行不标,改用底部名牌)
    if (!isBoss) {
      outlinedText(ctx, `B${n.row + 1}`, 106, y + 5, {
        font: 'bold 12px monospace',
        fill: isReachable || isCurrent ? C.amber : 'rgba(120,120,140,0.5)',
        align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2,
      });
    }

    // Boss 红光晕
    if (isBoss) {
      const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 2.4);
      glow.addColorStop(0, 'rgba(255,40,40,0.5)');
      glow.addColorStop(1, 'rgba(255,40,40,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, Math.PI * 2); ctx.fill();
    }

    // 当前节点:白色脉冲环;可达:琥珀脉冲环
    if (isCurrent) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 5);
      ctx.strokeStyle = `rgba(255,255,255,${0.6 + 0.4 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, r + 7 + pulse * 2, 0, Math.PI * 2); ctx.stroke();
    } else if (isReachable) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 4);
      ctx.strokeStyle = `rgba(230,162,60,${0.55 + 0.35 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke();
    }

    // 节点主体
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.15, x, y, r);
    if (isReachable || isCurrent) {
      g.addColorStop(0, color);
      g.addColorStop(1, isBoss ? '#2a0606' : '#1a1018');
    } else {
      g.addColorStop(0, '#3a3a44');
      g.addColorStop(1, '#16161c');
    }
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = isReachable || isCurrent ? (isBoss ? '#ff6a6a' : '#fff') : '#3a3a44';
    ctx.lineWidth = isBoss ? 3 : 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();

    // 图标(sprite 优先;Boss 用更大 pixelSize)
    const nodeSprite = SPRITES['node_' + n.type];
    if (nodeSprite) {
      ctx.globalAlpha = isReachable || isCurrent ? 1 : 0.4;
      drawSprite(ctx, nodeSprite, x, y, isBoss ? 3 : 2);
      ctx.globalAlpha = 1;
    } else {
      outlinedText(ctx, nodeGlyph(n.type), x, y + 8, {
        font: '24px "Segoe UI Emoji", monospace',
        fill: isReachable || isCurrent ? '#fff' : '#5a5a66',
        align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 3,
      });
    }

    // Boss 名牌
    if (isBoss) {
      outlinedText(ctx, '暗房暴君', x, y + r + 22, {
        font: 'bold 15px monospace', fill: '#ff6a6a', align: 'center', outline: OUTLINE,
      });
    }
  }
}

/** 命中可达节点则返回其 id;否则 null。 */
export function hitTestMap(run: RunState, canvas: HTMLCanvasElement, mx: number, my: number): string | null {
  const reachable = reachableFrom(run.map, run.nodeId);
  for (const n of reachable) {
    const { x, y } = nodeCenter(canvas, n);
    const dx = mx - x, dy = my - y;
    const hr = nodeRadius(n) + 6;
    if (dx * dx + dy * dy <= hr * hr) return n.id;
  }
  return null;
}

// ── 奖励(选牌步 + 拍摄捕获) ──
export type RewardHit =
  | { kind: 'card'; index: number }
  | { kind: 'skipCard' }
  | { kind: 'capture'; index: number }
  | { kind: 'skip' };

const REWARD_CARD_W = 150;
const REWARD_CARD_H = 180;
const REWARD_GAP = 40;

// 选牌步几何(紧凑三选一卡面 + 跳过牌按钮)
const CHOICE_W = 150;
const CHOICE_H = 180;
const CHOICE_GAP = 36;
const CHOICE_Y = 150;
const SKIP_CARD_W = 180;
const SKIP_CARD_H = 40;

/** 选牌步第 i 张奖励牌包围盒(共 n 张,横向居中)。 */
export function rewardCardChoiceRect(canvas: HTMLCanvasElement, i: number, n: number): { x: number; y: number; w: number; h: number } {
  const totalW = n * CHOICE_W + (n - 1) * CHOICE_GAP;
  const startX = canvas.width / 2 - totalW / 2;
  return { x: startX + i * (CHOICE_W + CHOICE_GAP), y: CHOICE_Y, w: CHOICE_W, h: CHOICE_H };
}

/** 跳过牌按钮包围盒(焦点环 / 命中共用)。 */
export function rewardSkipCardRect(canvas: HTMLCanvasElement): { x: number; y: number; w: number; h: number } {
  return { x: canvas.width / 2 - SKIP_CARD_W / 2, y: CHOICE_Y + CHOICE_H + 18, w: SKIP_CARD_W, h: SKIP_CARD_H };
}

function rewardCardRect(canvas: HTMLCanvasElement, i: number, n: number): { x: number; y: number; w: number; h: number } {
  const totalW = n * REWARD_CARD_W + (n - 1) * REWARD_GAP;
  const startX = canvas.width / 2 - totalW / 2;
  const y = 220;
  return { x: startX + i * (REWARD_CARD_W + REWARD_GAP), y, w: REWARD_CARD_W, h: REWARD_CARD_H };
}

/** 焦点环用:第 i 张奖励卡包围盒(敌人数量 n)。 */
export function rewardFocusRect(canvas: HTMLCanvasElement, i: number, n: number): { x: number; y: number; w: number; h: number } {
  return rewardCardRect(canvas, i, n);
}

/** 跳过按钮包围盒(焦点环 / 命中共用)。 */
export function rewardSkipRect(canvas: HTMLCanvasElement): { x: number; y: number; w: number; h: number } {
  return { x: canvas.width / 2 - 90, y: canvas.height - 80, w: 180, h: 50 };
}

export function drawReward(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  outlinedText(ctx, '残影定格', canvas.width / 2, 50, {
    font: 'bold 28px monospace', fill: C.ink, align: 'center', outline: OUTLINE,
  });
  outlinedText(ctx, '选择一张牌加入,或跳过', canvas.width / 2, 78, {
    font: '14px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
  });
  drawHUD(ctx, canvas, run, 100);

  // 选牌步(未选牌且有牌可选)
  const choices = (run.lastCardReward ?? []) as Card[];
  if (!run.cardRewardTaken && choices.length > 0) {
    const accentOf = (r: Rarity) => r === Rarity.Rare ? C.elite : C.amber;
    choices.forEach((c, i) => {
      const r = rewardCardChoiceRect(canvas, i, choices.length);
      const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
      g.addColorStop(0, '#241c30'); g.addColorStop(1, '#13101c');
      ctx.fillStyle = g; roundRect(ctx, r.x, r.y, r.w, r.h, 12); ctx.fill();
      ctx.fillStyle = accentOf(c.rarity); roundRectTop(ctx, r.x, r.y, r.w, 8, 12);
      ctx.strokeStyle = accentOf(c.rarity); ctx.lineWidth = 2; roundRect(ctx, r.x, r.y, r.w, r.h, 12); ctx.stroke();
      outlinedText(ctx, String(c.cost), r.x + 22, r.y + 30, { font: 'bold 18px monospace', fill: '#1a1208', align: 'center' });
      outlinedText(ctx, c.name, r.x + r.w / 2, r.y + 70, { font: 'bold 15px monospace', fill: C.ink, align: 'center', outline: OUTLINE });
      // 描述(简短换行)
      ctx.font = '12px monospace'; ctx.textAlign = 'left';
      let line = '', yy = r.y + 100;
      for (const ch of c.description) {
        if (ctx.measureText(line + ch).width > r.w - 24 && line) {
          outlinedText(ctx, line, r.x + 12, yy, { font: '12px monospace', fill: '#b8bdc8', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2 });
          yy += 16; line = ch;
        } else {
          line += ch;
        }
      }
      outlinedText(ctx, line, r.x + 12, yy, { font: '12px monospace', fill: '#b8bdc8', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2 });
      outlinedText(ctx, c.rarity === Rarity.Rare ? '稀有' : '普通', r.x + r.w / 2, r.y + r.h - 12, { font: 'bold 11px monospace', fill: accentOf(c.rarity), align: 'center', outline: OUTLINE });
    });
    // 跳过牌按钮
    const sb = rewardSkipCardRect(canvas);
    btn(ctx, sb.x, sb.y, sb.w, sb.h, '跳过牌 ▶', true, '#4a4a8a');
  } else {
    outlinedText(ctx, run.cardRewardTaken ? '已选牌 · 拍摄或继续' : '无可选牌', canvas.width / 2, CHOICE_Y + 20, {
      font: '15px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
    });
  }

  // 拍摄步(仅选牌完成后显示,避免一屏过载)
  if (run.cardRewardTaken) {
    drawRewardCaptureStep(ctx, canvas, run);
  }
}

/** 拍摄步(原 drawReward 中的 capture 卡绘制,行为不变,抽为独立函数)。 */
function drawRewardCaptureStep(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  outlinedText(ctx, '拍摄一个敌人,把它的能力定格为照片牌', canvas.width / 2, 78, {
    font: '14px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
  });

  const enemies = run.lastEnemies ?? [];
  if (enemies.length === 0) {
    outlinedText(ctx, '无敌人残影可拍', canvas.width / 2, 220, {
      font: '18px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
    });
  } else {
    enemies.forEach((e, i) => {
      const r = rewardCardRect(canvas, i, enemies.length);
      const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
      g.addColorStop(0, '#2a1c2e');
      g.addColorStop(1, '#14101a');
      ctx.fillStyle = g;
      roundRect(ctx, r.x, r.y, r.w, r.h, 12); ctx.fill();
      ctx.strokeStyle = C.amber; ctx.lineWidth = 2;
      roundRect(ctx, r.x, r.y, r.w, r.h, 12); ctx.stroke();

      outlinedText(ctx, '📷', r.x + r.w / 2, r.y + 48, {
        font: '34px "Segoe UI Emoji", monospace', fill: '#c9a', align: 'center', outline: 'rgba(0,0,0,0.5)', outlineWidth: 3,
      });
      outlinedText(ctx, e.name, r.x + r.w / 2, r.y + 72, {
        font: 'bold 15px monospace', fill: C.ink, align: 'center', outline: OUTLINE,
      });

      // HP 槽(紧凑)
      const barW = r.w - 24, barX = r.x + 12, barY = r.y + 86;
      ctx.fillStyle = '#3a0d0d';
      roundRect(ctx, barX, barY, barW, 8, 4); ctx.fill();
      const ratio = Math.max(0, e.hp) / e.maxHp;
      ctx.fillStyle = C.blood;
      roundRect(ctx, barX, barY, Math.max(0, barW * ratio), 8, 4); ctx.fill();
      outlinedText(ctx, `HP ${Math.max(0, e.hp)} / ${e.maxHp}`, r.x + r.w / 2, barY + 22, {
        font: '11px monospace', fill: '#fff', align: 'center', outline: OUTLINE,
      });

      // 拍成照片牌的预览(威力/耐用权衡)
      const photo = captureCard(e);
      const previewY = barY + 40;
      ctx.strokeStyle = 'rgba(230,162,60,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(r.x + 14, previewY - 8);
      ctx.lineTo(r.x + r.w - 14, previewY - 8);
      ctx.stroke();

      outlinedText(ctx, '定格为', r.x + r.w / 2, previewY, {
        font: '10px monospace', fill: C.dim, align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2,
      });

      if (photo) {
        outlinedText(ctx, photo.name, r.x + r.w / 2, previewY + 18, {
          font: 'bold 13px monospace', fill: C.cyan, align: 'center', outline: OUTLINE,
        });
        const dmgEff = photo.effects.find(ef => ef.type === EffectType.Damage);
        outlinedText(ctx, dmgEff ? `⚔ ${dmgEff.amount}` : '—', r.x + r.w / 2 - 24, previewY + 38, {
          font: 'bold 14px monospace', fill: '#ff8a7a', align: 'center', outline: OUTLINE,
        });
        const ev = photo.exposure ?? 0;
        const max = photo.maxExposure ?? 0;
        outlinedText(ctx, `EV ${ev}/${max}`, r.x + r.w / 2 + 26, previewY + 38, {
          font: 'bold 13px monospace', fill: C.amber, align: 'center', outline: OUTLINE,
        });
      } else {
        outlinedText(ctx, '无法拍摄', r.x + r.w / 2, previewY + 20, {
          font: '12px monospace', fill: '#7a3a3a', align: 'center', outline: OUTLINE,
        });
      }

      outlinedText(ctx, '点击拍摄', r.x + r.w / 2, r.y + r.h - 12, {
        font: 'bold 13px monospace', fill: C.amber, align: 'center', outline: OUTLINE,
      });
    });
  }

  // 跳过按钮
  btn(ctx, canvas.width / 2 - 90, canvas.height - 80, 180, 50, '跳过 ▶', true, '#4a4a8a');
}

export function hitTestReward(canvas: HTMLCanvasElement, run: RunState, mx: number, my: number): RewardHit | null {
  // 选牌步:仅响应 3 张奖励牌 + 跳过牌按钮
  if (!run.cardRewardTaken) {
    const choices = run.lastCardReward ?? [];
    for (let i = 0; i < choices.length; i++) {
      const r = rewardCardChoiceRect(canvas, i, choices.length);
      if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return { kind: 'card', index: i };
    }
    const sb = rewardSkipCardRect(canvas);
    if (mx >= sb.x && mx <= sb.x + sb.w && my >= sb.y && my <= sb.y + sb.h) return { kind: 'skipCard' };
    return null; // 选牌步未完成时不响应拍摄区
  }
  // 拍摄步(沿用原逻辑)
  const enemies = run.lastEnemies ?? [];
  for (let i = 0; i < enemies.length; i++) {
    const r = rewardCardRect(canvas, i, enemies.length);
    if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
      return { kind: 'capture', index: i };
    }
  }
  const sx = canvas.width / 2 - 90, sy = canvas.height - 80, sw = 180, sh = 50;
  if (mx >= sx && mx <= sx + sw && my >= sy && my <= sy + sh) {
    return { kind: 'skip' };
  }
  return null;
}

// ── 篝火 ──
/** 篝火按钮包围盒(which: 'develop'|'rest'),焦点环 / 命中共用。 */
export function campfireButtonRect(canvas: HTMLCanvasElement, which: 'develop' | 'rest'): { x: number; y: number; w: number; h: number } {
  const bx = canvas.width / 2;
  const by = 240;
  return which === 'develop'
    ? { x: bx - 320, y: by, w: 280, h: 120 }
    : { x: bx + 40, y: by, w: 280, h: 120 };
}

export function drawCampfire(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  outlinedText(ctx, '🔥 篝火', canvas.width / 2, 60, {
    font: 'bold 30px monospace', fill: C.ink, align: 'center', outline: OUTLINE,
  });
  outlinedText(ctx, '休整片刻,修复被光灼伤的底片', canvas.width / 2, 88, {
    font: '14px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
  });
  drawHUD(ctx, canvas, run, 110);

  const line = run.campfireLineShown ?? '';
  if (line) {
    wrapOutlinedCenter(ctx, line, canvas.width / 2, 140, canvas.width - 120, 20, C.amber, 'italic 14px monospace');
  }

  const developable = run.deck.filter(isDevelopable).length;
  const totalPhotos = run.deck.filter(c => c.type === CardType.Photo).length;

  const bx = canvas.width / 2;
  const by = 240;
  btn(ctx, bx - 320, by, 280, 120, '显影', true, C.amber);
  outlinedText(ctx, '恢复全部照片牌曝光值', bx - 180, by + 150, {
    font: '13px monospace', fill: C.dim, align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2,
  });
  if (developable > 0) {
    outlinedText(ctx, `📷 将恢复 ${developable} 张照片牌曝光`, bx - 180, by + 172, {
      font: 'bold 14px monospace', fill: C.cyan, align: 'center', outline: OUTLINE,
    });
  } else if (totalPhotos > 0) {
    outlinedText(ctx, '📷 暂无照片需显影(曝光已满)', bx - 180, by + 172, {
      font: 'bold 13px monospace', fill: C.dim, align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2,
    });
  } else {
    outlinedText(ctx, '📷 暂无照片需显影', bx - 180, by + 172, {
      font: 'bold 13px monospace', fill: C.dim, align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2,
    });
  }
  btn(ctx, bx + 40, by, 280, 120, '休息', true, C.elite);
  outlinedText(ctx, `恢复 ⌈${Math.ceil(run.maxHp * 0.3)}⌉ HP`, bx + 180, by + 150, {
    font: '13px monospace', fill: C.dim, align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2,
  });
  outlinedText(ctx, `当前 ${run.hp} / ${run.maxHp}`, bx + 180, by + 172, {
    font: 'bold 14px monospace', fill: C.blood, align: 'center', outline: OUTLINE,
  });
}

export function hitTestCampfire(canvas: HTMLCanvasElement, mx: number, my: number): 'develop' | 'rest' | null {
  if (hitBtn(campfireButtonRect(canvas, 'develop'), mx, my)) return 'develop';
  if (hitBtn(campfireButtonRect(canvas, 'rest'), mx, my)) return 'rest';
  return null;
}

// ── 商店 ──
export type ShopHit = { kind: 'buy' } | { kind: 'leave' };

/** 商店按钮包围盒(which: 'buy'|'leave'),焦点环 / 命中共用。 */
export function shopButtonRect(canvas: HTMLCanvasElement, which: 'buy' | 'leave'): { x: number; y: number; w: number; h: number } {
  return which === 'buy'
    ? { x: canvas.width / 2 - 200, y: canvas.height - 110, w: 180, h: 56 }
    : { x: canvas.width / 2 + 20, y: canvas.height - 110, w: 180, h: 56 };
}

export function drawShop(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  outlinedText(ctx, '🏪 暗房交易', canvas.width / 2, 60, {
    font: 'bold 30px monospace', fill: C.ink, align: 'center', outline: OUTLINE,
  });
  outlinedText(ctx, '用底片换取稀有装备', canvas.width / 2, 88, {
    font: '14px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
  });
  drawHUD(ctx, canvas, run, 110);

  const offer = ALL_RELICS.find(r => !run.relics.some(o => o.id === r.id));
  const canAfford = run.films >= SHOP_RELIC_COST && !!offer;

  // 遗物展示卡
  const cw = 320, ch = 220;
  const cx = canvas.width / 2 - cw / 2, cy = 180;
  const g = ctx.createLinearGradient(cx, cy, cx, cy + ch);
  g.addColorStop(0, offer ? '#1c2438' : '#1a1a1e');
  g.addColorStop(1, '#0e1018');
  ctx.fillStyle = g;
  roundRect(ctx, cx, cy, cw, ch, 14); ctx.fill();
  ctx.strokeStyle = offer ? C.cyan : '#444'; ctx.lineWidth = 3;
  roundRect(ctx, cx, cy, cw, ch, 14); ctx.stroke();

  if (offer) {
    outlinedText(ctx, '✦', cx + cw / 2, cy + 60, {
      font: '40px "Segoe UI Emoji", monospace', fill: C.cyan, align: 'center', outline: 'rgba(0,0,0,0.5)', outlineWidth: 3,
    });
    outlinedText(ctx, offer.name, cx + cw / 2, cy + 100, {
      font: 'bold 22px monospace', fill: C.ink, align: 'center', outline: OUTLINE,
    });
    wrapOutlinedCenter(ctx, offer.description, cx + cw / 2, cy + 134, cw - 40, 20, C.dim, '14px monospace');
    outlinedText(ctx, `🎞 ${SHOP_RELIC_COST} 底片`, cx + cw / 2, cy + ch - 30, {
      font: 'bold 18px monospace', fill: C.amber, align: 'center', outline: OUTLINE,
    });
  } else {
    outlinedText(ctx, '已售罄', cx + cw / 2, cy + ch / 2, {
      font: '18px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
    });
  }

  btn(ctx, canvas.width / 2 - 200, canvas.height - 110, 180, 56, `购买 ${SHOP_RELIC_COST}`, canAfford, C.cyan);
  btn(ctx, canvas.width / 2 + 20, canvas.height - 110, 180, 56, '离开', true, '#4a4a8a');
}

export function hitTestShop(canvas: HTMLCanvasElement, run: RunState, mx: number, my: number): ShopHit | null {
  const offer = ALL_RELICS.find(r => !run.relics.some(o => o.id === r.id));
  if (hitBtn(shopButtonRect(canvas, 'buy'), mx, my)) {
    if (offer && run.films >= SHOP_RELIC_COST) return { kind: 'buy' };
  }
  if (hitBtn(shopButtonRect(canvas, 'leave'), mx, my)) {
    return { kind: 'leave' };
  }
  return null;
}

// ── 事件 ──
const EVENT_BTN_W = 420;
const EVENT_BTN_H = 52;
const EVENT_BTN_GAP = 14;

export function eventButtonRect(canvas: HTMLCanvasElement, i: number): { x: number; y: number; w: number; h: number } {
  const x = canvas.width / 2 - EVENT_BTN_W / 2;
  const y = 340 + i * (EVENT_BTN_H + EVENT_BTN_GAP);
  return { x, y, w: EVENT_BTN_W, h: EVENT_BTN_H };
}

export function drawEvent(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  const ev = run.currentEvent ?? null;

  outlinedText(ctx, '❓ ' + (ev ? ev.title : '事件'), canvas.width / 2, 60, {
    font: 'bold 30px monospace', fill: C.ink, align: 'center', outline: OUTLINE,
  });
  outlinedText(ctx, '做出选择,每张底片都记录着代价', canvas.width / 2, 88, {
    font: '14px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
  });
  drawHUD(ctx, canvas, run, 110);

  // 情境描写框
  const bw = 640, bh = 200;
  const bx = canvas.width / 2 - bw / 2, by = 130;
  const g = ctx.createLinearGradient(bx, by, bx, by + bh);
  g.addColorStop(0, '#241c2e');
  g.addColorStop(1, '#14101a');
  ctx.fillStyle = g;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.fill();
  ctx.strokeStyle = C.elite; ctx.lineWidth = 3;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.stroke();

  if (ev) {
    wrapOutlinedCenter(ctx, ev.prompt, bx + bw / 2, by + bh / 2, bw - 60, 24, C.ink, 'italic 16px monospace');
  } else {
    outlinedText(ctx, '无事件', bx + bw / 2, by + bh / 2, {
      font: '16px monospace', fill: C.dim, align: 'center', outline: OUTLINE,
    });
  }

  // 选项按钮(纵向排列)
  if (ev) {
    ev.choices.forEach((c, i) => {
      const r = eventButtonRect(canvas, i);
      btn(ctx, r.x, r.y, r.w, r.h, c.label, true, i === 0 ? C.elite : '#4a4a8a');
    });
  } else {
    const r = eventButtonRect(canvas, 0);
    btn(ctx, r.x, r.y, r.w, r.h, '离开', true, '#4a4a8a');
  }
}

export function hitTestEvent(canvas: HTMLCanvasElement, run: RunState, mx: number, my: number): number | null {
  const count = run.currentEvent ? run.currentEvent.choices.length : 1;
  for (let i = 0; i < count; i++) {
    const r = eventButtonRect(canvas, i);
    if (hitBtn(r, mx, my)) return i;
  }
  return null;
}

// ── 终局(Victory/Defeat) ──
export function drawRunEnd(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  const won = run.phase === RunPhase.Victory;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bw = 560, bh = 320;
  const bx = canvas.width / 2 - bw / 2, by = canvas.height / 2 - bh / 2 - 40;
  const g = ctx.createLinearGradient(bx, by, bx, by + bh);
  g.addColorStop(0, won ? '#1c2a1a' : '#2a1414');
  g.addColorStop(1, won ? '#0e160c' : '#160a0a');
  ctx.fillStyle = g;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.fill();
  ctx.strokeStyle = won ? '#5fe06a' : '#e25a5a'; ctx.lineWidth = 3;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.stroke();

  outlinedText(ctx, won ? '末世已定格' : '显影失败', canvas.width / 2, by + 60, {
    font: 'bold 42px monospace', fill: won ? '#5fe06a' : '#e25a5a', align: 'center', outline: 'rgba(0,0,0,0.85)', outlineWidth: 5,
  });
  wrapOutlinedCenter(ctx, won ? VICTORY_EPILOGUE : DEFEAT_EPILOGUE, bx + bw / 2, by + 140, bw - 60, 24, won ? '#cfe8c8' : '#e8b8b8', 'italic 15px monospace');
  outlinedText(ctx, `HP ${run.hp}/${run.maxHp}   🎞 ${run.films}   ✦ ${run.relics.length} 遗物   📷 ${run.album.length} 图鉴`, canvas.width / 2, by + bh - 70, {
    font: 'bold 15px monospace', fill: C.amber, align: 'center', outline: OUTLINE,
  });

  const b = restartButton(canvas);
  btn(ctx, b.x, b.y, b.w, b.h, '再来一局 ↻', true, '#4a4a8a');
}

// ── 文本工具:描边居中换行 ──
function wrapOutlinedCenter(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, maxW: number, lh: number, fill: string, font: string): void {
  ctx.font = font;
  let line = '';
  const lines: string[] = [];
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  lines.push(line);
  const totalH = (lines.length - 1) * lh;
  const startY = y - totalH / 2;
  lines.forEach((ln, i) => {
    outlinedText(ctx, ln, cx, startY + i * lh, {
      font, fill, align: 'center', outline: 'rgba(0,0,0,0.7)', outlineWidth: 3,
    });
  });
}

// ── 序章覆盖层 ──────────────────────────────────────────────
export function prologueButtonRect(canvas: HTMLCanvasElement): { x: number; y: number; w: number; h: number } {
  return { x: canvas.width / 2 - 90, y: canvas.height / 2 + 120, w: 180, h: 50 };
}

export function drawPrologueOverlay(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bw = 560, bh = 320;
  const bx = canvas.width / 2 - bw / 2, by = canvas.height / 2 - bh / 2 - 20;
  const g = ctx.createLinearGradient(bx, by, bx, by + bh);
  g.addColorStop(0, '#1c1828');
  g.addColorStop(1, '#0e0c14');
  ctx.fillStyle = g;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.fill();
  ctx.strokeStyle = C.amber; ctx.lineWidth = 3;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.stroke();

  outlinedText(ctx, '序 · 定影师', bx + bw / 2, by + 56, {
    font: 'bold 24px monospace', fill: C.amber, align: 'center', outline: 'rgba(0,0,0,0.85)', outlineWidth: 4,
  });
  wrapOutlinedCenter(ctx, PROLOGUE, bx + bw / 2, by + bh / 2 + 10, bw - 60, 26, C.ink, '15px monospace');

  const b = prologueButtonRect(canvas);
  btn(ctx, b.x, b.y, b.w, b.h, '继续 ▶', true, C.amber);
}

export function hitTestPrologueButton(canvas: HTMLCanvasElement, mx: number, my: number): boolean {
  const b = prologueButtonRect(canvas);
  return hitBtn(b, mx, my);
}

// ── Boss 登场横幅(覆盖层,不随震屏抖动) ────────────────────
export function drawBossIntroBanner(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bw = 620, bh = 200;
  const bx = canvas.width / 2 - bw / 2, by = canvas.height / 2 - bh / 2;
  const g = ctx.createLinearGradient(bx, by, bx, by + bh);
  g.addColorStop(0, '#2a0e0e');
  g.addColorStop(1, '#160808');
  ctx.fillStyle = g;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.fill();
  ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 3;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.stroke();

  outlinedText(ctx, '暗房暴君', bx + bw / 2, by + 48, {
    font: 'bold 26px monospace', fill: '#ff3b3b', align: 'center', outline: 'rgba(0,0,0,0.85)', outlineWidth: 4,
  });
  wrapOutlinedCenter(ctx, BOSS_INTRO, bx + bw / 2, by + bh / 2 + 18, bw - 60, 26, C.ink, 'italic 15px monospace');
  outlinedText(ctx, '打出一张牌或结束回合,继续……', bx + bw / 2, by + bh - 18, {
    font: '13px monospace', fill: C.dim, align: 'center', outline: 'rgba(0,0,0,0.7)', outlineWidth: 2,
  });
}

// ── 设置覆盖层(音频 volume/mute + 显示 reduceMotion;engine 即仓库)──

export interface SettingsLayout {
  panel: { x: number; y: number; w: number; h: number };
  slider: { x: number; y: number; w: number; h: number };
  mute: { x: number; y: number; w: number; h: number };
  motion: { x: number; y: number; w: number; h: number };
  abandon: { x: number; y: number; w: number; h: number };
  close: { x: number; y: number; w: number; h: number };
}

/** 面板几何(基于 canvas 尺寸,居中)。 */
export function settingsLayout(canvas: HTMLCanvasElement): SettingsLayout {
  const cw = canvas.width;
  const ch = canvas.height;
  const pw = 480;
  const ph = 420;
  const px = Math.round((cw - pw) / 2);
  const py = Math.round((ch - ph) / 2);
  return {
    panel: { x: px, y: py, w: pw, h: ph },
    slider: { x: px + 40, y: py + 120, w: pw - 80, h: 24 },
    mute: { x: px + 40, y: py + 185, w: 180, h: 44 },
    motion: { x: px + 260, y: py + 185, w: 180, h: 44 },
    abandon: { x: px + 40, y: py + 260, w: pw - 80, h: 44 },
    close: { x: px + pw - 56, y: py + 16, w: 40, h: 40 },
  };
}

function inRect(mx: number, my: number, r: { x: number; y: number; w: number; h: number }): boolean {
  return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
}

/** 把滑条上的点击 x 映射为 0..1 音量(clamp 到滑条范围;sliderW<=0 防 0 除)。 */
export function volumeFromX(mx: number, sliderX: number, sliderW: number): number {
  if (sliderW <= 0) return 0;
  return Math.min(1, Math.max(0, (mx - sliderX) / sliderW));
}

/** 画一个 on/off 切换药丸(带标签 + 状态描边)。 */
function drawToggle(ctx: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }, label: string, on: boolean, onColor: string): void {
  ctx.fillStyle = on ? onColor : C.bg0;
  roundRect(ctx, r.x, r.y, r.w, r.h, 10); ctx.fill();
  ctx.strokeStyle = on ? '#fff' : C.dim; ctx.lineWidth = on ? 2 : 1;
  roundRect(ctx, r.x, r.y, r.w, r.h, 10); ctx.stroke();
  outlinedText(ctx, `${label}  ${on ? 'ON' : 'OFF'}`, r.x + r.w / 2, r.y + r.h / 2 + 7, {
    font: 'bold 16px monospace', fill: on ? '#0e0e12' : C.ink, align: 'center',
    outline: on ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.6)', outlineWidth: 2,
  });
}

/** 暗背 + 面板 + 音量滑条 + 静音/减少动效开关 + 放弃 + 关闭。 */
export function drawSettings(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, s: AudioSettings, d: DisplaySettings): void {
  const lay = settingsLayout(canvas);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 面板
  ctx.fillStyle = C.bg1;
  roundRect(ctx, lay.panel.x, lay.panel.y, lay.panel.w, lay.panel.h, 16); ctx.fill();
  ctx.strokeStyle = C.amberDark; ctx.lineWidth = 2;
  roundRect(ctx, lay.panel.x, lay.panel.y, lay.panel.w, lay.panel.h, 16); ctx.stroke();
  // 标题
  outlinedText(ctx, '设置 / Settings', lay.panel.x + 40, lay.panel.y + 56, {
    font: 'bold 26px monospace', fill: C.amber, outline: OUTLINE,
  });
  // 音量标签
  outlinedText(ctx, `主音量  ${Math.round(s.volume * 100)}%`, lay.slider.x, lay.slider.y - 12, {
    font: '16px monospace', fill: C.ink, outline: OUTLINE,
  });
  // 滑条轨道
  ctx.fillStyle = C.bg0;
  roundRect(ctx, lay.slider.x, lay.slider.y, lay.slider.w, lay.slider.h, 8); ctx.fill();
  // 滑条填充
  const fillW = Math.max(0, lay.slider.w * s.volume);
  ctx.fillStyle = C.cyan;
  roundRect(ctx, lay.slider.x, lay.slider.y, fillW, lay.slider.h, 8); ctx.fill();
  // 旋钮
  ctx.beginPath();
  ctx.arc(lay.slider.x + fillW, lay.slider.y + lay.slider.h / 2, lay.slider.h / 2 + 4, 0, Math.PI * 2);
  ctx.fillStyle = C.ink; ctx.fill();
  // 静音 / 减少动效 开关
  drawToggle(ctx, lay.mute, '静音', s.muted, C.blood);
  drawToggle(ctx, lay.motion, '减少动效', d.reduceMotion, C.cyan);
  // 放弃本局按钮(警告色)
  ctx.fillStyle = '#3a1212';
  roundRect(ctx, lay.abandon.x, lay.abandon.y, lay.abandon.w, lay.abandon.h, 8); ctx.fill();
  ctx.strokeStyle = C.blood; ctx.lineWidth = 2;
  roundRect(ctx, lay.abandon.x, lay.abandon.y, lay.abandon.w, lay.abandon.h, 8); ctx.stroke();
  outlinedText(ctx, '⚠ 放弃本局 · 新开局', lay.abandon.x + lay.abandon.w / 2, lay.abandon.y + 27, {
    font: 'bold 16px monospace', fill: C.blood, align: 'center', outline: OUTLINE,
  });
  // 关闭提示
  outlinedText(ctx, 'Esc / 点外部:关闭    方向键 + Enter 可全程操作', lay.panel.x + lay.panel.w / 2, lay.panel.y + lay.panel.h - 20, {
    font: '13px monospace', fill: C.dim, align: 'center', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2,
  });
  ctx.textAlign = 'left'; ctx.lineWidth = 1;
}

/**
 * 命中:'volume'|'mute'|'motion'|'close'|'abandon'|null。
 * - 'close' = 关闭按钮 或 点在面板外(两者都关)。
 * - 'abandon' = 放弃本局(game.ts 消费)。
 * - null = 面板内空白(无操作,不关)。
 */
export function hitTestSettings(canvas: HTMLCanvasElement, mx: number, my: number): 'volume' | 'mute' | 'motion' | 'close' | 'abandon' | null {
  const lay = settingsLayout(canvas);
  if (!inRect(mx, my, lay.panel)) return 'close';
  if (inRect(mx, my, lay.close)) return 'close';
  if (inRect(mx, my, lay.slider)) return 'volume';
  if (inRect(mx, my, lay.mute)) return 'mute';
  if (inRect(mx, my, lay.motion)) return 'motion';
  if (inRect(mx, my, lay.abandon)) return 'abandon';
  return null;
}

/**
 * 设置面板的焦点项(键盘/手柄导航用),按阅读顺序:[音量滑条, 静音, 减少动效, 放弃, 关闭]。
 * id 与 hitTestSettings 返回值一致,激活时复用同一分发。
 */
export function settingsFocusRects(canvas: HTMLCanvasElement, id: 'volume' | 'mute' | 'motion' | 'abandon' | 'close'): { x: number; y: number; w: number; h: number } {
  const lay = settingsLayout(canvas);
  switch (id) {
    case 'volume': return lay.slider;
    case 'mute': return lay.mute;
    case 'motion': return lay.motion;
    case 'abandon': return lay.abandon;
    case 'close': return lay.close;
  }
}
