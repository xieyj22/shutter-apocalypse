import { describe, it, expect } from 'vitest';
import {
  makeFadedEcho, makeNegativeWraith, makeOverexposedTitan,
  makeLightleakPhantom, makeDarkroomTyrant,
  randomNormalEnemy, randomEliteEnemy,
} from '../../src/enemies/data';
import type { EnemyState } from '../../src/enemies/types';

const factories: ReadonlyArray<readonly [string, () => EnemyState]> = [
  ['褪色残影', makeFadedEcho],
  ['底片游魂', makeNegativeWraith],
  ['过曝巨人', makeOverexposedTitan],
  ['漏光幽灵', makeLightleakPhantom],
  ['暗房暴君', makeDarkroomTyrant],
];

describe('敌人数据表', () => {
  for (const [name, make] of factories) {
    it(`${name} 工厂返回满血、有意图脚本的敌人`, () => {
      const e = make();
      expect(e.hp).toBeGreaterThan(0);
      expect(e.hp).toBe(e.maxHp);
      expect(e.block).toBe(0);
      expect(e.charge).toBe(0);
      expect(e.behavior.intents.length).toBeGreaterThan(0);
      expect(e.intent).toBeDefined();
    });
  }

  it('随机普通/精英敌人返回有效敌人', () => {
    expect(randomNormalEnemy().hp).toBeGreaterThan(0);
    expect(randomEliteEnemy().hp).toBeGreaterThan(0);
  });

  it('暗房暴君 HP 远高于普通(确保 Boss 量级)', () => {
    expect(makeDarkroomTyrant().hp).toBeGreaterThan(makeFadedEcho().hp * 3);
  });
});
