import { RunPhase, type RunState } from './run';
import type { MapNode, MapGraph } from './map';
import { reachableFrom, findNode, NodeType } from './map';
import { ALL_RELICS } from './relics';
import { restartButton } from './render';
import { captureCard, CAPTUREABLE_IDS } from './capture';
import { isDevelopable } from './exposure';
import { drawSprite, SPRITES } from './sprites';
import { CardType, EffectType } from './cards/types';
import { PROLOGUE, BOSS_INTRO, VICTORY_EPILOGUE, DEFEAT_EPILOGUE } from './story';
import type { AudioSettings } from './audio';

// ── 调色板(对齐 render.ts 末世暗调 + 琥珀/青高光) ──
const C = {
  bg0: '#0a0a14', bg1: '#1a1828',
  amber: '#e6a23c', amberDark: '#7a4a10',
  ink: '#dfe4ee', dim: '#7b8190',
  cyan: '#4ab8ff', blood: '#e23b3b',
  combat: '#d94436', elite: '#b06bd6', camp: '#e6a23c',
  shop: '#3d7fd6', event: '#5fe06a', boss: '#ff3b3b',
};

export const SHOP_RELIC_COST = 35;

// ── 几何工具(最小实现,不动 render.ts 内部) ──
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

function drawHUD(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState, y: number): void {
  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`HP ${run.hp} / ${run.maxHp}`, 24, y);
  ctx.fillStyle = C.amber;
  ctx.fillText(`🎞 ${run.films}`, 180, y);
  ctx.fillStyle = C.cyan;
  ctx.fillText(`✦ ${run.relics.length} 遗物`, 260, y);
  ctx.fillStyle = C.dim;
  ctx.fillText(`📷 ${run.album.length}/${CAPTUREABLE_IDS.length} 图鉴`, 380, y);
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
  ctx.fillStyle = enabled ? '#fff' : '#666';
  ctx.font = 'bold 19px monospace'; ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + 7);
  ctx.textAlign = 'left';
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

// ── 地图节点布局(纵向:row0 顶,boss 底) ──
const MAP_TOP = 130;
const MAP_BOTTOM_PAD = 90;
const NODE_R = 26;

function nodeCenter(canvas: HTMLCanvasElement, node: MapNode): { x: number; y: number } {
  const rows = 9; // rows[0..7] + boss 行 = 9 行视觉
  const usableH = canvas.height - MAP_TOP - MAP_BOTTOM_PAD;
  const rowSpan = usableH / (rows - 1);
  const y = MAP_TOP + node.row * rowSpan;
  // col 分布:每行最多 3 列,假设 col ∈ {0,1,2}
  const cx = canvas.width / 2;
  const colGap = 220;
  const x = cx + (node.col - 1) * colGap;
  return { x, y };
}

