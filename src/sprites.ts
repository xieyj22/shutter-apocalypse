/**
 * Code-data pixel sprite system for 快门末世 (Shutter Apocalypse).
 *
 * Sprites are stored as a palette (char -> CSS color) + a string grid.
 * Transparent cells are ' ' (space) or '.' (dot); both render nothing.
 *
 * Design rules (pixel-art-sprites skill):
 *   - 4-8 colors per sprite; per-sprite hue-shifted dark outline (OUTLINE shared by cool sprites).
 *   - Unified top-left 45° light: highlights upper-left, shadows lower-right
 *     with cool (blue/purple) hue shift.
 *   - Hard edges, no anti-aliasing; uniform 1px dark outline (OUTLINE color).
 *   - Readable at 1x zoom — silhouette first, then detail.
 *
 * The canvas in index.html already sets `image-rendering: pixelated`,
 * so integer pixelSize scaling stays crisp.
 */

// ---------------------------------------------------------------------------
// Shared outline rim. Cool/neutral sprites reuse OUTLINE directly; warm- or
// red-hued sprites intentionally use their own hue-shifted dark outline
// (per the pixel-art hue-shift rule — outline color hints at the subject's hue).
// ---------------------------------------------------------------------------

/** Darkest outline color (cool blue-purple) for neutral/cool sprites. */
import { painter, shadedBall, fillEllipse, fillRect, line, hline, set, toRows } from './sprite-paint';

const OUTLINE = '#1a1a2e';

export type Palette = Record<string, string | null>;

export interface Sprite {
  readonly id: string;
  readonly w: number;
  readonly h: number;
  readonly palette: Palette;
  readonly grid: string[];
}

/**
 * Draw a sprite centered at (cx, cy), scaling each cell to pixelSize px.
 *
 * - Geometric centering with Math.round to avoid sub-pixel bleeding.
 * - ' ' and '.' are transparent (skipped, no fill).
 * - fillStyle only mutates when the active palette color changes (minor opt).
 * - Pure: reads/writes only the provided ctx.
 */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: Sprite,
  cx: number,
  cy: number,
  pixelSize: number,
): void {
  const x0 = Math.round(cx - (sprite.w * pixelSize) / 2);
  const y0 = Math.round(cy - (sprite.h * pixelSize) / 2);
  let currentColor = '';
  for (let row = 0; row < sprite.h; row++) {
    const line = sprite.grid[row];
    for (let col = 0; col < sprite.w; col++) {
      const ch = line[col];
      if (ch === ' ' || ch === '.') continue;
      const color = sprite.palette[ch];
      if (!color) continue;
      if (color !== currentColor) {
        ctx.fillStyle = color;
        currentColor = color;
      }
      ctx.fillRect(x0 + col * pixelSize, y0 + row * pixelSize, pixelSize, pixelSize);
    }
  }
}

// Helper: build a grid whose rows are guaranteed equal width via a TS assertion
// is intentionally NOT used — grids are literal so each row is auditable.

// ===========================================================================
// 24x24 ENEMY sprites(形状原语组合:统一左上光源 + 均匀描边 + hue-shift 阴影)
// 24×24 @ pixelSize 4 = 96px,与旧 16×16@6 同尺寸但细节更丰富。
// ===========================================================================

