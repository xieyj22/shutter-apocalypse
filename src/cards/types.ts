export enum CardType {
  Attack = 'attack',
  Skill = 'skill',
  Power = 'power',
  Photo = 'photo',
}

export enum EffectType {
  Damage = 'damage',
  Block = 'block',
  Draw = 'draw',
  GainShutter = 'gain_shutter',
  Vulnerable = 'vulnerable',
  Weak = 'weak',
  Strength = 'strength',
  Burn = 'burn',
}

export enum TargetType {
  None = 'none',
  Enemy = 'enemy',
  Self = 'self',
  AllEnemies = 'all_enemies',
}

export enum Rarity {
  Starter = 'starter',
  Common = 'common',
  Rare = 'rare',
}

export interface CardEffect {
  type: EffectType;
  amount: number;
}

export interface Card {
  id: string;
  name: string;
  description: string;
  cost: number;
  type: CardType;
  effects: CardEffect[];
  targetType: TargetType;
  rarity: Rarity;
  retain?: boolean;
  // 照片牌专属(Plan 3 启用,Plan 1 牌池不用)
  exposure?: number;
  maxExposure?: number;
  source?: string;
}

/** 可被伤害的对象形状(敌人/未来玩家通用)。 */
export interface Damageable {
  hp: number;
  block: number;
}

export interface Statuses {
  vulnerable: number;
  weak: number;
  strength: number;
  burn: number;
}

/** 全 0 状态(新战斗 / 旧存档兜底用)。 */
export function emptyStatus(): Statuses {
  return { vulnerable: 0, weak: 0, strength: 0, burn: 0 };
}
