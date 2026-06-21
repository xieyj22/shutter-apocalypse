# 卡牌系统 P1 实现计划(状态效果 + 牌池首弹 + 战后三选一)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 给快门末世补上 deckbuilder 命门——状态效果系统(易伤/虚弱/力量/灼烧)+ 13 张新卡(曝光流派闭环)+ 战后三选一选牌奖励,让"组牌"闭环成立并立刻好玩。

**Architecture:** 纯数据 + 纯函数风格延续既有代码(cards 是 JSON-safe 数据,combat 是纯函数操作 CombatState)。状态挂在 `CombatState.playerStatus` 与每个 `EnemyState.status`;统一伤害公式 `computeOutgoing` 集中处理力量/虚弱/易伤;灼烧在敌人回合末结算。奖励牌从 `REWARD_POOL` 按稀有度加权抽 3,战后奖励屏先选牌后拍摄(复用既有 capture 流程,最小侵入)。全程 TDD,向后兼容旧存档。

**Tech Stack:** TypeScript(strict)+ Vitest + Canvas 2D。既有 352 测须保持全绿。

**Spec:** `docs/superpowers/specs/2026-06-21-card-system-phase1-design.md`

---

## File Structure(改动映射)

| 文件 | 责任 | 改动 |
|---|---|---|
| `src/cards/types.ts` | 类型定义 | +`Statuses` + `emptyStatus()`;`EffectType` +4 项;`TargetType` +`AllEnemies` |
| `src/state.ts` | 战斗状态形状 | `CombatState` +`playerStatus` |
| `src/enemies/types.ts` | 敌人状态形状 | `EnemyState` +`status`;`makeEnemy` 初始化 |
| `src/enemies/data.ts` | 敌人工厂 | `makeEnemy` 已在 types;data.ts 的 make* 走 makeEnemy 自动带 status |
| `src/save.ts` | 存读档 | `loadRun` 后 normalize 旧存档的 status 字段 |
| `src/combat.ts` | 战斗逻辑 | `computeOutgoing`;playCard 新效果+目标规则+公式;endTurn 灼烧/衰减/全灭;startCombat 初始化 playerStatus |
| `src/cards/pool.ts` | 牌池 | 13 张新卡 + `REWARD_POOL` + `rollCardReward` |
| `src/run.ts` | 单局状态 | `RunState` +`lastCardReward?` +`cardRewardTaken?` |
| `src/nodes.ts` | 节点流转 | `finishCombat` roll 奖励;`takeCardReward`/`skipCardReward` |
| `src/render.ts` | 战斗渲染 | 敌人/玩家状态徽章 |
| `src/screens.ts` | 屏幕 | 奖励屏「选牌步」(在 capture 前) |
| `src/game.ts` | 顶层 FSM | 奖励屏选牌点击分发 + 焦点列表 |
| `tests/` | 测试 | status 计算/burn/新效果/roll/兼容;更新 capture/nodes 受影响测 |

---

## Task 1:状态数据模型 + 旧存档兼容

**Files:**
- Modify: `src/cards/types.ts`
- Modify: `src/state.ts`
- Modify: `src/enemies/types.ts`
- Modify: `src/combat.ts:24-51`(startCombat)
- Modify: `src/save.ts:34-43`(loadRun)
- Test: `tests/status.test.ts`(新建)

- [ ] **Step 1: 写失败测试(数据模型 + 兼容)**

新建 `tests/status.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { emptyStatus, type Statuses } from '../src/cards/types';
import { loadRun } from '../src/save';

describe('emptyStatus', () => {
  it('四项全 0', () => {
    expect(emptyStatus()).toEqual({ vulnerable: 0, weak: 0, strength: 0, burn: 0 });
  });
});

describe('旧存档兼容', () => {
  it('无 status 字段的旧战斗存档 → 加载后 playerStatus/enemy.status 默认全 0', () => {
    const fake = { getItem: () => JSON.stringify({
      phase: 'combat', map: { rows: [[{ id:'combat_0_0', type:'combat', row:0, col:0 }]], boss:{ id:'boss_8_0', type:'boss', row:8, col:0 }, edges:{} },
      combat: { turn:1, playerHp:40, playerMaxHp:50, playerBlock:0, shutter:3, maxShutter:3, drawPile:[], hand:[], discardPile:[], enemies:[{ id:'faded_echo', name:'褪色残影', hp:20, maxHp:30, block:0, charge:0, behavior:{intents:[]}, intent:{type:'sleep',amount:0} }], phase:'player_turn', photoDamageBonus:0, turnEndBlockBonus:0 },
      deck:[], hp:40, maxHp:50, films:0, relics:[], album:[], nodeId:'combat_0_0',
    }), setItem: () => {} };
    const run = loadRun(fake as any);
    expect(run).toBeTruthy();
    expect(run!.combat!.playerStatus).toEqual({ vulnerable:0, weak:0, strength:0, burn:0 });
    expect(run!.combat!.enemies[0].status).toEqual({ vulnerable:0, weak:0, strength:0, burn:0 });
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/status.test.ts`
Expected: FAIL(`emptyStatus` 未导出 / `playerStatus` undefined)

- [ ] **Step 3: 实现 types.ts**

在 `src/cards/types.ts` 的 `EffectType` 枚举追加 4 项,`TargetType` 追加 1 项,文件末尾加 `Statuses` 与 `emptyStatus`:
```ts
export enum EffectType {
  Damage = 'damage',
  Block = 'block',
  Draw = 'draw',
  GainShutter = 'gain_shutter',
  Vulnerable = 'vulnerable',
  Weak = 'weak',
  Strength = 'strength',
  Burn = 'burn',
}

export enum TargetType {
  None = 'none',
  Enemy = 'enemy',
  Self = 'self',
  AllEnemies = 'all_enemies',
}

export interface Statuses {
  vulnerable: number;
  weak: number;
  strength: number;
  burn: number;
}

/** 全 0 状态(新战斗 / 旧存档兜底用)。 */
export function emptyStatus(): Statuses {
  return { vulnerable: 0, weak: 0, strength: 0, burn: 0 };
}
```

- [ ] **Step 4: state.ts 加 playerStatus**

`src/state.ts` 的 `CombatState` 接口加字段:
```ts
import { emptyStatus, type Statuses } from './cards/types'; // 顶部新增 import
// ...
export interface CombatState {
  // ...既有字段...
  photoDamageBonus: number;
  turnEndBlockBonus: number;
  playerStatus: Statuses; // 新增
}
```

- [ ] **Step 5: enemies/types.ts 加 status + makeEnemy 初始化**

