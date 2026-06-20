# 快门末世 — 设置面板 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 给音频系统加一个局内设置覆盖层:任意阶段按 `Esc` 唤出,主音量滑条 + 静音开关,经既有 `AudioEngine` 改值并持久化。

**Architecture:** 方法 A —— Engine 即仓库。`AudioEngine` 已持有 volume/mute 并持久化;面板读 `getSettings()`、写 `setVolume/setMuted`。新增 `screens.ts` 的绘制/命中函数 + `game.ts` 的 `settingsOpen` 开关位、Esc 监听、模态 click 路由、frame 叠绘。`audio.ts` 零改动。

**Tech Stack:** TypeScript(strict,ES2020)+ Vite + vitest(node 环境)+ Canvas 2D。

## Global Constraints

- **纯新增**:`audio.ts` 零改动;现有 311 测试零回归。
- **改动面**:`src/screens.ts`(新增 `settingsLayout`/`drawSettings`/`hitTestSettings`/`volumeFromX`/`inRect`)+ `src/game.ts`(接线)+ `tests/settings.test.ts`(新,仅 `volumeFromX`)。
- **设置项范围**:仅主音量 + 静音(YAGNI:不做显示/可访问性/options.ts 包装层/标题屏/分轨音量/按键重绑)。
- **入口**:`Esc` 切换局内覆盖层;模态(开启时屏蔽正常相位输入)。
- **持久化**:复用 `AudioEngine.setVolume/setMuted`(已写 `localStorage["sa.audio"]`),不另建存储。
- **类型**:`AudioSettings = {volume:number; muted:boolean}`(volume 0..1),从 `./audio` 以 `import type` 引入(避免运行期循环依赖)。
- **TDD**:`volumeFromX` 先红后绿(纯函数);`drawSettings`/`hitTestSettings`/`settingsLayout`/`game.ts` 接线走集成(`tsc` + `build` + dev),与既有 `screens.ts` 无单测的惯例一致。
- **画布**:1280×720;复用 `screens.ts` 既有 `C` 调色板与 `roundRect(ctx,x,y,w,h,r)` 辅助。

## File Structure

- `src/screens.ts`(改):新增 `SettingsLayout` 接口、`settingsLayout`、`drawSettings`、`hitTestSettings`、`volumeFromX`、模块私有 `inRect`;顶部加 `import type { AudioSettings } from './audio'`。
- `tests/settings.test.ts`(新):`volumeFromX` 纯函数测试。
- `src/game.ts`(改):`settingsOpen` 开关 + Esc keydown + 模态 click 路由 + frame 叠绘;扩 `screens` import。

---

## Task 1: `screens.ts` 设置面板绘制/命中 + `volumeFromX`(TDD 纯函数 + 集成 UI)

**Files:**
- Modify: `src/screens.ts`(顶部 import + 文件末尾追加 5 个导出/辅助)
- Test: `tests/settings.test.ts`(新)

**Interfaces:**
- Consumes: `AudioSettings`(type-only from `./audio`)、既有 `C` 调色板、`roundRect`。
- Produces: `settingsLayout(canvas)`、`drawSettings(ctx, canvas, s)`、`hitTestSettings(canvas, mx, my)`、`volumeFromX(mx, sliderX, sliderW)`。Task 2 的 `game.ts` 消费这 4 个。

- [ ] **Step 1: 写失败测试 `tests/settings.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { volumeFromX } from '../src/screens';

describe('volumeFromX', () => {
  const x = 100;
  const w = 400;
  it('左端 → 0', () => {
    expect(volumeFromX(x, x, w)).toBe(0);
  });
  it('右端 → 1', () => {
    expect(volumeFromX(x + w, x, w)).toBe(1);
  });
  it('中点 → 0.5', () => {
    expect(volumeFromX(x + w / 2, x, w)).toBe(0.5);
  });
  it('越界左 → 0(clamp)', () => {
    expect(volumeFromX(x - 50, x, w)).toBe(0);
  });
  it('越界右 → 1(clamp)', () => {
    expect(volumeFromX(x + w + 50, x, w)).toBe(1);
  });
  it('sliderW <= 0 → 0(防除零)', () => {
    expect(volumeFromX(200, x, 0)).toBe(0);
  });
});
```

- [ ] **Step 2: 运行测试,确认失败**

Run: `npx vitest run tests/settings.test.ts`
Expected: FAIL(`volumeFromX` 未从 `../src/screens` 导出)。