/** 画地图。 */
export function drawMap(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  ctx.textAlign = 'center';
  ctx.fillStyle = C.ink;
  ctx.font = 'bold 28px monospace';
  ctx.fillText('末世地图', canvas.width / 2, 50);
  ctx.fillStyle = C.dim;
  ctx.font = '14px monospace';
  ctx.fillText('选择一条路径,向暗房深处前进', canvas.width / 2, 78);
  ctx.textAlign = 'left';
  drawHUD(ctx, canvas, run, 100);

  const map: MapGraph = run.map;
  const reachable = new Set(reachableFrom(map, run.nodeId).map(n => n.id));

  // 1. 画连线(edges)
  const allNodes: MapNode[] = [];
  for (const row of map.rows) for (const n of row) allNodes.push(n);
  allNodes.push(map.boss);
  for (const n of allNodes) {
    const targets = map.edges[n.id] ?? [];
    const a = nodeCenter(canvas, n);
    for (const tid of targets) {
      const t = findNode(map, tid);
      if (!t) continue;
      const b = nodeCenter(canvas, t);
      const lit = reachable.has(n.id) && reachable.has(tid);
      ctx.strokeStyle = lit ? 'rgba(230,162,60,0.55)' : 'rgba(90,90,110,0.25)';
      ctx.lineWidth = lit ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  // 2. 画节点
  for (const n of allNodes) {
    const { x, y } = nodeCenter(canvas, n);
    const isCurrent = n.id === run.nodeId;
    const isReachable = reachable.has(n.id);
    const color = nodeColor(n.type);

    // 外圈(可达高亮 / 当前位置强描边)
    if (isCurrent) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, NODE_R + 8, 0, Math.PI * 2); ctx.stroke();
    } else if (isReachable) {
      ctx.strokeStyle = C.amber;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, NODE_R + 6, 0, Math.PI * 2); ctx.stroke();
    }

    // 主体
    const g = ctx.createRadialGradient(x - 8, y - 8, 4, x, y, NODE_R);
    g.addColorStop(0, isReachable || isCurrent ? color : '#3a3a44');
    g.addColorStop(1, isReachable || isCurrent ? '#1a1018' : '#16161c');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, NODE_R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = isReachable || isCurrent ? '#fff' : '#3a3a44';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, NODE_R, 0, Math.PI * 2); ctx.stroke();

    // 图标(像素 sprite;不可达节点半透明保持「暗」信号;缺 sprite 回退 emoji)
    const nodeSprite = SPRITES['node_' + n.type];
    if (nodeSprite) {
      ctx.globalAlpha = isReachable || isCurrent ? 1 : 0.35;
      drawSprite(ctx, nodeSprite, x, y, 2);
      ctx.globalAlpha = 1;
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = isReachable || isCurrent ? '#fff' : '#5a5a66';
      ctx.font = '24px "Segoe UI Emoji", monospace';
      ctx.fillText(nodeGlyph(n.type), x, y + 8);
    }
  }
  ctx.textAlign = 'left';
}

/** 命中可达节点则返回其 id;否则 null。 */
export function hitTestMap(run: RunState, canvas: HTMLCanvasElement, mx: number, my: number): string | null {
  const reachable = reachableFrom(run.map, run.nodeId);
  for (const n of reachable) {
    const { x, y } = nodeCenter(canvas, n);
    const dx = mx - x, dy = my - y;
    if (dx * dx + dy * dy <= (NODE_R + 6) * (NODE_R + 6)) return n.id;
  }
  return null;
}

// ── 奖励(拍摄捕获) ──
export type RewardHit = { kind: 'capture'; index: number } | { kind: 'skip' };

const REWARD_CARD_W = 150;
const REWARD_CARD_H = 180;
const REWARD_GAP = 40;

function rewardCardRect(canvas: HTMLCanvasElement, i: number, n: number): { x: number; y: number; w: number; h: number } {
  const totalW = n * REWARD_CARD_W + (n - 1) * REWARD_GAP;
  const startX = canvas.width / 2 - totalW / 2;
  const y = 220;
  return { x: startX + i * (REWARD_CARD_W + REWARD_GAP), y, w: REWARD_CARD_W, h: REWARD_CARD_H };
}

