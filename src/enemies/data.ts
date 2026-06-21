import { emptyStatus } from '../cards/types';
import { EnemyState } from './types';
import { BehaviorScript, Intent, IntentType, intentForTurn } from './intent';

/** 构造敌人:hp 满血、0 护盾/蓄力、初始意图=脚本第 0 回合、状态全 0。 */
function makeEnemy(id: string, name: string, hp: number, intents: Intent[]): EnemyState {
  const behavior: BehaviorScript = { intents };
  return { id, name, hp, maxHp: hp, block: 0, charge: 0, behavior, intent: intentForTurn(behavior, 0), status: emptyStatus() };
}

const A = (amount: number): Intent => ({ type: IntentType.Attack, amount });
const D = (amount: number): Intent => ({ type: IntentType.Defend, amount });
const C = (amount: number): Intent => ({ type: IntentType.Charge, amount });

// ── 普通敌人 ───────────────────────────────────────────────

/** 褪色残影:攻防交替的教学型弱敌。 */
export function makeFadedEcho(): EnemyState {
  return makeEnemy('faded_echo', '褪色残影', 30, [A(6), D(5)]);
}

/** 底片游魂:蓄力爆发型,Charge 回合需防御。 */
export function makeNegativeWraith(): EnemyState {
  return makeEnemy('negative_wraith', '底片游魂', 26, [A(5), C(3), A(9)]);
}

// ── 精英敌人(更强,必掉遗物) ────────────────────────────────

/** 过曝巨人:高威胁节奏怪,大招 18。 */
export function makeOverexposedTitan(): EnemyState {
  return makeEnemy('overexposed_titan', '过曝巨人', 64, [D(6), A(13), C(5), A(18)]);
}

/** 漏光幽灵:持续高压,三连击考验输出。 */
export function makeLightleakPhantom(): EnemyState {
  return makeEnemy('lightleak_phantom', '漏光幽灵', 52, [A(10), A(10), A(10)]);
}

// ── Boss ──────────────────────────────────────────────────

/** 暗房暴君:多阶段大招(蓄力→双连击→防御→终结技 22)。 */
export function makeDarkroomTyrant(): EnemyState {
  return makeEnemy('darkroom_tyrant', '暗房暴君', 130, [C(4), A(16), A(16), D(12), A(22)]);
}

const NORMAL_POOL: (() => EnemyState)[] = [makeFadedEcho, makeNegativeWraith];
const ELITE_POOL: (() => EnemyState)[] = [makeOverexposedTitan, makeLightleakPhantom];

/** 随机普通敌人(普通战斗用)。 */
export function randomNormalEnemy(): EnemyState {
  return NORMAL_POOL[Math.floor(Math.random() * NORMAL_POOL.length)]();
}

/** 随机精英敌人(精英战斗用)。 */
export function randomEliteEnemy(): EnemyState {
  return ELITE_POOL[Math.floor(Math.random() * ELITE_POOL.length)]();
}
