import { Card } from './cards/types';
import { EnemyState } from './enemies/types';
import { CombatState } from './state';
import { MapGraph, generateMap } from './map';
import { Relic } from './relics';
import { starterDeck } from './cards/pool';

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
  };
}