- [ ] **Step 3: 在 `src/screens.ts` 顶部 import 区追加类型导入**

当前(`src/screens.ts:10` 之后,即 `import { PROLOGUE, ... } from './story';` 下一行):

```ts
import { PROLOGUE, BOSS_INTRO, VICTORY_EPILOGUE, DEFEAT_EPILOGUE } from './story';
```

改为(追加一行):

```ts
import { PROLOGUE, BOSS_INTRO, VICTORY_EPILOGUE, DEFEAT_EPILOGUE } from './story';
import type { AudioSettings } from './audio';
```

- [ ] **Step 4: 在 `src/screens.ts` 文件末尾追加设置面板代码**

```ts
// ── 设置覆盖层(音频 volume/mute;engine 即仓库,这里只画 + 命中)──

export interface SettingsLayout {
  panel: { x: number; y: number; w: number; h: number };
  slider: { x: number; y: number; w: number; h: number };
  mute: { x: number; y: number; w: number; h: number };
  close: { x: number; y: number; w: number; h: number };
}

/** 面板几何(基于 canvas 尺寸,居中)。 */
export function settingsLayout(canvas: HTMLCanvasElement): SettingsLayout {
  const cw = canvas.width;
  const ch = canvas.height;
  const pw = 480;
  const ph = 280;
  const px = Math.round((cw - pw) / 2);
  const py = Math.round((ch - ph) / 2);
  return {
    panel: { x: px, y: py, w: pw, h: ph },
    slider: { x: px + 40, y: py + 120, w: pw - 80, h: 24 },
    mute: { x: px + 40, y: py + 180, w: 40, h: 40 },
    close: { x: px + pw - 56, y: py + 16, w: 40, h: 40 },
  };
}

function inRect(mx: number, my: number, r: { x: number; y: number; w: number; h: number }): boolean {
  return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
}

/** 把滑条上的点击 x 映射为 0..1 音量(clamp 到滑条范围;sliderW<=0 防 0 除)。 */
export function volumeFromX(mx: number, sliderX: number, sliderW: number): number {
  if (sliderW <= 0) return 0;
  return Math.min(1, Math.max(0, (mx - sliderX) / sliderW));
}

/** 暗背(0.6)+ 面板 + 音量滑条(轨道/填充/旋钮)+ 静音开关 + 关闭提示。 */
export function drawSettings(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, s: AudioSettings): void {
  const lay = settingsLayout(canvas);
  // 暗背
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 面板
  ctx.fillStyle = C.bg1;
  roundRect(ctx, lay.panel.x, lay.panel.y, lay.panel.w, lay.panel.h, 16); ctx.fill();
  ctx.strokeStyle = C.amberDark; ctx.lineWidth = 2;
  roundRect(ctx, lay.panel.x, lay.panel.y, lay.panel.w, lay.panel.h, 16); ctx.stroke();
  // 标题
  ctx.fillStyle = C.amber; ctx.font = 'bold 26px monospace'; ctx.textAlign = 'left';
  ctx.fillText('设置 / Settings', lay.panel.x + 40, lay.panel.y + 56);
  // 音量标签
  ctx.fillStyle = C.ink; ctx.font = '16px monospace';
  ctx.fillText(`主音量  ${Math.round(s.volume * 100)}%`, lay.slider.x, lay.slider.y - 12);
  // 滑条轨道
  ctx.fillStyle = C.bg0;
  roundRect(ctx, lay.slider.x, lay.slider.y, lay.slider.w, lay.slider.h, 8); ctx.fill();
  // 滑条填充
  const fillW = Math.max(0, lay.slider.w * s.volume);
  ctx.fillStyle = C.cyan;
  roundRect(ctx, lay.slider.x, lay.slider.y, fillW, lay.slider.h, 8); ctx.fill();
  // 旋钮
  ctx.beginPath();
  ctx.arc(lay.slider.x + fillW, lay.slider.y + lay.slider.h / 2, lay.slider.h / 2 + 4, 0, Math.PI * 2);
  ctx.fillStyle = C.ink; ctx.fill();
  // 静音开关
  ctx.fillStyle = s.muted ? C.blood : C.bg0;
  roundRect(ctx, lay.mute.x, lay.mute.y, lay.mute.w, lay.mute.h, 8); ctx.fill();
  ctx.strokeStyle = C.dim; ctx.lineWidth = 2;
  roundRect(ctx, lay.mute.x, lay.mute.y, lay.mute.w, lay.mute.h, 8); ctx.stroke();
  if (s.muted) {
    ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lay.mute.x + 10, lay.mute.y + 20);
    ctx.lineTo(lay.mute.x + 30, lay.mute.y + 20);
    ctx.stroke();
  }
  ctx.fillStyle = C.ink; ctx.font = '16px monospace'; ctx.textAlign = 'left';
  ctx.fillText(s.muted ? '静音 ON' : '静音 OFF', lay.mute.x + lay.mute.w + 16, lay.mute.y + 26);
  // 关闭提示
  ctx.fillStyle = C.dim; ctx.font = '14px monospace'; ctx.textAlign = 'center';
  ctx.fillText('Esc / 点外部:关闭', lay.panel.x + lay.panel.w / 2, lay.panel.y + lay.panel.h - 20);
  // 复位画笔状态(与既有绘制函数的复位惯例一致)
  ctx.textAlign = 'left'; ctx.lineCap = 'butt'; ctx.lineWidth = 1;
}

/**
 * 命中:'volume'|'mute'|'close'|null。
 * - 'close' = 关闭按钮 或 点在面板外(两者都关)。
 * - null = 面板内空白(无操作,不关)。
 */
export function hitTestSettings(canvas: HTMLCanvasElement, mx: number, my: number): 'volume' | 'mute' | 'close' | null {
  const lay = settingsLayout(canvas);
  if (!inRect(mx, my, lay.panel)) return 'close';
  if (inRect(mx, my, lay.close)) return 'close';
  if (inRect(mx, my, lay.slider)) return 'volume';
  if (inRect(mx, my, lay.mute)) return 'mute';
  return null;
}
```

