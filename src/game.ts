import { CombatPhase } from './state';
import { playCard, endTurn } from './combat';
import { EffectType } from './cards/types';
import { RunPhase, newRun, type RunState } from './run';
import { enterNode, finishCombat, captureChoice, skipCapture, campfireDevelop, campfireRest } from './nodes';
import { ALL_RELICS } from './relics';
import {
  render, hitTestHand, hitTestEnemy, endTurnButton, restartButton, enemyPositions,
} from './render';
import { createFx, updateFx, drawFx, spawnFloat, spawnShake, spawnFlash, shakeOffset } from './fx';
import type { FxState } from './fx';
import { createAudio, loadSettings } from './audio';
import type { AudioEngine, BgmPhase } from './audio';
import { saveRun, loadRun, clearRun } from './save';
import {
  drawMap, hitTestMap, drawReward, hitTestReward,
  drawCampfire, hitTestCampfire, drawShop, hitTestShop,
  drawEvent, hitTestEvent, drawRunEnd, SHOP_RELIC_COST,
  drawPrologueOverlay, hitTestPrologueButton, drawBossIntroBanner,
  drawSettings, hitTestSettings, settingsLayout, volumeFromX,
} from './screens';

function toCanvasCoords(canvas: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const mx = (clientX - rect.left) * (canvas.width / rect.width);
  const my = (clientY - rect.top) * (canvas.height / rect.height);
  return [mx, my];
}

/** 判定 run 是否进入了战斗阶段(独立函数避免 switch 窄化导致 TS 误判相位比较)。 */
function isCombatPhase(run: RunState): boolean {
  return run.phase === RunPhase.Combat;
}

/** run.phase → BGM 床相位。frame 每帧据此幂等 setBgmPhase(自愈 resume)。Record 强制穷尽(新增 RunPhase 编译期报错)。 */
const BGM_BY_PHASE: Record<RunPhase, BgmPhase> = {
  [RunPhase.Map]: 'map',
  [RunPhase.Combat]: 'combat',
  [RunPhase.Reward]: 'none',
  [RunPhase.Campfire]: 'campfire',
  [RunPhase.Shop]: 'shop',
  [RunPhase.Event]: 'event',
  [RunPhase.Victory]: 'none',
  [RunPhase.Defeat]: 'none',
};
function bgmPhaseFor(phase: RunPhase): BgmPhase {
  return BGM_BY_PHASE[phase];
}

