import { describe, it, expect } from 'vitest';
import { startCombat, playCard, endTurn } from '../src/combat';
import { starterDeck } from '../src/cards/pool';
import { makeTarget } from '../src/enemies/types';
import { Card, CardType, EffectType, Rarity, TargetType } from '../src/cards/types';
import { CombatPhase } from '../src/state';

// 本地卡牌工厂:用于构造「必含目标卡牌类型」的确定性牌组,
// 避免 starterDeck() 洗牌后目标类型卡牌不进开场手牌导致的 flaky。

function strikeCard(): Card {
  return {
    id: 'strike', name: '曝光', description: '造成 6 点伤害。',
    cost: 1, type: CardType.Attack,
    effects: [{ type: EffectType.Damage, amount: 6 }],
    targetType: TargetType.Enemy, rarity: Rarity.Starter,
  };
}

function defendCard(): Card {
  return {
    id: 'defend', name: '聚焦', description: '获得 5 点护盾。',
    cost: 1, type: CardType.Skill,
    effects: [{ type: EffectType.Block, amount: 5 }],
    targetType: TargetType.Self, rarity: Rarity.Starter,
  };
}

function snapCard(): Card {
  return {
    id: 'snap', name: '快门', description: '抽 2 张牌。',
    cost: 1, type: CardType.Skill,
    effects: [{ type: EffectType.Draw, amount: 2 }],
    targetType: TargetType.Self, rarity: Rarity.Starter,
  };
}

// 牌组全部为同类型卡牌 → 洗牌后开场 5 张必含该类型。重复 N 次构造 10 张。
function uniformDeck(make: () => Card): Card[] {
  return Array.from({ length: 10 }, make);
}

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
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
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
    const s = startCombat(uniformDeck(defendCard), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.effects.some(e => e.type === EffectType.Block));
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(true);
    expect(s.playerBlock).toBeGreaterThanOrEqual(5);
  });

  it('打抽牌牌后手牌增多(考虑该牌本身弃掉)', () => {
    const s = startCombat(uniformDeck(snapCard), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.effects.some(e => e.type === EffectType.Draw));
    const handBefore = s.hand.length;
    playCard(s, idx, 0);
    // 抽 2,弃 1(此牌)→ 净 +1
    expect(s.hand.length).toBe(handBefore + 1);
  });

  it('攻击牌目标越界时不扣快门、牌不进弃牌堆', () => {
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    const shutterBefore = s.shutter;
    const handBefore = s.hand.length;
    const r = playCard(s, idx, 99);
    expect(r.ok).toBe(false);
    expect(s.shutter).toBe(shutterBefore);
    expect(s.hand.length).toBe(handBefore);
  });

  it('攻击牌目标敌人已死时不扣快门', () => {
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
    s.enemies[0].hp = 0;
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(false);
    expect(s.shutter).toBe(3);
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
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
    s.enemies[0].hp = 5;
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    playCard(s, idx, 0); // strike 6 伤害
    expect(s.phase).toBe(CombatPhase.Victory);
  });
});
