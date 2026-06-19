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

/** Task B 会填 6 个遗物;本任务留空数组(后续 Task B 填,别提前造)。 */
export const ALL_RELICS: Relic[] = [];

/** 按 id 查遗物。 */
export function relicById(id: string): Relic | undefined {
  return ALL_RELICS.find(r => r.id === id);
}
