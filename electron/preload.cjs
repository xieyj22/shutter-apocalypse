// Electron preload(A 增量极简):不暴露任何 IPC。
// window.dh 桥 + 文件双写 IPC 留待增量 B(contextBridge 在 B 引入)。