// enemy_faded_echo — 褪色回声:苍白消散的幽灵,空洞发光眼,破碎下摆
function buildFadedEcho(): Sprite {
  const p = painter(24, 24);
  shadedBall(p, 12, 10, 7, 9, 'o', 's', 'm', 'h');
  // 双臂侧飘
  fillEllipse(p, 4, 13, 1.6, 3, 's'); fillEllipse(p, 4, 13, 0.8, 2, 'm');
  fillEllipse(p, 20, 13, 1.6, 3, 's'); fillEllipse(p, 20, 13, 0.8, 2, 'm');
  // 空洞发光双眼
  fillEllipse(p, 9, 8, 1.3, 1.8, 'e');
  fillEllipse(p, 15, 8, 1.3, 1.8, 'e');
  // 破碎下摆:清底重画三缕
  for (let y = 18; y < 24; y++) for (let x = 0; x < 24; x++) set(p, x, y, '.');
  fillRect(p, 11, 18, 2, 5, 's'); fillRect(p, 11, 18, 2, 4, 'm');
  fillRect(p, 8, 18, 2, 3, 's'); fillRect(p, 14, 18, 2, 3, 's');
  set(p, 7, 22, 'f'); set(p, 10, 23, 'f'); set(p, 13, 23, 'f'); set(p, 16, 22, 'f');
  return {
    id: 'enemy_faded_echo', w: 24, h: 24,
    palette: { o: '#141826', s: '#3e545e', m: '#6c8894', h: '#bcd4e0', e: '#5fe6e6', f: '#243640' },
    grid: toRows(p),
  };
}

// enemy_negative_wraith — 负片怨灵:紫袍 + 亮负片内缘 + 尖兜帽
function buildNegativeWraith(): Sprite {
  const p = painter(24, 24);
  shadedBall(p, 12, 12, 6, 9, 'o', 's', 'm', 'h');
  // 尖兜帽
  line(p, 12, 1, 7, 9, 'o'); line(p, 12, 1, 17, 9, 'o');
  line(p, 12, 2, 8, 9, 'm'); line(p, 12, 2, 16, 9, 'm');
  fillEllipse(p, 12, 5, 3, 3, 'm');
  // 亮负片内缘:先亮椭圆,再内填回中色 → 留一圈亮边
  fillEllipse(p, 12, 12, 5, 8, 'b');
  fillEllipse(p, 12, 12, 4, 7, 'm');
  fillEllipse(p, 9, 9, 2, 2.5, 'h'); // 补回左上高光
  // 双眼
  fillEllipse(p, 10, 8, 1, 1.4, 'e');
  fillEllipse(p, 14, 8, 1, 1.4, 'e');
  // 底部破烂
  for (let y = 20; y < 24; y++) for (let x = 0; x < 24; x++) set(p, x, y, '.');
  fillRect(p, 7, 20, 2, 3, 's'); fillRect(p, 11, 20, 2, 3, 's'); fillRect(p, 15, 20, 2, 3, 's');
  return {
    id: 'enemy_negative_wraith', w: 24, h: 24,
    palette: { o: '#0a0418', s: '#180828', m: '#4a2070', h: '#7a3aa8', b: '#e0c0ff', e: '#ffe0ff' },
    grid: toRows(p),
  };
}

// enemy_overexposed_titan — 过曝巨像:白热巨汉 + 热光晕
function buildOverexposedTitan(): Sprite {
  const p = painter(24, 24);
  // 热光晕环(外 g,内抠空再画身体)
  fillEllipse(p, 12, 12, 11, 10, 'g');
  fillEllipse(p, 12, 12, 10, 9, '.');
  shadedBall(p, 12, 13, 8, 7, 'o', 's', 'm', 'h'); // 身体
  shadedBall(p, 12, 5, 4, 4, 'o', 's', 'm', 'h');  // 小头
  shadedBall(p, 4, 15, 3, 3, 'o', 's', 'm', 'h');  // 左拳
  shadedBall(p, 20, 15, 3, 3, 'o', 's', 'm', 'h'); // 右拳
  fillEllipse(p, 10, 5, 1, 1.2, 'e'); // 眼
  fillEllipse(p, 14, 5, 1, 1.2, 'e');
  fillEllipse(p, 10, 11, 2.5, 2.5, 'h'); // 胸口高光核心
  return {
    id: 'enemy_overexposed_titan', w: 24, h: 24,
    palette: { o: '#3a2810', s: '#c89048', m: '#f0d090', h: '#fff8e0', e: '#ffffff', g: '#ffe080' },
    grid: toRows(p),
  };
}

