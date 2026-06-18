import { CombatPhase } from './state';
import { startCombat, playCard, endTurn } from './combat';
import { starterDeck } from './cards/pool';
import { makeTarget } from './enemies/types';
import { render, hitTestHand, endTurnButton } from './render';

function toCanvasCoords(canvas: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const mx = (clientX - rect.left) * (canvas.width / rect.width);
  const my = (clientY - rect.top) * (canvas.height / rect.height);
  return [mx, my];
}

export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  // 战斗状态生命周期绑定到 startGame 调用,而非模块加载。
  // 后续「重新开始 / 切换战斗」在同一闭包内重新赋值 state 即可,
  // listener 只绑一次,不会叠加多套。
  let state = startCombat(starterDeck(), [makeTarget()]);
  let hoverIndex = -1;

  canvas.addEventListener('click', (ev) => {
    if (state.phase !== CombatPhase.PlayerTurn) return;
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);

    const b = endTurnButton(canvas);
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      endTurn(state);
      return;
    }
    const idx = hitTestHand(state, canvas, mx, my);
    if (idx >= 0) playCard(state, idx, 0);
  });

  canvas.addEventListener('mousemove', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    hoverIndex = hitTestHand(state, canvas, mx, my);
  });

  let last = performance.now();
  function frame(now: number): void {
    const dt = (now - last) / 1000; // delta time 占位,P2 接入动画
    last = now;
    void dt;
    render(ctx, canvas, state, hoverIndex);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
