import { CombatPhase } from './state';
import { startCombat, playCard, endTurn } from './combat';
import { starterDeck } from './cards/pool';
import { makeTarget } from './enemies/types';
import { render, hitTestHand, endTurnButton } from './render';

let state = startCombat(starterDeck(), [makeTarget()]);
let hoverIndex = -1;

function toCanvasCoords(canvas: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const mx = (clientX - rect.left) * (canvas.width / rect.width);
  const my = (clientY - rect.top) * (canvas.height / rect.height);
  return [mx, my];
}

export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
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
    const dt = (now - last) / 1000; // delta time 占位,Plan 5 接入动画
    last = now;
    void dt;
    render(ctx, canvas, state, hoverIndex);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
