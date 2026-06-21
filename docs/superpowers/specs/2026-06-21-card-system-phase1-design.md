# 卡牌系统 第一阶段(牌组构建核心)—— 设计规格

> 日期:2026-06-21 · 主题:为快门末世补上 deckbuilder 的命门——状态效果系统 + 牌池首弹 + 战后三选一奖励。
> 上游决策(brainstorming):完整 StS 量级 / 状态三件套(易伤·虚弱·力量·灼烧)/ 三流派(曝光爆发·暗房控制·漏光连击)/ 两阶段交付。本文件是 **P1**。

## 1. 目标与动机

现状诊断(实数):基础牌仅 3 张、效果类型 4 种、敌人 5 只、遗物 6 个全平数值、**战后只能拍敌人或跳过(无选牌奖励)、商店只卖 1 遗物即售罄、零元进度**。核心 deckbuilder 循环断裂 → 通关一次无理由再开。

P1 目标:**让"组牌"闭环成立并立刻好玩**——加状态效果系统(让攻击牌能 scale、流派能分化)+ 13 张新卡(曝光流派闭环 + 中立填充)+ 战后三选一选牌奖励。完成后游戏深度显著提升,且为 P2(暗房/漏光流派、诅咒、商店卖删牌、篝火升级)铺好引擎。

## 2. 范围

**In(本阶段交付):**
- 状态效果系统:数据模型 + 统一伤害公式 + 回合结算 + 灼烧 DoT
- 4 个新效果类型(`Vulnerable`/`Weak`/`Strength`/`Burn`)+ 1 个新目标类型(`AllEnemies`)
- 13 张新卡(曝光爆发流派 6 + 中立 4 + 桥接控制 3),带稀有度 + 流派标签
- 战后**三选一**奖励屏(稀有度加权抽 3,不重复),与现有「拍敌人」并存
- 敌人/玩家状态徽章渲染

**Out(留 P2):** 暗房/漏光两流派、诅咒牌、商店卖牌/删牌、篝火升级牌、敌人主动施加状态(P1 敌人只**承受**状态,保持聚焦)。

## 3. 状态效果系统

### 3.1 数据模型

```ts
// cards/types.ts(或 status.ts)
export interface Statuses {
  vulnerable: number; // 易伤:受到伤害 ×1.5(向下取整);每回合该方回合末 -1,≥0
  weak: number;       // 虚弱:造成伤害 ×0.75(向下取整);每回合该方回合末 -1,≥0
  strength: number;   // 力量:造成伤害 +(层数);持久不衰减
  burn: number;       // 灼烧:该方回合末失去 burn 点 HP,随后 burn = max(0, burn-1)
}
```

挂载点:
- `CombatState` 新增 `playerStatus: Statuses`
- `EnemyState` 新增 `status: Statuses`
- 新建对象一律从 `{vulnerable:0, weak:0, strength:0, burn:0}` 起步(向后兼容:旧存档反序列化后缺该字段时按 0 兜底——见 §8 反序列化)。

### 3.2 统一伤害公式

集中在一个纯函数 `computeOutgoing(attackerStatus, defenderStatus, base): number`,玩家打怪与怪打玩家共用:

```
dmg = base + attackerStatus.strength
if (attackerStatus.weak > 0) dmg = floor(dmg * 0.75)
if (defenderStatus.vulnerable > 0) dmg = floor(dmg * 1.5)
return max(0, dmg)
```

挂钩点(替换现有裸 `applyDamage`):
- `playCard` 的 `EffectType.Damage` 分支:`applyDamage(enemy, computeOutgoing(state.playerStatus, enemy.status, effect.amount + bonus))`,其中 bonus = (照片牌 ? state.photoDamageBonus : 0)。
- `executeIntent` 的 `IntentType.Attack` 分支:对玩家的伤害改用 `computeOutgoing(enemy.status, state.playerStatus, amount + enemy.charge)` 后再过护盾吸收。

> 多段伤害(连拍三连 = 3 个 Damage 效果)每段独立调一次公式 → 力量/易伤逐段叠加,这是连击流的核心爽点。

### 3.3 回合结算(endTurn 内)

在现有 `endTurn` 流程中插入状态结算(顺序重要):

1. 玩家弃手牌(retain 除外),护盾暂不清(沿用现状)。
2. **敌人回合**:`phase=EnemyTurn`;`playerBlock += turnEndBlockBonus`;清敌人上回合护盾。
   - 对每个活敌人按当前 `intent` 行动(攻击伤害走 §3.2 公式)。
   - 玩家阵亡 → `Defeat`,return。
   - **灼烧结算**:对每个活敌人,若 `enemy.status.burn > 0` → `enemy.hp -= burn; burn = max(0, burn-1)`。
   - **状态衰减**:对每个活敌人 `vulnerable--`、`weak--`(下限 0)。strength 不变。
   - **全灭检查**:所有敌人 hp≤0 → `Victory`,return。
