import { RunState, RunPhase } from './run';
import { startCombat } from './combat';
import { combatBonus, victoryFilms, victoryHeal } from './relics';
import { findNode, NodeType } from './map';
import { randomNormalEnemy, randomEliteEnemy, makeDarkroomTyrant } from './enemies/data';
import { captureCard } from './capture';
import { develop } from './exposure';
import { CombatPhase } from './state';
import type { EnemyState } from './enemies/types';
import { pickEvent, pickCampfireLine } from './story';
import { rollCardReward } from './cards/pool';

/** 玩家在地图点击某节点 → 进入该节点(按类型切 phase / 起战斗)。 */
export function enterNode(run: RunState, nodeId: string): void {
  const node = findNode(run.map, nodeId);
  if (!node) return; // 防御:未知节点不抛
  run.nodeId = nodeId;
  switch (node.type) {
    case NodeType.Combat:
      beginCombat(run, [randomNormalEnemy()]);
      break;
    case NodeType.Elite:
      beginCombat(run, [randomEliteEnemy()]);
      break;
    case NodeType.Boss:
      beginCombat(run, [makeDarkroomTyrant()]);
      run.bossIntroShown = false; // 进 Boss 战重置,让登场台词重新显
      break;
    case NodeType.Campfire:
      run.campfireLineShown = pickCampfireLine(); // 挑一句篝火独白
      run.phase = RunPhase.Campfire;
      break;
    case NodeType.Shop:
      run.phase = RunPhase.Shop;
      break;
    case NodeType.Event:
      run.currentEvent = pickEvent(); // 从事件池抽一个事件
      run.phase = RunPhase.Event;
      break;
  }
}

/** 起战斗:把遗物战斗内加成注入 startCombat。 */
function beginCombat(run: RunState, enemies: EnemyState[]): void {
  const b = combatBonus(run.relics);
  run.combat = startCombat(run.deck, enemies, {
    maxShutter: 3 + b.maxShutter,
    startDraw: 5 + b.startDraw,
    photoDamage: b.photoDamage,
    turnEndBlock: b.turnEndBlock,
    playerHp: run.hp,
    playerMaxHp: run.maxHp,
  });
  run.phase = RunPhase.Combat;
}

/** 战斗结束(Victory/Defeat)后结算:同步 hp、发底片、治疗、切 Reward/Victory/Defeat。 */
export function finishCombat(run: RunState): void {
  const c = run.combat;
  if (!c) return; // 防御
  if (c.phase === CombatPhase.Victory) {
    run.hp = c.playerHp;
    const node = run.nodeId ? findNode(run.map, run.nodeId) : undefined;
    const baseFilms =
      node?.type === NodeType.Boss ? 40 :
      node?.type === NodeType.Elite ? 18 :
      node?.type === NodeType.Combat ? 8 : 0;
    run.films += baseFilms + victoryFilms(run.relics);
    const heal = victoryHeal(run.relics);
    if (heal > 0) run.hp = Math.min(run.maxHp, run.hp + heal);
    run.lastEnemies = c.enemies;
    const isBoss = node?.type === NodeType.Boss;
    run.lastCardReward = isBoss ? null : rollCardReward(node?.type ?? NodeType.Combat);
    run.cardRewardTaken = false;
    run.phase = isBoss ? RunPhase.Victory : RunPhase.Reward;
    run.combat = null;
  } else {
    // Defeat 或其它非 Victory → 失败
    run.phase = RunPhase.Defeat;
    run.combat = null;
  }
}

/** 奖励:拍摄第 enemyIndex 个敌人 → 照片牌入组 + 图鉴;切回 Map。 */
export function captureChoice(run: RunState, enemyIndex: number): void {
  const enemies = run.lastEnemies;
  if (!enemies) return; // 防御
  const enemy = enemies[enemyIndex];
  if (!enemy) return; // 越界
  const card = captureCard(enemy);
  if (card) {
    run.deck.push(card);
    if (!run.album.includes(enemy.id)) run.album.push(enemy.id);
  }
  run.lastEnemies = null;
  run.lastCardReward = null;
  run.phase = RunPhase.Map;
}

/** 奖励:跳过拍摄 → 切回 Map。 */
export function skipCapture(run: RunState): void {
  run.lastEnemies = null;
  run.lastCardReward = null;
  run.phase = RunPhase.Map;
}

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

/** 篝火:显影(develop 全照片牌)→ 切回 Map。 */
export function campfireDevelop(run: RunState): void {
  develop(run.deck);
  run.phase = RunPhase.Map;
}

/** 篝火:治疗(回 ⌈maxHp*0.3⌉)→ 切回 Map。 */
export function campfireRest(run: RunState): void {
  run.hp = Math.min(run.maxHp, run.hp + Math.ceil(run.maxHp * 0.3));
  run.phase = RunPhase.Map;
}
