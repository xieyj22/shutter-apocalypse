import { CombatPhase } from './state';
import { playCard, endTurn } from './combat';
import { EffectType } from './cards/types';
import { RunPhase, newRun, type RunState } from './run';
import { enterNode, finishCombat, captureChoice, skipCapture, campfireDevelop, campfireRest, takeCardReward, skipCardReward } from './nodes';
import { ALL_RELICS } from './relics';
import { reachableFrom } from './map';
import {
  hitTestHand, hitTestEnemy, endTurnButton, restartButton, enemyPositions,
  enemyRect, handCardRect, renderCombatWorld, renderCombatHud,
} from './render';
import { createFx, updateFx, drawFloats, drawFlash, spawnFloat, spawnShake, spawnFlash, shakeOffset } from './fx';
import type { FxState } from './fx';
import { createAudio, loadSettings } from './audio';
import type { AudioEngine, BgmPhase } from './audio';
import { saveRun, loadRun, clearRun } from './save';
import { loadDisplay, saveDisplay, effectiveReduceMotion, type DisplaySettings } from './display';
import { drawFocusRing } from './ui';
import { buildFocus, moveFocus, tabOrder, clampFocus, type FocusItem, type RawFocus, type Dir } from './focus';
import {
  drawMap, hitTestMap, drawReward, hitTestReward,
  drawCampfire, hitTestCampfire, drawShop, hitTestShop,
  drawEvent, hitTestEvent, drawRunEnd, SHOP_RELIC_COST,
  drawPrologueOverlay, hitTestPrologueButton, drawBossIntroBanner,
  drawSettings, hitTestSettings, settingsLayout, volumeFromX,
  settingsFocusRects, mapNodeRect, rewardFocusRect, rewardSkipRect, rewardCardChoiceRect, rewardSkipCardRect,
  campfireButtonRect, shopButtonRect, eventButtonRect, prologueButtonRect,
} from './screens';

function toCanvasCoords(canvas: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const mx = (clientX - rect.left) * (canvas.width / rect.width);
  const my = (clientY - rect.top) * (canvas.height / rect.height);
  return [mx, my];
}

