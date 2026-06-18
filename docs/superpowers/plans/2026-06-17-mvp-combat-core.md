# 快门末世 · 战斗核心原型(Plan 1)实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 搭出项目脚手架 + 卡牌/状态/战斗的核心逻辑(有单测)+ 最小 Canvas 渲染,产出一个能"抽 5 张牌 → 点牌打出 → 打死靶子 → 胜利"的可玩原型。

**Architecture:** 纯函数驱动的战斗逻辑(state 不可变地变换,便于单测)+ Canvas 2D 渲染层(手动验证)。依赖单向无环:`main → game → {combat, render} → {state, cards/*, enemies/*}`。本 plan 不含:敌人 AI 反击、照片牌/捕获/曝光、爬塔地图、Juice、存档、Electron(后续 plan)。

**Tech Stack:** TypeScript(strict)+ Vite 5 + Canvas 2D + Vitest。复用 darkhollow 的 delta-time 思路。

---

## File Structure

| 文件 | 职责 |
|---|---|
| `package.json` / `tsconfig.json` / `vite.config.ts` / `vitest.config.ts` | 构建/类型/测试配置 |
| `index.html` | Canvas 容器 + 模块入口 |
| `.gitignore` | 忽略 node_modules/dist |
| `src/main.ts` | 入口:取 canvas/ctx,启动 game |
| `src/game.ts` | 游戏循环(delta time)+ 持有战斗状态 + 事件处理 + 调 render |
| `src/cards/types.ts` | 卡牌/效果/类型枚举(纯类型,无依赖) |
| `src/cards/effects.ts` | `applyDamage()` 纯伤害结算(无依赖) |
| `src/cards/pool.ts` | `starterDeck()` 起始牌组 |
| `src/enemies/types.ts` | `EnemyState` 接口 + `makeTarget()` 靶子 |
| `src/state.ts` | `CombatState` / `CombatPhase` + `drawCards()` / `shuffle()` |
| `src/combat.ts` | `startCombat()` / `playCard()` / `endTurn()`(协调层) |
| `src/render.ts` | Canvas 绘制(敌人/HUD/手牌)+ `hitTestHand()` 点击检测 |
| `tests/cards/effects.test.ts` | 伤害结算单测 |
| `tests/state.test.ts` | 抽牌/洗牌单测 |
| `tests/combat.test.ts` | 开战/打牌/结束回合/胜负单测 |

依赖方向(无环):`cards/types ← {cards/effects, cards/pool, enemies/types} ← state ← combat ← game`;`render ← {state, cards/types}`。

---

## Task 1: 项目脚手架 + Vitest

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.gitignore`, `src/main.ts`, `src/game.ts`, `tests/smoke.test.ts`

- [ ] **Step 1: 写 `package.json`**

```json
{
  "name": "shutter-apocalypse",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "vite": "^5.2.0",
    "vitest": "^1.6.0"
  }
}
```

- [ ] **Step 2: 写 `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true
  },
  "include": ["src", "tests"]
}
```

- [ ] **Step 3: 写 `vite.config.ts`**

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173 },
});
```

- [ ] **Step 4: 写 `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
```

- [ ] **Step 5: 写 `index.html`**

```html
<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>快门末世 / Shutter Apocalypse</title>
    <style>
      html, body { margin: 0; background: #0e0e12; }
      #game { display: block; margin: 0 auto; image-rendering: pixelated; }
    </style>
  </head>
  <body>
    <canvas id="game" width="1280" height="720"></canvas>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

- [ ] **Step 6: 写 `.gitignore`**

```
node_modules/
dist/
*.log
.DS_Store
```

- [ ] **Step 7: 写 `src/game.ts`(最小循环,先显示标题)**

```ts
export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  let last = performance.now();
  function frame(now: number): void {
    const dt = (now - last) / 1000;
    last = now;
    void dt; // 逻辑层后续接入
    ctx.fillStyle = '#0e0e12';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#cfcfcf';
    ctx.font = '28px monospace';
    ctx.fillText('快门末世 — 战斗原型', 32, 56);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
```

- [ ] **Step 8: 写 `src/main.ts`**

```ts
import { startGame } from './game';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvas) throw new Error('canvas #game not found');
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('2d context unavailable');

