import { describe, it, expect } from 'vitest';
import { newRun, RunPhase } from '../src/run';
import { startCombat } from '../src/combat';
import { makeFadedEcho, makeNegativeWraith } from '../src/enemies/data';
import { ALL_RELICS } from '../src/relics';
import { saveRun, loadRun, clearRun, type SaveStorage } from '../src/save';

function fakeStorage(): SaveStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => { m.set(k, v); },
    removeItem: (k) => { m.delete(k); },
  };
}

function makeRun(): ReturnType<typeof newRun> {
  const run = newRun();
  run.films = 42;
  run.hp = 37;
  run.relics = [ALL_RELICS[0], ALL_RELICS[2]];
  run.album = ['faded_echo', 'negative_wraith'];
  run.nodeId = run.map.rows[1][0].id;
  run.combat = startCombat(run.deck, [makeFadedEcho(), makeNegativeWraith()], { playerHp: 28 });
  run.phase = RunPhase.Combat;
  return run;
}

describe('存档读档', () => {
  it('全状态 round-trip(含战斗中手牌/敌人 intent/relics/album/map)', () => {
    const s = fakeStorage();
    const run = makeRun();
    saveRun(run, s);
    const loaded = loadRun(s);
    expect(loaded).not.toBeNull();
    const L = loaded!;
    expect(L.films).toBe(42);
    expect(L.hp).toBe(37);
    expect(L.phase).toBe(RunPhase.Combat);
    expect(L.relics.map(r => r.id)).toEqual(['overexposed_lens', 'vintage_tripod']);
    expect(L.album).toEqual(['faded_echo', 'negative_wraith']);
    expect(L.nodeId).toBe(run.nodeId);
    expect(L.combat).not.toBeNull();
    expect(L.combat!.playerHp).toBe(28);
    expect(L.combat!.hand.map(c => c.id)).toEqual(run.combat!.hand.map(c => c.id));
    expect(L.combat!.enemies.length).toBe(2);
    expect(L.combat!.enemies[0].id).toBe(run.combat!.enemies[0].id);
    expect(L.combat!.enemies[0].intent).toEqual(run.combat!.enemies[0].intent);
    expect(L.combat!.enemies[1].intent).toEqual(run.combat!.enemies[1].intent);
    expect(L.map.rows).toEqual(run.map.rows);
    expect(L.map.edges).toEqual(run.map.edges);
  });

  it('loadRun 缺失 → null', () => {
    expect(loadRun(fakeStorage())).toBeNull();
  });

  it('loadRun 坏 JSON → null', () => {
    const s = fakeStorage();
    s.setItem('sa.run', '{not json');
    expect(loadRun(s)).toBeNull();
  });

  it('loadRun 终态 victory/defeat → null', () => {
    const s = fakeStorage();
    const v = newRun(); v.phase = RunPhase.Victory; saveRun(v, s);
    expect(loadRun(s)).toBeNull();
    const d = newRun(); d.phase = RunPhase.Defeat; saveRun(d, s);
    expect(loadRun(s)).toBeNull();
  });

  it('loadRun 形状错(无 map / phase 非字符串)→ null', () => {
    const s = fakeStorage();
    s.setItem('sa.run', JSON.stringify({ phase: 'map' }));
    expect(loadRun(s)).toBeNull();
    s.setItem('sa.run', JSON.stringify({ phase: 5, map: {} }));
    expect(loadRun(s)).toBeNull();
  });

  it('clearRun 后 loadRun → null', () => {
    const s = fakeStorage();
    saveRun(makeRun(), s);
    expect(loadRun(s)).not.toBeNull();
    clearRun(s);
    expect(loadRun(s)).toBeNull();
  });

  it('saveRun/clearRun/loadRun 在 storage 抛错时不外抛', () => {
    const bad: SaveStorage = {
      getItem: () => { throw new Error('io'); },
      setItem: () => { throw new Error('quota'); },
      removeItem: () => { throw new Error('nope'); },
    };
    expect(() => saveRun(makeRun(), bad)).not.toThrow();
    expect(() => clearRun(bad)).not.toThrow();
    expect(loadRun(bad)).toBeNull();
  });
});
