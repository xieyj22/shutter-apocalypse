import { Card, CardType, EffectType, TargetType } from './cards/types';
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

  // 目标校验在花快门之前:无效目标(越界/已死)不应静默扣费并让牌进弃牌堆。
  const needsTarget = card.effects.some(e => e.type === EffectType.Damage) && card.targetType === TargetType.Enemy;
  if (needsTarget) {
    const enemy = state.enemies[targetEnemyIndex];
    if (!enemy || enemy.hp <= 0) return { ok: false, reason: 'invalid target' };
  }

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
