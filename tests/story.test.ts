import { describe, it, expect } from 'vitest';
import {
  PROLOGUE, BOSS_INTRO, VICTORY_EPILOGUE, DEFEAT_EPILOGUE,
  CAMPFIRE_LINES, EVENT_POOL, pickEvent, pickCampfireLine,
  type EventDef,
} from '../src/story';
import { newRun } from '../src/run';

// canon 关键词:曝光灾变世界观核心词
const CANON = ['定影', '曝光', '暗房', '底片', '褪色', '残影', '快门'];

// 禁词表:不允许出现在任何叙事文本(含事件 title/prompt/label)
const FORBIDDEN = ['操', '艹', '傻逼', '他妈', '草泥马', '婊', '日你', '我操'];

/** 收集所有需要过禁词检查的 story 文本。 */
function allStoryTexts(): string[] {
  const out: string[] = [
    PROLOGUE, BOSS_INTRO, VICTORY_EPILOGUE, DEFEAT_EPILOGUE, ...CAMPFIRE_LINES,
  ];
  for (const ev of EVENT_POOL) {
    out.push(ev.title, ev.prompt);
    for (const c of ev.choices) out.push(c.label);
  }
  return out;
}

describe('story · 字数上限', () => {
  it('PROLOGUE <= 200', () => {
    expect(PROLOGUE.length).toBeLessThanOrEqual(200);
  });
  it('BOSS_INTRO <= 60', () => {
    expect(BOSS_INTRO.length).toBeLessThanOrEqual(60);
  });
  it('VICTORY_EPILOGUE <= 120', () => {
    expect(VICTORY_EPILOGUE.length).toBeLessThanOrEqual(120);
  });
  it('DEFEAT_EPILOGUE <= 120', () => {
    expect(DEFEAT_EPILOGUE.length).toBeLessThanOrEqual(120);
  });
  it('CAMPFIRE_LINES 每条 <= 40', () => {
    for (const l of CAMPFIRE_LINES) expect(l.length).toBeLessThanOrEqual(40);
  });
  it('CAMPFIRE_LINES 至少 4 条', () => {
    expect(CAMPFIRE_LINES.length).toBeGreaterThanOrEqual(4);
  });
});

describe('story · canon 关键词', () => {
  const BLOCKS: [string, string][] = [
    ['PROLOGUE', PROLOGUE],
    ['BOSS_INTRO', BOSS_INTRO],
    ['VICTORY_EPILOGUE', VICTORY_EPILOGUE],
    ['DEFEAT_EPILOGUE', DEFEAT_EPILOGUE],
  ];
  for (const [name, text] of BLOCKS) {
    it(`${name} 至少含一个 canon 关键词`, () => {
      expect(CANON.some(w => text.includes(w))).toBe(true);
    });
  }
});

describe('story · 禁词表', () => {
  for (const text of allStoryTexts()) {
    it(`文本不含禁词: "${text.slice(0, 16)}${text.length > 16 ? '…' : ''}"`, () => {
      expect(FORBIDDEN.some(w => text.includes(w))).toBe(false);
    });
  }
});

describe('story · EVENT_POOL 完整性', () => {
  it('非空且长度 >= 3', () => {
    expect(EVENT_POOL.length).toBeGreaterThanOrEqual(3);
    expect(EVENT_POOL.length).toBeGreaterThan(0);
  });
  it('每个 EventDef 有 id/title/prompt 且 choices 非空', () => {
    for (const ev of EVENT_POOL as EventDef[]) {
      expect(ev.id).toBeTruthy();
      expect(ev.title).toBeTruthy();
      expect(ev.prompt).toBeTruthy();
      expect(ev.choices.length).toBeGreaterThanOrEqual(1);
      for (const c of ev.choices) {
        expect(c.label).toBeTruthy();
        expect(typeof c.apply).toBe('function');
      }
    }
  });
  it('id 唯一', () => {
    const ids = EVENT_POOL.map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('story · EVENT_POOL[0] = 暗房交易(与原 game.ts 等价)', () => {
  it('id 为 darkroom_deal', () => {
    expect(EVENT_POOL[0].id).toBe('darkroom_deal');
  });
  it('接受:hp-8(不低于 1)、films+20', () => {
    const run = newRun();
    const hp0 = run.hp;
    const films0 = run.films;
    const accept = EVENT_POOL[0].choices.find(c => c.label === '接受')
      ?? EVENT_POOL[0].choices[0];
    accept.apply(run);
    expect(run.hp).toBe(Math.max(1, hp0 - 8));
    expect(run.films).toBe(films0 + 20);
  });
  it('拒绝:什么都不改(hp/films)', () => {
    const run = newRun();
    const hp0 = run.hp;
    const films0 = run.films;
    const reject = EVENT_POOL[0].choices.find(c => c.label === '拒绝');
    if (reject) {
      reject.apply(run);
      expect(run.hp).toBe(hp0);
      expect(run.films).toBe(films0);
    }
  });
});

describe('story · apply 安全性', () => {
  it('所有 choice apply 不抛异常且 hp>=1', () => {
    for (const ev of EVENT_POOL) {
      for (const c of ev.choices) {
        const run = newRun();
        expect(() => c.apply(run)).not.toThrow();
        expect(run.hp).toBeGreaterThanOrEqual(1);
      }
    }
  });
  it('apply 不把 phase 切走(仍为 Map,接线由 game.ts 负责)', () => {
    // 只检查那些不改 phase 的契约:apply 后 phase 应保持调用方传入的状态
    for (const ev of EVENT_POOL) {
      for (const c of ev.choices) {
        const run = newRun();
        const phaseBefore = run.phase;
        c.apply(run);
        expect(run.phase).toBe(phaseBefore);
      }
    }
  });
});

describe('story · pick 函数', () => {
  it('pickEvent 返回 EVENT_POOL 内某项', () => {
    const ev = pickEvent();
    expect(EVENT_POOL).toContain(ev);
  });
  it('pickCampfireLine 返回 CAMPFIRE_LINES 内某项', () => {
    const l = pickCampfireLine();
    expect(CAMPFIRE_LINES).toContain(l);
  });
  it('pickEvent 注入固定 rng 确定性返回', () => {
    const a = pickEvent(() => 0);
    const b = pickEvent(() => 0);
    expect(a).toBe(b);
  });
  it('pickCampfireLine 注入固定 rng 确定性返回', () => {
    const a = pickCampfireLine(() => 0);
    const b = pickCampfireLine(() => 0);
    expect(a).toBe(b);
  });
  it('pick 函数不抛', () => {
    expect(() => pickEvent()).not.toThrow();
    expect(() => pickCampfireLine()).not.toThrow();
  });
});
