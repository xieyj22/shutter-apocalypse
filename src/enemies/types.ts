import { BehaviorScript, Intent, IntentType } from './intent';

export interface EnemyState {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  block: number;
  /** 蓄力值:Charge 意图累积,Attack 意图执行时加到伤害上并清零。 */
  charge: number;
  /** 行为脚本(意图序列循环)。 */
  behavior: BehaviorScript;
  /** 当前展示的意图:本回合敌人回合将执行的动作。 */
  intent: Intent;
}

const SLEEP_SCRIPT: BehaviorScript = { intents: [] };

/** 靶子敌人:睡眠(不攻击),纯挨打,用于验证战斗循环。 */
export function makeTarget(): EnemyState {
  return {
    id: 'target', name: '褪色残影',
    hp: 30, maxHp: 30, block: 0, charge: 0,
    behavior: SLEEP_SCRIPT,
    intent: { type: IntentType.Sleep, amount: 0 },
  };
}
