# 快门末世 — Electron 壳 + 打包 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 web 游戏包进 Electron,产出可双击运行的 Windows portable .exe;dev 在 Electron 窗口享 HMR。

**Architecture:** 方法 1 —— 新增 `electron/main.cjs`(主进程,dev 载 localhost:5173 / prod 载 dist/index.html)+ `electron/preload.cjs`(A 极简);`package.json` 加 `main` 字段 + `electron:dev`/`electron:build` 脚本 + electron-builder 配置(portable);`.gitignore` 加 `release/`。`src/` 零改动。镜像坑([[electron-packaging-mirror-workaround]])用 `ELECTRON_MIRROR`/`ELECTRON_BUILDER_BINARIES_MIRROR` 环境变量兜。

**Tech Stack:** Electron + electron-builder + concurrently + wait-on(devDeps);Vite(既有);CommonJS(`.cjs`,因 package.json `"type":"module"`)。

## Global Constraints

- **`src/` 零改动**:`audio.ts`/`save.ts`/`screens.ts`/`game.ts` 等渲染层不动;现有 324 测试零回归。
- **Electron 入口用 `.cjs`**:package.json 是 `"type":"module"`,故 main/preload 必须 `.cjs`(require 才工作)。
- **tsconfig `include:["src","tests"]`**:`electron/*.cjs` 不经 tsc(保持 tsc clean)。
- **镜像坑**:本机(Windows + npm 11.x + 国内网络)`.npmrc` 的 electron mirror 不生效;装机/打包必须用真正的环境变量 `ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR`(npmmirror.com)。
- **范围 A-only**:无 `window.dh` IPC(B)、无全屏(C)、无 Steam(D);portable 单文件 .exe。
- **Task 1 = 代码/配置(子代理可做,静态验证)**;**Task 2 = 装机 + GUI dev 验证 + 打包(环境/网络/GUI 依赖,控制器执行 + 用户看 GUI)**。

## File Structure

- `electron/main.cjs`(新):主进程,创 BrowserWindow + 载入分发。
- `electron/preload.cjs`(新):A 极简(注释占位;`window.dh` 桥留 B)。
- `package.json`(改):`main` 字段 + 2 脚本 + `build` 段(Task 1);devDeps 版本由 Task 2 的 `npm install` 写入。
- `.gitignore`(改):加 `release/`。

---

## Task 1: Electron 壳代码 + 配置(子代理,静态验证)

**Files:**
- Create: `electron/main.cjs`、`electron/preload.cjs`
- Modify: `package.json`(main + scripts + build 段)、`.gitignore`(release/)

**Interfaces:**
- Produces:`electron/main.cjs`(electron 入口)、`electron/preload.cjs`、`package.json` 的 `electron:dev`/`electron:build` 脚本与 `build` 配置。Task 2 装机后这些才可运行。

> 不装机(网络步骤留 Task 2)。本任务只创建/编辑文件 + 静态验证。

- [ ] **Step 1: 创建 `electron/main.cjs`**

```js
// Electron 主进程:dev 载 vite dev server(localhost:5173),prod 载 dist/index.html。
const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  } else {
    win.loadURL('http://localhost:5173');
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
```

- [ ] **Step 2: 创建 `electron/preload.cjs`**

```js
// Electron preload(A 增量极简):不暴露任何 IPC。
// window.dh 桥 + 文件双写 IPC 留待增量 B(contextBridge 在 B 引入)。
```

- [ ] **Step 3: 改 `package.json`——加 `main` 字段 + 2 脚本 + `build` 段(不加 devDeps 版本,Task 2 装)**

当前 `package.json`:

```json
{
  "name": "shutter-apocalypse",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "vite": "^5.2.0",
    "vitest": "^1.6.0"
  }
}
```

改为(加 `main` 字段、2 个 electron 脚本、`build` 段;devDeps 不在本步加):

```json
{
  "name": "shutter-apocalypse",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "electron/main.cjs",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "electron:dev": "concurrently -k \"vite\" \"wait-on http://localhost:5173 && electron .\"",
    "electron:build": "vite build && electron-builder --win portable"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "vite": "^5.2.0",
    "vitest": "^1.6.0"
  },
  "build": {
    "appId": "com.shutterapocalypse.game",
    "productName": "ShutterApocalypse",
    "directories": { "output": "release" },
    "files": ["dist/**/*", "electron/**/*"],
    "win": { "target": ["portable"] }
  }
}
```

- [ ] **Step 4: 改 `.gitignore`——加 `release/`**

当前 `.gitignore`:

```
node_modules/
dist/
.vite/
*.log
.DS_Store
```

改为(末尾加一行):

```
node_modules/
dist/
.vite/
*.log
.DS_Store
release/
```

- [ ] **Step 5: 静态验证(.cjs 语法 + tsc + 全量测试)**

Run:
```bash
node --check electron/main.cjs && echo "main.cjs OK"
node --check electron/preload.cjs && echo "preload.cjs OK"
npx tsc --noEmit && echo "tsc clean"
npx vitest run
```
Expected:`main.cjs OK`、`preload.cjs OK`、`tsc clean`、vitest **324 全绿**(渲染层未动)。`node --check` 只解析语法不解析 require,故未装 electron 也能过。

