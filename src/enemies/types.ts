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
