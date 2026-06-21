import { describe, it, expect } from 'vitest';
import { emptyStatus, type Statuses } from '../src/cards/types';
import { loadRun } from '../src/save';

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
