import { CombatPhase } from './state';
import { startCombat, playCard, endTurn } from './combat';
import { starterDeck } from './cards/pool';
import { randomNormalEnemy } from './enemies/data';
import { EffectType } from './cards/types';
import { render, hitTestHand, hitTestEnemy, endTurnButton, restartButton, enemyPositions } from './render';
import { createFx, updateFx, drawFx, spawnFloat, spawnShake, spawnFlash, shakeOffset } from './fx';
import type { FxState } from './fx';

function toCanvasCoords(canvas: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const mx = (clientX - rect.left) * (canvas.width / rect.width);
  const my = (clientY - rect.top) * (canvas.height / rect.height);
  return [mx, my];
}

export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  // 战斗状态生命周期绑定到 startGame 调用;「再来一局/切换战斗」在同一闭包内重新赋值。
  let state = startCombat(starterDeck(), [randomNormalEnemy()]);
  let hoverIndex = -1;
  let selectedEnemy = 0;
  const fx: FxState = createFx();

  function resetCombat(): void {
    state = startCombat(starterDeck(), [randomNormalEnemy()]);
    selectedEnemy = 0;
    hoverIndex = -1;
    fx.floats = [];
    fx.shake = 0;
    fx.flash = 0;
  }

  function doPlayCard(idx: number): void {
    const card = state.hand[idx];
    let target = selectedEnemy;
    if (card.effects.some(e => e.type === EffectType.Damage)) {
      if (state.enemies[target] && state.enemies[target].hp <= 0) {
        const firstAlive = state.enemies.findIndex(e => e.hp > 0);
        if (firstAlive >= 0) { target = firstAlive; selectedEnemy = target; }
      }
    }
    const enemyHpBefore = state.enemies[target]?.hp ?? 0;
    const blockBefore = state.playerBlock;
    const r = playCard(state, idx, target);
    if (!r.ok) return;

    // Juice:伤害飘字 + 震屏 + 红闪
    if (state.enemies[target]) {
      const dmg = enemyHpBefore - state.enemies[target].hp;
      if (dmg > 0) {
        const tp = enemyPositions(canvas, state.enemies.length)[target];
        spawnFloat(fx, tp.x, tp.y - 30, `-${dmg}`, '#ff7a6a', 30);
        spawnShake(fx, 6);
        spawnFlash(fx, '#ff3030', 0.22);
      }
    }
    const blockGain = state.playerBlock - blockBefore;
    if (blockGain > 0) {
      spawnFloat(fx, 235, canvas.height - 70, `+${blockGain} 🛡`, '#5ac8ff', 22);
    }
  }

  function doEndTurn(): void {
    const hpBefore = state.playerHp;
    endTurn(state);
    const dmg = hpBefore - state.playerHp;
    if (dmg > 0) {
      spawnFloat(fx, 235, canvas.height - 120, `-${dmg}`, '#ff5050', 32);
      spawnShake(fx, 10);
      spawnFlash(fx, '#ff0000', 0.4);
    }
  }

  canvas.addEventListener('click', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);

    // 战斗结束:点「再来一局」重开
    if (state.phase === CombatPhase.Victory || state.phase === CombatPhase.Defeat) {
      const rb = restartButton(canvas);
      if (mx >= rb.x && mx <= rb.x + rb.w && my >= rb.y && my <= rb.y + rb.h) {
        resetCombat();
      }
      return;
    }
    if (state.phase !== CombatPhase.PlayerTurn) return;

    const b = endTurnButton(canvas);
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      doEndTurn();
      return;
    }
    const ei = hitTestEnemy(state, canvas, mx, my);
    if (ei >= 0 && state.enemies[ei].hp > 0) {
      selectedEnemy = ei;
      return;
    }
    const idx = hitTestHand(state, canvas, mx, my);
    if (idx >= 0) doPlayCard(idx);
  });

  canvas.addEventListener('mousemove', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    hoverIndex = hitTestHand(state, canvas, mx, my);
  });

  let last = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    updateFx(fx, dt);
    const off = shakeOffset(fx);
    ctx.save();
    ctx.translate(off.x, off.y);
    render(ctx, canvas, state, hoverIndex, selectedEnemy);
    drawFx(ctx, fx, canvas);
    ctx.restore();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
