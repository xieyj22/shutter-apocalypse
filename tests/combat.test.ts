import { describe, it, expect } from 'vitest';
import { startCombat, playCard, endTurn } from '../src/combat';
import { starterDeck } from '../src/cards/pool';
import { makeTarget } from '../src/enemies/types';
import { CardType, EffectType } from '../src/cards/types';
import { CombatPhase } from '../src/state';

describe('startCombat', () => {
  it('开局抽 5 张、快门 3、玩家回合', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    expect(s.hand.length).toBe(5);
    expect(s.shutter).toBe(3);
    expect(s.phase).toBe(CombatPhase.PlayerTurn);
  });
});

describe('playCard', () => {
  it('打攻击牌:扣快门、对敌伤害、牌进弃牌堆', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    const cost = s.hand[idx].cost;
    const hpBefore = s.enemies[0].hp;
    const handBefore = s.hand.length;
    const discardBefore = s.discardPile.length;
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(true);
    expect(s.shutter).toBe(3 - cost);
    expect(s.enemies[0].hp).toBeLessThan(hpBefore);
    expect(s.hand.length).toBe(handBefore - 1);
    expect(s.discardPile.length).toBe(discardBefore + 1);
  });

  it('快门不足时打不出', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    s.shutter = 0;
    const r = playCard(s, 0, 0);
    expect(r.ok).toBe(false);
  });

  it('打防御牌加玩家护盾', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.effects.some(e => e.type === EffectType.Block));
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(true);
    expect(s.playerBlock).toBeGreaterThanOrEqual(5);
  });

  it('打抽牌牌后手牌增多(考虑该牌本身弃掉)', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.effects.some(e => e.type === EffectType.Draw));
    const handBefore = s.hand.length;
    playCard(s, idx, 0);
    // 抽 2,弃 1(此牌)→ 净 +1
    expect(s.hand.length).toBe(handBefore + 1);
  });
});

describe('endTurn', () => {
  it('弃手牌、清护盾、新回合抽 5、快门重置、回合 +1', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    s.playerBlock = 7;
    endTurn(s);
    expect(s.hand.length).toBe(5);
    expect(s.playerBlock).toBe(0);
    expect(s.shutter).toBe(3);
    expect(s.turn).toBe(2);
  });
});

describe('胜负判定', () => {
  it('敌人血量归零 → 胜利', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    s.enemies[0].hp = 5;
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    playCard(s, idx, 0); // strike 6 伤害
    expect(s.phase).toBe(CombatPhase.Victory);
  });
});