export function drawReward(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  ctx.textAlign = 'center';
  ctx.fillStyle = C.ink;
  ctx.font = 'bold 28px monospace';
  ctx.fillText('残影定格', canvas.width / 2, 50);
  ctx.fillStyle = C.dim;
  ctx.font = '14px monospace';
  ctx.fillText('拍摄一个敌人,把它的能力定格为照片牌', canvas.width / 2, 78);
  ctx.textAlign = 'left';
  drawHUD(ctx, canvas, run, 100);

  const enemies = run.lastEnemies ?? [];
  if (enemies.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = C.dim;
    ctx.font = '18px monospace';
    ctx.fillText('无敌人残影可拍', canvas.width / 2, 220);
    ctx.textAlign = 'left';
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

      ctx.textAlign = 'center';
      ctx.fillStyle = '#c9a';
      ctx.font = '34px "Segoe UI Emoji", monospace';
      ctx.fillText('📷', r.x + r.w / 2, r.y + 48);
      ctx.fillStyle = C.ink;
      ctx.font = 'bold 15px monospace';
      ctx.fillText(e.name, r.x + r.w / 2, r.y + 72);

      // HP 槽(紧凑)
      const barW = r.w - 24, barX = r.x + 12, barY = r.y + 86;
      ctx.fillStyle = '#3a0d0d';
      roundRect(ctx, barX, barY, barW, 8, 4); ctx.fill();
      const ratio = Math.max(0, e.hp) / e.maxHp;
      ctx.fillStyle = C.blood;
      roundRect(ctx, barX, barY, Math.max(0, barW * ratio), 8, 4); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '11px monospace';
      ctx.fillText(`HP ${Math.max(0, e.hp)} / ${e.maxHp}`, r.x + r.w / 2, barY + 22);

      // 拍成照片牌的预览(威力/耐用权衡)
      const photo = captureCard(e);
      const previewY = barY + 40;
      // 分隔线
      ctx.strokeStyle = 'rgba(230,162,60,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(r.x + 14, previewY - 8);
      ctx.lineTo(r.x + r.w - 14, previewY - 8);
      ctx.stroke();

      ctx.fillStyle = C.dim; ctx.font = '10px monospace';
      ctx.fillText('定格为', r.x + r.w / 2, previewY);

      if (photo) {
        ctx.fillStyle = C.cyan; ctx.font = 'bold 13px monospace';
        ctx.fillText(photo.name, r.x + r.w / 2, previewY + 18);
        // 主要伤害(牌面基础值,不含战斗内 bonus)
        const dmgEff = photo.effects.find(ef => ef.type === EffectType.Damage);
        ctx.fillStyle = '#ff8a7a'; ctx.font = 'bold 14px monospace';
        ctx.fillText(dmgEff ? `⚔ ${dmgEff.amount}` : '—', r.x + r.w / 2 - 24, previewY + 38);
        // EV(耐用)
        const ev = photo.exposure ?? 0;
        const max = photo.maxExposure ?? 0;
        ctx.fillStyle = C.amber; ctx.font = 'bold 13px monospace';
        ctx.fillText(`EV ${ev}/${max}`, r.x + r.w / 2 + 26, previewY + 38);
      } else {
        ctx.fillStyle = '#7a3a3a'; ctx.font = '12px monospace';
        ctx.fillText('无法拍摄', r.x + r.w / 2, previewY + 20);
      }

      ctx.fillStyle = C.amber;
      ctx.font = 'bold 13px monospace';
      ctx.fillText('点击拍摄', r.x + r.w / 2, r.y + r.h - 12);
      ctx.textAlign = 'left';
    });
  }

  // 跳过按钮
  const sb = btn(ctx, canvas.width / 2 - 90, canvas.height - 80, 180, 50, '跳过 ▶', true, '#4a4a8a');
  void sb;
}

