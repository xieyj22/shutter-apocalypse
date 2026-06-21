import { describe, it, expect } from 'vitest';
import { emptyStatus, type Statuses } from '../src/cards/types';
import { loadRun } from '../src/save';
import { computeOutgoing } from '../src/combat';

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