// enemy_lightleak_phantom — 漏光幽影:青色流体 + 暖色漏光斜纹
function buildLightleakPhantom(): Sprite {
  const p = painter(24, 24);
  shadedBall(p, 12, 11, 6, 9, 'o', 's', 'm', 'h');
  line(p, 6, 6, 16, 16, 'l'); line(p, 7, 6, 17, 16, 'l'); line(p, 8, 5, 18, 15, 'l');
  fillEllipse(p, 9, 8, 1.2, 1.6, 'e'); // 眼(覆盖条纹)
  fillEllipse(p, 15, 8, 1.2, 1.6, 'e');
  for (let y = 19; y < 24; y++) for (let x = 0; x < 24; x++) set(p, x, y, '.');
  fillEllipse(p, 12, 21, 3, 2, 's'); fillEllipse(p, 12, 21, 2, 1.4, 'm'); // 流尾
  return {
    id: 'enemy_lightleak_phantom', w: 24, h: 24,
    palette: { o: '#0e2a26', s: '#2a6a60', m: '#3a9890', h: '#7ad0c0', l: '#ffb060', e: '#a0ffe0' },
    grid: toRows(p),
  };
}

// enemy_darkroom_tyrant — 暗房暴君(Boss):巨角独眼红魔
function buildDarkroomTyrant(): Sprite {
  const p = painter(24, 24);
  shadedBall(p, 12, 13, 9, 9, 'o', 's', 'm', 'h');
  // 三对尖角(王冠)
  line(p, 5, 7, 8, 1, 'w'); line(p, 8, 1, 9, 6, 'w');
  line(p, 19, 7, 16, 1, 'w'); line(p, 16, 1, 15, 6, 'w');
  line(p, 12, 0, 11, 5, 'w'); line(p, 12, 0, 13, 5, 'w');
  set(p, 8, 3, 'h'); set(p, 16, 3, 'h'); set(p, 12, 2, 'h');
  // 独眼(燃烧)
  fillEllipse(p, 12, 11, 3, 2.4, 'w');
  fillEllipse(p, 12, 11, 2.2, 1.7, 'e');
  set(p, 11, 10, 'b'); set(p, 13, 10, 'b');
  // 嘴 + 尖牙
  hline(p, 8, 16, 18, 's'); hline(p, 9, 15, 18, 'o');
  set(p, 9, 19, 'w'); set(p, 12, 19, 'w'); set(p, 15, 19, 'w');
  fillEllipse(p, 4, 14, 1.5, 1.5, 'b'); // 肩火
  fillEllipse(p, 20, 14, 1.5, 1.5, 'b');
  return {
    id: 'enemy_darkroom_tyrant', w: 24, h: 24,
    palette: { o: '#1a0408', s: '#4a0d0d', m: '#8a1818', h: '#d93030', b: '#ff3b3b', e: '#ffe040', w: '#ffd070' },
    grid: toRows(p),
  };
}

const enemy_faded_echo: Sprite = buildFadedEcho();
const enemy_negative_wraith: Sprite = buildNegativeWraith();
const enemy_overexposed_titan: Sprite = buildOverexposedTitan();
const enemy_lightleak_phantom: Sprite = buildLightleakPhantom();
const enemy_darkroom_tyrant: Sprite = buildDarkroomTyrant();

// ===========================================================================
// 12x12 CARD-TYPE icons(~48x48 in card中心;形状原语组合,轮廓优先)
// ===========================================================================

// type_attack — 斜置长剑(红):刀身 + 护手 + 柄首
function buildTypeAttack(): Sprite {
  const p = painter(12, 12);
  line(p, 9, 1, 2, 9, 'o');           // 刀身轮廓
  line(p, 9, 2, 3, 9, 'm');           // 刀身
  line(p, 8, 2, 3, 8, 'h');           // 高光刃
  set(p, 9, 1, 'g');                  // 尖端反光
  line(p, 1, 7, 6, 3, 'o');           // 护手
  line(p, 2, 7, 5, 4, 'd');
  set(p, 2, 9, 'o'); set(p, 3, 9, 'd'); // 柄首
  return { id: 'type_attack', w: 12, h: 12,
    palette: { o: '#2a0808', d: '#7a1010', m: '#d94436', h: '#ff8060', g: '#ffd0a0' },
    grid: toRows(p) };
}

