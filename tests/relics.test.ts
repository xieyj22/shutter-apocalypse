import { describe, it, expect } from 'vitest';
import {
  ALL_RELICS,
  combatBonus,
  victoryFilms,
  victoryHeal,
  relicById,
  type Relic,
} from '../src/relics';

const lens = relicById('overexposed_lens')!;
const loupe = relicById('darkroom_loupe')!;
const tripod = relicById('vintage_tripod')!;
const cable = relicById('lucky_cable')!;
const firstAid = relicById('first_aid_developer')!;
const roll = relicById('spare_roll')!;

describe('combatBonus', () => {
  it('空 relics → 全 0', () => {
    const b = combatBonus([]);
    expect(b).toEqual({ maxShutter: 0, startDraw: 0, turnEndBlock: 0, photoDamage: 0 });
  });

  it('单 lens → maxShutter=1 其余 0', () => {
    const b = combatBonus([lens]);
    expect(b).toEqual({ maxShutter: 1, startDraw: 0, turnEndBlock: 0, photoDamage: 0 });
  });

  it('单 loupe → photoDamage=2', () => {
    const b = combatBonus([loupe]);
    expect(b.photoDamage).toBe(2);
  });

  it('同类累加:两个 lens → maxShutter=2', () => {
    const b = combatBonus([lens, lens]);
    expect(b.maxShutter).toBe(2);
  });

  it('混合:lens+loupe+tripod', () => {
    const b = combatBonus([lens, loupe, tripod]);
    expect(b).toEqual({
      maxShutter: 1,
      startDraw: 0,
      turnEndBlock: 2,
      photoDamage: 2,
    });
  });

  it('忽略 victoryFilms/victoryHeal kind', () => {
    const b = combatBonus([cable, firstAid]);
    expect(b).toEqual({ maxShutter: 0, startDraw: 0, turnEndBlock: 0, photoDamage: 0 });
  });
});

describe('victoryFilms', () => {
  it('单 cable === 5', () => {
    expect(victoryFilms([cable])).toBe(5);
  });
  it('两个 cable === 10', () => {
    expect(victoryFilms([cable, cable])).toBe(10);
  });
  it('空 === 0', () => {
    expect(victoryFilms([])).toBe(0);
  });
  it('只认 victoryFilms kind(混 lens 不影响)', () => {
    expect(victoryFilms([cable, lens, loupe])).toBe(5);
  });
});

describe('victoryHeal', () => {
  it('单 first_aid === 6', () => {
    expect(victoryHeal([firstAid])).toBe(6);
  });
  it('空 === 0', () => {
    expect(victoryHeal([])).toBe(0);
  });
});

describe('ALL_RELICS', () => {
  it('共 6 个', () => {
    expect(ALL_RELICS.length).toBe(6);
  });

  it('id 唯一', () => {
    const ids = ALL_RELICS.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('relicById 命中/未命中', () => {
    expect(relicById('overexposed_lens')).toBeDefined();
    expect(relicById('nope')).toBeUndefined();
  });

  it('6 个遗物 effect.kind 正确', () => {
    const map = new Map<string, Relic['effect']['kind']>();
    for (const r of ALL_RELICS) map.set(r.id, r.effect.kind);
    expect(map.get('overexposed_lens')).toBe('maxShutter');
    expect(map.get('spare_roll')).toBe('startDraw');
    expect(map.get('vintage_tripod')).toBe('turnEndBlock');
    expect(map.get('darkroom_loupe')).toBe('photoDamage');
    expect(map.get('lucky_cable')).toBe('victoryFilms');
    expect(map.get('first_aid_developer')).toBe('victoryHeal');
  });

  it('roll kind 正确(spare_roll=startDraw)', () => {
    expect(roll.effect.kind).toBe('startDraw');
  });
});