export function hitTestReward(canvas: HTMLCanvasElement, run: RunState, mx: number, my: number): RewardHit | null {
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
export function drawCampfire(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  ctx.textAlign = 'center';
  ctx.fillStyle = C.ink;
  ctx.font = 'bold 30px monospace';
  ctx.fillText('🔥 篝火', canvas.width / 2, 60);
  ctx.fillStyle = C.dim;
  ctx.font = '14px monospace';
  ctx.fillText('休整片刻,修复被光灼伤的底片', canvas.width / 2, 88);
  ctx.textAlign = 'left';
  drawHUD(ctx, canvas, run, 110);

  // 篝火独白(T4b):在副标题下加一行随机独白
  const line = run.campfireLineShown ?? '';
  if (line) {
    ctx.textAlign = 'center';
    ctx.fillStyle = C.amber;
    ctx.font = 'italic 14px monospace';
    wrapTextCenter(ctx, line, canvas.width / 2, 140, canvas.width - 120, 20);
    ctx.textAlign = 'left';
  }

  const developable = run.deck.filter(isDevelopable).length;
  const totalPhotos = run.deck.filter(c => c.type === CardType.Photo).length;

  const bx = canvas.width / 2;
  const by = 240;
  // 显影
  btn(ctx, bx - 320, by, 280, 120, '显影', true, C.amber);
  ctx.textAlign = 'center';
  ctx.fillStyle = C.dim; ctx.font = '13px monospace';
  ctx.fillText('恢复全部照片牌曝光值', bx - 180, by + 150);
  if (developable > 0) {
    ctx.fillStyle = C.cyan; ctx.font = 'bold 14px monospace';
    ctx.fillText(`📷 将恢复 ${developable} 张照片牌曝光`, bx - 180, by + 172);
  } else if (totalPhotos > 0) {
    ctx.fillStyle = C.dim; ctx.font = 'bold 13px monospace';
    ctx.fillText('📷 暂无照片需显影(曝光已满)', bx - 180, by + 172);
  } else {
    ctx.fillStyle = C.dim; ctx.font = 'bold 13px monospace';
    ctx.fillText('📷 暂无照片需显影', bx - 180, by + 172);
  }
  // 休息
  btn(ctx, bx + 40, by, 280, 120, '休息', true, C.elite);
  ctx.fillStyle = C.dim; ctx.font = '13px monospace';
  ctx.fillText(`恢复 ⌈${Math.ceil(run.maxHp * 0.3)}⌉ HP`, bx + 180, by + 150);
  ctx.fillStyle = C.blood; ctx.font = 'bold 14px monospace';
  ctx.fillText(`当前 ${run.hp} / ${run.maxHp}`, bx + 180, by + 172);
  ctx.textAlign = 'left';
}

export function hitTestCampfire(canvas: HTMLCanvasElement, mx: number, my: number): 'develop' | 'rest' | null {
  const bx = canvas.width / 2;
  const by = 240;
  if (hitBtn({ x: bx - 320, y: by, w: 280, h: 120 }, mx, my)) return 'develop';
  if (hitBtn({ x: bx + 40, y: by, w: 280, h: 120 }, mx, my)) return 'rest';
  return null;
}

// ── 商店 ──
export type ShopHit = { kind: 'buy' } | { kind: 'leave' };

export function drawShop(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  ctx.textAlign = 'center';
  ctx.fillStyle = C.ink;
  ctx.font = 'bold 30px monospace';
  ctx.fillText('🏪 暗房交易', canvas.width / 2, 60);
  ctx.fillStyle = C.dim;
  ctx.font = '14px monospace';
  ctx.fillText('用底片换取稀有装备', canvas.width / 2, 88);
  ctx.textAlign = 'left';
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

  ctx.textAlign = 'center';
  if (offer) {
    ctx.fillStyle = C.cyan; ctx.font = '40px "Segoe UI Emoji", monospace';
    ctx.fillText('✦', cx + cw / 2, cy + 60);
    ctx.fillStyle = C.ink; ctx.font = 'bold 22px monospace';
    ctx.fillText(offer.name, cx + cw / 2, cy + 100);
    ctx.fillStyle = C.dim; ctx.font = '14px monospace';
    wrapTextCenter(ctx, offer.description, cx + cw / 2, cy + 134, cw - 40, 20);
    ctx.fillStyle = C.amber; ctx.font = 'bold 18px monospace';
    ctx.fillText(`🎞 ${SHOP_RELIC_COST} 底片`, cx + cw / 2, cy + ch - 30);
  } else {
    ctx.fillStyle = C.dim; ctx.font = '18px monospace';
    ctx.fillText('已售罄', cx + cw / 2, cy + ch / 2);
  }
  ctx.textAlign = 'left';

  // 按钮
  btn(ctx, canvas.width / 2 - 200, canvas.height - 110, 180, 56, `购买 ${SHOP_RELIC_COST}`, canAfford, C.cyan);
  btn(ctx, canvas.width / 2 + 20, canvas.height - 110, 180, 56, '离开', true, '#4a4a8a');
}

export function hitTestShop(canvas: HTMLCanvasElement, run: RunState, mx: number, my: number): ShopHit | null {
  const offer = ALL_RELICS.find(r => !run.relics.some(o => o.id === r.id));
  if (hitBtn({ x: canvas.width / 2 - 200, y: canvas.height - 110, w: 180, h: 56 }, mx, my)) {
    if (offer && run.films >= SHOP_RELIC_COST) return { kind: 'buy' };
  }
  if (hitBtn({ x: canvas.width / 2 + 20, y: canvas.height - 110, w: 180, h: 56 }, mx, my)) {
    return { kind: 'leave' };
  }
  return null;
}

// ── 事件 ──
// 事件按钮纵向排列的几何(供 draw 与 hitTest 共用)。
const EVENT_BTN_W = 420;
const EVENT_BTN_H = 52;
const EVENT_BTN_GAP = 14;

function eventButtonRect(canvas: HTMLCanvasElement, i: number): { x: number; y: number; w: number; h: number } {
  const x = canvas.width / 2 - EVENT_BTN_W / 2;
  const y = 340 + i * (EVENT_BTN_H + EVENT_BTN_GAP);
  return { x, y, w: EVENT_BTN_W, h: EVENT_BTN_H };
}

export function drawEvent(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);

  const ev = run.currentEvent ?? null;

  ctx.textAlign = 'center';
  ctx.fillStyle = C.ink;
  ctx.font = 'bold 30px monospace';
  ctx.fillText('❓ ' + (ev ? ev.title : '事件'), canvas.width / 2, 60);
  ctx.fillStyle = C.dim;
  ctx.font = '14px monospace';
  ctx.fillText('做出选择,每张底片都记录着代价', canvas.width / 2, 88);
  ctx.textAlign = 'left';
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

  ctx.textAlign = 'center';
  ctx.fillStyle = C.ink; ctx.font = 'italic 16px monospace';
  if (ev) {
    wrapTextCenter(ctx, ev.prompt, bx + bw / 2, by + bh / 2, bw - 60, 24);
  } else {
    ctx.fillStyle = C.dim; ctx.font = '16px monospace';
    ctx.fillText('无事件', bx + bw / 2, by + bh / 2);
  }
  ctx.textAlign = 'left';

  // 选项按钮(纵向排列)
  if (ev) {
    ev.choices.forEach((c, i) => {
      const r = eventButtonRect(canvas, i);
      btn(ctx, r.x, r.y, r.w, r.h, c.label, true, i === 0 ? C.elite : '#4a4a8a');
    });
  } else {
    // 防御:无事件时给一个「离开」按钮
    const r = eventButtonRect(canvas, 0);
    btn(ctx, r.x, r.y, r.w, r.h, '离开', true, '#4a4a8a');
  }
}

