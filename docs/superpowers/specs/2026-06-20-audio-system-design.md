# 快门末世 — 音频系统设计(SFX + 氛围 BGM)

> 由 brainstorming 流程产出,批准后转入 writing-plans 生成实现计划。
> 这是「继续做新系统」拆分出的第 1 个子项目(音频),其余子项目(设置面板 / 存档读档 / Electron 打包)各有独立 spec→plan→实现周期。

- **日期**:2026-06-20
- **作者**:用户 + Claude(brainstorming)
- **状态**:待用户审阅
- **工作目录**:`E:\claude\shutter-apocalypse\`
- **范围**:新增 `src/audio.ts` + `tests/audio.test.ts`,改 `src/game.ts` 接线。纯新增,现有 280 测试零回归。

---

## 1. 目标与非目标

### 目标
- 给当前「全静音」的游戏加上**程序化**音频(WebAudio 合成,**零外部资产**),贴合「快门末世」摄影/末世调性:相机快门、过片、显影嘶嘶、投影仪嗡鸣等机械 + 化学声。
- 事件音效(SFX):覆盖战斗 / 捕获 / 篝火 / 商店 / 事件 / UI 关键动作。
- 氛围背景(BGM):按顶层阶段切换的低温氛围床,战斗床**张力随危险度缩放**(B2)。
- 自带可持久化的主音量 + 静音设置(为后续「设置面板」子项目预留干净交接)。

### 非目标(YAGNI — 明确不做)
- 按卡牌类型分音(所有打牌统一「快门」声)。
- 空间音 / 3D 音。
- 加载外部音频资产(纯合成)。
- 旋律式 BGM 作曲(氛围床 only)。
- 按敌人类型分音。
- 分 SFX / BGM 独立音量(暂只一个 master 音量;分轨留给设置面板子项目)。
- 战斗中实时混音以外的任何 DSP 工程。

## 2. 架构:方法 B(直接调用点 + 阶段切换)

经评估 3 种方法后选定:

- ~~A. 事件总线(音频订阅 game-event 流)~~ — 本代码库是紧凑命令式 FSM,无事件总线;为接线音频而发明总线侵入过大。**拒绝**。
- **B. 在既有 fx 调用点直接调用 + 阶段切换(采用)** — `audio.ts` 导出 `AudioEngine`,`game.ts` 紧贴既有 `spawnFloat/spawnShake` 调用点与 phase 切换处调用。与既有 `fx.ts`(`createFx` + `spawn*` + `update/draw`)模式同构,自然贴合现有架构。最小新表面,280 测试零回归。
- ~~C. 从 fx 状态推导音频(每帧读 fx 推断事件)~~ — 有损(打牌伤害 vs 受击无法区分)、延迟一帧、脆弱。**拒绝**。

### 模块表面(`src/audio.ts`)

```ts
export type SfxName =
  | 'shutter'       // 打牌(快门按下)
  | 'hit_enemy'     // 对敌造成伤害
  | 'hit_player'    // 玩家受击
  | 'block'         // 获得护盾
  | 'enemy_death'   // 敌人死亡
  | 'capture'       // 拍摄捕获
  | 'develop'       // 篝火显影(化学嘶嘶)
  | 'rest'          // 篝火休息
  | 'click'         // UI 点击/按钮
  | 'map_select'    // 选地图节点
  | 'shop_buy'      // 商店购买
  | 'event'         // 事件选择
  | 'victory'       // 通关 stinger
  | 'defeat';       // 死亡 stinger

export type BgmPhase = 'map' | 'combat' | 'campfire' | 'shop' | 'event' | 'none';

export interface AudioSettings { volume: number; muted: boolean }  // volume 0..1

export interface AudioEngine {
  unlock(): void;                     // 首次用户手势调用,ctx.resume()
  playSfx(name: SfxName): void;       // 合成并播放(受 volume/mute 控制)
  setBgmPhase(phase: BgmPhase): void; // 切氛围床(~300ms 交叉淡出)
  setTension(t: number): void;        // 0..1;战斗中按 HP/Boss 调 LFO 速率 + lowpass cutoff
  setVolume(v: number): void;
  setMuted(m: boolean): void;
  getSettings(): AudioSettings;
  dispose(): void;
}