// type_skill — 四角菱形星(蓝):L1 菱形 + 亮核
function buildTypeSkill(): Sprite {
  const p = painter(12, 12);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const d = Math.abs(x - 6) + Math.abs(y - 6);
    if (d <= 5) set(p, x, y, 'o');
    if (d <= 4) set(p, x, y, 'm');
    if (d <= 2) set(p, x, y, 'h');
    if (d === 0) set(p, x, y, 'g');
  }
  return { id: 'type_skill', w: 12, h: 12,
    palette: { o: '#0a1830', d: '#1a3a70', m: '#3d7fd6', h: '#7ab0ff', g: '#c0e0ff' },
    grid: toRows(p) };
}

// type_power — 放射四角星(金):十字长芒 + 菱形亮核
function buildTypePower(): Sprite {
  const p = painter(12, 12);
  line(p, 6, 0, 6, 11, 'm'); line(p, 0, 6, 11, 6, 'm');   // 长芒
  line(p, 6, 1, 6, 10, 'h'); line(p, 1, 6, 10, 6, 'h');
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const d = Math.abs(x - 6) + Math.abs(y - 6);
    if (d <= 3) set(p, x, y, 'd');
    if (d <= 2) set(p, x, y, 'm');
    if (d <= 1) set(p, x, y, 'w');
  }
  set(p, 6, 0, 'o'); set(p, 6, 11, 'o'); set(p, 0, 6, 'o'); set(p, 11, 6, 'o'); // 芒尖
  return { id: 'type_power', w: 12, h: 12,
    palette: { o: '#2a2008', d: '#7a5810', m: '#d8a534', h: '#ffd060', w: '#fff8e0' },
    grid: toRows(p) };
}

// type_photo — 相机机身 + 镜头(紫)
function buildTypePhoto(): Sprite {
  const p = painter(12, 12);
  fillRect(p, 4, 2, 4, 1, 'o'); fillRect(p, 5, 2, 2, 1, 'm'); // 顶闪光灯台
  fillRect(p, 2, 3, 8, 6, 'o');                               // 机身轮廓
  fillRect(p, 3, 4, 6, 4, 'm');                               // 机身
  fillEllipse(p, 6, 6, 2.2, 2.2, 'o'); fillEllipse(p, 6, 6, 1.5, 1.5, 'l'); // 镜头
  set(p, 6, 6, 'g');                                          // 镜头反光
  set(p, 8, 4, 'h');                                          // 取景指示灯
  set(p, 2, 3, 'd'); set(p, 9, 3, 'd');                       // 挂耳
  return { id: 'type_photo', w: 12, h: 12,
    palette: { o: '#1a0828', d: '#4a2070', m: '#b06bd6', h: '#d8a0f0', l: '#3a1060', g: '#9ae0ff' },
    grid: toRows(p) };
}

const type_attack: Sprite = buildTypeAttack();
const type_skill: Sprite = buildTypeSkill();
const type_power: Sprite = buildTypePower();
const type_photo: Sprite = buildTypePhoto();

// ===========================================================================
// 14x14 MAP-NODE icons(~28x28 inside 节点圆;形状原语组合,小尺寸求清晰)
// ===========================================================================

