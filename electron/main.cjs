// Electron 主进程:dev 载 vite dev server(localhost:5173),prod 载 dist/index.html。
const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  // 让「内容区」精确为 1280×720(构造时的 width/height 含标题栏/边框,会偏小导致滚动条)。
  // 配合 index.html 的响应式 16:9 缩放,窗口可任意拉伸、画布自适应填满且无滚动条。
  win.setContentSize(1280, 720);

  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  } else {
    win.loadURL('http://localhost:5173');
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // 去掉默认 File/Edit/View 菜单栏
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