export function createAudio(settings?: AudioSettings): AudioEngine;
export function loadSettings(): AudioSettings;   // 读 localStorage["sa.audio"],缺省 {volume:0.6, muted:false}
export function saveSettings(s: AudioSettings): void;
```

## 3. 合成细节(WebAudio,零资产)

### SFX
短振荡器 / 噪声脉冲 + gain 包络,每个 `SfxName` 一个合成函数:

| SfxName | 合成要点 |
|---|---|
| `shutter` | 2ms 噪声脉冲(咔哒)+ 极短高正弦 — 机械快门 |
| `hit_enemy` | 噪声脉冲 + 低正弦闷击,快衰减 |
| `hit_player` | 更低、更长闷击 + 轻微失真感 |
| `block` | 短高三角闪烁 |
| `enemy_death` | 下行音高扫频 + 噪声 |
| `capture` | `shutter` + 亮 chime 尾 |
| `develop` | 滤噪嘶嘶 ~400ms(显影化学感) |
| `rest` | 短暖 tonal blip |
| `click` / `map_select` / `shop_buy` / `event` | 不同音高的短 tonal blip |
| `victory` | 升序琶音 chime |
| `defeat` | 降序低 drone |

### BGM 氛围床
层叠振荡器 + LFO + lowpass,按 `BgmPhase`:

- `combat`:低频脉冲 drone(sine ~55Hz + 幅度 LFO)。**张力缩放(B2)**:`setTension(t)` → LFO 速率 0.5→2Hz、lowpass cutoff 随 t 升高而**下移**(低血/危险 = 更闷、更紧)。
- `campfire`:暖 hum(低三角)+ 慢随机爆裂(滤噪脉冲)。
- `map`:空旷低风噪(滤噪,极低增益)。
- `shop` / `event`:极低增益持续 pad。
- `none`:停所有床。
- 阶段切换 ~300ms gain 交叉淡出,避免咔哒。

## 4. 接线点(`game.ts`,仅新增调用,不改逻辑/相位)

- click 处理器入口 → `engine.unlock()`(满足浏览器 autoplay 策略,首次手势 resume)。
- UI 按钮(结束回合 / 重启 / 序章「继续」)→ `playSfx('click')`。
- `doPlayCard`:`playSfx('shutter')`;造成伤害 → `playSfx('hit_enemy')`;获得护盾 → `playSfx('block')`。
- `doEndTurn`:玩家受击 → `playSfx('hit_player')`;敌人死亡 → `playSfx('enemy_death')`。
- `enterNode` 切到 Combat → `setBgmPhase('combat')`;地图选节点 → `playSfx('map_select')`。
- Reward 捕获 → `playSfx('capture')`。
- Campfire:`develop`/`rest` → 对应 SFX + `setBgmPhase('campfire')`。
- Shop:购买 → `playSfx('shop_buy')`;进入 → `setBgmPhase('shop')`。
- Event:选择 → `playSfx('event')`;进入 → `setBgmPhase('event')`。
- `finishCombat` 胜/负 → `playSfx('victory'/'defeat')` + `setBgmPhase('none')`。
- 重启 `resetRun` → `setBgmPhase('map')`。
- `frame()` 战斗中:`setTension(按 playerHp/maxHp + boss 标志计算 0..1)`。

> 张力计算建议:`t = clamp(1 - playerHp/playerMaxHp)`;Boss 战额外 `+0.3` 后 clamp 到 1。最终落点在实现期按手感微调。

## 5. 设置持久化 + 与「设置面板」解耦

- master gain = `volume * (muted ? 0 : 1)`,喂 SFX 与 BGM 两条总线。
- `setVolume/setMuted` 实时改 master gain + `saveSettings()` 写 `localStorage["sa.audio"]`。
- `loadSettings()` 防御式解析(坏 JSON / 缺字段 → 默认值),默认 `{volume:0.6, muted:false}`。
- **音频自带** volume/mute;后续「设置面板」子项目仅把 `engine.setVolume/setMuted/getSettings` 接到 UI。两者不互相阻塞。

## 6. 错误处理

- `createAudio()` try/catch 包 `AudioContext` 创建;失败 / 不支持 → 返回 **no-op 引擎**(所有方法空实现)。
- `playSfx` / `setBgmPhase` / `setTension` 永不抛错。
- 音频失败永不让游戏崩;最坏情况是静音(等价于现状)。

## 7. 测试计划(vitest,纯逻辑,Mock AudioContext)

注入 fake AudioContext(gain/oscillator/noise 节点桩 + `currentTime` + `resume`),**无真实音频输出断言**(不可行),断言引擎行为:

1. `loadSettings` / `saveSettings` round-trip + 默认值 + 坏 JSON 防御。
2. `unlock()` 前:`playSfx` / `setBgmPhase` 不产生任何节点(guard 生效)。
3. `unlock()` 后:每个 `SfxName` 触发 ≥1 个 oscillator/noise 启动(事件→音映射表逐项)。
4. `muted=true` → 无声(master gain 为 0 / 不产生节点)。
5. `setVolume(v)` 缩放 master gain 到预期值,且 `saveSettings` 持久化。
6. `setBgmPhase` 进出幂等:进 combat 启动床节点,出则停,重复进不叠层。
7. `setTension(t)` 把 LFO 速率 / lowpass cutoff 调到预期区间。
8. `AudioContext` 构造抛错 → `createAudio` 返回 no-op 引擎,调用不外抛。
9. `dispose()` 后再调用安全(no-op,不抛)。

集成验证靠 `tsc --noEmit` + `npm run build` + dev/Playwright 听觉核对(参照既有 Plan 验证法)。

## 8. 改动面汇总

- 新增 `src/audio.ts`、`tests/audio.test.ts`。
- 改 `src/game.ts`:实例化引擎 + 上述接线点(仅新增调用,不改既有逻辑 / 相位 / 渲染)。
- 现有 280 测试预期零回归(纯新增 + 不改逻辑)。

## 9. 验收(Done Definition)

- `npx vitest run` 全绿(原 280 + 新增 audio 测试)。
- `npx tsc --noEmit` clean;`npm run build` 通过。
- `npm run dev` 能听到:打牌快门、伤害闷击、护盾闪烁、捕获、篝火显影嘶嘶、胜负 stinger;战斗床随低血变闷;主音量/静音生效且刷新后保持。
- 提交按 writing-plans 产出的任务粒度,每个 task 经 spec + quality 双 review。
