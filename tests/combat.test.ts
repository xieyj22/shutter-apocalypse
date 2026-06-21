import { describe, it, expect } from 'vitest';
import { startCombat, playCard, endTurn } from '../src/combat';
import { starterDeck } from '../src/cards/pool';
import { makeTarget } from '../src/enemies/types';
import type { EnemyState } from '../src/enemies/types';
import { makeFadedEcho } from '../src/enemies/data';
import { IntentType } from '../src/enemies/intent';
import { captureCard } from '../src/capture';
import { Card, CardType, EffectType, Rarity, TargetType, emptyStatus } from '../src/cards/types';
import { CombatPhase } from '../src/state';

// 本地卡牌工厂:用于构造「必含目标卡牌类型」的确定性牌组,
// 避免 starterDeck() 洗牌后目标类型卡牌不进开场手牌导致的 flaky。

function strikeCard(): Card {
  return {
    id: 'strike', name: '曝光', description: '造成 6 点伤害。',
    cost: 1, type: CardType.Attack,
    effects: [{ type: EffectType.Damage, amount: 6 }],
    targetType: TargetType.Enemy, rarity: Rarity.Starter,
  };
}

function defendCard(): Card {
  return {
    id: 'defend', name: '聚焦', description: '获得 5 点护盾。',
    cost: 1, type: CardType.Skill,
    effects: [{ type: EffectType.Block, amount: 5 }],
    targetType: TargetType.Self, rarity: Rarity.Starter,
  };
}

function snapCard(): Card {
  return {
    id: 'snap', name: '快门', description: '抽 2 张牌。',
    cost: 1, type: CardType.Skill,
    effects: [{ type: EffectType.Draw, amount: 2 }],
    targetType: TargetType.Self, rarity: Rarity.Starter,
  };
}

// 牌组全部为同类型卡牌 → 洗牌后开场 5 张必含该类型。重复 N 次构造 10 张。
function uniformDeck(make: () => Card): Card[] {
  return Array.from({ length: 10 }, make);
}

describe('startCombat', () => {
  it('开局抽 5 张、快门 3、玩家回合', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    expect(s.hand.length).toBe(5);
    expect(s.shutter).toBe(3);
    expect(s.phase).toBe(CombatPhase.PlayerTurn);
  });
});

describe('playCard', () => {
  it('打攻击牌:扣快门、对敌伤害、牌进弃牌堆', () => {
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    const cost = s.hand[idx].cost;
    const hpBefore = s.enemies[0].hp;
    const handBefore = s.hand.length;
    const discardBefore = s.discardPile.length;
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(true);
    expect(s.shutter).toBe(3 - cost);
    expect(s.enemies[0].hp).toBeLessThan(hpBefore);
    expect(s.hand.length).toBe(handBefore - 1);
    expect(s.discardPile.length).toBe(discardBefore + 1);
  });

  it('快门不足时打不出', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    s.shutter = 0;
    const r = playCard(s, 0, 0);
    expect(r.ok).toBe(false);
  });

  it('打防御牌加玩家护盾', () => {
    const s = startCombat(uniformDeck(defendCard), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.effects.some(e => e.type === EffectType.Block));
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(true);
    expect(s.playerBlock).toBeGreaterThanOrEqual(5);
  });

  it('打抽牌牌后手牌增多(考虑该牌本身弃掉)', () => {
    const s = startCombat(uniformDeck(snapCard), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.effects.some(e => e.type === EffectType.Draw));
    const handBefore = s.hand.length;
    playCard(s, idx, 0);
    // 抽 2,弃 1(此牌)→ 净 +1
    expect(s.hand.length).toBe(handBefore + 1);
  });

  it('攻击牌目标越界时不扣快门、牌不进弃牌堆', () => {
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    const shutterBefore = s.shutter;
    const handBefore = s.hand.length;
    const r = playCard(s, idx, 99);
    expect(r.ok).toBe(false);
    expect(s.shutter).toBe(shutterBefore);
    expect(s.hand.length).toBe(handBefore);
  });

  it('攻击牌目标敌人已死时不扣快门', () => {
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
    s.enemies[0].hp = 0;
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    const r = playCard(s, idx, 0);
    expect(r.ok).toBe(false);
    expect(s.shutter).toBe(3);
  });
});

describe('endTurn', () => {
  it('弃手牌、清护盾、新回合抽 5、快门重置、回合 +1', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    s.playerBlock = 7;
    endTurn(s);
    expect(s.hand.length).toBe(5);
    expect(s.playerBlock).toBe(0);
    expect(s.shutter).toBe(3);
    expect(s.turn).toBe(2);
  });
});

describe('胜负判定', () => {
  it('敌人血量归零 → 胜利', () => {
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
    s.enemies[0].hp = 5;
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    playCard(s, idx, 0); // strike 6 伤害
    expect(s.phase).toBe(CombatPhase.Victory);
  });
});

function attackEnemy(dmg: number): EnemyState {
  return {
    id: 'attacker', name: '攻击者',
    hp: 30, maxHp: 30, block: 0, charge: 0,
    behavior: { intents: [{ type: IntentType.Attack, amount: dmg }] },
    intent: { type: IntentType.Attack, amount: dmg },
    status: emptyStatus(),
  };
}