/** 返回被点中的 choice 索引;否则 null。无事件时点「离开」返回 0(走兜底分支)。 */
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

  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#5fe06a' : '#e25a5a';
  ctx.font = 'bold 42px monospace';
  ctx.fillText(won ? '末世已定格' : '显影失败', canvas.width / 2, by + 60);
  // 结语:替换原短文为多行 epilogue
  ctx.fillStyle = won ? '#cfe8c8' : '#e8b8b8'; ctx.font = 'italic 15px monospace';
  wrapTextCenter(ctx, won ? VICTORY_EPILOGUE : DEFEAT_EPILOGUE, bx + bw / 2, by + 140, bw - 60, 24);
  ctx.fillStyle = C.amber; ctx.font = 'bold 15px monospace';
  ctx.fillText(`HP ${run.hp}/${run.maxHp}   🎞 ${run.films}   ✦ ${run.relics.length} 遗物   📷 ${run.album.length} 图鉴`, canvas.width / 2, by + bh - 70);
  ctx.textAlign = 'left';

  const b = restartButton(canvas);
  btn(ctx, b.x, b.y, b.w, b.h, '再来一局 ↻', true, '#4a4a8a');
}

// ── 文本工具 ──
function wrapTextCenter(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, maxW: number, lh: number): void {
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
  ctx.textAlign = 'center';
  lines.forEach((ln, i) => ctx.fillText(ln, cx, startY + i * lh));
}

