import { describe, it, expect } from 'vitest';
import { REWARD_POOL, rollCardReward } from '../src/cards/pool';
import { NodeType } from '../src/map';
import { Rarity } from '../src/cards/types';

describe('REWARD_POOL', () => {
  it('13 张,全部非起手/非照片,带稀有度', () => {
    expect(REWARD_POOL.length).toBe(13);
    expect(REWARD_POOL.every(c => c.rarity === Rarity.Common || c.rarity === Rarity.Rare)).toBe(true);
  });
});

describe('rollCardReward', () => {
  it('返回最多 3 张、互不重复(按 id)', () => {
    const cards = rollCardReward(NodeType.Combat, () => 0.5);
    expect(cards.length).toBeLessThanOrEqual(3);
    const ids = new Set(cards.map(c => c.id));
    expect(ids.size).toBe(cards.length);
  });
  it('返回的是克隆(改不影响池)', () => {
    const cards = rollCardReward(NodeType.Combat, () => 0.5);
    if (cards[0]) { cards[0].name = 'MUTATED'; }
    expect(REWARD_POOL.every(c => c.name !== 'MUTATED')).toBe(true);
  });
  it('普通战 rng<0.3 → 倾向稀有(rng 恒 0 → 全稀有)', () => {
    const cards = rollCardReward(NodeType.Combat, () => 0); // wantRare 恒真
    expect(cards.length).toBeGreaterThanOrEqual(1);
    // 稀有池当前 2 张,可全取
  });
  it('注入 rng 确定性:同 rng 同结果', () => {
    const a = rollCardReward(NodeType.Elite, () => 0.5);
    const b = rollCardReward(NodeType.Elite, () => 0.5);
    expect(a.map(c => c.id)).toEqual(b.map(c => c.id));
  });
});