describe('敌人回合', () => {
  it('敌人按攻击意图对玩家造成伤害', () => {
    const s = startCombat(starterDeck(), [attackEnemy(8)]);
    const hpBefore = s.playerHp;
    endTurn(s);
    expect(s.playerHp).toBe(hpBefore - 8);
  });

  it('玩家护盾先吸收敌人伤害(护盾在新回合开始才清)', () => {
    const s = startCombat(starterDeck(), [attackEnemy(8)]);
    s.playerBlock = 5;
    endTurn(s);
    // 8 伤:5 被盾吸收,3 扣血
    expect(s.playerHp).toBe(50 - 3);
  });

  it('玩家血量归零 → 失败', () => {
    const s = startCombat(starterDeck(), [attackEnemy(99)]);
    endTurn(s);
    expect(s.playerHp).toBeLessThanOrEqual(0);
    expect(s.phase).toBe(CombatPhase.Defeat);
  });

  it('Defend 意图给敌人加护盾', () => {
    const enemy: EnemyState = {
      id: 'e', name: '盾兵', hp: 30, maxHp: 30, block: 0, charge: 0,
      behavior: { intents: [{ type: IntentType.Defend, amount: 6 }] },
      intent: { type: IntentType.Defend, amount: 6 },
      status: emptyStatus(),
    };
    const s = startCombat(starterDeck(), [enemy]);
    endTurn(s);
    expect(s.enemies[0].block).toBe(6);
  });

  it('Charge 蓄力后在下次 Attack 释放', () => {
    const enemy: EnemyState = {
      id: 'e', name: '蓄力者', hp: 30, maxHp: 30, block: 0, charge: 0,
      behavior: {
        intents: [
          { type: IntentType.Charge, amount: 3 },
          { type: IntentType.Attack, amount: 4 },
        ],
      },
      intent: { type: IntentType.Charge, amount: 3 },
      status: emptyStatus(),
    };
    const s = startCombat(starterDeck(), [enemy]);
    endTurn(s); // 回合1:蓄力 +3,无伤害,意图翻为 Attack
    expect(s.playerHp).toBe(50);
    expect(s.enemies[0].charge).toBe(3);
    expect(s.enemies[0].intent.type).toBe(IntentType.Attack);
    endTurn(s); // 回合2:Attack 4+3=7
    expect(s.playerHp).toBe(50 - 7);
    expect(s.enemies[0].charge).toBe(0);
  });
});

describe('照片牌曝光', () => {
  it('过曝照片牌打不出(不扣快门)', () => {
    const photo = captureCard(makeFadedEcho())!;
    photo.exposure = 0;
    const s = startCombat(starterDeck(), [makeFadedEcho()]);
    s.hand = [photo];
    const r = playCard(s, 0, 0);
    expect(r.ok).toBe(false);
    expect(s.shutter).toBe(3);
  });

  it('打出照片牌曝光 -1', () => {
    const photo = captureCard(makeFadedEcho())!;
    const ev = photo.exposure!;
    const s = startCombat(starterDeck(), [makeFadedEcho()]);
    s.hand = [photo];
    playCard(s, 0, 0);
    expect(photo.exposure).toBe(ev - 1);
  });
});

describe('combat opts (Task B)', () => {
  it('传 opts 全字段生效', () => {
    const deck = Array.from({ length: 12 }, strikeCard);
    const s = startCombat(deck, [makeTarget()], {
      maxShutter: 5,
      startDraw: 7,
      playerHp: 40,
      playerMaxHp: 60,
      photoDamage: 3,
      turnEndBlock: 2,
    });
    expect(s.maxShutter).toBe(5);
    expect(s.shutter).toBe(5);
    expect(s.hand.length).toBe(7);
    expect(s.playerHp).toBe(40);
    expect(s.playerMaxHp).toBe(60);
    expect(s.photoDamageBonus).toBe(3);
    expect(s.turnEndBlockBonus).toBe(2);
  });

  it('回归:不传 opts → maxShutter=3 playerHp=50', () => {
    const s = startCombat(starterDeck(), [makeTarget()]);
    expect(s.maxShutter).toBe(3);
    expect(s.playerHp).toBe(50);
    expect(s.playerMaxHp).toBe(50);
    expect(s.photoDamageBonus).toBe(0);
    expect(s.turnEndBlockBonus).toBe(0);
  });

  it('合法零值不被 || 兜底:maxShutter:0/startDraw:0/playerHp:0', () => {
    const s = startCombat(starterDeck(), [makeTarget()], { maxShutter: 0, startDraw: 0, playerHp: 0 });
    expect(s.maxShutter).toBe(0);
    expect(s.shutter).toBe(0);
    expect(s.playerHp).toBe(0);
    expect(s.hand.length).toBe(0); // startDraw 0 → 抽 0 张
  });

  it('照片牌受 photoDamageBonus 加成(8+3=11)', () => {
    const photo = captureCard(makeFadedEcho())!;
    const s = startCombat(starterDeck(), [makeFadedEcho()]);
    s.photoDamageBonus = 3;
    s.hand = [photo];
    const hpBefore = s.enemies[0].hp;
    playCard(s, 0, 0);
    expect(s.enemies[0].hp).toBe(hpBefore - 11);
  });

  it('普通攻击牌不受 photoDamageBonus 影响(仍 6)', () => {
    const s = startCombat(uniformDeck(strikeCard), [makeTarget()]);
    s.photoDamageBonus = 3;
    const idx = s.hand.findIndex(c => c.type === CardType.Attack);
    const hpBefore = s.enemies[0].hp;
    playCard(s, idx, 0);
    expect(s.enemies[0].hp).toBe(hpBefore - 6);
  });

  it('turnEndBlock 护盾挡敌人攻击(5-2=3 净损血)', () => {
    const s = startCombat(starterDeck(), [attackEnemy(5)]);
    s.turnEndBlockBonus = 2;
    const hpBefore = s.playerHp;
    endTurn(s);
    expect(s.playerHp).toBe(hpBefore - 3);
  });
});