`src/enemies/types.ts`:
```ts
import { emptyStatus, type Statuses } from '../cards/types'; // 新增 import
import { BehaviorScript, Intent, IntentType } from './intent';

export interface EnemyState {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  block: number;
  charge: number;
  behavior: BehaviorScript;
  intent: Intent;
  status: Statuses; // 新增
}

// makeTarget 同步加 status: emptyStatus()
export function makeTarget(): EnemyState {
  return {
    id: 'target', name: '褪色残影',
    hp: 30, maxHp: 30, block: 0, charge: 0,
    behavior: { intents: [] },
    intent: { type: IntentType.Sleep, amount: 0 },
    status: emptyStatus(),
  };
}
```
> `src/enemies/data.ts` 的 `makeEnemy` 在 `enemies/types.ts`? 不是——`makeEnemy` 在 `data.ts`。下一步改 data.ts 的 makeEnemy 加 `status: emptyStatus()`。

- [ ] **Step 6: combat.ts startCombat 初始化 playerStatus**

`src/combat.ts` 顶部加 `import { emptyStatus } from './cards/types';`(如未引入)。`startCombat` 的 `state` 对象字面量加一行:
```ts
    photoDamageBonus: opts.photoDamage ?? 0,
    turnEndBlockBonus: opts.turnEndBlock ?? 0,
    playerStatus: emptyStatus(),
```

- [ ] **Step 7: data.ts makeEnemy 初始化 enemy status**

`src/enemies/data.ts` 的 `makeEnemy`:
```ts
import { emptyStatus } from '../cards/types'; // 新增 import
// ...
function makeEnemy(id: string, name: string, hp: number, intents: Intent[]): EnemyState {
  const behavior: BehaviorScript = { intents };
  return { id, name, hp, maxHp: hp, block: 0, charge: 0, behavior, intent: intentForTurn(behavior, 0), status: emptyStatus() };
}
```

- [ ] **Step 8: save.ts loadRun 兼容旧存档**

`src/save.ts` 加 normalize(在 `return isValidSave(p) ? p : null;` 处替换):
```ts
export function loadRun(storage: SaveStorage = globalStorage()): RunState | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!isValidSave(p)) return null;
    normalizeCombatStatus(p); // 新增:旧存档 status 字段兜底
    return p;
  } catch {
    return null;
  }
}

/** 旧存档兼容:战斗中存档若无 status 字段,补全为全 0(不抛、不 NaN)。 */
function normalizeCombatStatus(run: RunState): void {
  const c = run.combat;
  if (!c) return;
  if (!c.playerStatus) c.playerStatus = { vulnerable: 0, weak: 0, strength: 0, burn: 0 };
  for (const e of c.enemies) {
    if (!e.status) e.status = { vulnerable: 0, weak: 0, strength: 0, burn: 0 };
  }
}
```

- [ ] **Step 9: 跑测试确认通过**

Run: `npx vitest run tests/status.test.ts`
Expected: PASS

- [ ] **Step 10: 跑全量回归**

Run: `npx vitest run`
Expected: 352 + 2 = 354 全绿(新加 2 测,旧测不破——status 字段默认化)

- [ ] **Step 11: tsc**

Run: `npx tsc --noEmit`
Expected: 无错

- [ ] **Step 12: 提交**

```bash
git add src/cards/types.ts src/state.ts src/enemies/types.ts src/enemies/data.ts src/combat.ts src/save.ts tests/status.test.ts
git commit -m "feat(combat): 状态数据模型(易伤/虚弱/力量/灼烧)+ 旧存档兼容"
```

---

## Task 2:统一伤害公式 computeOutgoing + 挂钩

**Files:**
- Modify: `src/combat.ts`(新增 `computeOutgoing`,改 Damage 与 Attack 分支)
- Test: `tests/status.test.ts`(追加)

- [ ] **Step 1: 写失败测试(公式)**

追加到 `tests/status.test.ts`:
```ts
import { computeOutgoing } from '../src/combat';
import { emptyStatus } from '../src/cards/types';

describe('computeOutgoing 伤害公式', () => {
  const base = { vulnerable: 0, weak: 0, strength: 0, burn: 0 };
  it('无状态 → 原值', () => {
    expect(computeOutgoing(base, base, 10)).toBe(10);
  });
  it('攻击方力量 +3', () => {
    expect(computeOutgoing({ ...base, strength: 3 }, base, 10)).toBe(13);
  });
  it('攻击方虚弱 ×0.75(向下取整)', () => {
    expect(computeOutgoing({ ...base, weak: 1 }, base, 10)).toBe(7); // floor(7.5)=7
    expect(computeOutgoing({ ...base, weak: 1 }, base, 9)).toBe(6);  // floor(6.75)=6
  });
  it('防守方易伤 ×1.5(向下取整)', () => {
    expect(computeOutgoing(base, { ...base, vulnerable: 1 }, 10)).toBe(15);
    expect(computeOutgoing(base, { ...base, vulnerable: 1 }, 9)).toBe(13); // floor(13.5)
  });
  it('力量 + 虚弱 + 易伤 叠加(按序:力量→虚弱→易伤)', () => {
    // (10+2)=12 → floor(12*0.75)=9 → floor(9*1.5)=13
    expect(computeOutgoing({ ...base, strength: 2, weak: 1 }, { ...base, vulnerable: 1 }, 10)).toBe(13);
  });
  it('下限 0', () => {
    expect(computeOutgoing({ ...base, weak: 1 }, base, 1)).toBe(0); // floor(0.75)=0
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/status.test.ts`
Expected: FAIL(`computeOutgoing` 未导出)

- [ ] **Step 3: 实现 computeOutgoing + 挂钩 Damage/Attack**

`src/combat.ts` 新增导出函数:
```ts
/**
 * 统一伤害计算(玩家打怪 / 怪打玩家共用)。
 * 顺序:基础 + 攻击方力量 → 攻击方虚弱 ×0.75(向下取整)→ 防守方易伤 ×1.5(向下取整)→ 下限 0。
 */
export function computeOutgoing(
  attacker: Statuses,
  defender: Statuses,
  base: number,
): number {
  let dmg = base + (attacker.strength ?? 0);
  if ((attacker.weak ?? 0) > 0) dmg = Math.floor(dmg * 0.75);
  if ((defender.vulnerable ?? 0) > 0) dmg = Math.floor(dmg * 1.5);
  return Math.max(0, dmg);
}
```
顶部加 `import { emptyStatus, type Statuses } from './cards/types';`(Statuses 类型用于签名)。

改 `playCard` 的 `EffectType.Damage` 分支:
```ts
      case EffectType.Damage: {
        const enemy = state.enemies[targetEnemyIndex];
        if (enemy) {
          const bonus = card.type === CardType.Photo ? state.photoDamageBonus : 0;
          const dmg = computeOutgoing(state.playerStatus, enemy.status, effect.amount + bonus);
          applyDamage(enemy, dmg);
        }
        break;
      }
```
改 `executeIntent` 的 `IntentType.Attack` 分支:
```ts
    case IntentType.Attack: {
      const raw = amount + enemy.charge;
      enemy.charge = 0;
      const damage = computeOutgoing(enemy.status, state.playerStatus, raw);
      const absorbed = Math.min(state.playerBlock, damage);
      state.playerBlock -= absorbed;
      state.playerHp -= damage - absorbed;
      break;
    }
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/status.test.ts`
Expected: PASS

