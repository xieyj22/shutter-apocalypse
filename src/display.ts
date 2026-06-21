// src/display.ts
// 显示 / 无障碍偏好(与音频设置解耦:audio 管 volume/mute;display 管动效)。
// 这样 AudioSettings 契约保持稳定,audio.test.ts 的 toEqual({volume,muted}) 不受影响。
//
// 动效减少判定:用户显式开关 OR 系统级 prefers-reduced-motion,任一为真即减少。
// 系统级偏好永远受尊重(用户即便手动关掉,系统要减少时仍减少)——
// 见 game-ui-design skill: motion-sickness-trigger / no-reduced-motion-check。

export interface DisplaySettings {
  reduceMotion: boolean;
}

/** 可注入存储抽象(测试用 fake;默认 globalThis.localStorage)。 */
export interface DisplayStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'sa.display';

/** SSR / 老环境安全读取系统级 prefers-reduced-motion。 */
export function prefersReducedMotion(): boolean {
  const g = globalThis as unknown as { matchMedia?: (q: string) => { matches: boolean } };
  try {
    return !!g.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function globalStorage(): DisplayStorage {
  const g = globalThis as unknown as { localStorage?: DisplayStorage };
  return g.localStorage ?? { getItem: () => null, setItem: () => {} };
}

/** 读:缺省 reduceMotion 跟随系统偏好(从未存过时)。形状/类型错 → 缺省。 */
export function loadDisplay(storage: DisplayStorage = globalStorage()): DisplaySettings {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return { reduceMotion: prefersReducedMotion() };
    const p = JSON.parse(raw) as Partial<DisplaySettings>;
    return {
      reduceMotion: typeof p.reduceMotion === 'boolean' ? p.reduceMotion : prefersReducedMotion(),
    };
  } catch {
    return { reduceMotion: prefersReducedMotion() };
  }
}

export function saveDisplay(s: DisplaySettings, storage: DisplayStorage = globalStorage()): void {
  try {
    storage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 配额 / 不可用:忽略 */
  }
}

/** 生效判定:用户开关 OR 系统偏好,任一为真 → 减少动效。 */
export function effectiveReduceMotion(s: DisplaySettings): boolean {
  return s.reduceMotion || prefersReducedMotion();
}
