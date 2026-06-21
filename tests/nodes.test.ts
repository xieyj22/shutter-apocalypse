import { describe, it, expect } from 'vitest';
import { newRun, RunPhase, RunState } from '../src/run';
import { NodeType } from '../src/map';
import { CombatPhase } from '../src/state';
import { makeFadedEcho, makeDarkroomTyrant } from '../src/enemies/data';
import { relicById } from '../src/relics';
import { captureCard } from '../src/capture';
import { CardType } from '../src/cards/types';
import {
  enterNode,
  finishCombat,
  captureChoice,
  skipCapture,
  campfireDevelop,
  campfireRest,
  takeCardReward,
  skipCardReward,
} from '../src/nodes';
import { rollCardReward } from '../src/cards/pool';

/** 从 run.map 里找第一个指定类型的节点 id(不含 boss)。 */
function findNodeId(run: RunState, type: NodeType): string {
  for (const row of run.map.rows) {
    for (const n of row) if (n.type === type) return n.id;
  }
  throw new Error(`no node of type ${type} found`);
}

describe('enterNode', () => {
  it('Combat 节点 → phase=Combat、combat 非空、1 个敌人', () => {
    const run = newRun(() => 0.5);
    const id = findNodeId(run, NodeType.Combat);
    enterNode(run, id);
    expect(run.phase).toBe(RunPhase.Combat);
    expect(run.combat).not.toBeNull();
    expect(run.combat!.enemies.length).toBe(1);
    expect(run.nodeId).toBe(id);
  });

  it('Boss 节点 → 敌人是 darkroom_tyrant、phase=Combat', () => {
    const run = newRun(() => 0.5);
    enterNode(run, run.map.boss.id);
    expect(run.phase).toBe(RunPhase.Combat);
    expect(run.combat!.enemies[0].id).toBe('darkroom_tyrant');
  });

  it('Campfire 节点 → phase=Campfire、combat 仍 null', () => {
    const run = newRun(() => 0.5);
    const id = findNodeId(run, NodeType.Campfire);
    enterNode(run, id);
    expect(run.phase).toBe(RunPhase.Campfire);
    expect(run.combat).toBeNull();
  });

  it('未知 id → 不抛、phase 不变', () => {
    const run = newRun(() => 0.5);
    const before = run.phase;
    expect(() => enterNode(run, 'nonexistent_id')).not.toThrow();
    expect(run.phase).toBe(before);
    expect(run.combat).toBeNull();
  });

  it('Shop 节点 → phase=Shop', () => {
    const run = newRun(() => 0.5);
    // Shop 可能不存在于本图,跳过若无
    let id: string | null = null;
    for (const row of run.map.rows) for (const n of row) if (n.type === NodeType.Shop) id = n.id;
    if (id === null) return;
    enterNode(run, id);
    expect(run.phase).toBe(RunPhase.Shop);
  });
});