- [ ] **Step 5: 运行 `volumeFromX` 测试,确认通过**

Run: `npx vitest run tests/settings.test.ts`
Expected: PASS(6/6)。

- [ ] **Step 6: 全量回归 + tsc + build(UI 函数靠 tsc/build 验证)**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: 全绿(原 311 + 6 settings = 317);tsc clean;build 通过。

- [ ] **Step 7: 提交**

```bash
git add src/screens.ts tests/settings.test.ts
git commit -m "feat(screens): 设置覆盖层 draw/hitTest/settingsLayout + volumeFromX 纯函数 (Task 1)"
```

---

## Task 2: `game.ts` 接线(Esc 唤出 + 模态路由 + frame 叠绘,集成)

**Files:**
- Modify: `src/game.ts`(import + 开关位 + Esc 监听 + click 模态路由 + frame 叠绘)
- 无单测(集成,靠 tsc + build + dev 听觉/视觉核对)。

**Interfaces:**
- Consumes: Task 1 的 `drawSettings`/`hitTestSettings`/`settingsLayout`/`volumeFromX`;既有 `audio.getSettings()`/`setVolume`/`setMuted`。
- Produces:游戏内可用的设置覆盖层。

> 全部**新增调用**,不改既有逻辑/相位/渲染顺序。

- [ ] **Step 1: 扩 `screens` import**

当前(`src/game.ts:14-19`):

```ts
import {
  drawMap, hitTestMap, drawReward, hitTestReward,
  drawCampfire, hitTestCampfire, drawShop, hitTestShop,
  drawEvent, hitTestEvent, drawRunEnd, SHOP_RELIC_COST,
  drawPrologueOverlay, hitTestPrologueButton, drawBossIntroBanner,
} from './screens';
```

改为(追加 4 个导入):

```ts
import {
  drawMap, hitTestMap, drawReward, hitTestReward,
  drawCampfire, hitTestCampfire, drawShop, hitTestShop,
  drawEvent, hitTestEvent, drawRunEnd, SHOP_RELIC_COST,
  drawPrologueOverlay, hitTestPrologueButton, drawBossIntroBanner,
  drawSettings, hitTestSettings, settingsLayout, volumeFromX,
} from './screens';
```

- [ ] **Step 2: 加 `settingsOpen` 开关位**

当前(`src/game.ts:44`):

```ts
  const audio: AudioEngine = createAudio({ settings: loadSettings() });
```

改为(下一行加开关):

```ts
  const audio: AudioEngine = createAudio({ settings: loadSettings() });
  let settingsOpen = false;
```

- [ ] **Step 3: click 处理器加模态路由**

当前(`src/game.ts:131-134`):

```ts
  canvas.addEventListener('click', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    audio.unlock();
    switch (run.phase) {
```