3. 翻新敌人意图(`intentForTurn(behavior, turn)`)。
4. **新玩家回合**:`phase=PlayerTurn`;清护盾;`turn+=1`;快门重置;抽 5。
   - **玩家状态衰减**:`playerStatus.vulnerable--`、`weak--`(下限 0)。

> 说明:玩家灼烧/burn 在 P1 不被施加(敌人不施加状态),但 `playerStatus.burn` 字段存在;若未来施加,同样在「该方回合末」结算。衰减放在「该方回合末」对齐 StS 直觉。

## 4. 新卡牌机制

```ts
// cards/types.ts
export enum EffectType { Damage, Block, Draw, GainShutter, Vulnerable, Weak, Strength, Burn }
export enum TargetType { None, Enemy, Self, AllEnemies }   // 新增 AllEnemies
```

- `Vulnerable`/`Weak`/`Burn`/`Strength` 的 `amount` = 施加层数。
- `playCard` 对新效果的处理:
  - 目标判定:若 `card.targetType === AllEnemies`,效果作用于全体活敌人;否则按现 `TargetType`(Enemy/Self)。
  - `Vulnerable`/`Weak`/`Burn`:加到(每个)目标敌人的 `status` 对应字段。
  - `Strength`:加到 `state.playerStatus.strength`(玩家自身增益)。
- 多段伤害 = 多个 `Damage` 效果(已支持,`effects` 是数组)。

## 5. 牌池(13 张新卡)

> 起手牌(strike/defend/snap)与照片牌(5 张)不变。下表为 P1 新增,全部进入**奖励池**(战后三选一从中抽)。

| # | 卡名 | 类型 | 费 | 效果 | 稀有度 | 流派 |
|---|---|---|---|---|---|---|
| 1 | 透镜擦拭 | 攻击 | 1 | 伤4 + 易伤2 | 普通 | 中立 |
| 2 | 长曝光 | 攻击 | 2 | 伤12 | 普通 | 中立 |
| 3 | 闪光灯 | 技能 | 0 | +1能量 + 抽1 | 普通 | 中立 |
| 4 | 测光 | 技能 | 1 | 抽2 | 普通 | 中立 |
| 5 | 过曝冲击 | 攻击 | 1 | 伤5 + 易伤2 | 普通 | 曝光 |
| 6 | 强光灼烧 | 技能 | 1 | 灼烧3 | 普通 | 曝光 |
| 7 | 连拍三连 | 攻击 | 1 | 伤3 ×3(三段) | 普通 | 曝光 |
| 8 | 聚光增幅 | 技能 | 1 | +1力量 | 普通 | 曝光 |
| 9 | 过曝爆发 | 攻击 | 2 | 伤18 | 稀有 | 曝光 |
| 10 | 强光致盲 | 技能 | 1 | 全体易伤2 + 全体虚弱1 | 稀有 | 曝光 |
| 11 | 持稳呼吸 | 技能 | 1 | 护盾5 + 抽1 | 普通 | 中立 |
| 12 | 冲印定影 | 技能 | 0 | 护盾3 | 普通 | 中立 |
| 13 | 暗角 | 技能 | 1 | 全体虚弱1 + 护盾4 | 普通 | 桥接·暗房预告 |

曝光流派闭环:易伤铺垫(1/5/10)→ 爆发(2/9)或 DoT(6)或成长(8 + 7 多段吃力量)。中立覆盖抽牌/能量/护盾/单体输出;暗角预告 P2 暗房控制。

> 数值为初版,实现后按实测手感微调(在 plan 的"调参"任务里)。

## 6. 奖励池与稀有度 Roll

- 奖励池 = 第 5 节 13 张(排除起手牌与照片牌)。导出 `REWARD_POOL: Card[]`,每张带 `rarity: Common|Rare`。
- `rollCardReward(nodeType, rng): Card[]` —— 抽 3 张**不重复**(按 id 去重),稀有度加权:
  - 普通战:普通 0.70 / 稀有 0.30
  - 精英:0.50 / 0.50
  - Boss:0.30 / 0.70
  - 单张采样:按权重选稀有度 → 从该稀有度池随机取一张未选过的;某稀有度池空则回退到另一档。
  - 池整体不足 3 张时:返回实际可得数量(防御性,不抛)。
- 纯函数 + 注入 rng(同 map/audio 既有惯例),可单测。

## 7. 战后奖励流程

`finishCombat`(Victory 分支)末尾新增:`run.lastCardReward = rollCardReward(node.type, rng)`。

奖励屏(扩展现 `drawReward` / `hitTestReward`,单屏两区):
- **上半区「选择一张牌加入」**:渲染 `run.lastCardReward` 的 3 张(复用 `drawCard` 程序化卡面)。点一张 → `run.deck.push` 该牌 + 标记已选(只可取 1 张,已选高亮);或「跳过牌」。
- **下半区「残影定格」**:保留现有拍敌人(可拍 1 或跳过)。
- 底部「继续 ▶」→ 清 `lastCardReward`、`lastEnemies` → 回地图。

