# 快门末世 — 存档读档设计(localStorage 单槽 · 自动存 · auto-resume)

> 由 brainstorming 流程产出,批准后转入 writing-plans 生成实现计划。
> 「继续做新系统」拆分的第 3 个子项目(存档读档)。①音频 ②设置面板 已完成并入 master。

- **日期**:2026-06-20
- **作者**:用户 + Claude(brainstorming)
- **状态**:待用户审阅
- **工作目录**:`E:\claude\shutter-apocalypse\`
- **范围**:新增 `src/save.ts` + `tests/save.test.ts`;改 `src/screens.ts`(设置面板加「放弃本局」)+ `src/game.ts`(开机恢复 + 自动存 + 清档 + 放弃 + BGM 帧驱动)。现有 317 测试零回归。

---

## 1. 关键技术发现:RunState 全 JSON-safe

`RunState`(及嵌套 `CombatState`/`MapGraph`/`MapNode`/`Card`/`Relic`/`EnemyState`/`Intent`/`BehaviorScript`)全是纯数据,无函数/类实例。所有枚举(`RunPhase`/`CombatPhase`/`CardType`/`NodeType`/`IntentType`…)都是 **string-valued**,故 `RunPhase.Map === 'map'` 这类比较在 `JSON.parse` 回来的字符串上**仍成立**——**无需任何 revive 逻辑**。

⇒ 序列化 = `JSON.stringify(run)`;反序列化 = `JSON.parse(raw) as RunState`,直接得到可用的 RunState,**含战斗中**(手牌/抽堆/弃堆/敌人 intent 全保留)。技术风险消除,设计焦点在 UX(如何恢复)与触发时机。

## 2. 目标与非目标

### 目标
- **自动存**:每次 run 变动后存(单槽覆盖),玩家不丢进度。
- **auto-resume**:开机若有未结束(非 Victory/Defeat)、未损坏的存档 → 直接恢复继续;否则 newRun。
- **放弃路径**:在既有 Esc 设置覆盖层加「⚠ 放弃本局·新开局」按钮(单击即时新局,不做二次确认——按钮在模态里、标注清楚、新局成本低)。
- **清档**:Victory/Defeat 时清(死了/通关的局不再「继续」)。
- 存储经 **localStorage**(可注入便于测);文件双写留给 ④Electron。

### 非目标(YAGNI)
- 多槽 / 手动存读 / 回滚历史。
- meta 图鉴跨局(album 随当前 run 存,不做跨局收集)。
- 文件双写(Electron IPC)——留 ④Electron 子项目。
- 标题屏(沿用「开机 auto-resume」,不加 boot 菜单)。
- 存档加密 / 云同步。

## 3. 架构:方法 A(localStorage 单槽 + 自动存 + auto-resume + 设置面板放弃)

经评估 3 种方法后选定:

- **A.(采用)** 见上。
- ~~B. 手动存读~~ — UX 差(易丢进度),roguelike 不该这样。**拒绝**。
- ~~C. 只在节点间存(不存战斗中)~~ — 序列化既然 trivial,全状态几乎不更费,且能真正「恢复到战斗中」。**拒绝**。

## 4. 组件

### 4.1 `src/save.ts`(新,纯逻辑,TDD)

```ts
import { RunPhase, type RunState } from './run';

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function saveRun(run: RunState, storage: SaveStorage = globalStorage()): void;
export function loadRun(storage: SaveStorage = globalStorage()): RunState | null;
export function clearRun(storage: SaveStorage = globalStorage()): void;
```

- key `'sa.run'`;默认存储 `globalThis.localStorage`,缺失 → no-op 存储存(同 audio 模式,SSR/测试无 DOM 不崩)。
- `saveRun`:`try { storage.setItem(KEY, JSON.stringify(run)); } catch { /* 配额/不可用:忽略 */ }`。
- `loadRun`:`try { raw = storage.getItem(KEY); if (!raw) return null; const p = JSON.parse(raw); return isValidSave(p) ? p : null; } catch { return null; }`。
  - `isValidSave(p)`:**对象** && `typeof p.phase === 'string'` && `p.phase !== 'victory'` && `p.phase !== 'defeat'` && `p.map` 存在。任一不满足 → null(版本漂移/坏档 → 安全 newRun,不崩)。
- `clearRun`:`try { storage.removeItem(KEY); } catch { /* */ }`。

### 4.2 `tests/save.test.ts`(新,TDD,注入存储)

用例:
- 全状态 round-trip:造一个含 combat(手牌/抽堆/弃堆/多敌人带 intent)、relics、album、map、nodeId、phase=Map 的 RunState → saveRun → loadRun → 深比较相等(手牌张数/敌人 hp/intent/relics id 全对)。
- 战斗中 round-trip:phase=Combat 的 RunState round-trip 后 combat 非空、hand/drawPile/discardPile/enemies 保留。
- loadRun 缺失 → null;坏 JSON → null;`phase='victory'` → null;`phase='defeat'` → null;形状错(无 map / phase 非字符串)→ null。
- clearRun 后 loadRun → null。
- saveRun/loadRun/clearRun 不抛(配额异常 storage 注入抛错 → 不外抛)。

> 测试用 RunState 构造:复用 `newRun()` + 手动设 combat(用 `startCombat` 或直接造 CombatState)/relics/album;或 `generateMap()` 等。避免依赖 DOM(注入 fake 存储)。

### 4.3 `src/screens.ts`(改,集成)

- `SettingsLayout` 加 `abandon: { x, y, w, h }`(面板底部,与 mute 区分)。
- `drawSettings`:画「⚠ 放弃本局·新开局」按钮(警告色,如 `C.blood` 描边),放在面板底部。
- `hitTestSettings` 返回类型加 `'abandon'`:`'volume'|'mute'|'close'|'abandon'|null`。

### 4.4 `src/game.ts`(改,集成)

**a. 开机恢复:**
当前 `let run: RunState = newRun();` → 改为 `let run: RunState = loadRun() ?? newRun();`

**b. commit() 自动存(闭包内):**
```ts
function commit(): void {
  if (run.phase !== RunPhase.Victory && run.phase !== RunPhase.Defeat) saveRun(run);
}
```
在每个改动 run 的点调 `commit()`:
- `doPlayCard` 末尾(checkCombatEnd 之后;若已转终态,commit 内判非终态自动跳过 + checkCombatEnd 已 clearRun)。
- `doEndTurn` 末尾。
- Map case:`enterNode(run, id)` 之后(进节点即存)。
- Reward case:`captureChoice`/`skipCapture` 之后。
- Campfire case:`campfireDevelop`/`campfireRest` 之后。
- Shop case:买/离开之后。
- Event case:apply 之后。
- `resetRun` 末尾(restart/abandon → 存新局)。

**c. 清档:`checkCombatEnd` 里 Victory/Defeat 时 `clearRun()`**(终态不存)。

**d. 放弃按钮:设置模态 click 路由加 `'abandon'`:**
```ts
else if (hit === 'abandon') { resetRun(); commit(); settingsOpen = false; }
```

**e. BGM 帧驱动(resume 正确性 + 清理冗余):**
- 新增模块级 helper:
```ts
function bgmPhaseFor(phase: RunPhase): BgmPhase {
  switch (phase) {
    case RunPhase.Combat: return 'combat';
    case RunPhase.Campfire: return 'campfire';
    case RunPhase.Shop: return 'shop';
    case RunPhase.Event: return 'event';
    case RunPhase.Map: return 'map';
    case RunPhase.Reward:
    case RunPhase.Victory:
    case RunPhase.Defeat: return 'none';
  }
}
```
- `frame()` 里每帧调 `audio.setBgmPhase(bgmPhaseFor(runPhaseOf(run)));`(用 `runPhaseOf` 避免窄化;setBgmPhase 同相幂等,开销可忽略)。这使**恢复到任意相位**都能在首次 click unlock 后自愈出正确 BGM。
- **移除**既有事件驱动的冗余 `setBgmPhase` 调用(单一真相源):`enterNode` 块里的 combat/campfire/shop/event 分支、`checkCombatEnd` 里的 `setBgmPhase('none')`、`resetRun` 里的 `setBgmPhase('map')`。帧驱动已覆盖这些转换(延迟 <1 帧,不可察)。

## 5. 数据流

run 变动 → `commit()` → `saveRun` 写 `localStorage['sa.run']` → 关页 → 重开 `loadRun` 恢复 → 继续。Victory/Defeat → `clearRun` → 重开 newRun。设置面板「放弃」→ `resetRun` + `commit`(存新局)→ 继续。BGM 由 frame 每帧按 run.phase 设。

## 6. 错误处理

`saveRun/loadRun/clearRun` 全 try/catch;坏档/版本漂移 → `loadRun` 返回 null → 安全 newRun;**存档永不让游戏崩**。配额满 → saveRun 静默忽略(等价无存档)。audio 解锁延迟由帧驱动 BGM 自愈。

## 7. 测试

- `save.ts` 纯逻辑 TDD(注入 fake 存储,见 4.2)。
- screens/game 接线走集成(`tsc --noEmit` + `npm run build` + dev):恢复后能继续打牌/走图;关页重开回到原处(含战斗中);Victory/Defeat 后重开是新局;设置面板「放弃」→ 立即新局;恢复后 BGM 在首次点击后正常。

## 8. 改动面

- 新增 `src/save.ts`、`tests/save.test.ts`。
- `src/screens.ts`:`SettingsLayout`+abandon 区、`drawSettings` 画放弃按钮、`hitTestSettings` 加 `'abandon'`。
- `src/game.ts`:开机 `loadRun() ?? newRun()`、`commit()` + 8 处调用、`checkCombatEnd` clearRun、设置模态 `'abandon'` 路由、`bgmPhaseFor` + frame 帧驱动 + 移除 3 处冗余 setBgmPhase。
- `src/audio.ts`:**零改动**。
- 现有 317 测试预期零回归。

## 9. 验收(Done Definition)

- `npx vitest run` 全绿(原 317 + 新增 save 用例)。
- `npx tsc --noEmit` clean;`npm run build` 通过。
- `npm run dev`:进图打几回合 → 关页 → 重开 → 回到原处(含战斗中手牌/敌人血量);通关或死亡后重开是新局;Esc 设置面板点「放弃本局」→ 立即新局;恢复后首次点击 BGM 正常。
- 提交按 writing-plans 产出的任务粒度,每个 task 经 spec + quality 双 review。
