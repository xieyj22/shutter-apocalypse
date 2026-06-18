/** 结算伤害:先扣护盾,再扣血。返回实际扣血量。就地修改 target。 */
export function applyDamage(target: { hp: number; block: number }, amount: number): number {
  const absorbed = Math.min(target.block, amount);
  target.block -= absorbed;
  const remaining = amount - absorbed;
  target.hp -= remaining;
  return remaining;
}
