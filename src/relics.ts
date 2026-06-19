/** 遗物效果:Task B 将消费这些 kind 来修改战斗/结算行为。 */
export type RelicEffect =
  | { kind: 'maxShutter'; amount: number }
  | { kind: 'startDraw'; amount: number }
  | { kind: 'turnEndBlock'; amount: number }
  | { kind: 'photoDamage'; amount: number }
  | { kind: 'victoryFilms'; amount: number }
  | { kind: 'victoryHeal'; amount: number };

export interface Relic {
  id: string;
  name: string;
  description: string;
  effect: RelicEffect;
}

/** 6 个遗物(声明式数据)。 */
export const ALL_RELICS: Relic[] = [
  { id: 'overexposed_lens', name: '过曝镜头', description: '最大快门 +1', effect: { kind: 'maxShutter', amount: 1 } },
  { id: 'spare_roll', name: '备用胶卷', description: '战斗开始多抽 1 张', effect: { kind: 'startDraw', amount: 1 } },
  { id: 'vintage_tripod', name: '老式三脚架', description: '每回合结束 +2 护盾', effect: { kind: 'turnEndBlock', amount: 2 } },
  { id: 'darkroom_loupe', name: '暗房放大镜', description: '照片牌伤害 +2', effect: { kind: 'photoDamage', amount: 2 } },
  { id: 'lucky_cable', name: '幸运快门绳', description: '战斗胜利多获 5 底片', effect: { kind: 'victoryFilms', amount: 5 } },
  { id: 'first_aid_developer', name: '急救显影液', description: '战斗胜利后恢复 6 HP', effect: { kind: 'victoryHeal', amount: 6 } },
];

/** 按 id 查遗物。 */
export function relicById(id: string): Relic | undefined {
  return ALL_RELICS.find(r => r.id === id);
}

/** 战斗内加成(同 kind 累加)。无 relic → 全 0。 */
export interface CombatBonus {
  maxShutter: number;
  startDraw: number;
  turnEndBlock: number;
  photoDamage: number;
}

/** 汇总 relics 的战斗内加成(同 kind 累加)。无 relic → 全 0。 */
export function combatBonus(relics: Relic[]): CombatBonus {
  const bonus: CombatBonus = { maxShutter: 0, startDraw: 0, turnEndBlock: 0, photoDamage: 0 };
  for (const r of relics) {
    switch (r.effect.kind) {
      case 'maxShutter': bonus.maxShutter += r.effect.amount; break;
      case 'startDraw': bonus.startDraw += r.effect.amount; break;
      case 'turnEndBlock': bonus.turnEndBlock += r.effect.amount; break;
      case 'photoDamage': bonus.photoDamage += r.effect.amount; break;
      // 战后 kind:走 victoryFilms()/victoryHeal() 单独聚合,此处显式 no-op。
      case 'victoryFilms':
      case 'victoryHeal':
        break;
      default: {
        // 穷尽检查:新增 RelicEffect kind → 编译期报错,强制作者决策。
        const _exhaustive: never = r.effect;
        void _exhaustive;
      }
    }
  }
  return bonus;
}

/** 胜利时额外底片(累加 victoryFilms kind)。 */
export function victoryFilms(relics: Relic[]): number {
  let sum = 0;
  for (const r of relics) if (r.effect.kind === 'victoryFilms') sum += r.effect.amount;
  return sum;
}

/** 胜利时治疗量(累加 victoryHeal kind)。 */
export function victoryHeal(relics: Relic[]): number {
  let sum = 0;
  for (const r of relics) if (r.effect.kind === 'victoryHeal') sum += r.effect.amount;
  return sum;
}
