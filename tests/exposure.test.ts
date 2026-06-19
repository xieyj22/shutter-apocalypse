import { describe, it, expect } from 'vitest';
import { isOverexposed, expendExposure, develop, isDevelopable } from '../src/exposure';
import { captureCard } from '../src/capture';
import { makeFadedEcho } from '../src/enemies/data';
import { starterDeck } from '../src/cards/pool';
import type { Card } from '../src/cards/types';

function photo(): Card {
  return captureCard(makeFadedEcho())!;
}

describe('曝光/显影系统', () => {
  it('满曝光 → 不过曝', () => {
    expect(isOverexposed(photo())).toBe(false);
  });

  it('曝光归零 → 过曝', () => {
    const c = photo();
    c.exposure = 0;
    expect(isOverexposed(c)).toBe(true);
  });

  it('负曝光也视为过曝', () => {
    const c = photo();
    c.exposure = -1;
    expect(isOverexposed(c)).toBe(true);
  });

  it('expendExposure 打出 -1', () => {
    const c = photo();
    const before = c.exposure!;
    expendExposure(c);
    expect(c.exposure).toBe(before - 1);
  });

  it('expendExposure 对非照片牌无影响', () => {
    const skill = starterDeck().find(c => c.id === 'defend')!;
    expendExposure(skill);
    expect(skill.exposure).toBeUndefined();
  });

  it('develop 显影恢复所有照片牌满曝光', () => {
    const a = photo(); a.exposure = 1;
    const b = photo(); b.exposure = 0;
    develop([a, b]);
    expect(a.exposure).toBe(a.maxExposure);
    expect(b.exposure).toBe(b.maxExposure);
  });

  it('develop 不影响非照片牌', () => {
    const skill = starterDeck().find(c => c.id === 'defend')!;
    develop([skill]);
    expect(skill.exposure).toBeUndefined();
  });
});

describe('isDevelopable 可显影判定', () => {
  it('照片牌且曝光未满 → true', () => {
    const c = photo(); c.exposure = 1;
    expect(isDevelopable(c)).toBe(true);
  });

  it('照片牌满曝光 → false', () => {
    expect(isDevelopable(photo())).toBe(false);
  });

  it('过曝照片牌(0 < max)→ true(可被 develop 恢复)', () => {
    const c = photo(); c.exposure = 0;
    expect(isDevelopable(c)).toBe(true);
  });

  it('非照片牌 → false', () => {
    const skill = starterDeck().find(c => c.id === 'defend')!;
    expect(isDevelopable(skill)).toBe(false);
  });

  it('照片牌 exposure 缺失 → false', () => {
    const c = photo(); c.exposure = undefined;
    expect(isDevelopable(c)).toBe(false);
  });
});
