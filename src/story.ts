import type { RunState } from './run';
import { ALL_RELICS } from './relics';
import { develop } from './exposure';
import { Card, CardType, EffectType, Rarity, TargetType } from './cards/types';

// ════════════════════════════════════════════════════════════
//  快门末世 · 叙事内容与事件数据 (T4a)
//  写作法则:展示非讲述 / 悬念收尾 / 末世摄影玄学调性 / 字数克制。
// ════════════════════════════════════════════════════════════

export interface EventChoice {
  label: string;                   // 按钮文本(短)
  apply: (run: RunState) => void;  // 直接改 run;不改 run.phase
}

export interface EventDef {
  id: string;
  title: string;     // 屏幕大标题
  prompt: string;    // 情境描写(chinese-novelist 风格)
  choices: EventChoice[];
}

// ── 序章 / 终章 ──────────────────────────────────────────────

/** 序章:定影师启程向暗房深处。(137 字) */
export const PROLOGUE = `世界在被遗忘的瞬间一寸寸褪色。你低头看一眼胸前的老相机——底片只剩半卷,快门是你唯一还信得过的东西。前方,暗房在低吼,像一卷尚未冲洗的胶片,谁也不知道显影出来会是什么。`;

/** 暗房暴君登场台词。(46 字) */
export const BOSS_INTRO = `它没有脸,整张脸是一片正在显影的底片。它抬手,空气里的光像被它攥住:「这里的现实,都已经在我的显影液里泡过了。」`;

/** 击败暗房暴君后的结语。(96 字) */
export const VICTORY_EPILOGUE = `暴君的轮廓先从边缘开始失焦,像一张泡坏的相纸。它没有倒下——只是被你的快门一格格地冲洗成空白。世界仍未复原,但有一束光,终于透过快门的缝隙,落在你掌心。`;

/** 失败结语。(95 字) */
export const DEFEAT_EPILOGUE = `快门没能在最后一刻合上。残影吞没视野,你的轮廓开始褪色——像一张曝光过度的底片,被这个世界遗忘它的方式,慢慢褪干净。没人会记得,这里曾站着一个定影师。`;

// ── 篝火独白池 ───────────────────────────────────────────────
//  火边的记忆/反思碎片,每条 ≤40 字。

export const CAMPFIRE_LINES: string[] = [
  `火光把底片烤得发烫,你不敢靠太近——怕它褪色。`,
  `显影液滴进盆里,晕开一圈深红。像谁的残影在游。`,
  `快门每响一次,你就少记得一件旧事。镜片里那张脸,你越来越认不出是谁了。`,
  `篝火旁,你擦拭相机,镜片里映出一张陌生的脸。`,
  `定影的人,最后会不会也被定进一张照片?你拨了拨柴火,没敢往下想。`,
  `远处有东西在褪色,你听见它消失时的那一声轻响。`,
];

// ── 工具:clamp HP 不致死 ─────────────────────────────────────

/** 扣血但不致死(下限 1)。 */
function damage(run: RunState, amount: number): void {
  run.hp = Math.max(1, run.hp - amount);
}
/** 回血但不超过 maxHp。 */
function heal(run: RunState, amount: number): void {
  run.hp = Math.min(run.maxHp, run.hp + amount);
}
/** 取一件尚未拥有的遗物(随机)。无可用遗物则不操作。 */
function grantRandomRelic(run: RunState, rng: () => number): void {
  const available = ALL_RELICS.filter(r => !run.relics.some(o => o.id === r.id));
  if (available.length === 0) return;
  const pick = available[Math.floor(rng() * available.length)];
  run.relics.push(pick);
}
/** 自造一张简单的攻击照片牌(漏光的街头残影)入组。 */
function pushGhostPhoto(run: RunState): void {
  const card: Card = {
    id: `photo_ghost_${run.album.length}`,
    name: '街头残影',
    description: '造成 7 点伤害。',
    cost: 1, type: CardType.Photo,
    effects: [{ type: EffectType.Damage, amount: 7 }],
    targetType: TargetType.Enemy, rarity: Rarity.Common,
    exposure: 4, maxExposure: 4,
    source: 'street_ghost',
  };
  run.deck.push(card);
}

// ── 事件池 ───────────────────────────────────────────────────