- [ ] **Step 6: 提交**

```bash
git add electron/main.cjs electron/preload.cjs package.json .gitignore
git commit -m "feat(electron): Electron 壳——main/preload + package.json(main+scripts+build 配置)+ .gitignore(release/) (Task 1)"
```

---

## Task 2: 装 electron 依赖 + dev 验证 + 打 portable .exe(控制器执行 + 用户看 GUI)

**Files:**
- Modify: `package.json`、`package-lock.json`(由 `npm install` 自动写入 devDeps 版本)

**Interfaces:**
- Consumes: Task 1 的 `electron/main.cjs`、`electron:dev`/`electron:build` 脚本、`build` 配置。

> ⚠️ 本任务**环境/网络/GUI 依赖**,不由子代理执行:装机走国内镜像(env var)、`electron:dev` 开 GUI 窗口(需肉眼确认)、打包下 nsis/winCodeSign 二进制(网络)。由控制器用 Bash 跑装机/打包,GUI 验证由用户确认。

- [ ] **Step 1: 装 electron 依赖(走镜像 env var)**

Run(控制器 Bash,可能 1-3 分钟,electron ~100MB):
```bash
cd /e/claude/shutter-apocalypse
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install -D electron electron-builder concurrently wait-on
```
Expected:4 个包装入 devDeps(npm 自动写版本到 package.json + package-lock.json),无报错。

- [ ] **Step 2: 确认 electron 二进制就位(path.txt)**

Run:
```bash
ls node_modules/electron/dist/path.txt && echo "electron binary present"
```
Expected:打印路径 + "electron binary present"。
**若 path.txt 缺失**(镜像坑:postinstall 没下二进制),补:
```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js
ls node_modules/electron/dist/path.txt && echo "electron binary present"
```

- [ ] **Step 3: dev 验证——Electron 窗口跑游戏(GUI,用户确认)**

Run(后台启,用户看窗口):
```bash
npm run electron:dev
```
Expected(concurrently 起 vite + electron):
- vite 在 5173 起来;`wait-on` 等到 5173 后 electron 开一个 1280×720 窗口。
- **窗口里渲染游戏**(标题/序章/地图 出图,无白屏);开窗口控制台(Ctrl+Shift+I)无 JS 报错(favicon 404 无害)。
- 改 `src/` 任一文件 → 窗口热更新(HMR)。
- 用户确认后关窗(或 Ctrl+C 终止 concurrently)。

> 子代理/控制器无法肉眼判 GUI;此步为**用户确认点**。若窗口白屏/报错 → 排查(main.cjs 路径 / vite 是否在 5173 / dist 未生成等)。

- [ ] **Step 4: 打 portable .exe(走镜像 env var)**

Run(控制器 Bash,可能数分钟,下 nsis/winCodeSign 二进制):
```bash
cd /e/claude/shutter-apocalypse
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ npm run electron:build
```
Expected:`vite build` 出 `dist/`;`electron-builder --win portable` 出 `release/ShutterApocalypse 0.1.0.exe`(单文件 portable)。终末打印构建耗时 + 产物路径。

- [ ] **Step 5: 验证产物**

Run:
```bash
ls -la release/*.exe
```
Expected:列出 `release/ShutterApocalypse 0.1.0.exe`(体积 ~80-150MB,portable 单文件)。**双击运行** = 完整游戏(打牌/音频/存档/Esc 设置面板 都正常;关窗退出)。此为最终用户确认点。

- [ ] **Step 6: 回归 + 提交**

Run:
```bash
npx tsc --noEmit && echo "tsc clean"
npx vitest run
```
Expected:tsc clean;vitest **324 全绿**(渲染层未动)。

```bash
git add package.json package-lock.json
git commit -m "chore(electron): 装 electron/electron-builder/concurrently/wait-on + 验证 dev + 打 portable .exe (Task 2)"
```

> 若不打算把百 MB 的 package-lock 变动纳入,也可仅提交 package.json(devDeps 版本)。但 package-lock 入库可复现,推荐提交。

---

## 全 Plan 完成标准(Done Definition)

- `npm run electron:dev` → Electron 窗口跑游戏(HMR 生效,无控制台报错)。
- `npm run electron:build`(带 `ELECTRON_BUILDER_BINARIES_MIRROR`)→ `release/ShutterApocalypse 0.1.0.exe`;双击运行完整游戏。
- `npx tsc --noEmit` clean;`npx vitest run` 324 全绿。
- 镜像坑步骤文档化(装机 `ELECTRON_MIRROR`、打包 `ELECTRON_BUILDER_BINARIES_MIRROR`)。
- 2 个提交(Task 1-2),经 spec + quality 双 review(Task 2 的 GUI/产物由用户最终确认)。

## 已知偏离 / 待办(记录)

- 仅 Windows portable;跨平台(mac/linux)/nsis 安装器留后。
- A 的 preload 极简;`window.dh` 桥 + 文件双写留 B;全屏/窗口态留 C;Steam 留 D。
- 装机/打包受本机网络与镜像坑影响;Task 2 Step 1/4 可能需重试或用户亲自跑。
- electron devDeps 版本由 Task 2 的 `npm install` 解析写入(不手填,避免版本漂移)。