// node_combat — 交叉双剑(红):粗 X + 护手
function buildNodeCombat(): Sprite {
  const p = painter(14, 14);
  // blade A(\)
  line(p, 2, 2, 11, 11, 'o'); line(p, 3, 2, 11, 10, 'o');
  line(p, 3, 3, 10, 10, 'm'); line(p, 3, 3, 9, 9, 'h');
  // blade B(/)
  line(p, 11, 2, 2, 11, 'o'); line(p, 10, 2, 2, 10, 'o');
  line(p, 10, 3, 3, 10, 'm'); line(p, 10, 3, 4, 9, 'h');
  // 护手 + 柄首
  line(p, 1, 3, 3, 1, 'd'); line(p, 11, 1, 13, 3, 'd');
  set(p, 2, 2, 'g'); set(p, 11, 2, 'g'); // 刀尖反光
  set(p, 7, 7, 'd');
  return { id: 'node_combat', w: 14, h: 14,
    palette: { o: '#2a0808', d: '#7a1010', m: '#d94436', h: '#ff8060', g: '#ffd0a0' },
    grid: toRows(p) };
}

// node_elite — 骷髅(紫眼窝):圆颅 + 眼窝 + 颌齿
function buildNodeElite(): Sprite {
  const p = painter(14, 14);
  fillEllipse(p, 7, 6, 4.5, 4, 'o'); fillEllipse(p, 7, 6, 3.6, 3, 'b'); // 颅
  fillEllipse(p, 5, 3, 1.6, 1, 'h'); // 颅顶高光
  fillEllipse(p, 5, 6, 1.5, 1.7, 'e'); fillEllipse(p, 9, 6, 1.5, 1.7, 'e'); // 眼窝
  fillRect(p, 6, 8, 2, 1, 's'); // 鼻
  fillRect(p, 4, 9, 6, 3, 'o'); fillRect(p, 5, 9, 4, 2, 'b'); // 颌
  set(p, 5, 10, 's'); set(p, 7, 10, 's'); set(p, 9, 10, 's'); // 齿缝
  set(p, 6, 12, 'o'); set(p, 8, 12, 'o');
  return { id: 'node_elite', w: 14, h: 14,
    palette: { o: '#2a0408', s: '#5a3030', b: '#d8c8b0', h: '#fff0d8', e: '#b06bd6', d: '#3a1018' },
    grid: toRows(p) };
}

// node_campfire — 篝火(琥珀):火苗 + 交叉木柴
function buildNodeCampfire(): Sprite {
  const p = painter(14, 14);
  fillEllipse(p, 7, 6, 3, 4, 'o'); fillEllipse(p, 7, 6, 2.2, 3, 'm'); // 火苗外/中
  fillEllipse(p, 7, 5, 1.4, 2, 'h'); set(p, 7, 3, 'g'); set(p, 7, 4, 'h'); // 火心 + 尖
  set(p, 7, 2, 'h');
  fillRect(p, 3, 10, 8, 2, 'o'); fillRect(p, 4, 10, 6, 1, 'd'); // 上柴
  fillRect(p, 3, 11, 8, 1, 'w');                                 // 下柴
  set(p, 4, 12, 'o'); set(p, 9, 12, 'o');
  return { id: 'node_campfire', w: 14, h: 14,
    palette: { o: '#2a1408', w: '#5a3010', d: '#7a4a10', m: '#e6a23c', h: '#ffd24a', g: '#ffe8a0' },
    grid: toRows(p) };
}

// node_shop — 帐篷商铺(蓝):棚顶 + 招牌
function buildNodeShop(): Sprite {
  const p = painter(14, 14);
  line(p, 2, 6, 7, 1, 'o'); line(p, 7, 1, 12, 6, 'o');            // 棚顶轮廓
  line(p, 3, 6, 7, 2, 'm'); line(p, 7, 2, 11, 6, 'm');
  hline(p, 2, 12, 6, 'c');                                          // 棚檐亮条
  fillRect(p, 4, 7, 6, 5, 'o'); fillRect(p, 5, 7, 4, 4, 'm');     // 柜体
  fillRect(p, 6, 9, 2, 3, 'd');                                    // 门/窗
  set(p, 7, 4, 'h');                                               // 棚顶高光
  set(p, 5, 9, 'c'); set(p, 9, 9, 'c');                           // 货品点
  return { id: 'node_shop', w: 14, h: 14,
    palette: { o: '#0a1830', d: '#1a3a70', m: '#3d7fd6', h: '#7ab0ff', c: '#ffd060', s: '#2a2050' },
    grid: toRows(p) };
}

