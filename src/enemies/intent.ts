/** 敌人意图种类:攻击 / 防御 / 蓄力(下次攻击释放) / 睡眠(不行动)。 */
export enum IntentType {
  Attack = 'attack',
  Defend = 'defend',
  Charge = 'charge',
  Sleep = 'sleep',
}

export interface Intent {
  type: IntentType;
  amount: number;
}

/** 行为脚本:一串意图,按回合循环执行(脚本化,无真 AI)。 */
export interface BehaviorScript {
  intents: Intent[];
}

/** 第 turnIndex 回合(0-based)要展示并执行的意图;序列取模循环。空序列 → 睡眠。 */
export function intentForTurn(behavior: BehaviorScript, turnIndex: number): Intent {
  if (behavior.intents.length === 0) return { type: IntentType.Sleep, amount: 0 };
  return behavior.intents[turnIndex % behavior.intents.length];
}
