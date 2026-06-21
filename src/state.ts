import { Card, type Statuses } from './cards/types';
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
  photoDamageBonus: number;      // 照片牌额外伤害(遗物 darkroom_loupe);startCombat 恒初始化
  turnEndBlockBonus: number;     // 回合结束额外护盾(遗物 vintage_tripod);startCombat 恒初始化
  playerStatus: Statuses;        // 玩家状态(易伤/虚弱/力量/灼烧);startCombat 恒初始化为全 0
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