// node_event — 问号(绿):弧顶 + 茎 + 点
function buildNodeEvent(): Sprite {
  const p = painter(14, 14);
  fillEllipse(p, 7, 4, 3, 2.6, 'o'); fillEllipse(p, 7, 4, 2.2, 1.8, 'm'); // 顶弧
  fillEllipse(p, 6, 3, 1, 0.8, 'h');                                       // 高光
  set(p, 9, 5, '.');                                                       // 弧缺口
  fillRect(p, 7, 6, 2, 3, 'm'); set(p, 8, 6, 'o');                         // 茎
  fillEllipse(p, 7, 11, 1.1, 1.1, 'm');                                    // 点
  return { id: 'node_event', w: 14, h: 14,
    palette: { o: '#082008', d: '#106018', m: '#5fe06a', h: '#a0ffa0' },
    grid: toRows(p) };
}

// node_boss — 宝石王冠(红):锯齿冠 + 宝石
function buildNodeBoss(): Sprite {
  const p = painter(14, 14);
  line(p, 2, 6, 5, 2, 'o'); line(p, 5, 2, 7, 4, 'o'); line(p, 7, 4, 9, 2, 'o'); line(p, 9, 2, 12, 6, 'o'); // 锯齿
  line(p, 2, 6, 5, 3, 'm'); line(p, 5, 3, 7, 5, 'm'); line(p, 7, 5, 9, 3, 'm'); line(p, 9, 3, 12, 6, 'm');
  fillRect(p, 2, 6, 10, 4, 'o'); fillRect(p, 3, 6, 8, 3, 'm');                                              // 冠体
  fillEllipse(p, 7, 4, 1.1, 1.1, 'g');                                                                       // 顶宝石
  fillEllipse(p, 7, 8, 1.5, 1.5, 'j'); set(p, 7, 8, 'g');                                                    // 主宝石
  set(p, 4, 8, 'h'); set(p, 10, 8, 'h');                                                                     // 侧宝石
  fillRect(p, 3, 10, 8, 1, 'd');
  return { id: 'node_boss', w: 14, h: 14,
    palette: { o: '#2a0408', d: '#7a1010', m: '#ff3b3b', h: '#ffb0a0', j: '#ffd040', g: '#fff0c0' },
    grid: toRows(p) };
}

const node_combat: Sprite = buildNodeCombat();
const node_elite: Sprite = buildNodeElite();
const node_campfire: Sprite = buildNodeCampfire();
const node_shop: Sprite = buildNodeShop();
const node_event: Sprite = buildNodeEvent();
const node_boss: Sprite = buildNodeBoss();

// ===========================================================================
// 12x12 INTENT icons(~24x24 inside 意图徽章;形状原语组合)
// ===========================================================================

// intent_attack — 下刺长剑(红):刀身 + 护手
function buildIntentAttack(): Sprite {
  const p = painter(12, 12);
  line(p, 8, 1, 3, 10, 'o'); line(p, 8, 1, 4, 10, 'o'); // 刀身轮廓(2px)
  line(p, 8, 2, 4, 9, 'm');                              // 刀身
  line(p, 8, 2, 5, 8, 'h');                              // 高光刃
  set(p, 3, 10, 'g');                                    // 尖端反光
  line(p, 9, 2, 11, 4, 'o'); line(p, 9, 3, 10, 4, 'd'); // 护手
  set(p, 8, 1, 'd');                                     // 柄首
  return { id: 'intent_attack', w: 12, h: 12,
    palette: { o: '#2a0808', d: '#7a1010', m: '#ff6b6b', h: '#ffa080', g: '#ffd0c0' },
    grid: toRows(p) };
}

