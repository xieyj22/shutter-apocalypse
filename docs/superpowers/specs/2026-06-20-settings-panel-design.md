# 快门末世 — 设置面板设计(音频 volume/mute,局内覆盖层)

> 由 brainstorming 流程产出,批准后转入 writing-plans 生成实现计划。
> 「继续做新系统」拆分的第 2 个子项目(设置面板)。第 1 个(音频)已完成并入 master。

- **日期**:2026-06-20
- **作者**:用户 + Claude(brainstorming)
- **状态**:待用户审阅
- **工作目录**:`E:\claude\shutter-apocalypse\`
- **范围**:改 `src/screens.ts` + `src/game.ts` + 新增 `tests/settings.test.ts`(纯函数)。audio.ts 零改动。现有 311 测试零回归。

---

## 1. 目标与非目标

### 目标
- 给已实现但「无 UI 可调」的音频系统加上**可见控制**:主音量滑条 + 静音开关。
- 入口:**局内覆盖层**,任意阶段按 `Esc` 唤出 / 关闭(回合制无需真暂停,纯模态遮罩)。
- 复用 `AudioEngine` 既有 `setVolume/setMuted/getSettings` 与 `localStorage["sa.audio"]` 持久化——**引擎即仓库**,面板只是 view+controller。

### 非目标(YAGNI — 明确不做)
- 标题/主菜单屏(不改 boot 流程)。
- 显示项(全屏等——需 Electron/浏览器 API,留给子项目 ④)。
- 可访问性项(减少屏震/闪白——留给以后,需 fx.ts 加缩减系数)。
- `options.ts` 聚合层(等显示/a11y 真要做再升级)。
- 分轨音量(SFX / BGM 独立)。
- 按键重绑、通用 modal 框架。

## 2. 架构:方法 A(Engine 即仓库)

经评估 3 种方法后选定:

- **A. Engine 即仓库 + `game.ts` 开关位 + `screens.ts` 覆盖层(采用)** — `AudioEngine` 已持有 volume/mute 并持久化;面板读 `getSettings()`、写 `setVolume/setMuted`。唯一新状态是循环里的 `settingsOpen: boolean`。无新模块、不污染 RunState、audio.ts 零改动。
- ~~B. 新建 `options.ts` 包装层~~ — 对「仅音频」是多余间接层(YAGNI)。**拒绝(现阶段)**。
- ~~C. 通用 modal/overlay 框架~~ — 一个面板造框架,过度工程。**拒绝**。

### 关键决策:audio.ts 零改动
Task 1 的两个 deferred 项(`dispose` 不拆 master graph;`setVolume/setMuted` 在 unlock 前 `ensureMaster`)在本子项目**不需要修**:面板经 `setVolume/setMuted` 只在(suspended)AudioContext 上建/改 GainNode,不启动 source、不发声,无 autoplay 问题;`dispose` 在游戏生命周期末才调,无 caller 路径问题。维持现状,避免回归 Task 1 已过审的行为。

## 3. 组件

### 3.1 `src/screens.ts`(新增绘制 + 命中)

```ts
export interface SettingsLayout {
  panel: { x: number; y: number; w: number; h: number };
  slider: { x: number; y: number; w: number; h: number };
  mute: { x: number; y: number; w: number; h: number };
  close: { x: number; y: number; w: number; h: number };
}

/** 面板几何(基于 canvas 尺寸,居中)。 */
export function settingsLayout(canvas: HTMLCanvasElement): SettingsLayout;

/** 暗背(0.6 黑)+ 面板框 + 音量滑条(轨道/填充/旋钮)+ 静音开关 + 「Esc:关闭」提示。 */
export function drawSettings(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, s: AudioSettings): void;

