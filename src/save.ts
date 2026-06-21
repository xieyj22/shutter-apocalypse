import type { RunState } from './run';

/** 可注入的存储抽象(测试用 fake;默认 globalThis.localStorage)。 */
export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = 'sa.run';

function globalStorage(): SaveStorage {
  const g = globalThis as unknown as { localStorage?: SaveStorage };
  return g.localStorage ?? { getItem: () => null, setItem: () => {}, removeItem: () => {} };
}

/** 存档(非终态由调用方 commit() 把关;此处只负责写)。配额/不可用 → 静默忽略。 */
export function saveRun(run: RunState, storage: SaveStorage = globalStorage()): void {
  try {
    storage.setItem(KEY, JSON.stringify(run));
  } catch { /* 配额/不可用:忽略 */ }
}

/** 形状 + 终态校验:对象、phase 为字符串、非 victory/defeat、有 map。 */
function isValidSave(p: unknown): p is RunState {
  if (typeof p !== 'object' || p === null) return false;
  const o = p as Record<string, unknown>;
  if (typeof o.phase !== 'string') return false;
  if (o.phase === 'victory' || o.phase === 'defeat') return false;
  return !!o.map;
}

/** 读档:缺失/损坏/终态/形状错 → null(调用方据此 newRun)。 */
export function loadRun(storage: SaveStorage = globalStorage()): RunState | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!isValidSave(p)) return null;
    normalizeCombatStatus(p); // 旧存档 status 字段兜底
    return p;
  } catch {
    return null;
  }
}

/** 旧存档兼容:战斗中存档若无 status 字段,补全为全 0(不抛、不 NaN)。 */
function normalizeCombatStatus(run: RunState): void {
  const c = run.combat;
  if (!c) return;
  if (!c.playerStatus) c.playerStatus = { vulnerable: 0, weak: 0, strength: 0, burn: 0 };
  for (const e of c.enemies) {
    if (!e.status) e.status = { vulnerable: 0, weak: 0, strength: 0, burn: 0 };
  }
}

/** 清档(终局/放弃新局时用)。 */
export function clearRun(storage: SaveStorage = globalStorage()): void {
  try {
    storage.removeItem(KEY);
  } catch { /* */ }
}
