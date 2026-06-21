import { Card } from './cards/types';
import { EnemyState } from './enemies/types';
import { CombatState } from './state';
import { MapGraph, generateMap } from './map';
import { Relic } from './relics';
import { starterDeck } from './cards/pool';
import type { EventDef } from './story';

/** 单局爬塔的顶层阶段。 */
export enum RunPhase {
  Map = 'map',
  Combat = 'combat',
  Reward = 'reward',
  Campfire = 'campfire',
  Shop = 'shop',
  Event = 'event',
  Victory = 'victory',
  Defeat = 'defeat',
}

/** 单局 Run 状态:贯穿整局爬塔的持久层。 */
export interface RunState {
  deck: Card[];
  hp: number;
  maxHp: number;
  films: number;
  relics: Relic[];
  /** 已捕获敌人 id(去重)。 */
  album: string[];
  map: MapGraph;
  /** null = 起点前(尚未进入任何节点)。 */
  nodeId: string | null;
  phase: RunPhase;
  combat: CombatState | null;
  lastEnemies: EnemyState[] | null;
  // ── 叙事接线(T4b)字段:全部可选,向后兼容 ──
  /** 序章是否已展示(首次进 Map 显一次)。 */
  seenPrologue?: boolean;
  /** 当前事件屏的事件(进 Event 时 pick)。 */
  currentEvent?: EventDef | null;
  /** 当前篝火屏的独白(进 Campfire 时 pick)。 */
  campfireLineShown?: string | null;
  /** Boss 战登场台词是否已显示(玩家首次行动时置 true)。 */
  bossIntroShown?: boolean;
  /** 战后三选一奖励牌(进 Reward 时 roll;离开 Reward 清空)。 */
  lastCardReward?: Card[] | null;
  /** 本奖励屏是否已选牌(选过则不可再选)。 */
  cardRewardTaken?: boolean;
}

export const START_HP = 50;

/** 新开局:starterDeck 副本、满血 50、0 底片、无遗物、空图鉴、随机地图、起点前。 */
export function newRun(rng: () => number = Math.random): RunState {
  return {
    deck: [...starterDeck()],
    hp: START_HP,
    maxHp: START_HP,
    films: 0,
    relics: [],
    album: [],
    map: generateMap(rng),
    nodeId: null,
    phase: RunPhase.Map,
    combat: null,
    lastEnemies: null,
    seenPrologue: false,
    currentEvent: null,
    campfireLineShown: null,
    bossIntroShown: false,
    lastCardReward: null,
    cardRewardTaken: false,
  };
}