startGame(ctx, canvas);
```

- [ ] **Step 9: 写 smoke 测试 `tests/smoke.test.ts`**

```ts
import { describe, it, expect } from 'vitest';

describe('smoke', () => {
  it('vitest 可运行', () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 10: 安装依赖**

Run: `npm install`
Expected: 安装成功,生成 `node_modules/` 和 `package-lock.json`。

> ⚠️ 国内网络若慢,可设镜像:`npm config set registry https://registry.npmmirror.com`(仅 npm,Electron 镜像留到 Plan 5)。

- [ ] **Step 11: 跑测试验证**

Run: `npm test`
Expected: PASS(1 个测试通过)。

- [ ] **Step 12: 跑构建验证类型**

Run: `npm run build`
Expected: `tsc` 与 `vite build` 均成功,产出 `dist/`。

- [ ] **Step 13: 手动验证页面**

Run: `npm run dev`,浏览器打开 `http://localhost:5173`。
Expected: 黑底画面,左上角显示"快门末世 — 战斗原型"。

- [ ] **Step 14: 配置 git 并提交**

```bash
cd "E:/claude/shutter-apocalypse"
git config user.name "claude-code"
git config user.email "claude@local"
git add -A
git commit -m "chore: 项目脚手架 + vitest (Plan 1 Task 1)"
```

---

## Task 2: 卡牌类型与效果系统

**Files:**
- Create: `src/cards/types.ts`, `src/cards/effects.ts`, `tests/cards/effects.test.ts`

- [ ] **Step 1: 写失败的测试 `tests/cards/effects.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { applyDamage } from '../../src/cards/effects';

describe('applyDamage', () => {
  it('无护盾时全额扣血', () => {
    const t = { hp: 10, block: 0 };
    const dealt = applyDamage(t, 6);
    expect(t.hp).toBe(4);
    expect(dealt).toBe(6);
  });

  it('护盾吸收部分伤害', () => {
    const t = { hp: 10, block: 5 };
    applyDamage(t, 6);
    expect(t.hp).toBe(9);
    expect(t.block).toBe(0);
  });

  it('护盾完全吸收', () => {
    const t = { hp: 10, block: 8 };
    applyDamage(t, 5);
    expect(t.hp).toBe(10);
    expect(t.block).toBe(3);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test`
Expected: FAIL(`applyDamage` 未定义 / 模块不存在)。

- [ ] **Step 3: 写 `src/cards/types.ts`**

```ts
export enum CardType {
  Attack = 'attack',
  Skill = 'skill',
  Power = 'power',
  Photo = 'photo',
}

export enum EffectType {
  Damage = 'damage',
  Block = 'block',
  Draw = 'draw',
  GainShutter = 'gain_shutter',
}

export enum TargetType {
  None = 'none',
  Enemy = 'enemy',
  Self = 'self',
}

export enum Rarity {
  Starter = 'starter',
  Common = 'common',
  Rare = 'rare',
}

export interface CardEffect {
  type: EffectType;
  amount: number;
}

export interface Card {
  id: string;
  name: string;
  description: string;
  cost: number;
  type: CardType;
  effects: CardEffect[];
  targetType: TargetType;
  rarity: Rarity;
  retain?: boolean;
  // 照片牌专属(Plan 3 启用,Plan 1 牌池不用)
  exposure?: number;
  maxExposure?: number;
  source?: string;
}

/** 可被伤害的对象形状(敌人/未来玩家通用)。 */
export interface Damageable {
  hp: number;
  block: number;
}
```

- [ ] **Step 4: 写 `src/cards/effects.ts`**

```ts
/** 结算伤害:先扣护盾,再扣血。返回实际扣血量。就地修改 target。 */
export function applyDamage(target: { hp: number; block: number }, amount: number): number {
  const absorbed = Math.min(target.block, amount);
  target.block -= absorbed;
  const remaining = amount - absorbed;
  target.hp -= remaining;
  return remaining;
}
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npm test`
Expected: PASS(effects 3 个测试通过)。

- [ ] **Step 6: 提交**

```bash
git add -A
git commit -m "feat(cards): 卡牌类型 + applyDamage 伤害结算 (Plan 1 Task 2)"
```

---

## Task 3: 战斗状态与牌堆操作

**Files:**
- Create: `src/enemies/types.ts`, `src/state.ts`, `tests/state.test.ts`

- [ ] **Step 1: 写失败的测试 `tests/state.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { drawCards, shuffle, CombatPhase } from '../src/state';
import type { CombatState } from '../src/state';
import { starterDeck } from '../src/cards/pool';

function makeState(): CombatState {
  return {
    turn: 1,
    playerHp: 50,
    playerMaxHp: 50,
    playerBlock: 0,
    shutter: 3,
    maxShutter: 3,
    drawPile: starterDeck(),
    hand: [],
    discardPile: [],
    enemies: [],
    phase: CombatPhase.PlayerTurn,
  };
}

describe('drawCards', () => {
  it('从抽牌堆抽到手牌', () => {
    const s = makeState();
    drawCards(s, 3);
    expect(s.hand.length).toBe(3);
    expect(s.drawPile.length).toBe(starterDeck().length - 3);
  });

  it('抽牌堆空时从弃牌堆洗回继续抽', () => {
    const s = makeState();
    s.drawPile = [];
    s.discardPile = starterDeck();
    drawCards(s, 2);
    expect(s.hand.length).toBe(2);
    expect(s.discardPile.length).toBe(0);
  });

  it('牌组完全空时不会出错', () => {
    const s = makeState();
    s.drawPile = [];
    s.discardPile = [];
    drawCards(s, 2);
    expect(s.hand.length).toBe(0);
  });
});

describe('shuffle', () => {
  it('洗牌后元素集合不变', () => {
    const arr = [1, 2, 3, 4, 5];
    shuffle(arr);
    expect([...arr].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test`
Expected: FAIL(`state` / `pool` 模块不存在)。

- [ ] **Step 3: 写 `src/enemies/types.ts`**

```ts
export interface EnemyState {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  block: number;
  // 意图字段 Plan 2 加入
}

/** 靶子敌人:不攻击,纯挨打,用于验证战斗循环。 */
export function makeTarget(): EnemyState {
  return { id: 'target', name: '褪色残影', hp: 30, maxHp: 30, block: 0 };
}
```

- [ ] **Step 4: 写 `src/cards/pool.ts`**

```ts
import { Card, CardType, EffectType, Rarity, TargetType } from './types';

/** 起始牌组:5 打击 + 4 防御 + 1 快门(抽牌)。共 10 张。 */
export function starterDeck(): Card[] {
  return [
    strike(), strike(), strike(), strike(), strike(),
    defend(), defend(), defend(), defend(),
    snap(),
  ];
}

function strike(): Card {
  return {
    id: 'strike', name: '曝光', description: '造成 6 点伤害。',
    cost: 1, type: CardType.Attack,
    effects: [{ type: EffectType.Damage, amount: 6 }],
    targetType: TargetType.Enemy, rarity: Rarity.Starter,
  };
}

function defend(): Card {
  return {
    id: 'defend', name: '聚焦', description: '获得 5 点护盾。',
    cost: 1, type: CardType.Skill,
    effects: [{ type: EffectType.Block, amount: 5 }],
    targetType: TargetType.Self, rarity: Rarity.Starter,
  };
}

function snap(): Card {
  return {
    id: 'snap', name: '快门', description: '抽 2 张牌。',
    cost: 1, type: CardType.Skill,
    effects: [{ type: EffectType.Draw, amount: 2 }],
    targetType: TargetType.Self, rarity: Rarity.Starter,
  };
}
```

- [ ] **Step 5: 写 `src/state.ts`**

```ts
import { Card } from './cards/types';
import { EnemyState } from './enemies/types';

export enum CombatPhase {
  PlayerTurn = 'player_turn',
  EnemyTurn = 'enemy_turn',
  Victory = 'victory',
  Defeat = 'defeat',
}

export interface CombatState {
  turn: number;
  playerHp: number;
  playerMaxHp: number;
  playerBlock: number;
  shutter: number;
  maxShutter: number;
  drawPile: Card[];
  hand: Card[];
  discardPile: Card[];
  enemies: EnemyState[];
  phase: CombatPhase;
}

/** Fisher-Yates 原地洗牌。 */
export function shuffle<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

/** 从抽牌堆抽 n 张到手牌;抽牌堆空时把弃牌堆洗回。 */
export function drawCards(state: CombatState, n: number): void {
  for (let i = 0; i < n; i++) {
    if (state.drawPile.length === 0) {
      if (state.discardPile.length === 0) break;
      shuffle(state.discardPile);
      state.drawPile.push(...state.discardPile);
      state.discardPile = [];
    }
    const card = state.drawPile.pop();
    if (card) state.hand.push(card);
  }
}
```

- [ ] **Step 6: 跑测试确认通过**

Run: `npm test`
Expected: PASS(state 的 4 个测试通过)。

- [ ] **Step 7: 提交**

```bash
git add -A
git commit -m "feat(state): 战斗状态 + 牌堆抽洗 + 敌人/起始牌组 (Plan 1 Task 3)"
```

---

## Task 4: 战斗核心 playCard / endTurn

**Files:**
- Create: `src/combat.ts`, `tests/combat.test.ts`

- [ ] **Step 1: 写失败的测试 `tests/combat.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { startCombat, playCard, endTurn } from '../src/combat';
import { starterDeck } from '../src/cards/pool';
import { makeTarget } from '../src/enemies/types';
import { CardType, EffectType } from '../src/cards/types';
import { CombatPhase } from '../src/state';

describe('startCombat', () => {
  it('开局抽 5 张、快门 3、玩家回合', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    expect(s.hand.length).toBe(5);
    expect(s.shutter).toBe(3);
    expect(s.phase).toBe(CombatPhase.PlayerTurn);
  });
});

describe('playCard', () => {
  it('打攻击牌:扣快门、对敌伤害、牌进弃牌堆', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    const cost = s.hand[idx].cost;
    const hpBefore = s.enemies[0].hp;
    const handBefore = s.hand.length;
    const discardBefore = s.discardPile.length;
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(true);
    expect(s.shutter).toBe(3 - cost);
    expect(s.enemies[0].hp).toBeLessThan(hpBefore);
    expect(s.hand.length).toBe(handBefore - 1);
    expect(s.discardPile.length).toBe(discardBefore + 1);
  });

  it('快门不足时打不出', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    s.shutter = 0;
    const r = playCard(s, 0, 0);
    expect(r.ok).toBe(false);
  });

  it('打防御牌加玩家护盾', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.effects.some(e => e.type === EffectType.Block));
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(true);
    expect(s.playerBlock).toBeGreaterThanOrEqual(5);
  });

  it('打抽牌牌后手牌增多(考虑该牌本身弃掉)', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.effects.some(e => e.type === EffectType.Draw));
    const handBefore = s.hand.length;
    playCard(s, idx, 0);
    // 抽 2,弃 1(此牌)→ 净 +1
    expect(s.hand.length).toBe(handBefore + 1);
  });
});

describe('endTurn', () => {
  it('弃手牌、清护盾、新回合抽 5、快门重置、回合 +1', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    s.playerBlock = 7;
    endTurn(s);
    expect(s.hand.length).toBe(5);
    expect(s.playerBlock).toBe(0);
    expect(s.shutter).toBe(3);
    expect(s.turn).toBe(2);
  });
});

describe('胜负判定', () => {
  it('敌人血量归零 → 胜利', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    s.enemies[0].hp = 5;
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    playCard(s, idx, 0); // strike 6 伤害
    expect(s.phase).toBe(CombatPhase.Victory);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test`
Expected: FAIL(`combat` 模块不存在)。

- [ ] **Step 3: 写 `src/combat.ts`**

```ts
import { Card, CardType, EffectType } from './cards/types';
import { applyDamage } from './cards/effects';
import { EnemyState } from './enemies/types';
import { CombatPhase, CombatState, drawCards, shuffle } from './state';

export interface PlayResult {
  ok: boolean;
  reason?: string;
}

/** 开局:洗牌、抽 5、快门 3。 */
export function startCombat(deck: Card[], enemies: EnemyState[]): CombatState {
  const state: CombatState = {
    turn: 1,
    playerHp: 50,
    playerMaxHp: 50,
    playerBlock: 0,
    shutter: 3,
    maxShutter: 3,
    drawPile: [...deck],
    hand: [],
    discardPile: [],
    enemies: enemies.map(e => ({ ...e })),
    phase: CombatPhase.PlayerTurn,
  };
  shuffle(state.drawPile);
  drawCards(state, 5);
  return state;
}

/** 打出手牌第 handIndex 张,目标敌人 targetEnemyIndex。 */
export function playCard(
  state: CombatState,
  handIndex: number,
  targetEnemyIndex: number,
): PlayResult {
  const card = state.hand[handIndex];
  if (!card) return { ok: false, reason: 'no card at index' };
  if (state.phase !== CombatPhase.PlayerTurn) return { ok: false, reason: 'not player turn' };
  if (state.shutter < card.cost) return { ok: false, reason: 'not enough shutter' };

  state.shutter -= card.cost;

  for (const effect of card.effects) {
    switch (effect.type) {
      case EffectType.Damage: {
        const enemy = state.enemies[targetEnemyIndex];
        if (enemy) applyDamage(enemy, effect.amount);
        break;
      }
      case EffectType.Block:
        state.playerBlock += effect.amount;
        break;
      case EffectType.Draw:
        drawCards(state, effect.amount);
        break;
      case EffectType.GainShutter:
        state.shutter += effect.amount;
        break;
    }
  }

  // 照片牌曝光 -1(Plan 3 启用照片牌后生效)
  if (card.type === CardType.Photo && typeof card.exposure === 'number') {
    card.exposure -= 1;
  }

  // 从手牌移除并进弃牌堆(retain 牌回合结束时才留,打出后仍进弃牌堆)
  state.hand.splice(handIndex, 1);
  state.discardPile.push(card);

  updatePhase(state);
  return { ok: true };
}

/** 结束玩家回合:弃手牌、清护盾、敌人回合占位(Plan 2)、新回合抽 5。 */
export function endTurn(state: CombatState): void {
  const retain: Card[] = [];
  for (const card of state.hand) {
    if (card.retain) retain.push(card);
    else state.discardPile.push(card);
  }
  state.hand = retain;
  state.playerBlock = 0;

  // TODO(Plan 2): 敌人按意图行动;靶子不攻击。

  state.turn += 1;
  state.shutter = state.maxShutter;
  drawCards(state, 5);
  updatePhase(state);
}

function updatePhase(state: CombatState): void {
  if (state.enemies.length > 0 && state.enemies.every(e => e.hp <= 0)) {
    state.phase = CombatPhase.Victory;
  } else if (state.playerHp <= 0) {
    state.phase = CombatPhase.Defeat;
  }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test`
Expected: PASS(全部测试通过)。

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat(combat): playCard/endTurn/startCombat + 胜负判定 (Plan 1 Task 4)"
```

---

## Task 5: 渲染层(Canvas 绘制 + 点击检测)

> 渲染/UI 无单测,靠手动验证(Task 7 集成时一并验证)。

**Files:**
- Create: `src/render.ts`

- [ ] **Step 1: 写 `src/render.ts`**

```ts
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
```

- [ ] **Step 2: 类型检查**

Run: `npm run build`
Expected: `tsc` 通过(render 无逻辑测试,先确保类型正确)。

- [ ] **Step 3: 提交**

```bash
git add -A
git commit -m "feat(render): Canvas 卡牌/敌人/HUD 绘制 + 点击检测 (Plan 1 Task 5)"
```

---

## Task 6: 可玩战斗循环集成

**Files:**
- Modify: `src/game.ts`(替换 Task 1 的占位循环)

- [ ] **Step 1: 用战斗状态 + 事件 + 渲染替换 `src/game.ts`**

```ts
import { CombatPhase } from './state';
import { startCombat, playCard, endTurn } from './combat';
import { starterDeck } from './cards/pool';
import { makeTarget } from './enemies/types';
import { render, hitTestHand, endTurnButton } from './render';

let state = startCombat(starterDeck(), [makeTarget()]);
let hoverIndex = -1;

function toCanvasCoords(canvas: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const mx = (clientX - rect.left) * (canvas.width / rect.width);
  const my = (clientY - rect.top) * (canvas.height / rect.height);
  return [mx, my];
}

export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  canvas.addEventListener('click', (ev) => {
    if (state.phase !== CombatPhase.PlayerTurn) return;
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);

    const b = endTurnButton(canvas);
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      endTurn(state);
      return;
    }
    const idx = hitTestHand(state, canvas, mx, my);
    if (idx >= 0) playCard(state, idx, 0);
  });

  canvas.addEventListener('mousemove', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    hoverIndex = hitTestHand(state, canvas, mx, my);
  });

  let last = performance.now();
  function frame(now: number): void {
    void (now - last) / 1000; // delta time 占位,Plan 5 接入动画
    last = now;
    render(ctx, canvas, state, hoverIndex);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
```

- [ ] **Step 2: 跑全部测试确保未破坏逻辑**

Run: `npm test`
Expected: PASS(逻辑层测试不受影响)。

- [ ] **Step 3: 类型检查 + 构建**

Run: `npm run build`
Expected: 成功。

- [ ] **Step 4: 手动验证完整小循环**

Run: `npm run dev`,打开 `http://localhost:5173`。
Expected(逐项确认):
1. 画面显示:1 个"褪色残影"(HP 30)、底部 5 张手牌、左下 HP 50/快门 3/回合 1、右下"结束回合"按钮。
2. 鼠标悬停手牌会上浮(高亮)。
3. 点击"曝光"(攻击牌):快门 3→2,敌人 HP 减少 6。
4. 点击"聚焦"(防御牌):玩家护盾 +5。
5. 点击"快门"(抽牌牌):手牌净 +1。
6. 快门为 0 时攻击牌变暗、点不动。
7. 点"结束回合":护盾清零、回合 2、快门重置 3、重抽 5 张。
8. 反复打"曝光"把敌人 HP 打到 0 → 显示"胜利!残影已定格"。

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat(game): 接入可玩战斗循环(抽牌/打牌/结束回合/胜利) (Plan 1 Task 6)"
```

---

## Plan 1 完成标准(Done Definition)

- [ ] `npm test` 全绿(logic 层:effects / state / combat)
- [ ] `npm run build` 通过
- [ ] `npm run dev` 能完成"抽牌→打牌→结束回合→打死靶子→胜利"全流程
- [ ] 6 个提交,每个 task 一个

---

## 后续 Plan(本文件不展开,完成后逐个细化)

- **Plan 2 · 回合 FSM + 敌人意图 AI**:把 `endTurn` 的敌人占位换成真正的敌人回合(头顶意图 ⚔️/🛡️/⚡,脚本化行为),引入 `EnemyIntent`;玩家可受击 → 触发 Defeat;支持多敌人。
- **Plan 3 · 拍摄捕获 + 曝光/显影**:战后选敌人"拍摄"→ 生成照片牌;照片牌 `exposure` 打出 −1、归零过曝;篝火"显影"恢复。启用 `capture.ts` / `exposure.ts`。
- **Plan 4 · 爬塔地图 + 节点**:节点图(战斗/精英/篝火/商店/事件/Boss)、路径生成、货币"底片"、一卷 8 节点通关。引入 `map.ts`、顶层状态机。
- **Plan 5 · Juice + audio + save + Electron**:出牌动画/命中/震屏、程序化 BGM/SFX、存档双写(复用 darkhollow)、Electron 打包 + `window.dh` 桥,目标 Steam。
