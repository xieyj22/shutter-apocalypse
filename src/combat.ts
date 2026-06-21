import { Card, CardType, EffectType, TargetType, emptyStatus, type Statuses } from './cards/types';
import { applyDamage } from './cards/effects';
import { EnemyState } from './enemies/types';
import { IntentType, intentForTurn } from './enemies/intent';
import { isOverexposed, expendExposure } from './exposure';
import { CombatPhase, CombatState, drawCards, shuffle } from './state';

export interface PlayResult {
  ok: boolean;
  reason?: string;
}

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

/** startCombat 可选配置(Task B:让遗物加成在战斗里生效)。 */
export interface CombatOpts {
  maxShutter?: number;     // 默认 3
  startDraw?: number;      // 默认 5
  photoDamage?: number;    // 默认 0 → 写入 state.photoDamageBonus
  turnEndBlock?: number;   // 默认 0 → 写入 state.turnEndBlockBonus
  playerHp?: number;       // 默认 50
  playerMaxHp?: number;    // 默认 50
}

/** 开局:洗牌、抽 startDraw、快门 maxShutter。 */
export function startCombat(
  deck: Card[],
  enemies: EnemyState[],
  opts: CombatOpts = {},
): CombatState {
  const maxShutter = opts.maxShutter ?? 3;
  const startDraw = opts.startDraw ?? 5;
  const playerHp = opts.playerHp ?? 50;
  const playerMaxHp = opts.playerMaxHp ?? 50;
  const state: CombatState = {
    turn: 1,
    playerHp,
    playerMaxHp,
    playerBlock: 0,
    shutter: maxShutter,
    maxShutter,
    drawPile: [...deck],
    hand: [],
    discardPile: [],
    enemies: enemies.map(e => ({ ...e })),
    phase: CombatPhase.PlayerTurn,
    photoDamageBonus: opts.photoDamage ?? 0,
    turnEndBlockBonus: opts.turnEndBlock ?? 0,
    playerStatus: emptyStatus(),
  };
  shuffle(state.drawPile);
  drawCards(state, startDraw);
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
  if (isOverexposed(card)) return { ok: false, reason: 'overexposed' };
  if (state.shutter < card.cost) return { ok: false, reason: 'not enough shutter' };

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

  // 照片牌打出曝光 -1(过曝检查已在扣快门前完成)
  expendExposure(card);

  // 从手牌移除并进弃牌堆(retain 牌回合结束时才留,打出后仍进弃牌堆)
  state.hand.splice(handIndex, 1);
  state.discardPile.push(card);

  updatePhase(state);
  return { ok: true };
}

/** 结束玩家回合 → 敌人回合 → 新玩家回合。护盾在「新玩家回合开始」时清(才能挡敌人攻击)。 */
export function endTurn(state: CombatState): void {
  // 1. 玩家弃手牌(retain 除外)。护盾暂不清——要挡接下来的敌人攻击。
  const retain: Card[] = [];
  for (const card of state.hand) {
    if (card.retain) retain.push(card);
    else state.discardPile.push(card);
  }
  state.hand = retain;

  // 2. 敌人回合:先清敌人上回合护盾,再按当前意图行动(此时玩家护盾仍有效)
  state.phase = CombatPhase.EnemyTurn;
  state.playerBlock += state.turnEndBlockBonus;
  for (const enemy of state.enemies) enemy.block = 0;
  for (const enemy of state.enemies) {
    if (enemy.hp > 0) executeIntent(state, enemy);
  }

  // 3. 玩家阵亡 → 失败,不再开新回合(敌人回合只会产生 Defeat,不会 Victory)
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

  // 4. 翻新敌人意图为下回合将执行的动作
  for (const enemy of state.enemies) {
    if (enemy.hp > 0) enemy.intent = intentForTurn(enemy.behavior, state.turn);
  }

  // 5. 新玩家回合:清护盾、回合 +1、快门重置、抽 5、玩家易伤/虚弱 -1
  state.phase = CombatPhase.PlayerTurn;
  state.playerBlock = 0;
  state.turn += 1;
  state.shutter = state.maxShutter;
  if (state.playerStatus.vulnerable > 0) state.playerStatus.vulnerable -= 1;
  if (state.playerStatus.weak > 0) state.playerStatus.weak -= 1;
  drawCards(state, 5);
}

/** 执行敌人当前意图,作用于战斗状态(玩家受击 / 敌人自身增益)。 */
function executeIntent(state: CombatState, enemy: EnemyState): void {
  const { type, amount } = enemy.intent;
  switch (type) {
    case IntentType.Attack: {
      const raw = amount + enemy.charge;
      enemy.charge = 0;
      const damage = computeOutgoing(enemy.status, state.playerStatus, raw);
      const absorbed = Math.min(state.playerBlock, damage);
      state.playerBlock -= absorbed;
      state.playerHp -= damage - absorbed;
      break;
    }
    case IntentType.Defend:
      enemy.block += amount;
      break;
    case IntentType.Charge:
      enemy.charge += amount;
      break;
    case IntentType.Sleep:
      break;
  }
}

function updatePhase(state: CombatState): void {
  if (state.enemies.length > 0 && state.enemies.every(e => e.hp <= 0)) {
    state.phase = CombatPhase.Victory;
  } else if (state.playerHp <= 0) {
    state.phase = CombatPhase.Defeat;
  }
}