改为(在 `audio.unlock();` 与 `switch` 之间插入模态分支):

```ts
  canvas.addEventListener('click', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    audio.unlock();
    // 设置覆盖层开启时:模态接管 click(屏蔽正常相位输入)
    if (settingsOpen) {
      const hit = hitTestSettings(canvas, mx, my);
      if (hit === 'close') {
        settingsOpen = false;
      } else if (hit === 'mute') {
        audio.setMuted(!audio.getSettings().muted);
      } else if (hit === 'volume') {
        const lay = settingsLayout(canvas);
        audio.setVolume(volumeFromX(mx, lay.slider.x, lay.slider.w));
      }
      return;
    }
    switch (run.phase) {
```

- [ ] **Step 4: 加 Esc keydown 监听(在 mousemove 监听之后)**

当前(`src/game.ts:232-240`):

```ts
  // ── hover:仅战斗阶段生效 ─────────────────────────────────
  canvas.addEventListener('mousemove', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    if (run.phase === RunPhase.Combat && run.combat) {
      hoverIndex = hitTestHand(run.combat, canvas, mx, my);
    } else {
      hoverIndex = -1;
    }
  });
```

改为(在其后追加 Esc 监听):

```ts
  // ── hover:仅战斗阶段生效 ─────────────────────────────────
  canvas.addEventListener('mousemove', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    if (run.phase === RunPhase.Combat && run.combat) {
      hoverIndex = hitTestHand(run.combat, canvas, mx, my);
    } else {
      hoverIndex = -1;
    }
  });

  // ── Esc:切换设置覆盖层(canvas 默认无焦点,挂 window)──
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') settingsOpen = !settingsOpen;
  });
```

- [ ] **Step 5: frame() 末尾叠绘覆盖层**

当前(`src/game.ts:280-281`):

```ts
    ctx.restore();
    requestAnimationFrame(frame);
```

改为(在 `ctx.restore()` 之后、`requestAnimationFrame` 之前叠绘;覆盖层不受震屏偏移影响、盖在所有内容之上):

```ts
    ctx.restore();
    if (settingsOpen) {
      drawSettings(ctx, canvas, audio.getSettings());
    }
    requestAnimationFrame(frame);
```

- [ ] **Step 6: 全量回归 + tsc + build**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: 全绿(317);tsc clean;build 通过。

- [ ] **Step 7: dev 视觉/交互核对**

Run: `npm run dev`(浏览器开),核对:
- 任意阶段按 `Esc` → 弹出设置覆盖层(暗背 + 面板 + 滑条 + 静音);再按 `Esc` → 关闭。
- 开启时点地图节点/手牌/按钮**无反应**(模态);点滑条 → 音量变(可听见 BGM/SFX 大小变);点静音 → 切换 ON/OFF(无声/有声);点面板外 → 关闭。
- 改音量/静音后刷新页面 → 值保持(持久化)。
- 控制台无报错(`favicon` 404 是已知无害项)。

(若 Playwright 可用,可 headless 跑一段断言无 pageerror + 按 Esc 后 canvas 出现面板像素;否则用上面 dev 手动核对。)

- [ ] **Step 8: 提交**

```bash
git add src/game.ts
git commit -m "feat(game): 设置覆盖层接线——Esc 唤出 + 模态 click 路由 + frame 叠绘 (Task 2)"
```

---

## 全 Plan 完成标准(Done Definition)

- `npx vitest run` 全绿(原 311 + 6 settings = 317)。
- `npx tsc --noEmit` clean;`npm run build` 通过。
- `npm run dev`:Esc 唤出/关闭设置;滑条改音量、静音切换、点外部关闭均生效;刷新后值保持。
- 2 个提交(Task 1-2),每个一 task,经 spec + quality 双 review。

## 已知偏离 / 待办(记录)

- v1 滑条为「click 设值」(点哪是哪),未做按住拖动(需 `pointerDown` 状态追踪);手感不够时可在后续加,记录为可选增强。
- 显示项(全屏)/可访问性项(减少屏震/闪白)留给后续子项目(需 Electron/浏览器 API 或 fx.ts 缩减系数);现阶段面板仅音频。
- spec 里 hitTest 的 `null→关闭` 草稿在本 plan 细化为:`'close'` 同时表示「关闭按钮」和「点面板外」(都关),`null` 表示「面板内空白」(无操作不关)——更贴合「点面板外关闭、点面板内空白不关」的直觉。
