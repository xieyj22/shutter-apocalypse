import { describe, it, expect } from 'vitest';
import { newRun, RunPhase, START_HP } from '../src/run';

describe('newRun', () => {
  it('初始状态正确', () => {
    const run = newRun();
    expect(run.deck.length).toBe(10);
    expect(run.hp).toBe(50);
    expect(run.maxHp).toBe(50);
    expect(START_HP).toBe(50);
    expect(run.films).toBe(0);
    expect(run.relics).toEqual([]);
    expect(run.album).toEqual([]);
    expect(run.map).toBeTruthy();
    expect(run.map.rows.length).toBe(8);
    expect(run.phase).toBe(RunPhase.Map);
    expect(run.nodeId).toBeNull();
    expect(run.combat).toBeNull();
    expect(run.lastEnemies).toBeNull();
  });

  it('deck 是独立副本:mutate 后再 newRun 不污染', () => {
    const run = newRun();
    run.deck.push(run.deck[0]);
    expect(run.deck.length).toBe(11);
    const run2 = newRun();
    expect(run2.deck.length).toBe(10);
  });

  it('不同 rng 产生可能不同的 map(随机性)', () => {
    const a = newRun(() => 0.1);
    const b = newRun(() => 0.9);
    const shape = (m: typeof a.map) => m.rows.map(r => r.length).join(',');
    // 两个极端 rng 行结构应不同(概率上几乎必然)
    expect(shape(a.map)).not.toEqual(shape(b.map));
  });
});