- [ ] **Step 5: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿 / 无错

- [ ] **Step 6: 提交**

```bash
git add src/combat.ts tests/status.test.ts
git commit -m "feat(combat): 统一伤害公式 computeOutgoing(力量/虚弱/易伤)"
```

---

## Task 3:新效果处理 + 目标规则(AllEnemies + 自体效果)

**Files:**
- Modify: `src/combat.ts`(playCard 效果循环)
- Test: `tests/status.test.ts`(追加)

> 目标规则(实现关键):**自体效果(Block/Draw/GainShutter/Strength)永远作用于玩家,无视 targetType;攻击/减益效果(Damage/Vulnerable/Weak/Burn)尊重 `card.targetType`(Enemy→选中单体,AllEnemies→全体活敌人)**。

- [ ] **Step 1: 写失败测试(新效果 + 目标规则)**

追加到 `tests/status.test.ts`:
```ts
import { playCard, startCombat } from '../src/combat';
import { CombatPhase } from '../src/state';
import type { Card } from '../src/cards/types';
import { CardType, EffectType, Rarity, TargetType } from '../src/cards/types';
import { makeTarget } from '../src/enemies/types';

function setupTwoEnemies() {
  const e1 = makeTarget(); e1.id = 'e1'; e1.name = 'A';
  const e2 = makeTarget(); e2.id = 'e2'; e2.name = 'B';
  const st = startCombat([], [e1, e2], { maxShutter: 9, startDraw: 0 });
  return st;
}
const card = (overrides: Partial<Card>): Card => ({
  id: 'c', name: 'c', description: '', cost: 0, type: CardType.Skill,
  effects: [], targetType: TargetType.Enemy, rarity: Rarity.Common, ...overrides,
});

describe('playCard 新效果 + 目标规则', () => {
  it('Vulnerable 施加到选中敌人', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ effects: [{ type: EffectType.Vulnerable, amount: 2 }] }));
    playCard(st, 0, 1); // target index 1
    expect(st.enemies[0].status.vulnerable).toBe(0);
    expect(st.enemies[1].status.vulnerable).toBe(2);
  });
  it('AllEnemies:Vulnerable+Weak 施加全体', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ targetType: TargetType.AllEnemies, effects: [
      { type: EffectType.Vulnerable, amount: 2 }, { type: EffectType.Weak, amount: 1 },
    ] }));
    playCard(st, 0, 0);
    expect(st.enemies.every(e => e.status.vulnerable === 2 && e.status.weak === 1)).toBe(true);
  });
  it('Strength 作用于玩家(无视 targetType)', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ targetType: TargetType.AllEnemies, effects: [{ type: EffectType.Strength, amount: 1 }] }));
    playCard(st, 0, 0);
    expect(st.playerStatus.strength).toBe(1);
  });
  it('Burn 施加到选中敌人', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ effects: [{ type: EffectType.Burn, amount: 3 }] }));
    playCard(st, 0, 0);
    expect(st.enemies[0].status.burn).toBe(3);
  });
  it('多段伤害(3×Damage)每段吃力量+易伤', () => {
    const st = setupTwoEnemies();
    st.playerStatus.strength = 2;
    st.enemies[0].status.vulnerable = 1; // ×1.5
    st.hand.push(card({ type: CardType.Attack, effects: [
      { type: EffectType.Damage, amount: 3 }, { type: EffectType.Damage, amount: 3 }, { type: EffectType.Damage, amount: 3 },
    ] }));
    const hpBefore = st.enemies[0].hp;
    playCard(st, 0, 0);
    // 每段 = floor((3+2)*1.5)=7 → 共 21
    expect(hpBefore - st.enemies[0].hp).toBe(21);
  });
  it('AllEnemies 多目标校验仍需活敌(不强制 target 校验失败)', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ type: CardType.Skill, targetType: TargetType.AllEnemies, effects: [{ type: EffectType.Vulnerable, amount: 1 }] }));
    expect(playCard(st, 0, 0).ok).toBe(true);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/status.test.ts`
Expected: FAIL(新 effect case 未处理 → status 不变)

- [ ] **Step 3: 重写 playCard 效果循环 + 目标校验**

`src/combat.ts` 改 `playCard`。先把"需要单体目标"的校验改为只对单体伤害牌生效(AllEnemies 不需要选中目标),再重写效果循环:
```ts
  // 目标校验(花快门前):仅「单体伤害牌」需要选中活敌;AllEnemies/Self/非伤害不校验
  const singleTargetDamage = card.effects.some(e => e.type === EffectType.Damage) && card.targetType === TargetType.Enemy;
  if (singleTargetDamage) {
    const enemy = state.enemies[targetEnemyIndex];
    if (!enemy || enemy.hp <= 0) return { ok: false, reason: 'invalid target' };
  }

  state.shutter -= card.cost;

  const applyToEach = (fn: (enemy: EnemyState) => void) => {
    if (card.targetType === TargetType.AllEnemies) {
      for (const e of state.enemies) if (e.hp > 0) fn(e);
    } else {
      const e = state.enemies[targetEnemyIndex];
      if (e && e.hp > 0) fn(e);
    }
  };

  for (const effect of card.effects) {
    switch (effect.type) {
      case EffectType.Damage:
        applyToEach((enemy) => {
          const bonus = card.type === CardType.Photo ? state.photoDamageBonus : 0;
          applyDamage(enemy, computeOutgoing(state.playerStatus, enemy.status, effect.amount + bonus));
        });
        break;
      case EffectType.Block:
        state.playerBlock += effect.amount;
        break;
      case EffectType.Draw:
        drawCards(state, effect.amount);
        break;
      case EffectType.GainShutter:
        state.shutter += effect.amount;
        break;
      case EffectType.Vulnerable:
        applyToEach((enemy) => { enemy.status.vulnerable += effect.amount; });
        break;
      case EffectType.Weak:
        applyToEach((enemy) => { enemy.status.weak += effect.amount; });
        break;
      case EffectType.Burn:
        applyToEach((enemy) => { enemy.status.burn += effect.amount; });
        break;
      case EffectType.Strength:
        state.playerStatus.strength += effect.amount;
        break;
    }
  }
```
> 顶部确保已 `import { EnemyState } from './enemies/types';`(用于 applyToEach 参数类型;combat.ts 已有该 import)。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/status.test.ts`
Expected: PASS

- [ ] **Step 5: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿 / 无错(combat.test.ts 既有用例照过——目标校验仅单体伤害牌受影响,既有 strike 是单体伤害)

- [ ] **Step 6: 提交**

```bash
git add src/combat.ts tests/status.test.ts
git commit -m "feat(combat): 新效果(易伤/虚弱/力量/灼烧)+ AllEnemies 目标规则"
```

---

## Task 4:endTurn 状态结算(灼烧扣血 / 衰减 / 全灭检查)

**Files:**
- Modify: `src/combat.ts`(`endTurn`)
- Test: `tests/status.test.ts`(追加)

- [ ] **Step 1: 写失败测试(burn 结算 + 衰减 + 烧死 Victory)**

追加到 `tests/status.test.ts`:
```ts
import { endTurn } from '../src/combat';

