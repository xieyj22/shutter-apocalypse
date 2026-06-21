import { describe, it, expect } from 'vitest';
import { drawCards, shuffle, CombatPhase } from '../src/state';
import type { CombatState } from '../src/state';
import { starterDeck } from '../src/cards/pool';
import { emptyStatus } from '../src/cards/types';

function makeState(): CombatState {
  return {
    turn: 1,
    playerHp: 50,
    playerMaxHp: 50,
    playerBlock: 0,
    shutter: 3,
    maxShutter: 3,
    drawPile: starterDeck(),
    hand: [],
    discardPile: [],
    enemies: [],
    phase: CombatPhase.PlayerTurn,
    photoDamageBonus: 0,
    turnEndBlockBonus: 0,
    playerStatus: emptyStatus(),
  };
}

describe('drawCards', () => {
  it('从抽牌堆抽到手牌', () => {
    const s = makeState();
    drawCards(s, 3);
    expect(s.hand.length).toBe(3);
    expect(s.drawPile.length).toBe(starterDeck().length - 3);
  });

  it('抽牌堆空时从弃牌堆洗回继续抽', () => {
    const s = makeState();
    s.drawPile = [];
    s.discardPile = starterDeck();
    drawCards(s, 2);
    expect(s.hand.length).toBe(2);
    expect(s.discardPile.length).toBe(0);
  });

  it('牌组完全空时不会出错', () => {
    const s = makeState();
    s.drawPile = [];
    s.discardPile = [];
    drawCards(s, 2);
    expect(s.hand.length).toBe(0);
  });
});

describe('shuffle', () => {
  it('洗牌后元素集合不变', () => {
    const arr = [1, 2, 3, 4, 5];
    shuffle(arr);
    expect([...arr].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