// intent_defend — 盾牌(蓝):圆顶 + 尖底 + 纹章
function buildIntentDefend(): Sprite {
  const p = painter(12, 12);
  line(p, 3, 2, 8, 2, 'o');                              // 顶
  line(p, 3, 2, 3, 6, 'o'); line(p, 8, 2, 8, 6, 'o');   // 侧
  line(p, 3, 6, 6, 10, 'o'); line(p, 8, 6, 6, 10, 'o'); // 尖底
  fillRect(p, 4, 3, 4, 4, 'd');                          // 盾体
  fillRect(p, 4, 3, 4, 1, 'm');                          // 上带
  fillRect(p, 5, 4, 2, 3, 'h');                          // 中亮
  set(p, 6, 5, 'c');                                     // 纹章
  set(p, 4, 3, 'g');                                     // 高光点
  return { id: 'intent_defend', w: 12, h: 12,
    palette: { o: '#08182a', d: '#1a3a60', m: '#6bb6ff', h: '#a0d0ff', g: '#d8eaff', c: '#ffd060' },
    grid: toRows(p) };
}

// intent_charge — 闪电(金):之字粗芒
function buildIntentCharge(): Sprite {
  const p = painter(12, 12);
  line(p, 7, 1, 4, 6, 'o'); line(p, 8, 1, 5, 6, 'o'); // 上段轮廓
  line(p, 7, 1, 5, 5, 'm');                            // 上段
  line(p, 5, 6, 6, 6, 'o');                            // 中折
  line(p, 5, 6, 3, 10, 'o'); line(p, 6, 6, 4, 10, 'o'); // 下段轮廓
  line(p, 5, 6, 4, 9, 'm');                            // 下段
  set(p, 7, 1, 'g'); set(p, 4, 9, 'h');               // 芒尖/尾高光
  return { id: 'intent_charge', w: 12, h: 12,
    palette: { o: '#2a2008', d: '#7a5810', m: '#ffd24a', h: '#ffe880', g: '#ffffd0' },
    grid: toRows(p) };
}

// intent_sleep — 弯月 + Z(冷蓝):满月咬出一弯 + 睡眠字
function buildIntentSleep(): Sprite {
  const p = painter(12, 12);
  fillEllipse(p, 5, 6, 4, 4, 'o'); fillEllipse(p, 5, 6, 3.2, 3.2, 'm'); // 满月
  fillEllipse(p, 3, 5, 1.3, 1, 'h');                                    // 左高光
  fillEllipse(p, 7, 5, 3, 3.2, '.');                                    // 咬出 → 弯月
  set(p, 2, 2, 'g');                                                    // 星点
  fillRect(p, 8, 2, 3, 1, 'z'); set(p, 10, 3, 'z'); set(p, 8, 3, 'z'); fillRect(p, 8, 4, 3, 1, 'z'); // Z
  return { id: 'intent_sleep', w: 12, h: 12,
    palette: { o: '#0a1828', d: '#1a2a50', m: '#7090c0', h: '#a8c4e8', g: '#e0eaff', z: '#b0c8e0' },
    grid: toRows(p) };
}

const intent_attack: Sprite = buildIntentAttack();
const intent_defend: Sprite = buildIntentDefend();
const intent_charge: Sprite = buildIntentCharge();
const intent_sleep: Sprite = buildIntentSleep();

// ===========================================================================
// Sprite registry
// ===========================================================================

export const SPRITES: Record<string, Sprite> = {
  enemy_faded_echo,
  enemy_negative_wraith,
  enemy_overexposed_titan,
  enemy_lightleak_phantom,
  enemy_darkroom_tyrant,

  type_attack,
  type_skill,
  type_power,
  type_photo,

  node_combat,
  node_elite,
  node_campfire,
  node_shop,
  node_event,
  node_boss,

  intent_attack,
  intent_defend,
  intent_charge,
  intent_sleep,
};