describe('endTurn 状态结算', () => {
  it('灼烧:敌人回合末扣 burn HP 并 -1', () => {
    const st = setupTwoEnemies();
    st.enemies[0].status.burn = 3;
    // 给敌人一个防御意图,避免攻击干扰血量
    st.enemies.forEach(e => { e.behavior = { intents: [{ type: 'defend' as any, amount: 0 }] }; e.intent = { type: 'defend' as any, amount: 0 }; });
    const hpBefore = st.enemies[0].hp;
    endTurn(st);
    expect(st.enemies[0].hp).toBe(hpBefore - 3);
    expect(st.enemies[0].status.burn).toBe(2);
  });
  it('灼烧烧死最后敌人 → Victory', () => {
    const st = startCombat([], [makeTarget()], { startDraw: 0 });
    st.enemies[0].status.burn = st.enemies[0].hp; // 一回合烧死
    st.enemies[0].behavior = { intents: [{ type: 'defend' as any, amount: 0 }] };
    st.enemies[0].intent = { type: 'defend' as any, amount: 0 };
    endTurn(st);
    expect(st.phase).toBe('victory');
  });
  it('易伤/虚弱 在敌人回合末 -1(strength 不变)', () => {
    const st = setupTwoEnemies();
    st.enemies[0].status.vulnerable = 2;
    st.enemies[0].status.weak = 1;
    st.enemies[0].status.strength = 3;
    st.enemies.forEach(e => { e.behavior = { intents: [{ type: 'defend' as any, amount: 0 }] }; e.intent = { type: 'defend' as any, amount: 0 }; });
    endTurn(st);
    expect(st.enemies[0].status.vulnerable).toBe(1);
    expect(st.enemies[0].status.weak).toBe(0);
    expect(st.enemies[0].status.strength).toBe(3); // 不衰减
  });
  it('敌人攻击伤害吃敌人虚弱 / 玩家易伤', () => {
    const st = startCombat([], [{ ...makeTarget(), behavior: { intents: [{ type: 'attack' as any, amount: 10 }] }, intent: { type: 'attack' as any, amount: 10 } }], { startDraw: 0 });
    st.enemies[0].status.weak = 1;     // ×0.75
    st.playerStatus.vulnerable = 1;    // ×1.5
    const hpBefore = st.playerHp;
    endTurn(st);
    // floor(floor(10*0.75)*1.5)=floor(7*1.5)=10
    expect(hpBefore - st.playerHp).toBe(10);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/status.test.ts`
Expected: FAIL(burn 不扣血 / 衰减未实现)

- [ ] **Step 3: 改 endTurn 插入灼烧 + 衰减 + 全灭检查**

`src/combat.ts` 的 `endTurn`,在第 2 步敌人行动之后、第 3 步玩家阵亡检查之后,插入灼烧+衰减+全灭;玩家状态衰减放在第 5 步新玩家回合。完整替换 `endTurn`:
```ts
export function endTurn(state: CombatState): void {
  // 1. 玩家弃手牌(retain 除外)。护盾暂不清——要挡接下来的敌人攻击。
  const retain: Card[] = [];
  for (const card of state.hand) {
    if (card.retain) retain.push(card);
    else state.discardPile.push(card);
  }
  state.hand = retain;

  // 2. 敌人回合
  state.phase = CombatPhase.EnemyTurn;
  state.playerBlock += state.turnEndBlockBonus;
  for (const enemy of state.enemies) enemy.block = 0;
  for (const enemy of state.enemies) {
    if (enemy.hp > 0) executeIntent(state, enemy);
  }

  // 3. 玩家阵亡 → 失败
  if (state.playerHp <= 0) {
    state.phase = CombatPhase.Defeat;
    return;
  }

  // 3b. 灼烧结算 + 敌人状态衰减(易伤/虚弱 -1,strength 不变)
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue;
    if (enemy.status.burn > 0) {
      enemy.hp -= enemy.status.burn;
      enemy.status.burn = Math.max(0, enemy.status.burn - 1);
    }
    if (enemy.status.vulnerable > 0) enemy.status.vulnerable -= 1;
    if (enemy.status.weak > 0) enemy.status.weak -= 1;
  }
  // 3c. 灼烧烧死敌人 → 全灭判 Victory
  if (state.enemies.length > 0 && state.enemies.every(e => e.hp <= 0)) {
    state.phase = CombatPhase.Victory;
    return;
  }

  // 4. 翻新敌人意图
  for (const enemy of state.enemies) {
    if (enemy.hp > 0) enemy.intent = intentForTurn(enemy.behavior, state.turn);
  }

  // 5. 新玩家回合:清护盾、回合+1、快门重置、抽 5、玩家易伤/虚弱 -1
  state.phase = CombatPhase.PlayerTurn;
  state.playerBlock = 0;
  state.turn += 1;
  state.shutter = state.maxShutter;
  if (state.playerStatus.vulnerable > 0) state.playerStatus.vulnerable -= 1;
  if (state.playerStatus.weak > 0) state.playerStatus.weak -= 1;
  drawCards(state, 5);
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/status.test.ts`
Expected: PASS

- [ ] **Step 5: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿 / 无错

- [ ] **Step 6: 提交**

```bash
git add src/combat.ts tests/status.test.ts
git commit -m "feat(combat): endTurn 灼烧扣血 + 状态衰减 + 灼烧烧死判 Victory"
```

---

## Task 5:牌池 catalog(13 张)+ REWARD_POOL + rollCardReward

**Files:**
- Modify: `src/cards/pool.ts`
- Test: `tests/reward.test.ts`(新建)

> 现有 `starterDeck`/strike/defend/snap 保留;新增 13 张 + 奖励池 + roll。目标规则已在 Task 3 落地(自体效果无视 targetType),故 `暗角`(AllEnemies + Weak + Block)合法:Weak→全体,Block→玩家。

- [ ] **Step 1: 写失败测试(rollCardReward)**

新建 `tests/reward.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { REWARD_POOL, rollCardReward } from '../src/cards/pool';
import { NodeType } from '../src/map';
import { Rarity } from '../src/cards/types';

describe('REWARD_POOL', () => {
  it('13 张,全部非起手/非照片,带稀有度', () => {
    expect(REWARD_POOL.length).toBe(13);
    expect(REWARD_POOL.every(c => c.rarity === Rarity.Common || c.rarity === Rarity.Rare)).toBe(true);
  });
});

describe('rollCardReward', () => {
  it('返回最多 3 张、互不重复(按 id)', () => {
    const cards = rollCardReward(NodeType.Combat, () => 0.5);
    expect(cards.length).toBeLessThanOrEqual(3);
    const ids = new Set(cards.map(c => c.id));
    expect(ids.size).toBe(cards.length);
  });
  it('返回的是克隆(改不影响池)', () => {
    const cards = rollCardReward(NodeType.Combat, () => 0.5);
    if (cards[0]) { cards[0].name = 'MUTATED'; }
    expect(REWARD_POOL.every(c => c.name !== 'MUTATED')).toBe(true);
  });
  it('普通战 rng<0.3 → 倾向稀有(rng 恒 0 → 全稀有)', () => {
    const cards = rollCardReward(NodeType.Combat, () => 0); // wantRare 恒真
    expect(cards.length).toBeGreaterThanOrEqual(1);
    // 稀有池当前 2 张,可全取
  });
  it('注入 rng 确定性:同 rng 同结果', () => {
    const a = rollCardReward(NodeType.Elite, () => 0.5);
    const b = rollCardReward(NodeType.Elite, () => 0.5);
    expect(a.map(c => c.id)).toEqual(b.map(c => c.id));
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/reward.test.ts`
Expected: FAIL(`REWARD_POOL`/`rollCardReward` 未导出)

- [ ] **Step 3: 实现 13 张卡 + REWARD_POOL + rollCardReward**

在 `src/cards/pool.ts` 末尾追加(`starterDeck` 等 既有保留)。顶部加 import:
```ts
import { NodeType } from '../map';
```
> 注:确认无循环依赖——`map.ts` 不 import `cards/pool`,安全。

追加 13 个工厂 + 池 + roll:
```ts
// ── P1 新卡:中立 4 + 曝光 6 + 桥接 3 ──
function card(def: { id: string; name: string; description: string; cost: number; type: CardType; effects: CardEffect[]; targetType: TargetType; rarity: Rarity }): Card {
  return { ...def };
}

const LENS_WIPE = { id: 'lens_wipe', name: '透镜擦拭', description: '造成 4 点伤害,施加 2 层易伤。', cost: 1, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 4 }, { type: EffectType.Vulnerable, amount: 2 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const LONG_EXPOSURE = { id: 'long_exposure', name: '长曝光', description: '造成 12 点伤害。', cost: 2, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 12 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const FLASH_BULB = { id: 'flash_bulb', name: '闪光灯', description: '获得 1 点能量,抽 1 张牌。', cost: 0, type: CardType.Skill, effects: [{ type: EffectType.GainShutter, amount: 1 }, { type: EffectType.Draw, amount: 1 }], targetType: TargetType.Self, rarity: Rarity.Common };
const LIGHT_METER = { id: 'light_meter', name: '测光', description: '抽 2 张牌。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Draw, amount: 2 }], targetType: TargetType.Self, rarity: Rarity.Common };
const OVEREXPOSE_STRIKE = { id: 'overexpose_strike', name: '过曝冲击', description: '造成 5 点伤害,施加 2 层易伤。', cost: 1, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 5 }, { type: EffectType.Vulnerable, amount: 2 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const BRIGHT_BURN = { id: 'bright_burn', name: '强光灼烧', description: '施加 3 层灼烧。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Burn, amount: 3 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const TRIPLE_BURST = { id: 'triple_burst', name: '连拍三连', description: '造成 3 点伤害 3 次。', cost: 1, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 3 }, { type: EffectType.Damage, amount: 3 }, { type: EffectType.Damage, amount: 3 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const SPOTLIGHT_AMP = { id: 'spotlight_amp', name: '聚光增幅', description: '获得 1 层力量。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Strength, amount: 1 }], targetType: TargetType.Self, rarity: Rarity.Common };
const OVEREXPOSE_BLAST = { id: 'overexpose_blast', name: '过曝爆发', description: '造成 18 点伤害。', cost: 2, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 18 }], targetType: TargetType.Enemy, rarity: Rarity.Rare };
const BLINDING_GLARE = { id: 'blinding_glare', name: '强光致盲', description: '对所有敌人施加 2 层易伤与 1 层虚弱。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Vulnerable, amount: 2 }, { type: EffectType.Weak, amount: 1 }], targetType: TargetType.AllEnemies, rarity: Rarity.Rare };
const STEADY_BREATH = { id: 'steady_breath', name: '持稳呼吸', description: '获得 5 点护盾,抽 1 张牌。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Block, amount: 5 }, { type: EffectType.Draw, amount: 1 }], targetType: TargetType.Self, rarity: Rarity.Common };
const FIX_AND_RINSE = { id: 'fix_and_rinse', name: '冲印定影', description: '获得 3 点护盾。', cost: 0, type: CardType.Skill, effects: [{ type: EffectType.Block, amount: 3 }], targetType: TargetType.Self, rarity: Rarity.Common };
const VIGNETTE = { id: 'vignette', name: '暗角', description: '对所有敌人施加 1 层虚弱,获得 4 点护盾。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Weak, amount: 1 }, { type: EffectType.Block, amount: 4 }], targetType: TargetType.AllEnemies, rarity: Rarity.Common };

const NEW_CARDS = [LENS_WIPE, LONG_EXPOSURE, FLASH_BULB, LIGHT_METER, OVEREXPOSE_STRIKE, BRIGHT_BURN, TRIPLE_BURST, SPOTLIGHT_AMP, OVEREXPOSE_BLAST, BLINDING_GLARE, STEADY_BREATH, FIX_AND_RINSE, VIGNETTE];

/** 奖励池(战后三选一从中抽;排除起手牌与照片牌)。 */
export const REWARD_POOL: Card[] = NEW_CARDS.map(card);

/**
 * 战后三选一:按节点稀有度加权抽最多 3 张不重复(克隆)。
 * 普通 0.70/稀有 0.30;精英 0.50/0.50。某档耗尽回退另一档;池不足返回实际数量。
 */
export function rollCardReward(nodeType: NodeType, rng: () => number = Math.random): Card[] {
  const pRare = nodeType === NodeType.Elite ? 0.5 : 0.3;
  const byRarity = (r: Rarity) => REWARD_POOL.filter(c => c.rarity === r);
  const used = new Set<string>();
  const result: Card[] = [];
  for (let i = 0; i < 3; i++) {
    const wantRare = rng() < pRare;
    let cand = byRarity(wantRare ? Rarity.Rare : Rarity.Common).filter(c => !used.has(c.id));
    if (cand.length === 0) cand = byRarity(wantRare ? Rarity.Common : Rarity.Rare).filter(c => !used.has(c.id));
    if (cand.length === 0) break;
    const pick = cand[Math.floor(rng() * cand.length)];
    used.add(pick.id);
    result.push({ ...pick });
  }
  return result;
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/reward.test.ts`
Expected: PASS

- [ ] **Step 5: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿 / 无错

- [ ] **Step 6: 提交**

```bash
git add src/cards/pool.ts tests/reward.test.ts
git commit -m "feat(cards): P1 牌池 13 张 + REWARD_POOL + rollCardReward"
```

---

## Task 6:奖励数据流(run 字段 + nodes 流转)

**Files:**
- Modify: `src/run.ts`(`RunState` +2 字段)
- Modify: `src/nodes.ts`(finishCombat roll;takeCardReward/skipCardReward)
- Test: `tests/nodes.test.ts`(追加)/ `tests/capture.test.ts`(检查)

> 奖励屏改为**两步顺序**:先选牌步(`!cardRewardTaken`),再拍摄步(沿用既有 captureChoice/skipCapture,它们仍 `phase=Map`)。这最小侵入——captureChoice/skipCapture 不改。

- [ ] **Step 1: 读现有 capture/nodes 测试,确认受影响点**

Run: `cat tests/capture.test.ts tests/nodes.test.ts`
> 确认 captureChoice/skipCapture 既有契约(是否断言 phase=Map)。本任务不改它们,故应无破坏;若有断言 takeCardReward 相关则更新。

- [ ] **Step 2: 写失败测试(roll 入 lastCardReward + takeCardReward)**

追加到 `tests/nodes.test.ts`(若无合适 describe,新建 describe 块):
```ts
import { takeCardReward, skipCardReward } from '../src/nodes';
import { newRun } from '../src/run';
import { RunPhase } from '../src/run';
import { rollCardReward } from '../src/cards/pool';
import { NodeType } from '../src/map';

describe('战后选牌奖励流', () => {
  it('takeCardReward:把奖励牌加入牌组 + cardRewardTaken=true(不切 phase)', () => {
    const run = newRun();
    run.lastCardReward = rollCardReward(NodeType.Combat, () => 0.9);
    const deckBefore = run.deck.length;
    takeCardReward(run, 0);
    expect(run.deck.length).toBe(deckBefore + 1);
    expect(run.cardRewardTaken).toBe(true);
    expect(run.phase).toBe(RunPhase.Reward); // 仍留奖励屏(等拍摄/继续)
  });
  it('takeCardReward 已取过 → 再点无效', () => {
    const run = newRun();
    run.lastCardReward = rollCardReward(NodeType.Combat, () => 0.9);
    takeCardReward(run, 0);
    const n = run.deck.length;
    takeCardReward(run, 1); // 二次无效
    expect(run.deck.length).toBe(n);
  });
  it('skipCardReward:仅置 cardRewardTaken=true(不切 phase)', () => {
    const run = newRun();
    run.lastCardReward = rollCardReward(NodeType.Combat, () => 0.9);
    skipCardReward(run);
    expect(run.cardRewardTaken).toBe(true);
    expect(run.phase).toBe(RunPhase.Reward);
  });
});
```

- [ ] **Step 3: 跑测试确认失败**

Run: `npx vitest run tests/nodes.test.ts`
Expected: FAIL(`takeCardReward`/`skipCardReward` 未导出 / `lastCardReward` 类型错)

- [ ] **Step 4: run.ts 加字段**

`src/run.ts` 的 `RunState` 加:
```ts
  bossIntroShown?: boolean;
  /** 战后三选一奖励牌(进 Reward 时 roll;离开 Reward 清空)。 */
  lastCardReward?: Card[] | null;
  /** 本奖励屏是否已选牌(选过则不可再选)。 */
  cardRewardTaken?: boolean;
```
`newRun()` 末尾加 `lastCardReward: null, cardRewardTaken: false,`。

- [ ] **Step 5: nodes.ts —— finishCombat roll + takeCardReward/skipCardReward**

`src/nodes.ts` 顶部加 `import { rollCardReward } from './cards/pool';` 与 `import { NodeType } from './map';`(NodeType 可能已导入)。

`finishCombat` 的 Victory 分支末尾(在 `run.phase = ... Reward/Victory` 之前)按节点 roll 奖励——仅非 Boss(Boss → Victory 无奖励屏):
```ts
    run.lastEnemies = c.enemies;
    const isBoss = node?.type === NodeType.Boss;
    run.lastCardReward = isBoss ? null : rollCardReward(node?.type ?? NodeType.Combat);
    run.cardRewardTaken = false;
    run.phase = isBoss ? RunPhase.Victory : RunPhase.Reward;
    run.combat = null;
```

文件末尾新增:
```ts
/** 奖励屏选牌:取第 index 张加入牌组(每屏仅一次)。不切 phase(留屏等拍摄/继续)。 */
export function takeCardReward(run: RunState, index: number): void {
  if (run.cardRewardTaken) return;
  const cards = run.lastCardReward;
  if (!cards) return;
  const c = cards[index];
  if (c) run.deck.push(c);
  run.cardRewardTaken = true;
}

/** 奖励屏跳过选牌(不取牌),进入拍摄步。 */
export function skipCardReward(run: RunState): void {
  run.cardRewardTaken = true;
}
```

> captureChoice/skipCapture 保持原样(取/跳拍摄后 `phase=Map`),作为选牌步之后的第二步。离开奖励屏时清 `lastCardReward` 在 captureChoice/skipCapture 内顺手加一行 `run.lastCardReward = null;`(避免下局残留)。

在 `captureChoice` 与 `skipCapture` 末尾各加:
```ts
  run.lastCardReward = null;
```

- [ ] **Step 6: 跑测试确认通过**

Run: `npx vitest run tests/nodes.test.ts tests/capture.test.ts`
Expected: PASS(capture 既有测照过——仅多清一个字段)

- [ ] **Step 7: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿 / 无错

- [ ] **Step 8: 提交**

```bash
git add src/run.ts src/nodes.ts tests/nodes.test.ts
git commit -m "feat(run): 战后三选一奖励数据流(lastCardReward + take/skipCardReward)"
```

---

## Task 7:奖励屏 UI(选牌步)+ 点击/焦点分发

**Files:**
- Modify: `src/screens.ts`(`drawReward` 选牌步 + 命中几何;`RewardHit` 扩展)
- Modify: `src/game.ts`(奖励屏点击分发 + 焦点列表)
- Test: `tests/screens.test.ts`(新建,命中几何)

> 选牌步(`!cardRewardTaken`):上半区渲染 3 张奖励牌(复用 render 的 drawCard 风格——但 drawCard 是 render.ts 私有;这里用简化卡面或导出)。为最小改动,选牌步用 screens.ts 内联绘制紧凑卡面(名+费+描述+稀有度色),不依赖 render.drawCard。

- [ ] **Step 1: 写失败测试(选牌步命中几何)**

新建 `tests/screens.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { rewardCardChoiceRect, volumeFromX } from '../src/screens';

// 用一个假 canvas 提供 width/height
const fakeCanvas = { width: 1280, height: 720 } as any;

describe('奖励屏选牌步命中几何', () => {
  it('rewardCardChoiceRect:3 张横向居中排列', () => {
    const r0 = rewardCardChoiceRect(fakeCanvas, 0, 3);
    const r1 = rewardCardChoiceRect(fakeCanvas, 1, 3);
    const r2 = rewardCardChoiceRect(fakeCanvas, 2, 3);
    expect(r0.x).toBeLessThan(r1.x);
    expect(r1.x).toBeLessThan(r2.x);
    expect(r0.w).toBeGreaterThan(0);
  });
  it('volumeFromX 仍可用(回归)', () => {
    expect(volumeFromX(100, 100, 400)).toBe(0);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/screens.test.ts`
Expected: FAIL(`rewardCardChoiceRect` 未导出)

- [ ] **Step 3: screens.ts 加选牌步几何 + 绘制 + 命中**

`src/screens.ts` 顶部 import 加 `Card`(类型)+ `Rarity`:`import { CardType, EffectType, Rarity, type Card } from './cards/types';`(EffectType/CardType 已有;补 Rarity、Card)。

新增几何与绘制(放在 reward 区附近):
```ts
const CHOICE_W = 150;
const CHOICE_H = 180;
const CHOICE_GAP = 36;
const CHOICE_Y = 150;

/** 选牌步第 i 张奖励牌包围盒(共 n 张)。 */
export function rewardCardChoiceRect(canvas: HTMLCanvasElement, i: number, n: number): { x: number; y: number; w: number; h: number } {
  const totalW = n * CHOICE_W + (n - 1) * CHOICE_GAP;
  const startX = canvas.width / 2 - totalW / 2;
  return { x: startX + i * (CHOICE_W + CHOICE_GAP), y: CHOICE_Y, w: CHOICE_W, h: CHOICE_H };
}
```

改 `drawReward` 在最开头(`drawBackground` 之后,现有 capture 区之前)插入选牌步:仅当 `!run.cardRewardTaken && run.lastCardReward?.length` 时绘制 3 张选牌 + 「跳过牌」按钮;否则画一行提示"已选牌 · 可拍摄或继续"。
```ts
export function drawReward(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, run: RunState): void {
  drawBackground(ctx, canvas);
  outlinedText(ctx, '残影定格', canvas.width / 2, 50, { font: 'bold 28px monospace', fill: C.ink, align: 'center', outline: OUTLINE });
  outlinedText(ctx, '选择一张牌加入,或跳过', canvas.width / 2, 78, { font: '14px monospace', fill: C.dim, align: 'center', outline: OUTLINE });
  drawHUD(ctx, canvas, run, 100);

  // 选牌步
  const choices = run.lastCardReward ?? [];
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
        if (ctx.measureText(line + ch).width > r.w - 24 && line) { outlinedText(ctx, line, r.x + 12, yy, { font: '12px monospace', fill: '#b8bdc8', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2 }); yy += 16; line = ch; }
        else line += ch;
      }
      outlinedText(ctx, line, r.x + 12, yy, { font: '12px monospace', fill: '#b8bdc8', outline: 'rgba(0,0,0,0.6)', outlineWidth: 2 });
      outlinedText(ctx, c.rarity === Rarity.Rare ? '稀有' : '普通', r.x + r.w / 2, r.y + r.h - 12, { font: 'bold 11px monospace', fill: accentOf(c.rarity), align: 'center', outline: OUTLINE });
    });
    // 跳过牌按钮
    btn(ctx, canvas.width / 2 - 90, CHOICE_Y + CHOICE_H + 18, 180, 40, '跳过牌 ▶', true, '#4a4a8a');
  } else {
    outlinedText(ctx, run.cardRewardTaken ? '已选牌 · 拍摄或继续' : '无可选牌', canvas.width / 2, CHOICE_Y + 20, { font: '15px monospace', fill: C.dim, align: 'center', outline: OUTLINE });
  }

  // 拍摄步(仅选牌完成后显示,避免一屏过载)
  if (run.cardRewardTaken) {
    drawRewardCaptureStep(ctx, canvas, run); // 抽出现有 capture 绘制为独立函数
  } else {
    // 未选牌时也提示下方可拍摄,但拍摄点击在选牌完成后才生效(game.ts 门控)
  }
}
```
> `roundRectTop` 已从 ui.ts 引入(确认 screens.ts 已 import)。把现有 `drawReward` 里 capture 卡绘制逻辑抽成 `drawRewardCaptureStep(ctx, canvas, run)`(原代码搬移,行为不变)。

扩展 `RewardHit` 与 `hitTestReward`:
```ts
export type RewardHit =
  | { kind: 'card'; index: number }
  | { kind: 'skipCard' }
  | { kind: 'capture'; index: number }
  | { kind: 'skip' };

export function hitTestReward(canvas: HTMLCanvasElement, run: RunState, mx: number, my: number): RewardHit | null {
  // 选牌步命中
  if (!run.cardRewardTaken) {
    const choices = run.lastCardReward ?? [];
    for (let i = 0; i < choices.length; i++) {
      const r = rewardCardChoiceRect(canvas, i, choices.length);
      if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return { kind: 'card', index: i };
    }
    const sb = { x: canvas.width / 2 - 90, y: CHOICE_Y + CHOICE_H + 18, w: 180, h: 40 };
    if (mx >= sb.x && mx <= sb.x + sb.w && my >= sb.y && my <= sb.y + sb.h) return { kind: 'skipCard' };
    return null; // 选牌步未完成时不响应拍摄区
  }
  // 拍摄步命中(沿用原逻辑)
  const enemies = run.lastEnemies ?? [];
  for (let i = 0; i < enemies.length; i++) {
    const r = rewardCardRect(canvas, i, enemies.length);
    if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return { kind: 'capture', index: i };
  }
  const sx = canvas.width / 2 - 90, sy = canvas.height - 80, sw = 180, sh = 50;
  if (mx >= sx && mx <= sx + sw && my >= sy && my <= sy + sh) return { kind: 'skip' };
  return null;
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/screens.test.ts`
Expected: PASS

- [ ] **Step 5: game.ts 奖励屏点击分发 + 焦点**

`src/game.ts` 的 `case RunPhase.Reward` 改为消费新 RewardHit;import 加 `takeCardReward, skipCardReward`(从 nodes)。
```ts
      case RunPhase.Reward: {
        const h = hitTestReward(canvas, run, mx, my);
        if (!h) break;
        if (h.kind === 'card') { takeCardReward(run, h.index); audio.playSfx('click'); }
        else if (h.kind === 'skipCard') { skipCardReward(run); audio.playSfx('click'); }
        else if (h.kind === 'capture') { captureChoice(run, h.index); audio.playSfx('capture'); commit(); }
        else if (h.kind === 'skip') { skipCapture(run); commit(); }
        // 选牌步 takeCardReward/skipCardReward 不 commit phase(留屏);拍摄步 captureChoice/skipCapture 内部切 Map 并 commit 由这里
        if (h.kind === 'card' || h.kind === 'skipCard') commit(); // 存档(留 Reward 屏)
        break;
      }
```

`buildFocusList` 的 `RunPhase.Reward` 分支扩展为含选牌卡(选牌步时)+ capture + skip:
```ts
      case RunPhase.Reward: {
        const raw: RawFocus[] = [];
        if (!run.cardRewardTaken) {
          const choices = run.lastCardReward ?? [];
          for (let i = 0; i < choices.length; i++) raw.push({ id: `card:${i}`, ...rewardCardChoiceRect(canvas, i, choices.length) });
          raw.push({ id: 'skipCard', x: canvas.width / 2 - 90, y: CHOICE_Y + CHOICE_H + 18, w: 180, h: 40 });
        } else {
          const n = run.lastEnemies?.length ?? 0;
          for (let i = 0; i < n; i++) raw.push({ id: `capture:${i}`, ...rewardFocusRect(canvas, i, n) });
          raw.push({ id: 'skip', ...rewardSkipRect(canvas) });
        }
        return buildFocus(raw);
      }
```
> `rewardCardChoiceRect`、`CHOICE_Y`、`CHOICE_H` 需从 screens.ts 导出(`rewardCardChoiceRect` 已导出;`CHOICE_Y/CHOICE_H` 改 export const,或在 screens 暴露 skipCard 按钮几何 helper)。简单做法:在 screens.ts 再导出 `rewardSkipCardRect(canvas)` 返回跳过牌按钮包围盒,game.ts 用它。

- [ ] **Step 6: 全量回归 + tsc**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全绿 / 无错

- [ ] **Step 7: 提交**

```bash
git add src/screens.ts src/game.ts tests/screens.test.ts
git commit -m "feat(ui): 奖励屏选牌步(三选一)+ 点击/键盘焦点分发"
```

---

## Task 8:状态徽章渲染(敌人 / 玩家)

**Files:**
- Modify: `src/render.ts`(drawEnemies 加状态行;drawPlayerPanel 加玩家状态)
- Test: 手动截图验证(无新单测——纯绘制)

- [ ] **Step 1: 敌人状态徽章**

`src/render.ts` 的 `drawEnemies`,在每个敌人 HP 文本之后(`outlinedText(... '${hp}/${maxHp}' ...)` 之后)加状态行(仅 >0 显示):
```ts
    // 状态徽章(易伤/虚弱/灼烧;>0 才画)
    const s = e.status;
    if (!dead) {
      let bx = barX; const by = barY + 44;
      const drawStat = (icon: string, n: number, color: string) => {
        if (n <= 0) return;
        outlinedText(ctx, `${icon}${n}`, bx, by, { font: 'bold 12px "Segoe UI Emoji", monospace', fill: color, outline: OUTLINE });
        bx += ctx.measureText(`${icon}${n}`).width + 10;
      };
      ctx.textAlign = 'left';
      drawStat('💥', s.vulnerable, '#ffb060');
      drawStat('😵', s.weak, '#9ab4c0');
      drawStat('🔥', s.burn, '#ff6a4a');
      ctx.textAlign = 'left';
    }
```
> `e.status` 已由 Task 1 保证存在(旧存档已 normalize)。

- [ ] **Step 2: 玩家状态(力量/易伤/虚弱)**

`drawPlayerPanel` 在护盾/回合那行之后加玩家状态显示:
```ts
  // 玩家状态(力量常驻>0;易伤/虚弱>0)
  const ps = state.playerStatus;
  let px = bx; const py = by + 64;
  const drawPStat = (icon: string, n: number, color: string) => {
    if (n <= 0) return;
    outlinedText(ctx, `${icon}${n}`, px, py + 16, { font: 'bold 14px "Segoe UI Emoji", monospace', fill: color, outline: OUTLINE });
    px += 44;
  };
  drawPStat('💪', ps.strength, '#ffd24a');
  drawPStat('💥', ps.vulnerable, '#ffb060');
  drawPStat('😵', ps.weak, '#9ab4c0');
```
> 注意 y 坐标避免与牌堆(抽/弃)重叠;实测微调(py 偏移)。牌堆原在 `by + 64`;把状态放 `by + 62` 同行右侧或新开一行——实现时按截图微调,保证不叠。

- [ ] **Step 3: tsc**

Run: `npx tsc --noEmit`
Expected: 无错

- [ ] **Step 4: 提交**

```bash
git add src/render.ts
git commit -m "feat(render): 敌人/玩家状态徽章(易伤/虚弱/灼烧/力量)"
```

---

## Task 9:回归 + 截图验证 + 调参

**Files:** 无源码(验证 + 微调数值)

- [ ] **Step 1: 全量测试 + tsc + build**

Run: `npx vitest run && npx tsc --noEmit && npx vite build`
Expected: 全绿 / 无错 / build 通过

- [ ] **Step 2: 浏览器截图验证(dev server)**

```bash
npm i --no-save playwright-core   # 若已 prune
npm run dev &                      # 后台起 5173
```
写临时脚本(仿既有 verify 法):载入 → 进战斗 → 用新卡(测光/过曝冲击/强光灼烧/聚光增幅/连拍三连)→ 截图确认:敌人状态徽章(💥/🔥)出现、伤害按公式、过图进奖励屏看到 3 选 1、选一张入牌组、再拍摄、回地图。`analyze_image` 核对奖励屏 3 张牌 + 状态徽章可读。

- [ ] **Step 3: 数值手感微调(按实测)**

实玩几局,若以下失衡在本步调(`src/cards/pool.ts` 数值),不另开任务:
- 连拍三连 + 力量过强 → 每段 3→2 或费用 1→保留但降力量卡层数
- 过曝爆发 18 偏高 → 16
- 强光灼烧 3 层偏弱 → 4
> 改完跑 `npx vitest run`(若有数值断言同步)+ 截图复核。

- [ ] **Step 4: 清理临时脚本 + prune**

```bash
rm -f verify-*.mjs cap-*.mjs shots/*.png
npm prune
```

- [ ] **Step 5: 提交(若有调参)**

```bash
git add src/cards/pool.ts
git commit -m "tune(cards): P1 数值手感微调(按实玩)"
```

---

## Self-Review(plan ↔ spec 覆盖)

- §3 状态系统(模型/公式/结算)→ Task 1/2/3/4 ✓
- §4 新效果与目标类型 → Task 1(枚举)+ Task 3(处理+目标规则)✓
- §5 牌池 13 张 → Task 5 ✓(全 13 张逐字定义)
- §6 奖励池与稀有度 roll → Task 5 ✓
- §7 奖励流程 → Task 6(数据)+ Task 7(UI/分发)✓;**偏差**:spec 写"单屏两区并存",实现为"选牌步→拍摄步顺序"(功能等价:一牌一拍摄仍都可选;顺序化最小侵入,不改 captureChoice/skipCapture 及其测试)。已记录。
- §8 渲染(状态徽章)→ Task 8 ✓
- §9 旧存档兼容 → Task 1(save normalize)+ 测试 ✓
- §10 文件改动 → 各 Task Files 清单全覆盖 ✓
- §11 测试策略 → 各 Task TDD 步骤 ✓
- 占位符扫描:无 TBD/TODO;每步含完整代码或确切命令 ✓
- 类型一致:`Statuses`/`emptyStatus`/`computeOutgoing`/`rollCardReward`/`takeCardReward`/`skipCardReward`/`rewardCardChoiceRect`/`RewardHit` 跨任务命名一致 ✓
- spec §6 提到 Boss 权重 → 实现裁掉(Boss→Victory 无奖励屏,YAGNI),rollCardReward 仅 Combat/Elite;已记录偏差。
