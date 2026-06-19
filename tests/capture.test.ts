import { describe, it, expect } from 'vitest';
import { captureCard } from '../src/capture';
import {
  makeFadedEcho, makeNegativeWraith, makeOverexposedTitan,
  makeLightleakPhantom, makeDarkroomTyrant,
} from '../src/enemies/data';
import { CardType, EffectType } from '../src/cards/types';

describe('captureCard 拍摄捕获', () => {
  it('褪色残影 → 满曝光的照片牌', () => {
    const c = captureCard(makeFadedEcho());
    expect(c).not.toBeNull();
    expect(c!.type).toBe(CardType.Photo);
    expect(c!.exposure).toBe(c!.maxExposure);
    expect(c!.source).toBe('faded_echo');
  });

  it('5 种敌人都可捕获成照片牌', () => {
    for (const make of [makeFadedEcho, makeNegativeWraith, makeOverexposedTitan, makeLightleakPhantom, makeDarkroomTyrant]) {
      const c = captureCard(make());
      expect(c).not.toBeNull();
      expect(c!.type).toBe(CardType.Photo);
      expect(c!.maxExposure!).toBeGreaterThan(0);
    }
  });

  it('Boss 照片牌威力更大但曝光更低(威力/耐用权衡)', () => {
    const normal = captureCard(makeFadedEcho())!;
    const boss = captureCard(makeDarkroomTyrant())!;
    const normalDmg = normal.effects.find(e => e.type === EffectType.Damage)?.amount ?? 0;
    const bossDmg = boss.effects.find(e => e.type === EffectType.Damage)?.amount ?? 0;
    expect(bossDmg).toBeGreaterThan(normalDmg);
    expect(boss.maxExposure!).toBeLessThan(normal.maxExposure!);
  });
});
