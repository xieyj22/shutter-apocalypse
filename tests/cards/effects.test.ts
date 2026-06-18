import { describe, it, expect } from 'vitest';
import { applyDamage } from '../../src/cards/effects';

describe('applyDamage', () => {
  it('无护盾时全额扣血', () => {
    const t = { hp: 10, block: 0 };
    const dealt = applyDamage(t, 6);
    expect(t.hp).toBe(4);
    expect(dealt).toBe(6);
  });

  it('护盾吸收部分伤害', () => {
    const t = { hp: 10, block: 5 };
    applyDamage(t, 6);
    expect(t.hp).toBe(9);
    expect(t.block).toBe(0);
  });

  it('护盾完全吸收', () => {
    const t = { hp: 10, block: 8 };
    applyDamage(t, 5);
    expect(t.hp).toBe(10);
    expect(t.block).toBe(3);
  });
});
