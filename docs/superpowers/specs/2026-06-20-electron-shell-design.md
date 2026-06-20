# 快门末世 — Electron 壳 + 打包设计(Windows portable .exe)

> 由 brainstorming 流程产出,批准后转入 writing-plans 生成实现计划。
> 「继续做新系统」第 4 个子项目(Electron)的第 1 增量 **A:壳 + 打包**。①音频 ②设置面板 ③存档 已并入 master。B(文件双写)/C(全屏)/D(Steam)为后续增量。

- **日期**:2026-06-20
- **作者**:用户 + Claude(brainstorming)
- **状态**:待用户审阅
- **工作目录**:`E:\claude\shutter-apocalypse\`
- **范围**:新增 `electron/main.cjs` + `electron/preload.cjs`;改 `package.json`(main 字段 + devDeps + 脚本 + electron-builder 配置)、`.gitignore`(release/)。**`src/` 零改动**(A 不碰渲染层)。现有 324 测试零回归。

---

## 1. 目标与非目标

### 目标
- 把现有 web 游戏(Vite + Canvas)包进 **Electron**,产出可双击运行的 **Windows portable .exe**(免安装单文件)。
- dev:`npm run electron:dev` 在 Electron 窗口跑游戏、享 vite HMR。
- prod:`npm run electron:build` 出 `release/*.exe`,双击即玩(音频/存档/localStorage 在 Electron userData 下照常工作)。
- 处理本机已知镜像坑([[electron-packaging-mirror-workaround]])。

### 非目标(YAGNI — 留后续增量)
- **B 文件存档双写**(`window.dh` IPC 桥 + save.ts 写真实文件)——留 B。
- **C 全屏 / 窗口态记忆 / 去菜单增强**——留 C(A 仅基础窗口)。
- **D Steam**(成就/云存档 greenworks)——留 D。
- 自动更新、代码签名、跨平台(mac/linux)打包、nsis 安装器、`electron-vite` 工具链替换。

## 2. 架构:方法 1(electron + electron-builder + concurrently/wait-on)

经评估 3 种方法后选定:

- **1.(采用)** 见上。复用既有 vite build,最小新概念,镜像坑隔离在装机步骤。
- ~~2. electron-vite~~ — 一体化工具,但重塑 vite 构建链、更重,二进制下载坑照样有。**拒绝**。
- ~~3. Tauri~~ — 换运行时/打包,破坏 spec 的 Electron 选型 + darkhollow 复用 + Steam 依赖。**拒绝**。

### 关键约束:镜像坑(Windows + npm 11.x + 国内网络)
`.npmrc` 的 `electron_mirror`/`electron_builder_binaries_mirror` **不生效**(新版 npm 不把非标准 config key 注入为环境变量)。必须用**真正的环境变量**:
- electron 二进制:`ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`
- electron-builder 二进制(nsis/winCodeSign):`ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`
- 补 electron 二进制(path.txt 缺时):`ELECTRON_MIRROR=... node node_modules/electron/install.js`

> 这些是环境/网络步骤,实现期装机可能需用户亲自执行一次。

## 3. 组件

### 3.1 `electron/main.cjs`(新,CommonJS)
- `app.whenReady()` → 创 `BrowserWindow`(1280×720,`webPreferences.preload` 指向 `preload.cjs`)。
- 载入:`app.isPackaged ? loadFile(path.join(__dirname,'..','dist','index.html')) : loadURL('http://localhost:5173')`。
- 生命周期:`window-all-closed` → 非 darwin `app.quit()`;`activate` → 无窗则重建(mac 习惯,A 顺带)。
- 无自定义菜单(A 用默认;C 增量再去菜单)。

### 3.2 `electron/preload.cjs`(新,极简)
- A 不需要任何 IPC。仅 `// preload:window.dh 桥 + IPC 留增量 B`。可选 `contextBridge` 占位。保持最小,避免过度暴露。

### 3.3 `package.json`(改)
- 加 `"main": "electron/main.cjs"`(electron 入口)。
- devDependencies(新增):`electron`、`electron-builder`、`concurrently`、`wait-on`。
- scripts(新增):
  - `"electron:dev": "concurrently -k \"vite\" \"wait-on http://localhost:5173 && electron .\""`
  - `"electron:build": "vite build && electron-builder --win portable"`
- `build` 段(electron-builder 配置,放 package.json):
  ```json
  "build": {
    "appId": "com.shutterapocalypse.game",
    "productName": "ShutterApocalypse",
    "directories": { "output": "release" },
    "files": ["dist/**/*", "electron/**/*"],
    "win": { "target": ["portable"] }
  }
  ```

### 3.4 `.gitignore`(改)
- 加 `release/`(electron-builder 产物)。`dist/`、`node_modules/` 已忽略。

## 4. 数据流 / 运行
- **dev**:`vite`(5173,HMR)↔ `electron .`(主进程)→ BrowserWindow 载 `localhost:5173`。改 src 即热更。
- **prod**:`vite build` → `dist/`(renderer);`electron-builder --win portable` 把 `dist/ + electron/main.cjs + preload.cjs` 打成 `release/ShutterApocalypse <ver>.exe`(单文件 portable)。双击 → 主进程载 `dist/index.html`(file://)→ 游戏跑。
- Electron 的 localStorage 落在 `app.getPath('userData')`,故 ③ 存档在 .exe 里照常持久(刷新/重启保留)。

## 5. 错误处理
- 主进程标准生命周期(window-all-closed/activate)。
- dev:`wait-on` 等 5173 起来再启 electron,避免载空 URL;载失败显示 Electron 默认错误页(不崩)。
- prod:file:// 载 dist/index.html,路径由 `app.isPackaged` 判定,稳定。
- 装机/打包的二进制下载失败 → 由镜像坑的 env var 步骤兜(显式 ELECTRON_MIRROR / ELECTRON_BUILDER_BINARIES_MIRROR)。

## 6. 测试(集成,无单测——纯基建)
- `npm run electron:dev` → Electron 窗口打开、渲染游戏(canvas 出图、开控制台无报错;favicon 404 无害)。
- `npm run electron:build` → 产出 `release/*-portable.exe`(文件存在、体积合理 ~百 MB);双击运行 = 完整游戏(打牌/音频/存档/设置面板/Esc 都正常)。
- `npx tsc --noEmit` 仍 clean(main/preload 是 .cjs,不经 tsc;src 未改)。
- `npx vitest run` 仍 324 全绿(渲染层未动)。

## 7. 改动面
- 新增 `electron/main.cjs`、`electron/preload.cjs`。
- 改 `package.json`(main + devDeps + 2 脚本 + build 段)、`.gitignore`(release/)。
- `src/**`、`audio.ts`、`save.ts`、`screens.ts`、`game.ts`:**零改动**。
- 现有 324 测试预期零回归。

## 8. 验收(Done Definition)
- `npm run electron:dev` 在 Electron 窗口跑起游戏(HMR 生效,无控制台报错)。
- `npm run electron:build` 产出 `release/*.exe`;双击运行完整游戏,关窗退出。
- `npx tsc --noEmit` clean;`npx vitest run` 324 全绿。
- 镜像坑步骤文档化(装机/打包命令带 env var)。
- 提交按 writing-plans 产出的任务粒度,每个 task 经 spec + quality 双 review。

## 9. 已知偏离 / 待办
- 仅 Windows portable(跨平台/nsis 留后)。
- A 的 preload 极简;`window.dh` 桥 + 文件双写留 B。
- 全屏/窗口态/去菜单留 C;Steam 留 D。
- 装机/打包受本机网络与镜像坑影响,实现期可能需用户亲自跑一次 `ELECTRON_MIRROR=... npm i` 与 `ELECTRON_BUILDER_BINARIES_MIRROR=... npm run electron:build`。
