import { describe, it, expect } from 'vitest';
import { emptyStatus, type Statuses } from '../src/cards/types';
import { loadRun } from '../src/save';
import { computeOutgoing, endTurn, playCard, startCombat } from '../src/combat';
import { CombatPhase } from '../src/state';
import type { Card } from '../src/cards/types';
import { CardType, EffectType, Rarity, TargetType } from '../src/cards/types';
import { makeTarget } from '../src/enemies/types';

describe('emptyStatus', () => {
  it('四项全 0', () => {
    expect(emptyStatus()).toEqual({ vulnerable: 0, weak: 0, strength: 0, burn: 0 });
  });
});

describe('旧存档兼容', () => {
  it('无 status 字段的旧战斗存档 → 加载后 playerStatus/enemy.status 默认全 0', () => {
    const fake = { getItem: () => JSON.stringify({
      phase: 'combat', map: { rows: [[{ id:'combat_0_0', type:'combat', row:0, col:0 }]], boss:{ id:'boss_8_0', type:'boss', row:8, col:0 }, edges:{} },
      combat: { turn:1, playerHp:40, playerMaxHp:50, playerBlock:0, shutter:3, maxShutter:3, drawPile:[], hand:[], discardPile:[], enemies:[{ id:'faded_echo', name:'褪色残影', hp:20, maxHp:30, block:0, charge:0, behavior:{intents:[]}, intent:{type:'sleep',amount:0} }], phase:'player_turn', photoDamageBonus:0, turnEndBlockBonus:0 },
      deck:[], hp:40, maxHp:50, films:0, relics:[], album:[], nodeId:'combat_0_0',
    }), setItem: () => {} };
    const run = loadRun(fake as any);
    expect(run).toBeTruthy();
    expect(run!.combat!.playerStatus).toEqual({ vulnerable:0, weak:0, strength:0, burn:0 });
    expect(run!.combat!.enemies[0].status).toEqual({ vulnerable:0, weak:0, strength:0, burn:0 });
  });
});

describe('computeOutgoing 伤害公式', () => {
  const base = { vulnerable: 0, weak: 0, strength: 0, burn: 0 };
  it('无状态 → 原值', () => {
    expect(computeOutgoing(base, base, 10)).toBe(10);
  });
  it('攻击方力量 +3', () => {
    expect(computeOutgoing({ ...base, strength: 3 }, base, 10)).toBe(13);
  });
  it('攻击方虚弱 ×0.75(向下取整)', () => {
    expect(computeOutgoing({ ...base, weak: 1 }, base, 10)).toBe(7); // floor(7.5)=7
    expect(computeOutgoing({ ...base, weak: 1 }, base, 9)).toBe(6);  // floor(6.75)=6
  });
  it('防守方易伤 ×1.5(向下取整)', () => {
    expect(computeOutgoing(base, { ...base, vulnerable: 1 }, 10)).toBe(15);
    expect(computeOutgoing(base, { ...base, vulnerable: 1 }, 9)).toBe(13); // floor(13.5)
  });
  it('力量 + 虚弱 + 易伤 叠加(按序:力量→虚弱→易伤)', () => {
    // (10+2)=12 → floor(12*0.75)=9 → floor(9*1.5)=13
    expect(computeOutgoing({ ...base, strength: 2, weak: 1 }, { ...base, vulnerable: 1 }, 10)).toBe(13);
  });
  it('下限 0', () => {
    expect(computeOutgoing({ ...base, weak: 1 }, base, 1)).toBe(0); // floor(0.75)=0
  });
});

function setupTwoEnemies() {
  const e1 = makeTarget(); e1.id = 'e1'; e1.name = 'A';
  const e2 = makeTarget(); e2.id = 'e2'; e2.name = 'B';
  const st = startCombat([], [e1, e2], { maxShutter: 9, startDraw: 0 });
  return st;
}
const card = (overrides: Partial<Card>): Card => ({
  id: 'c', name: 'c', description: '', cost: 0, type: CardType.Skill,
  effects: [], targetType: TargetType.Enemy, rarity: Rarity.Common, ...overrides,
});