function clamp01(v: number): number {
  if (Number.isNaN(v) || v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

/** 判定 run 是否进入了战斗阶段(独立函数避免 switch 窄化导致 TS 误判相位比较)。 */
function isCombatPhase(run: RunState): boolean {
  return run.phase === RunPhase.Combat;
}

/** run.phase → BGM 床相位。frame 每帧据此幂等 setBgmPhase(自愈 resume)。Record 强制穷尽。 */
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

type InputMode = 'mouse' | 'key' | 'pad';

export function startGame(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  // 顶层 FSM:run.phase 驱动渲染 + 输入分发。战斗状态生命周期绑定在 run.combat。
  let run: RunState = loadRun() ?? newRun();
  let hoverIndex = -1;
  let selectedEnemy = 0;
  const fx: FxState = createFx();
  const audio: AudioEngine = createAudio({ settings: loadSettings() });
  let settingsOpen = false;

  // 显示/无障碍偏好(reduceMotion)+ 输入/焦点状态
  let display: DisplaySettings = loadDisplay();
  let focusIndex = -1;
  let inputMode: InputMode = 'mouse';
  let timeSec = 0;
  // 手柄边沿检测
  let prevPad: boolean[] | null = null;
  let stickRepeatT = 0;

  function motionOk(): boolean {
    return !effectiveReduceMotion(display);
  }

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

    // Juice:伤害飘字 + 震屏 + 红闪 + 音效(减少动效时跳过震屏/闪屏,保留飘字)
    if (state.enemies[target]) {
      const dmg = enemyHpBefore - state.enemies[target].hp;
      if (dmg > 0) {
        const tp = enemyPositions(canvas, state.enemies.length)[target];
        spawnFloat(fx, tp.x, tp.y - 30, `-${dmg}`, '#ff7a6a', 30, 'damage');
        if (motionOk()) { spawnShake(fx, 6); spawnFlash(fx, '#ff3030', 0.22); }
        audio.playSfx('hit_enemy');
        if (state.enemies[target].hp <= 0) audio.playSfx('enemy_death');
      }
    }
    const blockGain = state.playerBlock - blockBefore;
    if (blockGain > 0) {
      spawnFloat(fx, 235, canvas.height - 70, `+${blockGain} 🛡`, '#5ac8ff', 22, 'block');
      audio.playSfx('block');
    }
    checkCombatEnd();
    commit();
  }

  /** 战斗中结束回合:敌人行动 + 受击飘字。 */
  function doEndTurn(): void {
    const state = run.combat;
    if (!state) return;
    if (run.combat && run.nodeId === run.map.boss.id && !run.bossIntroShown) {
      run.bossIntroShown = true;
    }
    const hpBefore = state.playerHp;
    endTurn(state);
    const dmg = hpBefore - state.playerHp;
    if (dmg > 0) {
      spawnFloat(fx, 235, canvas.height - 120, `-${dmg}`, '#ff5050', 32, 'damage');
      if (motionOk()) { spawnShake(fx, 10); spawnFlash(fx, '#ff0000', 0.4); }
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
      if (run.phase === RunPhase.Victory) { audio.playSfx('victory'); clearRun(); }
      else if (run.phase === RunPhase.Defeat) { audio.playSfx('defeat'); clearRun(); }
    }
  }

  // ── 焦点列表:按当前 phase/settings 构建可聚焦项 ─────────
  function buildFocusList(): FocusItem[] {
    if (settingsOpen) {
      const ids = ['volume', 'mute', 'motion', 'abandon', 'close'] as const;
      const raw: RawFocus[] = ids.map((id) => ({ id, shape: 'rect', ...settingsFocusRects(canvas, id) }));
      return buildFocus(raw);
    }
    switch (run.phase) {
      case RunPhase.Map: {
        if (!run.seenPrologue) {
          return buildFocus([{ id: 'continue', ...prologueButtonRect(canvas) }]);
        }
        const reach = reachableFrom(run.map, run.nodeId);
        return buildFocus(reach.map((n) => ({ id: n.id, shape: 'circle', ...mapNodeRect(canvas, n) })));
      }
      case RunPhase.Combat: {
        const st = run.combat;
        if (!st || st.phase !== CombatPhase.PlayerTurn) return [];
        const raw: RawFocus[] = [];
        st.hand.forEach((_, i) => raw.push({ id: `card:${i}`, ...handCardRect(st, canvas, i) }));
        st.enemies.forEach((e, i) => { if (e.hp > 0) raw.push({ id: `enemy:${i}`, ...enemyRect(canvas, st.enemies.length, i) }); });
        raw.push({ id: 'endturn', ...endTurnButton(canvas) });
        return buildFocus(raw);
      }
      case RunPhase.Reward: {
        const raw: RawFocus[] = [];
        if (!run.cardRewardTaken) {
          const choices = run.lastCardReward ?? [];
          for (let i = 0; i < choices.length; i++) raw.push({ id: `card:${i}`, ...rewardCardChoiceRect(canvas, i, choices.length) });
          raw.push({ id: 'skipCard', ...rewardSkipCardRect(canvas) });
        } else {
          const n = run.lastEnemies?.length ?? 0;
          for (let i = 0; i < n; i++) raw.push({ id: `capture:${i}`, ...rewardFocusRect(canvas, i, n) });
          raw.push({ id: 'skip', ...rewardSkipRect(canvas) });
        }
        return buildFocus(raw);
      }
      case RunPhase.Campfire:
        return buildFocus([
          { id: 'develop', ...campfireButtonRect(canvas, 'develop') },
          { id: 'rest', ...campfireButtonRect(canvas, 'rest') },
        ]);
      case RunPhase.Shop:
        return buildFocus([
          { id: 'buy', ...shopButtonRect(canvas, 'buy') },
          { id: 'leave', ...shopButtonRect(canvas, 'leave') },
        ]);
      case RunPhase.Event: {
        const cnt = run.currentEvent ? run.currentEvent.choices.length : 1;
        const raw: RawFocus[] = [];
        for (let i = 0; i < cnt; i++) raw.push({ id: `choice:${i}`, ...eventButtonRect(canvas, i) });
        return buildFocus(raw);
      }
      case RunPhase.Victory:
      case RunPhase.Defeat:
        return buildFocus([{ id: 'restart', ...restartButton(canvas) }]);
      default:
        return [];
    }
  }

  // ── 激活分发:点击 / 键盘 Enter / 手柄 A 共用同一路径(复用全部 hitTest)──
  function activateAt(mx: number, my: number): void {
    audio.unlock();
    if (settingsOpen) {
      const hit = hitTestSettings(canvas, mx, my);
      if (hit === 'close') settingsOpen = false;
      else if (hit === 'abandon') { resetRun(); settingsOpen = false; }
      else if (hit === 'mute') audio.setMuted(!audio.getSettings().muted);
      else if (hit === 'motion') { display = { ...display, reduceMotion: !display.reduceMotion }; saveDisplay(display); }
      else if (hit === 'volume') {
        const lay = settingsLayout(canvas);
        audio.setVolume(volumeFromX(mx, lay.slider.x, lay.slider.w));
      }
      return;
    }
    switch (run.phase) {
      case RunPhase.Map: {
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
        if (idx >= 0) { audio.playSfx('shutter'); doPlayCard(idx); }
        break;
      }
      case RunPhase.Reward: {
        const h = hitTestReward(canvas, run, mx, my);
        if (!h) break;
        if (h.kind === 'card') { takeCardReward(run, h.index); audio.playSfx('click'); commit(); }
        else if (h.kind === 'skipCard') { skipCardReward(run); audio.playSfx('click'); commit(); }
        else if (h.kind === 'capture') { captureChoice(run, h.index); audio.playSfx('capture'); commit(); }
        else { skipCapture(run); commit(); }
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
  }

  /** 在当前焦点项上激活(键盘 Enter / 手柄 A)。 */
  function activateFocused(): void {
    if (settingsOpen) { settingsEnter(); return; }
    const list = buildFocusList();
    const idx = clampFocus(list, focusIndex);
    if (idx >= 0) activateAt(list[idx].cx, list[idx].cy);
  }

  /** 设置面板 Enter 行为(滑条:无操作,用左右调;其余切换/执行)。 */
  function settingsEnter(): void {
    const list = buildFocusList();
    const idx = clampFocus(list, focusIndex);
    const id = idx >= 0 ? list[idx].id : '';
    if (id === 'mute') audio.setMuted(!audio.getSettings().muted);
    else if (id === 'motion') { display = { ...display, reduceMotion: !display.reduceMotion }; saveDisplay(display); }
    else if (id === 'abandon') { resetRun(); settingsOpen = false; }
    else if (id === 'close') settingsOpen = false;
  }

  /** 方向导航(键盘 / 手柄共用)。 */
  function focusMove(dir: Dir): void {
    const list = buildFocusList();
    focusIndex = moveFocus(list, clampFocus(list, focusIndex), dir);
  }

  // ── 鼠标点击 ─────────────────────────────────────────────
  canvas.addEventListener('click', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    inputMode = 'mouse';
    // 点击后让焦点跟随鼠标(便于键鼠混用)
    const list = buildFocusList();
    focusIndex = list.findIndex((it) => mx >= it.x && mx <= it.x + it.w && my >= it.y && my <= it.y + it.h);
    activateAt(mx, my);
  });

  // ── hover:仅战斗阶段生效 ─────────────────────────────────
  canvas.addEventListener('mousemove', (ev) => {
    const [mx, my] = toCanvasCoords(canvas, ev.clientX, ev.clientY);
    inputMode = 'mouse';
    if (run.phase === RunPhase.Combat && run.combat) {
      hoverIndex = hitTestHand(run.combat, canvas, mx, my);
    } else {
      hoverIndex = -1;
    }
  });

  // ── 键盘:Esc 设置 + 方向/Tab 导航 + Enter 激活 + 数字键出牌 ──
  window.addEventListener('keydown', (ev) => {
    const k = ev.key;
    if (k === 'Escape') {
      settingsOpen = !settingsOpen;
      focusIndex = -1;
      inputMode = 'key';
      ev.preventDefault();
      return;
    }
    if (settingsOpen) {
      handleSettingsKey(ev);
      return;
    }
    let dir: Dir | null = null;
    switch (k) {
      case 'ArrowLeft': case 'a': case 'A': dir = 'left'; break;
      case 'ArrowRight': case 'd': case 'D': dir = 'right'; break;
      case 'ArrowUp': case 'w': case 'W': dir = 'up'; break;
      case 'ArrowDown': case 's': case 'S': dir = 'down'; break;
    }
    if (dir) {
      inputMode = 'key';
      focusMove(dir);
      ev.preventDefault();
      return;
    }
    if (k === 'Tab') {
      inputMode = 'key';
      focusIndex = tabOrder(buildFocusList(), clampFocus(buildFocusList(), focusIndex), !ev.shiftKey);
      ev.preventDefault();
      return;
    }
    if (k === 'Enter' || k === ' ' || k === 'Spacebar') {
      inputMode = 'key';
      activateFocused();
      ev.preventDefault();
      return;
    }
    // E = 结束回合(战斗)
    if ((k === 'e' || k === 'E') && isCombatPhase(run) && run.combat?.phase === CombatPhase.PlayerTurn) {
      inputMode = 'key';
      doEndTurn();
      ev.preventDefault();
      return;
    }
    // 数字键 1-9 = 打出对应手牌(战斗)
    if (isCombatPhase(run) && run.combat?.phase === CombatPhase.PlayerTurn) {
      const num = k >= '1' && k <= '9' ? k.charCodeAt(0) - 49 : -1; // '1'→0
      if (num >= 0 && run.combat && num < run.combat.hand.length) {
        inputMode = 'key';
        doPlayCard(num);
        ev.preventDefault();
      }
    }
  });

  /** 设置面板专用键盘:左右调音量(滑条聚焦时)/否则导航;Enter 切换。 */
  function handleSettingsKey(ev: KeyboardEvent): void {
    const k = ev.key;
    const list = buildFocusList();
    const idx = clampFocus(list, focusIndex);
    const id = idx >= 0 ? list[idx].id : '';
    let dir: Dir | null = null;
    switch (k) {
      case 'ArrowUp': case 'w': case 'W': dir = 'up'; break;
      case 'ArrowDown': case 's': case 'S': dir = 'down'; break;
      case 'ArrowLeft': case 'a': case 'A': dir = 'left'; break;
      case 'ArrowRight': case 'd': case 'D': dir = 'right'; break;
    }
    if (dir) {
      inputMode = 'key';
      // 音量滑条聚焦时,左右直接微调音量
      if (id === 'volume' && (dir === 'left' || dir === 'right')) {
        audio.setVolume(clamp01(audio.getSettings().volume + (dir === 'right' ? 0.1 : -0.1)));
      } else {
        focusIndex = moveFocus(list, idx, dir);
      }
      ev.preventDefault();
      return;
    }
    if (k === 'Tab') {
      inputMode = 'key';
      focusIndex = tabOrder(list, idx, !ev.shiftKey);
      ev.preventDefault();
      return;
    }
    if (k === 'Enter' || k === ' ' || k === 'Spacebar') {
      inputMode = 'key';
      settingsEnter();
      ev.preventDefault();
    }
  }

  // ── 手柄:每帧轮询,边沿检测按钮 + 摇杆/方向键导航 ─────────
  function pollGamepad(dt: number): void {
    const nav = navigator as unknown as { getGamepads?: () => Array<{ buttons: { pressed: boolean }[]; axes: number[] } | null> };
    if (!nav.getGamepads) return;
    const pads = nav.getGamepads();
    let pad: { buttons: { pressed: boolean }[]; axes: number[] } | null = null;
    for (const p of pads) if (p) { pad = p; break; }
    if (!pad) { prevPad = null; return; }

    inputMode = 'pad';
    const btns = pad.buttons ?? [];
    const edge = (i: number): boolean => !!btns[i]?.pressed && !(prevPad ? prevPad[i] : false);

    if (edge(0)) activateFocused();                  // A = 激活
    if (edge(1) || edge(9)) { settingsOpen = !settingsOpen; focusIndex = -1; } // B / Start
    if (edge(4) || edge(5)) {                         // LB / RB = Tab
      focusIndex = tabOrder(buildFocusList(), clampFocus(buildFocusList(), focusIndex), true);
    }

    // 方向键优先,其次左摇杆
    let dir: Dir | null = null;
    if (btns[12]?.pressed) dir = 'up';
    else if (btns[13]?.pressed) dir = 'down';
    else if (btns[14]?.pressed) dir = 'left';
    else if (btns[15]?.pressed) dir = 'right';
    if (!dir) {
      const ax = pad.axes?.[0] ?? 0;
      const ay = pad.axes?.[1] ?? 0;
      const DEAD = 0.5;
      if (ay < -DEAD) dir = 'up';
      else if (ay > DEAD) dir = 'down';
      else if (ax < -DEAD) dir = 'left';
      else if (ax > DEAD) dir = 'right';
    }
    if (dir) {
      stickRepeatT -= dt;
      if (stickRepeatT <= 0) {
        focusMove(dir);
        stickRepeatT = 0.22;
      }
    } else {
      stickRepeatT = 0;
    }

    prevPad = btns.map((b) => !!b?.pressed);
  }

  // ── rAF:dt / fx / 按 phase 渲染 ─────────────────────────
  let last = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    timeSec += dt;
    updateFx(fx, dt);
    pollGamepad(dt);
    audio.setBgmPhase(bgmPhaseFor(run.phase));

    // 焦点索引随列表变化收敛(相位切换 / 手牌张数变 / 敌人死亡)
    focusIndex = clampFocus(buildFocusList(), focusIndex);

    // 震屏仅作用于「世界层」;UI 控件 / 覆盖层 / 焦点环稳定不抖。
    // 减少动效时震屏归零(系统级 prefers-reduced-motion 也尊重)。
    const off = motionOk() ? shakeOffset(fx) : { x: 0, y: 0 };

    if (run.phase === RunPhase.Combat && run.combat) {
      const c = run.combat;
      const lowHp = 1 - c.playerHp / c.playerMaxHp;
      const bossBoost = run.nodeId === run.map.boss.id ? 0.3 : 0;
      audio.setTension(Math.min(1, lowHp + bossBoost));

      ctx.save();
      ctx.translate(off.x, off.y);
      renderCombatWorld(ctx, canvas, c, selectedEnemy); // 背景 + 敌人(随世界震)
      drawFloats(ctx, fx);                              // 飘字(世界坐标)
      ctx.restore();
      // UI 层稳定不抖
      renderCombatHud(ctx, canvas, c, hoverIndex, timeSec);
      drawFlash(ctx, fx, canvas);                        // 全屏受击闪(屏幕空间,不抖)
      if (run.nodeId === run.map.boss.id && run.combat && !run.bossIntroShown) {
        drawBossIntroBanner(ctx, canvas);                // 覆盖层稳定不抖
      }
    } else {
      switch (run.phase) {
        case RunPhase.Map:
          drawMap(ctx, canvas, run, timeSec);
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

    // 焦点环:键盘 / 手柄操作时显示(鼠标操作时隐藏,避免与悬停冲突)
    drawCurrentFocus();

    if (settingsOpen) {
      drawSettings(ctx, canvas, audio.getSettings(), display);
      drawCurrentFocus(); // 设置面板内焦点环
    }
    requestAnimationFrame(frame);
  }

  function drawCurrentFocus(): void {
    if (inputMode === 'mouse') return;
    const list = buildFocusList();
    const idx = clampFocus(list, focusIndex);
    if (idx >= 0) drawFocusRing(ctx, list[idx], list[idx].shape, timeSec);
  }

  requestAnimationFrame(frame);
}