/** 命中:'volume'|'mute'|'close'|null(null = 点在面板外 → 调用方据此关闭)。 */
export function hitTestSettings(canvas: HTMLCanvasElement, mx: number, my: number): 'volume' | 'mute' | 'close' | null;
```

### 3.2 纯函数(可单测,放 `screens.ts` 或独立)

```ts
/** 把滑条上的点击 x 映射为 0..1 音量(clamp 到滑条范围)。 */
export function volumeFromX(mx: number, sliderX: number, sliderW: number): number;
// 实现:return Math.min(1, Math.max(0, (mx - sliderX) / sliderW));
```

### 3.3 `src/game.ts`(新增开关位 + Esc + 模态路由 + 叠绘)

- `let settingsOpen = false;`(与 `hoverIndex`/`selectedEnemy` 同级,在 `startGame` 内)。
- **keydown 监听**:`Esc` → `settingsOpen = !settingsOpen`(toggle)。
- **click 处理器开头**(在 `audio.unlock()` 之后、`switch (run.phase)` 之前):
  ```ts
  if (settingsOpen) {
    const hit = hitTestSettings(canvas, mx, my);
    if (hit === 'close') settingsOpen = false;
    else if (hit === 'mute') audio.setMuted(!audio.getSettings().muted);
    else if (hit === 'volume') {
      const lay = settingsLayout(canvas);
      audio.setVolume(volumeFromX(mx, lay.slider.x, lay.slider.w));
    } else if (hit === null) settingsOpen = false; // 点面板外 → 关闭
    return; // 模态:屏蔽正常相位输入
  }
  ```
- **mousemove**:`settingsOpen` 且指针在滑条上 →(可选实时预览;v1 仅 click 设值,拖动 = 按住时多次 click 由浏览器连发,够用)。
- **`frame()` 末尾**(相位渲染 + `drawFx` 之后,`ctx.restore()` 之前):若 `settingsOpen` → 画暗背 + `drawSettings(ctx, canvas, audio.getSettings())`。

> 注:`mousemove` 拖动调音量需要按住状态追踪;v1 用「click 设值」(点哪是哪),实现最简且无状态机。若手感不够,实现期可加 `pointerDown` 追踪升级为拖动——记录为可选增强,不阻塞。

## 4. 数据流

面板读 `engine.getSettings()` 渲染当前 volume/mute → 用户点/拖滑条 → `volumeFromX` 算 0..1 → `engine.setVolume(v)` → 引擎改 master gain + 写 `localStorage["sa.audio"]` → 下次唤出 / 重载仍是该值。静音同理经 `setMuted`。

## 5. 错误处理

无新增错误路径。`engine.setVolume/setMuted/getSettings` 已是安全(clamp/持久化/try-catch)。覆盖层纯绘制,不抛。

## 6. 测试计划

- **`tests/settings.test.ts`(纯函数)**:`volumeFromX` —— 边界(sliderX→0、sliderX+sliderW→1)、越界 clamp(<sliderX→0、>右端→1)、中点→0.5。
- **集成(无单测,与 `screens.ts` 既有惯例一致)**:`drawSettings`/`hitTestSettings`/`settingsLayout`/`game.ts` 路由 —— `tsc --noEmit` + `npm run build` + dev/Playwright(按 Esc 弹出、拖滑条音量变、静音切换、点外部/Esc 关闭、刷新后值保持)。
- 音频 round-trip 已在 audio Task 1 测过,不重复。

## 7. 改动面汇总

- `src/screens.ts`:新增 `settingsLayout`/`drawSettings`/`hitTestSettings`/`volumeFromX`。
- `src/game.ts`:新增 `settingsOpen` + Esc keydown + 模态 click 路由 + frame 叠绘;import `AudioSettings`(type-only)。
- `tests/settings.test.ts`:新增(volumeFromX)。
- `src/audio.ts`:**零改动**。
- 现有 311 测试预期零回归。

## 8. 验收(Done Definition)

- `npx vitest run` 全绿(原 311 + 新增 settings 用例)。
- `npx tsc --noEmit` clean;`npm run build` 通过。
- `npm run dev`:按 Esc 弹出设置覆盖层;点/拖音量滑条改变音量(可听见);静音开关生效;点面板外或再按 Esc 关闭;刷新页面后音量/静音保持。
- 提交按 writing-plans 产出的任务粒度,每个 task 经 spec + quality 双 review。
