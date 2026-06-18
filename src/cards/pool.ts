import { Card, CardType, EffectType, Rarity, TargetType } from './types';

/** 起始牌组:5 打击 + 4 防御 + 1 快门(抽牌)。共 10 张。 */
export function starterDeck(): Card[] {
  return [
    strike(), strike(), strike(), strike(), strike(),
    defend(), defend(), defend(), defend(),
    snap(),
  ];
}

function strike(): Card {
  return {
    id: 'strike', name: '曝光', description: '造成 6 点伤害。',
    cost: 1, type: CardType.Attack,
    effects: [{ type: EffectType.Damage, amount: 6 }],
    targetType: TargetType.Enemy, rarity: Rarity.Starter,
  };
}

function defend(): Card {
  return {
    id: 'defend', name: '聚焦', description: '获得 5 点护盾。',
    cost: 1, type: CardType.Skill,
    effects: [{ type: EffectType.Block, amount: 5 }],
    targetType: TargetType.Self, rarity: Rarity.Starter,
  };
}

function snap(): Card {
  return {
    id: 'snap', name: '快门', description: '抽 2 张牌。',
    cost: 1, type: CardType.Skill,
    effects: [{ type: EffectType.Draw, amount: 2 }],
    targetType: TargetType.Self, rarity: Rarity.Starter,
  };
}
