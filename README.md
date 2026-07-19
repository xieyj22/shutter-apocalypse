# Shutter Apocalypse

基于 HTML5 Canvas 的卡牌构建肉鸽（deck-building roguelike）原型。在一格格「胶片长廊」地图里推进，靠牌组与状态效果打赢每一场遭遇。

## 玩法要素

- **牌组构建**：曝光牌池、战后三选一补强
- **状态系统**：易伤 / 虚弱 / 力量 / 灼烧等状态效果与伤害计算公式
- **像素胶片长廊**：节点化地图，敌人 / 节点类型 / 意图可视化（`sprite-paint.ts` 形状原语绘制器）
- **手感与系统**：伤害分级、特效、音频、设置面板、存档

## 技术栈

- **渲染**：原生 Canvas 2D + TypeScript
- **构建**：Vite
- **外壳**：Electron 42 + electron-builder（Windows portable）
- **测试**：Vitest

## 目录

```
shutter-apocalypse/
├── src/
│   ├── main.ts                              # 入口与主循环
│   ├── game.ts / run.ts / state.ts          # 运行与状态
│   ├── combat.ts / exposure.ts              # 战斗与牌
│   ├── cards/ / enemies/                    # 牌与敌人数据
│   ├── map.ts / nodes.ts                    # 胶片长廊地图
│   ├── relics.ts                            # 遗迹
│   ├── sprite-paint.ts / sprites.ts         # 像素绘制
│   ├── audio.ts / fx.ts / ui.ts / screens.ts
│   └── story.ts / save.ts
├── electron/          # Electron 外壳
└── tests/
```

## 开发

```bash
npm install
npm run dev            # Web 开发
npm run electron:dev   # Electron 开发
npm run build          # 构建
npm test               # 测试
npm run electron:build # 打包 Windows portable
```

## License

[MIT](./LICENSE)