export const EVENT_POOL: EventDef[] = [

  // [0] 暗房交易 —— 必须与原 game.ts 等价(接受: hp-8 但不低于 1, films+20)
  {
    id: 'darkroom_deal',
    title: '暗房交易',
    prompt:
      `巷角的暗房挂着一块褪色的招牌。一只苍白的手从帘后伸出,摊开掌心——一枚冒着红光的底片筒。「鲜血换快门,公平交易。」它说,声音像底片在卷轴上摩擦。`,
    choices: [
      {
        label: '接受',
        apply: run => { damage(run, 8); run.films += 20; },
      },
      {
        label: '拒绝',
        apply: () => { /* 什么都不做 */ },
      },
    ],
  },

  // [1] 显影液贩子 —— 花 25 底片换 HP+显影全照片牌
  {
    id: 'developer_merchant',
    title: '显影液贩子',
    prompt:
      `一具裹着雨衣的轮廓蹲在废墟边,面前摆着三瓶浑浊的红液。「成色旧了,」它指了指你的底片袋,「但能让你活到下一次曝光。」`,
    choices: [
      {
        label: '买(花 25 底片)',
        apply: run => {
          if (run.films >= 25) {
            run.films -= 25;
            heal(run, 12);
            develop(run.deck);
          }
        },
      },
      {
        label: '走开',
        apply: () => {},
      },
    ],
  },

  // [2] 褪色的记忆 —— 弃一张牌换一件遗物(风险:削弱牌组)
  {
    id: 'faded_memory',
    title: '褪色的记忆',
    prompt:
      `墙缝里夹着一张旧照片,边角已开始褪色。一个声音说:「把你的某段记忆交给我,我给你一件能定影命运的东西。」你伸手时,指尖碰到照片——它是温的,像还留着谁的体温。`,
    choices: [
      {
        label: '献祭一张牌',
        apply: run => {
          // 弃掉 deck 中第一张非照片牌(若有),换一件随机未拥有遗物
          const idx = run.deck.findIndex(c => c.type !== CardType.Photo);
          if (idx >= 0) {
            run.deck.splice(idx, 1);
            grantRandomRelic(run, Math.random);
          }
        },
      },
      {
        label: '不献',
        apply: () => {},
      },
    ],
  },

  // [3] 过路残影 —— 免费:或得一张街头残影牌,或扣 6 血(二选一揭示风险)
  {
    id: 'passing_phantom',
    title: '过路残影',
    prompt:
      `一团半透明的残影从你身侧飘过,停在路灯下回头看你。它没有脸,却像在邀请你跟上去——巷子深处,有什么东西在闪着微光。`,
    choices: [
      {
        label: '跟上去',
        apply: run => {
          // 50/50:得一张照片牌 或 被伏击扣血
          if (Math.random() < 0.5) {
            pushGhostPhoto(run);
          } else {
            damage(run, 6);
          }
        },
      },
      {
        label: '绕开',
        apply: () => {},
      },
    ],
  },

  // [4] 曝光裂隙 —— 赌一把:大喜(HP+15 / 底片+30)或大悲(扣 10 血)
  {
    id: 'exposure_rift',
    title: '曝光裂隙',
    prompt:
      `空气裂开一道发白的缝,曝光灾变的余烬从里面漏出来,落在地上,把地砖烧出一小片空白。你听见快门在缝隙深处,反复开合——像在等你。`,
    choices: [
      {
        label: '伸手探入',
        apply: run => {
          // 赌一把:50% 大喜 / 50% 大悲,均不致死
          if (Math.random() < 0.5) {
            heal(run, 15);
            run.films += 30;
          } else {
            damage(run, 10);
          }
        },
      },
      {
        label: '封上它',
        apply: () => {},
      },
    ],
  },

];

// ── 随机选取 ─────────────────────────────────────────────────

/** 从事件池随机抽一个。注入 rng 以便测试确定性。 */
export function pickEvent(rng: () => number = Math.random): EventDef {
  const i = Math.floor(rng() * EVENT_POOL.length);
  return EVENT_POOL[Math.min(i, EVENT_POOL.length - 1)];
}

/** 从篝火独白池随机抽一句。注入 rng 以便测试确定性。 */
export function pickCampfireLine(rng: () => number = Math.random): string {
  const i = Math.floor(rng() * CAMPFIRE_LINES.length);
  return CAMPFIRE_LINES[Math.min(i, CAMPFIRE_LINES.length - 1)];
}
