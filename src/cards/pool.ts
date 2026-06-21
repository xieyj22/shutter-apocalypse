import { Card, CardEffect, CardType, EffectType, Rarity, TargetType } from './types';
import { NodeType } from '../map';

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

// ── P1 新卡:中立 4 + 曝光 6 + 桥接 3 ──
function card(def: { id: string; name: string; description: string; cost: number; type: CardType; effects: CardEffect[]; targetType: TargetType; rarity: Rarity }): Card {
  return { ...def };
}

const LENS_WIPE = { id: 'lens_wipe', name: '透镜擦拭', description: '造成 4 点伤害,施加 2 层易伤。', cost: 1, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 4 }, { type: EffectType.Vulnerable, amount: 2 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const LONG_EXPOSURE = { id: 'long_exposure', name: '长曝光', description: '造成 12 点伤害。', cost: 2, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 12 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const FLASH_BULB = { id: 'flash_bulb', name: '闪光灯', description: '获得 1 点能量,抽 1 张牌。', cost: 0, type: CardType.Skill, effects: [{ type: EffectType.GainShutter, amount: 1 }, { type: EffectType.Draw, amount: 1 }], targetType: TargetType.Self, rarity: Rarity.Common };
const LIGHT_METER = { id: 'light_meter', name: '测光', description: '抽 2 张牌。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Draw, amount: 2 }], targetType: TargetType.Self, rarity: Rarity.Common };
const OVEREXPOSE_STRIKE = { id: 'overexpose_strike', name: '过曝冲击', description: '造成 5 点伤害,施加 2 层易伤。', cost: 1, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 5 }, { type: EffectType.Vulnerable, amount: 2 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const BRIGHT_BURN = { id: 'bright_burn', name: '强光灼烧', description: '施加 3 层灼烧。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Burn, amount: 3 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const TRIPLE_BURST = { id: 'triple_burst', name: '连拍三连', description: '造成 3 点伤害 3 次。', cost: 1, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 3 }, { type: EffectType.Damage, amount: 3 }, { type: EffectType.Damage, amount: 3 }], targetType: TargetType.Enemy, rarity: Rarity.Common };
const SPOTLIGHT_AMP = { id: 'spotlight_amp', name: '聚光增幅', description: '获得 1 层力量。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Strength, amount: 1 }], targetType: TargetType.Self, rarity: Rarity.Common };
const OVEREXPOSE_BLAST = { id: 'overexpose_blast', name: '过曝爆发', description: '造成 18 点伤害。', cost: 2, type: CardType.Attack, effects: [{ type: EffectType.Damage, amount: 18 }], targetType: TargetType.Enemy, rarity: Rarity.Rare };
const BLINDING_GLARE = { id: 'blinding_glare', name: '强光致盲', description: '对所有敌人施加 2 层易伤与 1 层虚弱。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Vulnerable, amount: 2 }, { type: EffectType.Weak, amount: 1 }], targetType: TargetType.AllEnemies, rarity: Rarity.Rare };
const STEADY_BREATH = { id: 'steady_breath', name: '持稳呼吸', description: '获得 5 点护盾,抽 1 张牌。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Block, amount: 5 }, { type: EffectType.Draw, amount: 1 }], targetType: TargetType.Self, rarity: Rarity.Common };
const FIX_AND_RINSE = { id: 'fix_and_rinse', name: '冲印定影', description: '获得 3 点护盾。', cost: 0, type: CardType.Skill, effects: [{ type: EffectType.Block, amount: 3 }], targetType: TargetType.Self, rarity: Rarity.Common };
const VIGNETTE = { id: 'vignette', name: '暗角', description: '对所有敌人施加 1 层虚弱,获得 4 点护盾。', cost: 1, type: CardType.Skill, effects: [{ type: EffectType.Weak, amount: 1 }, { type: EffectType.Block, amount: 4 }], targetType: TargetType.AllEnemies, rarity: Rarity.Common };

const NEW_CARDS = [LENS_WIPE, LONG_EXPOSURE, FLASH_BULB, LIGHT_METER, OVEREXPOSE_STRIKE, BRIGHT_BURN, TRIPLE_BURST, SPOTLIGHT_AMP, OVEREXPOSE_BLAST, BLINDING_GLARE, STEADY_BREATH, FIX_AND_RINSE, VIGNETTE];

/** 奖励池(战后三选一从中抽;排除起手牌与照片牌)。 */
export const REWARD_POOL: Card[] = NEW_CARDS.map(card);

/**
 * 战后三选一:按节点稀有度加权抽最多 3 张不重复(克隆)。
 * 普通 0.70/稀有 0.30;精英 0.50/0.50。某档耗尽回退另一档;池不足返回实际数量。
 */
export function rollCardReward(nodeType: NodeType, rng: () => number = Math.random): Card[] {
  const pRare = nodeType === NodeType.Elite ? 0.5 : 0.3;
  const byRarity = (r: Rarity) => REWARD_POOL.filter(c => c.rarity === r);
  const used = new Set<string>();
  const result: Card[] = [];
  for (let i = 0; i < 3; i++) {
    const wantRare = rng() < pRare;
    let cand = byRarity(wantRare ? Rarity.Rare : Rarity.Common).filter(c => !used.has(c.id));
    if (cand.length === 0) cand = byRarity(wantRare ? Rarity.Common : Rarity.Rare).filter(c => !used.has(c.id));
    if (cand.length === 0) break;
    const pick = cand[Math.floor(rng() * cand.length)];
    used.add(pick.id);
    result.push({ ...pick });
  }
  return result;
}