describe('finishCombat', () => {
  it('Victory(普通战斗):hp 同步、+8 底片、phase=Reward、lastEnemies 非 null、combat 清空', () => {
    const run = newRun(() => 0.5);
    const id = findNodeId(run, NodeType.Combat);
    enterNode(run, id);
    run.combat!.phase = CombatPhase.Victory;
    run.combat!.playerHp = 30;
    finishCombat(run);
    expect(run.hp).toBe(30);
    expect(run.films).toBe(8);
    expect(run.phase).toBe(RunPhase.Reward);
    expect(run.lastEnemies).not.toBeNull();
    expect(run.combat).toBeNull();
  });

  it('Victory(Boss):phase=Victory 通关', () => {
    const run = newRun(() => 0.5);
    enterNode(run, run.map.boss.id);
    run.combat!.phase = CombatPhase.Victory;
    finishCombat(run);
    expect(run.phase).toBe(RunPhase.Victory);
  });

  it('Defeat:phase=Defeat、combat 清空', () => {
    const run = newRun(() => 0.5);
    const id = findNodeId(run, NodeType.Combat);
    enterNode(run, id);
    run.combat!.phase = CombatPhase.Defeat;
    finishCombat(run);
    expect(run.phase).toBe(RunPhase.Defeat);
    expect(run.combat).toBeNull();
  });

  it('遗物加成:lucky_cable +5 底片、first_aid_developer +6 治疗', () => {
    const run = newRun(() => 0.5);
    run.relics = [relicById('lucky_cable')!, relicById('first_aid_developer')!];
    const id = findNodeId(run, NodeType.Combat);
    enterNode(run, id);
    run.combat!.phase = CombatPhase.Victory;
    run.combat!.playerHp = 40; // 满血 50
    finishCombat(run);
    expect(run.films).toBe(13); // 8 + 5
    expect(run.hp).toBe(46); // min(50, 40+6)
  });

  it('Elite 胜利:基础底片 18', () => {
    const run = newRun(() => 0.5);
    let id: string | null = null;
    for (const row of run.map.rows) for (const n of row) if (n.type === NodeType.Elite) id = n.id;
    if (id === null) return; // 本图无 Elite 时跳过
    enterNode(run, id);
    run.combat!.phase = CombatPhase.Victory;
    finishCombat(run);
    expect(run.films).toBe(18);
  });

  it('combat=null 时防御:不抛', () => {
    const run = newRun(() => 0.5);
    expect(() => finishCombat(run)).not.toThrow();
  });

  it('非终态 phase(PlayerTurn 误调)→ 判 Defeat(防御)', () => {
    const run = newRun(() => 0.5);
    const id = findNodeId(run, NodeType.Combat);
    enterNode(run, id);
    run.combat!.phase = CombatPhase.PlayerTurn; // 误调:非 Victory 一律按 Defeat
    finishCombat(run);
    expect(run.phase).toBe(RunPhase.Defeat);
    expect(run.combat).toBeNull();
  });
});

describe('captureChoice', () => {
  it('拍摄 → 照片牌入组、图鉴含 faded_echo、phase=Map、lastEnemies 清空', () => {
    const run = newRun(() => 0.5);
    run.lastEnemies = [makeFadedEcho()];
    const beforeLen = run.deck.length;
    captureChoice(run, 0);
    expect(run.deck.length).toBe(beforeLen + 1);
    const last = run.deck[run.deck.length - 1];
    expect(last.type).toBe(CardType.Photo);
    expect(run.album).toContain('faded_echo');
    expect(run.phase).toBe(RunPhase.Map);
    expect(run.lastEnemies).toBeNull();
  });

  it('图鉴去重:连续拍同 id 不重复', () => {
    const run = newRun(() => 0.5);
    run.lastEnemies = [makeFadedEcho()];
    captureChoice(run, 0);
    run.lastEnemies = [makeFadedEcho()];
    captureChoice(run, 0);
    expect(run.album.filter(x => x === 'faded_echo').length).toBe(1);
  });

  it('越界 index → 不抛、phase 不变', () => {
    const run = newRun(() => 0.5);
    run.lastEnemies = [makeFadedEcho()];
    const before = run.phase;
    expect(() => captureChoice(run, 99)).not.toThrow();
    expect(run.phase).toBe(before);
  });

  it('lastEnemies=null 时防御', () => {
    const run = newRun(() => 0.5);
    expect(() => captureChoice(run, 0)).not.toThrow();
  });

  it('未知敌人(captureCard 返回 null)→ 不入组、不崩、仍切 Map', () => {
    const run = newRun(() => 0.5);
    const unknown = makeFadedEcho();
    unknown.id = 'mystery_uncapturable';
    run.lastEnemies = [unknown];
    const beforeLen = run.deck.length;
    expect(() => captureChoice(run, 0)).not.toThrow();
    expect(run.deck.length).toBe(beforeLen);
    expect(run.phase).toBe(RunPhase.Map);
    expect(run.lastEnemies).toBeNull();
  });
});

describe('skipCapture', () => {
  it('跳过 → lastEnemies 清空、phase=Map', () => {
    const run = newRun(() => 0.5);
    run.lastEnemies = [makeFadedEcho()];
    run.phase = RunPhase.Reward;
    skipCapture(run);
    expect(run.lastEnemies).toBeNull();
    expect(run.phase).toBe(RunPhase.Map);
  });
});

