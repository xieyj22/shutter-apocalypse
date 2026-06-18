import { CombatPhase } from './state';
import { startCombat, playCard, endTurn } from './combat';
import { starterDeck } from './cards/pool';
import { randomNormalEnemy } from './enemies/data';
import { EffectType } from './cards/types';
import { render, hitTestHand, hitTestEnemy, endTurnButton } from './render';

function toCanvasCoords(canvas: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const mx = (clientX - rect.left) * (canvas.width / rect.width);
  const my = (clientY - rect.top) * (canvas.height / rect.height);
  return [mx, my];
}

export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  // 战斗状态生命周期绑定到 startGame 调用,而非模块加载。
  // 后续「重新开始 / 切换战斗」在同一闭包内重新赋值 state 即可,listener 只绑一次。
  let state = startCombat(starterDeck(), [randomNormalEnemy()]);
  let hoverIndex = -1;
  let selectedEnemy = 0;

  canvas.addEventListener('click', (ev) => {
    if (state.phase !== CombatPhase.PlayerTurn) return;
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);

    const b = endTurnButton(canvas);
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      endTurn(state);
      return;
    }
    // 点敌人:选中活敌人(攻击牌将作用于它)
    const ei = hitTestEnemy(state, canvas, mx, my);
    if (ei >= 0 && state.enemies[ei].hp > 0) {
      selectedEnemy = ei;
      return;
    }
    // 点手牌:打出
    const idx = hitTestHand(state, canvas, mx, my);
    if (idx >= 0) {
      const card = state.hand[idx];
      let target = selectedEnemy;
      if (card.effects.some(e => e.type === EffectType.Damage)) {
        // 攻击牌需要有效目标;若当前选中已死,回落到第一个活敌人
        if (state.enemies[target] && state.enemies[target].hp <= 0) {
          const firstAlive = state.enemies.findIndex(e => e.hp > 0);
          if (firstAlive >= 0) { target = firstAlive; selectedEnemy = target; }
        }
      }
      playCard(state, idx, target);
    }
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
    render(ctx, canvas, state, hoverIndex, selectedEnemy);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