describe('playCard 新效果 + 目标规则', () => {
  it('Vulnerable 施加到选中敌人', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ effects: [{ type: EffectType.Vulnerable, amount: 2 }] }));
    playCard(st, 0, 1); // target index 1
    expect(st.enemies[0].status.vulnerable).toBe(0);
    expect(st.enemies[1].status.vulnerable).toBe(2);
  });
  it('AllEnemies:Vulnerable+Weak 施加全体', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ targetType: TargetType.AllEnemies, effects: [
      { type: EffectType.Vulnerable, amount: 2 }, { type: EffectType.Weak, amount: 1 },
    ] }));
    playCard(st, 0, 0);
    expect(st.enemies.every(e => e.status.vulnerable === 2 && e.status.weak === 1)).toBe(true);
  });
  it('Strength 作用于玩家(无视 targetType)', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ targetType: TargetType.AllEnemies, effects: [{ type: EffectType.Strength, amount: 1 }] }));
    playCard(st, 0, 0);
    expect(st.playerStatus.strength).toBe(1);
  });
  it('Burn 施加到选中敌人', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ effects: [{ type: EffectType.Burn, amount: 3 }] }));
    playCard(st, 0, 0);
    expect(st.enemies[0].status.burn).toBe(3);
  });
  it('多段伤害(3×Damage)每段吃力量+易伤', () => {
    const st = setupTwoEnemies();
    st.playerStatus.strength = 2;
    st.enemies[0].status.vulnerable = 1; // ×1.5
    st.hand.push(card({ type: CardType.Attack, effects: [
      { type: EffectType.Damage, amount: 3 }, { type: EffectType.Damage, amount: 3 }, { type: EffectType.Damage, amount: 3 },
    ] }));
    const hpBefore = st.enemies[0].hp;
    playCard(st, 0, 0);
    // 每段 = floor((3+2)*1.5)=7 → 共 21
    expect(hpBefore - st.enemies[0].hp).toBe(21);
  });
  it('AllEnemies 多目标校验仍需活敌(不强制 target 校验失败)', () => {
    const st = setupTwoEnemies();
    st.hand.push(card({ type: CardType.Skill, targetType: TargetType.AllEnemies, effects: [{ type: EffectType.Vulnerable, amount: 1 }] }));
    expect(playCard(st, 0, 0).ok).toBe(true);
  });
});

describe('endTurn 状态结算', () => {
  it('灼烧:敌人回合末扣 burn HP 并 -1', () => {
    const st = setupTwoEnemies();
    st.enemies[0].status.burn = 3;
    // 给敌人一个防御意图,避免攻击干扰血量
    st.enemies.forEach(e => { e.behavior = { intents: [{ type: 'defend' as any, amount: 0 }] }; e.intent = { type: 'defend' as any, amount: 0 }; });
    const hpBefore = st.enemies[0].hp;
    endTurn(st);
    expect(st.enemies[0].hp).toBe(hpBefore - 3);
    expect(st.enemies[0].status.burn).toBe(2);
  });
  it('灼烧烧死最后敌人 → Victory', () => {
    const st = startCombat([], [makeTarget()], { startDraw: 0 });
    st.enemies[0].status.burn = st.enemies[0].hp; // 一回合烧死
    st.enemies[0].behavior = { intents: [{ type: 'defend' as any, amount: 0 }] };
    st.enemies[0].intent = { type: 'defend' as any, amount: 0 };
    endTurn(st);
    expect(st.phase).toBe('victory');
  });
  it('易伤/虚弱 在敌人回合末 -1(strength 不变)', () => {
    const st = setupTwoEnemies();
    st.enemies[0].status.vulnerable = 2;
    st.enemies[0].status.weak = 1;
    st.enemies[0].status.strength = 3;
    st.enemies.forEach(e => { e.behavior = { intents: [{ type: 'defend' as any, amount: 0 }] }; e.intent = { type: 'defend' as any, amount: 0 }; });
    endTurn(st);
    expect(st.enemies[0].status.vulnerable).toBe(1);
    expect(st.enemies[0].status.weak).toBe(0);
    expect(st.enemies[0].status.strength).toBe(3); // 不衰减
  });
  it('敌人攻击伤害吃敌人虚弱 / 玩家易伤', () => {
    const st = startCombat([], [{ ...makeTarget(), behavior: { intents: [{ type: 'attack' as any, amount: 10 }] }, intent: { type: 'attack' as any, amount: 10 } }], { startDraw: 0 });
    st.enemies[0].status.weak = 1;     // ×0.75
    st.playerStatus.vulnerable = 1;    // ×1.5
    const hpBefore = st.playerHp;
    endTurn(st);
    // floor(floor(10*0.75)*1.5)=floor(7*1.5)=10
    expect(hpBefore - st.playerHp).toBe(10);
  });
});