describe('campfireDevelop', () => {
  it('显影 → 照片牌曝光恢复满、phase=Map', () => {
    const run = newRun(() => 0.5);
    const card = captureCard(makeFadedEcho())!;
    card.exposure = 0;
    run.deck.push(card);
    campfireDevelop(run);
    expect(card.exposure).toBe(card.maxExposure);
    expect(run.phase).toBe(RunPhase.Map);
  });
});

describe('campfireRest', () => {
  it('hp 40/50 → 回满 50(夹上限)', () => {
    const run = newRun(() => 0.5);
    run.hp = 40;
    campfireRest(run);
    expect(run.hp).toBe(50);
  });

  it('hp 10/50 → +15 → 25', () => {
    const run = newRun(() => 0.5);
    run.hp = 10;
    campfireRest(run);
    expect(run.hp).toBe(25);
    expect(run.phase).toBe(RunPhase.Map);
  });
});

describe('战后选牌奖励流', () => {
  it('takeCardReward:把奖励牌加入牌组 + cardRewardTaken=true(不切 phase)', () => {
    const run = newRun();
    run.phase = RunPhase.Reward; // 模拟在奖励屏
    run.lastCardReward = rollCardReward(NodeType.Combat, () => 0.9);
    const deckBefore = run.deck.length;
    takeCardReward(run, 0);
    expect(run.deck.length).toBe(deckBefore + 1);
    expect(run.cardRewardTaken).toBe(true);
    expect(run.phase).toBe(RunPhase.Reward); // 仍留奖励屏(等拍摄/继续)
  });
  it('takeCardReward 已取过 → 再点无效', () => {
    const run = newRun();
    run.lastCardReward = rollCardReward(NodeType.Combat, () => 0.9);
    takeCardReward(run, 0);
    const n = run.deck.length;
    takeCardReward(run, 1); // 二次无效
    expect(run.deck.length).toBe(n);
  });
  it('skipCardReward:仅置 cardRewardTaken=true(不切 phase)', () => {
    const run = newRun();
    run.phase = RunPhase.Reward; // 模拟在奖励屏
    run.lastCardReward = rollCardReward(NodeType.Combat, () => 0.9);
    skipCardReward(run);
    expect(run.cardRewardTaken).toBe(true);
    expect(run.phase).toBe(RunPhase.Reward);
  });
  it('finishCombat 普通胜利:roll 三选一入 lastCardReward、cardRewardTaken=false', () => {
    const run = newRun(() => 0.9);
    const id = findNodeId(run, NodeType.Combat);
    enterNode(run, id);
    run.combat!.phase = CombatPhase.Victory;
    finishCombat(run);
    expect(run.lastCardReward).not.toBeNull();
    expect(run.lastCardReward!.length).toBe(3);
    expect(run.cardRewardTaken).toBe(false);
    expect(run.phase).toBe(RunPhase.Reward);
  });
  it('finishCombat Boss 胜利:lastCardReward=null(无选牌)', () => {
    const run = newRun(() => 0.9);
    enterNode(run, run.map.boss.id);
    run.combat!.phase = CombatPhase.Victory;
    finishCombat(run);
    expect(run.lastCardReward).toBeNull();
    expect(run.phase).toBe(RunPhase.Victory);
  });
  it('captureChoice 后清 lastCardReward(避免下局残留)', () => {
    const run = newRun();
    run.lastEnemies = [makeFadedEcho()];
    run.lastCardReward = rollCardReward(NodeType.Combat, () => 0.9);
    captureChoice(run, 0);
    expect(run.lastCardReward).toBeNull();
  });
  it('skipCapture 后清 lastCardReward', () => {
    const run = newRun();
    run.lastEnemies = [makeFadedEcho()];
    run.lastCardReward = rollCardReward(NodeType.Combat, () => 0.9);
    run.phase = RunPhase.Reward;
    skipCapture(run);
    expect(run.lastCardReward).toBeNull();
  });
});

describe('beginCombat 遗物 maxShutter', () => {
  it('overexposed_lens → maxShutter 4', () => {
    const run = newRun(() => 0.5);
    run.relics = [relicById('overexposed_lens')!];
    const id = findNodeId(run, NodeType.Combat);
    enterNode(run, id);
    expect(run.combat!.maxShutter).toBe(4);
  });
});