// ── 序章覆盖层(T4b) ──────────────────────────────────────
//  首次进 Map 时叠在 drawMap 之上,半透明黑底 + 文本框 + 「继续 ▶」按钮。

export function prologueButtonRect(canvas: HTMLCanvasElement): { x: number; y: number; w: number; h: number } {
  return { x: canvas.width / 2 - 90, y: canvas.height / 2 + 120, w: 180, h: 50 };
}

/** 序章覆盖层:全屏半透明黑底 + 居中圆角文本框 + PROLOGUE + 「继续 ▶」按钮。 */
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

  ctx.textAlign = 'center';
  ctx.fillStyle = C.amber;
  ctx.font = 'bold 24px monospace';
  ctx.fillText('序 · 定影师', bx + bw / 2, by + 56);
  ctx.fillStyle = C.ink;
  ctx.font = '15px monospace';
  wrapTextCenter(ctx, PROLOGUE, bx + bw / 2, by + bh / 2 + 10, bw - 60, 26);
  ctx.textAlign = 'left';

  const b = prologueButtonRect(canvas);
  btn(ctx, b.x, b.y, b.w, b.h, '继续 ▶', true, C.amber);
}

/** 命中「继续」按钮则返回 true。 */
export function hitTestPrologueButton(canvas: HTMLCanvasElement, mx: number, my: number): boolean {
  const b = prologueButtonRect(canvas);
  return hitBtn(b, mx, my);
}

// ── Boss 登场横幅(T4b) ───────────────────────────────────
//  叠在战斗画面上方:半透明黑条 + BOSS_INTRO。

export function drawBossIntroBanner(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  // 全屏暗化(强调登场)
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 中央圆角文本条
  const bw = 620, bh = 200;
  const bx = canvas.width / 2 - bw / 2, by = canvas.height / 2 - bh / 2;
  const g = ctx.createLinearGradient(bx, by, bx, by + bh);
  g.addColorStop(0, '#2a0e0e');
  g.addColorStop(1, '#160808');
  ctx.fillStyle = g;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.fill();
  ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 3;
  roundRect(ctx, bx, by, bw, bh, 16); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff3b3b';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('暗房暴君', bx + bw / 2, by + 48);
  ctx.fillStyle = C.ink;
  ctx.font = 'italic 15px monospace';
  wrapTextCenter(ctx, BOSS_INTRO, bx + bw / 2, by + bh / 2 + 18, bw - 60, 26);
  ctx.fillStyle = C.dim;
  ctx.font = '13px monospace';
  ctx.fillText('打出一张牌或结束回合,继续……', bx + bw / 2, by + bh - 18);
  ctx.textAlign = 'left';
}

// ── 设置覆盖层(音频 volume/mute;engine 即仓库,这里只画 + 命中)──

export interface SettingsLayout {
  panel: { x: number; y: number; w: number; h: number };
  slider: { x: number; y: number; w: number; h: number };
  mute: { x: number; y: number; w: number; h: number };
  abandon: { x: number; y: number; w: number; h: number };
  close: { x: number; y: number; w: number; h: number };
}