数据流/状态机:
- `RunState` 新增 `lastCardReward?: Card[]`、`cardRewardTaken?: boolean`(本屏是否已选牌)。
- 进 Reward 时 `cardRewardTaken=false`。取牌后置 true。
- `RewardHit` 扩展:`{kind:'card';index}` | `{kind:'capture';index}` | `{kind:'skip'}`(skip=继续)。
- `game.ts` 奖励屏点击分发 + 焦点列表(cards + captures + 继续)沿用 P0 的 `activateAt`/`buildFocusList` 模式。

> 决策:一张奖励牌 + 一次拍摄可并存(各自可选),最大化每战收益与抉择。

## 8. 渲染

- **敌人状态徽章**:HP 条下方一行小徽章——易伤 💥 / 虚弱 😵 / 灼烧 🔥,后跟层数;沿用现 `drawBadge` 描边风格,仅在层数>0 时显示。
- **玩家状态**:血条旁显示 力量 💪(常驻,>0 时)/ 易伤 💥 / 虚弱 😵(>0 时)。
- 意图徽章不变(敌人本阶段不施加状态)。
- 奖励屏卡牌复用 `render.ts` 的 `drawCard`(已支持任意 `Card`),无需新美术。

## 9. 反序列化与向后兼容

- `RunState`/`CombatState`/`EnemyState` 新增 `status*`/`lastCardReward` 等字段均为可选或对象内字段。
- 关键:`loadRun`/`startCombat` 须保证旧存档(无 `playerStatus`/`status`/`lastCardReward`)反序列化后字段缺失时按默认(`{0,0,0,0}` / `undefined`)兜底,不抛、不 NaN。
- `save.test.ts` 现有形状校验不依赖这些新字段(只校 `phase`/`map`),无需改;新增针对 status 默认化的单测。

## 10. 文件改动概览

| 文件 | 改动 |
|---|---|
| `cards/types.ts` | +`Statuses`、`EffectType` 四项、`TargetType.AllEnemies` |
| `cards/pool.ts` | 扩成 catalog:13 张新卡定义 + `REWARD_POOL` + `rollCardReward` |
| `combat.ts` | `computeOutgoing` 公式;Damage/Attack 挂钩;新效果处理;`endTurn` 灼烧+衰减+全灭检查;`startCombat` 初始化 `playerStatus` |
| `state.ts` | `CombatState` +`playerStatus`(默认全 0) |
| `enemies/types.ts` | `EnemyState` +`status`(默认全 0);`makeEnemy` 初始化 |
| `run.ts` | `RunState` +`lastCardReward?`/+`cardRewardTaken?` |
| `nodes.ts` | `finishCombat` 调 `rollCardReward`;新增 `takeCardReward(run,index)`/`skipCardReward` |
| `render.ts` | 敌人/玩家状态徽章绘制 |
| `screens.ts` | 奖励屏上半区(3 选 1)+ `RewardHit` 扩展 + 命中/焦点几何 |
| `game.ts` | 奖励屏点击分发 + 焦点列表(沿用 activateAt/buildFocusList) |
| `tests/` | 状态计算、burn 结算、新效果、奖励 roll、status 默认化 反序列化 |

## 11. 测试策略

- 状态计算:`computeOutgoing` 易伤×1.5 / 虚弱×0.75 / 力量+ / 叠加 / 向下取整边界 / 下限 0。
- burn:回合末扣血、衰减、烧死触发 Victory、burn 不为负。
- 回合结算顺序:敌人攻击(吃玩家易伤/敌人虚弱)→ 灼烧 → 衰减 → 全灭判定。
- `playCard` 新效果:灼烧/力量/全体易伤(AllEnemies)/ 多段伤害(每段吃力量+易伤)。
- `rollCardReward`:3 张不重复、权重分布(统计采样)、不同 nodeType 权重、池不足兜底、注入 rng 确定性。
- 反序列化:旧形状(无 status 字段)加载后默认全 0、`lastCardReward` 缺失 → undefined。
- 回归:现有 352 测全绿(新字段默认值不破坏旧 combat/save/story 测试)。

## 12. P2 预告(本阶段不做,仅备忘)

暗房流派(控制/反制/显影强化)、漏光流派(低费连击/抽牌/多动)、诅咒牌、商店卖牌(按稀有度定价)+ 删牌(递增费用)、篝火升级牌(第 3 选项)、敌人主动施加状态。P2 依赖 P1 的状态引擎与奖励/牌池基础设施。

## 13. 风险与已定决策

- **状态衰减时机**:定「该方回合末 -1」(对齐 StS)。易伤在被玩家利用一回合后才衰减,合理。
- **多段+力量强度**:连拍三连(3×3)+ 力量会很强;初版数值偏保守,实测在 plan 调参任务里收口。
- **奖励池 3 张不重复**:13 张池足够;若未来池变小须兜底(已规定返回实际数量)。
- **旧存档兼容**:全部新字段可选 + 加载兜底,现有存档可无缝继续(不会有 status 的战斗照常,新字段全 0)。
- **范围克制**:敌人施加状态、升级、删牌、诅咒全部推到 P2,避免 P1 膨胀。
