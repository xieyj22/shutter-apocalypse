import { Card, CardEffect, CardType, EffectType, Rarity, TargetType } from './cards/types';
import { EnemyState } from './enemies/types';

interface PhotoDef {
  id: string;
  name: string;
  description: string;
  cost: number;
  maxExposure: number;
  effects: CardEffect[];
}

const D = (amount: number): CardEffect => ({ type: EffectType.Damage, amount });
const W = (amount: number): CardEffect => ({ type: EffectType.Draw, amount });

// 敌人 id → 拍摄得到的照片牌定义。
// 威力/曝光权衡:普通耐用(EV 高),精英/Boss 强力但易褪色(EV 低)。
const PHOTO_DEFS: Record<string, PhotoDef> = {
  faded_echo: { id: 'photo_echo', name: '残影定格', description: '造成 8 点伤害。', cost: 1, maxExposure: 5, effects: [D(8)] },
  negative_wraith: { id: 'photo_wraith', name: '底片缠绕', description: '造成 6 伤害,抽 1 张牌。', cost: 1, maxExposure: 4, effects: [D(6), W(1)] },
  overexposed_titan: { id: 'photo_titan', name: '过曝重压', description: '造成 14 点伤害。', cost: 2, maxExposure: 3, effects: [D(14)] },
  lightleak_phantom: { id: 'photo_phantom', name: '漏光侵蚀', description: '造成 10 点伤害。', cost: 2, maxExposure: 3, effects: [D(10)] },
  darkroom_tyrant: { id: 'photo_tyrant', name: '暗房终焉', description: '造成 22 点伤害。', cost: 3, maxExposure: 2, effects: [D(22)] },
};

/** 拍摄敌人 → 生成对应的照片牌(满曝光)。未知敌人返回 null。 */
export function captureCard(enemy: EnemyState): Card | null {
  const def = PHOTO_DEFS[enemy.id];
  if (!def) return null;
  return {
    id: def.id, name: def.name, description: def.description,
    cost: def.cost, type: CardType.Photo,
    effects: def.effects, targetType: TargetType.Enemy, rarity: Rarity.Rare,
    exposure: def.maxExposure, maxExposure: def.maxExposure,
    source: enemy.id,
  };
}

/** 所有可拍摄敌人 id(用于战后拍摄界面列表)。 */
export const CAPTUREABLE_IDS = Object.keys(PHOTO_DEFS);