/** 面板几何(基于 canvas 尺寸,居中)。 */
export function settingsLayout(canvas: HTMLCanvasElement): SettingsLayout {
  const cw = canvas.width;
  const ch = canvas.height;
  const pw = 480;
  const ph = 320;
  const px = Math.round((cw - pw) / 2);
  const py = Math.round((ch - ph) / 2);
  return {
    panel: { x: px, y: py, w: pw, h: ph },
    slider: { x: px + 40, y: py + 120, w: pw - 80, h: 24 },
    mute: { x: px + 40, y: py + 180, w: 40, h: 40 },
    abandon: { x: px + 40, y: py + 235, w: pw - 80, h: 42 },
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

/** 暗背(0.6)+ 面板 + 音量滑条(轨道/填充/旋钮)+ 静音开关 + 关闭提示。 */
export function drawSettings(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, s: AudioSettings): void {
  const lay = settingsLayout(canvas);
  // 暗背
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 面板
  ctx.fillStyle = C.bg1;
  roundRect(ctx, lay.panel.x, lay.panel.y, lay.panel.w, lay.panel.h, 16); ctx.fill();
  ctx.strokeStyle = C.amberDark; ctx.lineWidth = 2;
  roundRect(ctx, lay.panel.x, lay.panel.y, lay.panel.w, lay.panel.h, 16); ctx.stroke();
  // 标题
  ctx.fillStyle = C.amber; ctx.font = 'bold 26px monospace'; ctx.textAlign = 'left';
  ctx.fillText('设置 / Settings', lay.panel.x + 40, lay.panel.y + 56);
  // 音量标签
  ctx.fillStyle = C.ink; ctx.font = '16px monospace';
  ctx.fillText(`主音量  ${Math.round(s.volume * 100)}%`, lay.slider.x, lay.slider.y - 12);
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
  // 静音开关
  ctx.fillStyle = s.muted ? C.blood : C.bg0;
  roundRect(ctx, lay.mute.x, lay.mute.y, lay.mute.w, lay.mute.h, 8); ctx.fill();
  ctx.strokeStyle = C.dim; ctx.lineWidth = 2;
  roundRect(ctx, lay.mute.x, lay.mute.y, lay.mute.w, lay.mute.h, 8); ctx.stroke();
  if (s.muted) {
    ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lay.mute.x + 10, lay.mute.y + 20);
    ctx.lineTo(lay.mute.x + 30, lay.mute.y + 20);
    ctx.stroke();
  }
  ctx.fillStyle = C.ink; ctx.font = '16px monospace'; ctx.textAlign = 'left';
  ctx.fillText(s.muted ? '静音 ON' : '静音 OFF', lay.mute.x + lay.mute.w + 16, lay.mute.y + 26);
  // 放弃本局按钮(警告色)
  ctx.fillStyle = '#3a1212';
  roundRect(ctx, lay.abandon.x, lay.abandon.y, lay.abandon.w, lay.abandon.h, 8); ctx.fill();
  ctx.strokeStyle = C.blood; ctx.lineWidth = 2;
  roundRect(ctx, lay.abandon.x, lay.abandon.y, lay.abandon.w, lay.abandon.h, 8); ctx.stroke();
  ctx.fillStyle = C.blood; ctx.font = 'bold 16px monospace'; ctx.textAlign = 'center';
  ctx.fillText('⚠ 放弃本局 · 新开局', lay.abandon.x + lay.abandon.w / 2, lay.abandon.y + 27);
  // 关闭提示
  ctx.fillStyle = C.dim; ctx.font = '14px monospace'; ctx.textAlign = 'center';
  ctx.fillText('Esc / 点外部:关闭', lay.panel.x + lay.panel.w / 2, lay.panel.y + lay.panel.h - 20);
  // 复位画笔状态(与既有绘制函数的复位惯例一致)
  ctx.textAlign = 'left'; ctx.lineCap = 'butt'; ctx.lineWidth = 1;
}

/**
 * 命中:'volume'|'mute'|'close'|'abandon'|null。
 * - 'close' = 关闭按钮 或 点在面板外(两者都关)。
 * - 'abandon' = 放弃本局(game.ts 消费)。
 * - null = 面板内空白(无操作,不关)。
 */
export function hitTestSettings(canvas: HTMLCanvasElement, mx: number, my: number): 'volume' | 'mute' | 'close' | 'abandon' | null {
  const lay = settingsLayout(canvas);
  if (!inRect(mx, my, lay.panel)) return 'close';
  if (inRect(mx, my, lay.close)) return 'close';
  if (inRect(mx, my, lay.slider)) return 'volume';
  if (inRect(mx, my, lay.mute)) return 'mute';
  if (inRect(mx, my, lay.abandon)) return 'abandon';
  return null;
}