export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  // 顶层 FSM:run.phase 驱动渲染 + 点击分发。战斗状态生命周期绑定在 run.combat。
  let run: RunState = loadRun() ?? newRun();
  let hoverIndex = -1;
  let selectedEnemy = 0;
  const fx: FxState = createFx();
  const audio: AudioEngine = createAudio({ settings: loadSettings() });
  let settingsOpen = false;

  function resetRun(): void {
    run = newRun();
    selectedEnemy = 0;
    hoverIndex = -1;
    fx.floats = [];
    fx.shake = 0;
    fx.flash = 0;
    commit();
  }

  /** 自动存档:非终态才写 localStorage。每次 run 变动后调。 */
  function commit(): void {
    if (run.phase !== RunPhase.Victory && run.phase !== RunPhase.Defeat) saveRun(run);
  }

  /** 战斗中打出手牌第 idx 张:自动选活敌 + Juice 飘字/震屏/红闪。 */
  function doPlayCard(idx: number): void {
    const state = run.combat;
    if (!state) return;
    // Boss 登场横幅:玩家首次行动时消失
    if (run.combat && run.nodeId === run.map.boss.id && !run.bossIntroShown) {
      run.bossIntroShown = true;
    }
    const card = state.hand[idx];
    if (!card) return;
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
    audio.playSfx('shutter');

    // Juice:伤害飘字 + 震屏 + 红闪 + 音效
    if (state.enemies[target]) {
      const dmg = enemyHpBefore - state.enemies[target].hp;
      if (dmg > 0) {
        const tp = enemyPositions(canvas, state.enemies.length)[target];
        spawnFloat(fx, tp.x, tp.y - 30, `-${dmg}`, '#ff7a6a', 30);
        spawnShake(fx, 6);
        spawnFlash(fx, '#ff3030', 0.22);
        audio.playSfx('hit_enemy');
        if (state.enemies[target].hp <= 0) audio.playSfx('enemy_death');
      }
    }
    const blockGain = state.playerBlock - blockBefore;
    if (blockGain > 0) {
      spawnFloat(fx, 235, canvas.height - 70, `+${blockGain} 🛡`, '#5ac8ff', 22);
      audio.playSfx('block');
    }
    checkCombatEnd();
    commit();
  }

  /** 战斗中结束回合:敌人行动 + 受击飘字。 */
  function doEndTurn(): void {
    const state = run.combat;
    if (!state) return;
    // Boss 登场横幅:玩家首次行动(结束回合)时消失
    if (run.combat && run.nodeId === run.map.boss.id && !run.bossIntroShown) {
      run.bossIntroShown = true;
    }
    const hpBefore = state.playerHp;
    endTurn(state);
    const dmg = hpBefore - state.playerHp;
    if (dmg > 0) {
      spawnFloat(fx, 235, canvas.height - 120, `-${dmg}`, '#ff5050', 32);
      spawnShake(fx, 10);
      spawnFlash(fx, '#ff0000', 0.4);
      audio.playSfx('hit_player');
    }
    checkCombatEnd();
    commit();
  }

  /** 战斗胜负结算:把 CombatPhase 切到 Reward/Victory/Defeat。 */
  function checkCombatEnd(): void {
    const c = run.combat;
    if (c && (c.phase === CombatPhase.Victory || c.phase === CombatPhase.Defeat)) {
      finishCombat(run);
      // BGM 由 frame() 帧驱动按 run.phase 设;终态清档(不再恢复)。
      if (run.phase === RunPhase.Victory) { audio.playSfx('victory'); clearRun(); }
      else if (run.phase === RunPhase.Defeat) { audio.playSfx('defeat'); clearRun(); }
    }
  }

  // ── 点击分发 ─────────────────────────────────────────────
  canvas.addEventListener('click', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    audio.unlock();
    // 设置覆盖层开启时:模态接管 click(屏蔽正常相位输入)
    if (settingsOpen) {
      const hit = hitTestSettings(canvas, mx, my);
      if (hit === 'close') {
        settingsOpen = false;
      } else if (hit === 'abandon') {
        resetRun();
        settingsOpen = false;
      } else if (hit === 'mute') {
        audio.setMuted(!audio.getSettings().muted);
      } else if (hit === 'volume') {
        const lay = settingsLayout(canvas);
        audio.setVolume(volumeFromX(mx, lay.slider.x, lay.slider.w));
      }
      return;
    }
    switch (run.phase) {
      case RunPhase.Map: {
        // 序章未关闭时:只响应「继续」按钮,不让点节点
        if (!run.seenPrologue) {
          if (hitTestPrologueButton(canvas, mx, my)) {
            run.seenPrologue = true;
            audio.playSfx('click');
            commit();
          }
          return;
        }
        const id = hitTestMap(run, canvas, mx, my);
        if (id) {
          audio.playSfx('map_select');
          enterNode(run, id);
          if (isCombatPhase(run)) selectedEnemy = 0;
          commit();
        }
        break;
      }
      case RunPhase.Combat: {
        const state = run.combat;
        if (!state) return;
        // 仅玩家回合响应(胜负已由 finishCombat 切走,不在此处理 restart)
        if (state.phase !== CombatPhase.PlayerTurn) return;
        const b = endTurnButton(canvas);
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
          audio.playSfx('click');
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
        break;
      }
      case RunPhase.Reward: {
        const h = hitTestReward(canvas, run, mx, my);
        if (!h) break;
        if (h.kind === 'capture') { captureChoice(run, h.index); audio.playSfx('capture'); }
        else skipCapture(run);
        commit();
        break;
      }
      case RunPhase.Campfire: {
        const a = hitTestCampfire(canvas, mx, my);
        if (a === 'develop') { campfireDevelop(run); audio.playSfx('develop'); }
        else if (a === 'rest') { campfireRest(run); audio.playSfx('rest'); }
        commit();
        break;
      }
      case RunPhase.Shop: {
        const h = hitTestShop(canvas, run, mx, my);
        if (!h) break;
        if (h.kind === 'buy') {
          const offer = ALL_RELICS.find(r => !run.relics.some(o => o.id === r.id));
          if (offer && run.films >= SHOP_RELIC_COST) {
            run.films -= SHOP_RELIC_COST;
            run.relics.push(offer);
            audio.playSfx('shop_buy');
          }
        } else {
          run.phase = RunPhase.Map;
        }
        commit();
        break;
      }
      case RunPhase.Event: {
        const i = hitTestEvent(canvas, run, mx, my);
        if (i === null) break;
        audio.playSfx('event');
        if (run.currentEvent && run.currentEvent.choices[i]) {
          // apply 只改数据;phase 由这里在 apply 后设
          run.currentEvent.choices[i].apply(run);
        }
        run.currentEvent = null;
        run.phase = RunPhase.Map;
        commit();
        break;
      }
      case RunPhase.Victory:
      case RunPhase.Defeat: {
        const rb = restartButton(canvas);
        if (mx >= rb.x && mx <= rb.x + rb.w && my >= rb.y && my <= rb.y + rb.h) {
          audio.playSfx('click');
          resetRun();
        }
        break;
      }
      default:
        break;
    }
  });

  // ── hover:仅战斗阶段生效 ─────────────────────────────────
  canvas.addEventListener('mousemove', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    if (run.phase === RunPhase.Combat && run.combat) {
      hoverIndex = hitTestHand(run.combat, canvas, mx, my);
    } else {
      hoverIndex = -1;
    }
  });

  // ── Esc:切换设置覆盖层(canvas 默认无焦点,挂 window)──
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') settingsOpen = !settingsOpen;
  });

  // ── rAF:dt / fx / 按 phase 渲染 ─────────────────────────
  let last = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    updateFx(fx, dt);
    audio.setBgmPhase(bgmPhaseFor(run.phase));
    const off = shakeOffset(fx);
    ctx.save();
    ctx.translate(off.x, off.y);

    if (run.phase === RunPhase.Combat && run.combat) {
      const c = run.combat;
      const lowHp = 1 - c.playerHp / c.playerMaxHp;
      const bossBoost = run.nodeId === run.map.boss.id ? 0.3 : 0;
      audio.setTension(Math.min(1, lowHp + bossBoost));
      render(ctx, canvas, run.combat, hoverIndex, selectedEnemy);
      drawFx(ctx, fx, canvas);
      // Boss 登场横幅:仅在 Boss 战斗中且尚未显示过时叠加
      if (run.nodeId === run.map.boss.id && run.combat && !run.bossIntroShown) {
        drawBossIntroBanner(ctx, canvas);
      }
    } else {
      switch (run.phase) {
        case RunPhase.Map:
          drawMap(ctx, canvas, run);
          // 序章覆盖层:首次进 Map 且未展示时叠加
          if (!run.seenPrologue) drawPrologueOverlay(ctx, canvas);
          break;
        case RunPhase.Reward: drawReward(ctx, canvas, run); break;
        case RunPhase.Campfire: drawCampfire(ctx, canvas, run); break;
        case RunPhase.Shop: drawShop(ctx, canvas, run); break;
        case RunPhase.Event: drawEvent(ctx, canvas, run); break;
        case RunPhase.Victory:
        case RunPhase.Defeat: drawRunEnd(ctx, canvas, run); break;
        default: break;
      }
    }

    ctx.restore();
    if (settingsOpen) {
      drawSettings(ctx, canvas, audio.getSettings());
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
