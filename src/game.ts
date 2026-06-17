export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  let last = performance.now();
  function frame(now: number): void {
    const dt = (now - last) / 1000;
    last = now;
    void dt; // 逻辑层后续接入
    ctx.fillStyle = '#0e0e12';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#cfcfcf';
    ctx.font = '28px monospace';
    ctx.fillText('快门末世 — 战斗原型', 32, 56);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
