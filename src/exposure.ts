import { Card, CardType } from './cards/types';

/** 照片牌曝光耗尽(EV<=0)→ 过曝,本局剩余战斗禁用。非照片牌永不过曝。 */
export function isOverexposed(card: Card): boolean {
  return card.type === CardType.Photo && (card.exposure ?? 0) <= 0;
}

/** 照片牌且曝光未满 → 可在篝火显影(develop 的读语义对偶)。非照片牌/已满/缺字段 → false。 */
export function isDevelopable(card: Card): boolean {
  return card.type === CardType.Photo
    && typeof card.exposure === 'number'
    && typeof card.maxExposure === 'number'
    && card.exposure < card.maxExposure;
}

/** 打出照片牌:曝光 -1。非照片牌无变化。 */
export function expendExposure(card: Card): void {
  if (card.type === CardType.Photo && typeof card.exposure === 'number') {
    card.exposure -= 1;
  }
}

/** 篝火显影:恢复所有照片牌曝光至满值;非照片牌不受影响。 */
export function develop(cards: Card[]): void {
  for (const c of cards) {
    if (c.type === CardType.Photo && typeof c.maxExposure === 'number') {
      c.exposure = c.maxExposure;
    }
  }
}
