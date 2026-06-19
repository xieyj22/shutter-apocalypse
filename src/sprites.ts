/**
 * Code-data pixel sprite system for 快门末世 (Shutter Apocalypse).
 *
 * Sprites are stored as a palette (char -> CSS color) + a string grid.
 * Transparent cells are ' ' (space) or '.' (dot); both render nothing.
 *
 * Design rules (pixel-art-sprites skill):
 *   - 4-8 colors per sprite; shared foundation palette for cohesion.
 *   - Unified top-left 45° light: highlights upper-left, shadows lower-right
 *     with cool (blue/purple) hue shift.
 *   - Hard edges, no anti-aliasing; uniform 1px dark outline (OUTLINE color).
 *   - Readable at 1x zoom — silhouette first, then detail.
 *
 * The canvas in index.html already sets `image-rendering: pixelated`,
 * so integer pixelSize scaling stays crisp.
 */

// ---------------------------------------------------------------------------
// Shared foundation palette (keeps the whole set visually consistent).
// ---------------------------------------------------------------------------

/** Shared darkest outline color (cool blue-purple), used as the 1px rim. */
const OUTLINE = '#1a1a2e';
/** Warm highlight, top-left facing the light. */
const HIGHLIGHT = '#fff0c0';
/** Cool mid-shadow for recessed areas. */
const SHADOW_COOL = '#2a2a44';
/** Neutral light gray for silhouettes / metallic reads. */
const NEUTRAL_HI = '#c0c4d0';
/** Neutral mid gray. */
const NEUTRAL_MID = '#7b8190';
/** Neutral dark gray. */
const NEUTRAL_LO = '#3a3a48';
/** Background-tinted near-black (same family as bg0 #0a0a14). */
const NEAR_BLACK = '#0e0e18';

// Re-export foundation colors so T2/T3 can reuse them for borders/accents.
export const FOUNDATION = {
  OUTLINE,
  HIGHLIGHT,
  SHADOW_COOL,
  NEUTRAL_HI,
  NEUTRAL_MID,
  NEUTRAL_LO,
  NEAR_BLACK,
} as const;

export type Palette = Record<string, string | null>;

export interface Sprite {
  readonly id: string;
  readonly w: number;
  readonly h: number;
  readonly palette: Palette;
  readonly grid: string[];
}

/**
 * Draw a sprite centered at (cx, cy), scaling each cell to pixelSize px.
 *
 * - Geometric centering with Math.round to avoid sub-pixel bleeding.
 * - ' ' and '.' are transparent (skipped, no fill).
 * - fillStyle only mutates when the active palette color changes (minor opt).
 * - Pure: reads/writes only the provided ctx.
 */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: Sprite,
  cx: number,
  cy: number,
  pixelSize: number,
): void {
  const x0 = Math.round(cx - (sprite.w * pixelSize) / 2);
  const y0 = Math.round(cy - (sprite.h * pixelSize) / 2);
  let currentColor = '';
  for (let row = 0; row < sprite.h; row++) {
    const line = sprite.grid[row];
    for (let col = 0; col < sprite.w; col++) {
      const ch = line[col];
      if (ch === ' ' || ch === '.') continue;
      const color = sprite.palette[ch];
      if (!color) continue;
      if (color !== currentColor) {
        ctx.fillStyle = color;
        currentColor = color;
      }
      ctx.fillRect(x0 + col * pixelSize, y0 + row * pixelSize, pixelSize, pixelSize);
    }
  }
}

// Helper: build a grid whose rows are guaranteed equal width via a TS assertion
// is intentionally NOT used — grids are literal so each row is auditable.

// ===========================================================================
// 16x16 ENEMY sprites
// ===========================================================================

// enemy_faded_echo — pale dissolving humanoid wraith, cyan-grey, ghostly eyes
const enemy_faded_echo: Sprite = {
  id: 'enemy_faded_echo',
  w: 16,
  h: 16,
  palette: {
    o: OUTLINE,
    s: '#6a8a9a', // cool cyan-grey shadow
    m: '#9ab4c0', // mid cyan
    h: '#d8ecf2', // pale highlight
    e: '#5fe0e0', // ghost-eye glow cyan
  },
  grid: [
    '.....oooooo.....',
    '...oossssssoo...',
    '..osmmmmmmmsso..',
    '..osmhhhmmmmsso.',
    '..osheehemmmsso.',
    '..osmeesemmmsso.',
    '..osmmmmmmmmso..',
    '...osmmmmmmso...',
    '..oosmmmmsoooo..',
    '.o.smmsmmmsso.so',
    'o.ssmmosmmsss.so',
    'o.smo..ommsso.so',
    'o.so..o.omsso.so',
    '..so..oo..sso...',
    '...o..oo..so....',
    '.....o..o.o.....',
  ],
};

// enemy_negative_wraith — dark purple body with bright inverted edge (negative)
const enemy_negative_wraith: Sprite = {
  id: 'enemy_negative_wraith',
  w: 16,
  h: 16,
  palette: {
    o: '#0a0418', // near-black purple outline
    d: '#2a1240', // dark purple body
    m: '#4a2070', // mid purple
    b: '#e0c0ff', // bright negative edge (inverted glow)
    e: '#ffe0ff', // eye glow
  },
  grid: [
    '......oooo......',
    '....oobbbboo....',
    '...obmmmmmbo....',
    '..obmmdeemmbo...',
    '..omdeeeedmoo...',
    '..omdeeemdmoo...',
    '..omddddddmoo...',
    '...ommmmmmo.....',
    '..oommmmmoooo...',
    '.obmommmombbo...',
    'obmmoommoobbbo..',
    'obmo.oom.obbbo..',
    'obmo..oo..bbo...',
    '.obo..oo..bo....',
    '..oo..oo..o.....',
    '...o..oo........',
  ],
};

// enemy_overexposed_titan — blown-out white brute with harsh halo
const enemy_overexposed_titan: Sprite = {
  id: 'enemy_overexposed_titan',
  w: 16,
  h: 16,
  palette: {
    o: '#3a3018', // dark warm outline
    h: '#fff8e0', // blown-out hot white
    m: '#f0d090', // hot midtone
    s: '#c89048', // scorched amber shadow
    e: '#ffffff', // eye flare pure white
    g: '#ffe080', // halo glow
  },
  grid: [
    '....gggggggg....',
    '...ghhhhhhhh g..',
    '..ghhmmmmmmhh g.',
    '..ghhmmmmmmhhg..',
    '.ghhmsmmssmmhgg.',
    '.ghhmseeesmmhgg.',
    '.ghhmseeeemmhhg.',
    '.ghhmmmmmmmmhgg.',
    '.ghhmmmmmmmmhgg.',
    '.ghhhmmmmmmmhhg.',
    'ogghhmmmmmhhggoo',
    'ogghhmmmmhhggooo',
    'oogghhmhhggooooo',
    '.oogghhggooooo..',
    '..ooggggoooo....',
    '...ooooooo......',
  ],
};

// enemy_lightleak_phantom — teal body with warm light-leak streaks
const enemy_lightleak_phantom: Sprite = {
  id: 'enemy_lightleak_phantom',
  w: 16,
  h: 16,
  palette: {
    o: OUTLINE,
    g: '#4ab8a0', // teal body mid
    m: '#3a9080', // teal deep midtone
    s: '#2a6a60', // teal shadow
    h: '#a0e8d0', // teal highlight
    l: '#ffb060', // warm light leak amber
    e: '#a0ffe0', // eye glow
  },
  grid: [
    '.....oooo.......',
    '...oosggsoo.....',
    '..osghhhggso....',
    '..osgeehggso....',
    '..osgeehhggso...',
    '..osggglllgso...',
    '..ossgglllgso...',
    '..ossggllllggso.',
    '..ossgglllggso..',
    '...osgggllggso..',
    '...osmmggmmso...',
    '..osgsooosgso...',
    '..osgso..osgso..',
    '..osgs....osgso.',
    '..oso......oso..',
    '...o........o...',
  ],
};

// enemy_darkroom_tyrant — boss; deep-red one-eyed horned tyrant
const enemy_darkroom_tyrant: Sprite = {
  id: 'enemy_darkroom_tyrant',
  w: 16,
  h: 16,
  palette: {
    o: '#1a0408', // near-black blood outline
    s: '#5a0d0d', // dark blood
    m: '#a01818', // mid red
    h: '#e23b3b', // blood highlight
    b: '#ff3b3b', // boss flare
    e: '#ffe040', // single burning eye
    w: '#fff0c0', // crown/horn highlight
  },
  grid: [
    'o..o..oooo..o..o',
    'oo.ooobbbboo.oo.',
    '.obbwwbbbbwwbbo.',
    '.obsbbbbbbbsbo..',
    '.obsmmmmmmmmsbo.',
    'obsmmhhhhhhmmso.',
    'obsmheeemmmmmso.',
    'obsmheeeemmmso..',
    'obsmheeemmmmso..',
    'obsmmmmmmmmmsbo.',
    '.obsmmmmmmmso...',
    '.oobsmsmmsmboo..',
    '..obbsoosbobbo..',
    '..obbo..obboo...',
    '..ooo....ooo....',
    '................',
  ],
};

// ===========================================================================
// 12x12 CARD-TYPE icons (~48x48 in card center)
// ===========================================================================

// type_attack — diagonal blade pointing up-right, red
const type_attack: Sprite = {
  id: 'type_attack',
  w: 12,
  h: 12,
  palette: {
    o: '#2a0808',
    d: '#7a1010',
    m: '#d94436', // matches C.attack
    h: '#ff8060',
    g: '#ffd0a0',
  },
  grid: [
    '............',
    '.......ggo..',
    '......gmmoo.',
    '.....gmmmo..',
    '....gmmmoo..',
    '...ommmmo...',
    '..ommmmo....',
    '.ommmmo.....',
    '.dmmmo......',
    '.oddod......',
    '..oo........',
    '............',
  ],
};

// type_skill — four-pointed star/tool, blue
const type_skill: Sprite = {
  id: 'type_skill',
  w: 12,
  h: 12,
  palette: {
    o: '#0a1830',
    d: '#1a3a70',
    m: '#3d7fd6', // matches C.skill
    h: '#7ab0ff',
    g: '#c0e0ff',
  },
  grid: [
    '............',
    '.....go.....',
    '....gmho....',
    '.d.gmmmho.d.',
    '.odmmmmmhdo.',
    '.odmmmmmhdo.',
    '.odmmmmmhdo.',
    '.d.gmmmho.d.',
    '....gmho....',
    '.....go.....',
    '............',
    '............',
  ],
};

// type_power — radiant 4-point star with core, gold
const type_power: Sprite = {
  id: 'type_power',
  w: 12,
  h: 12,
  palette: {
    o: '#2a2008',
    d: '#7a5810',
    m: '#d8a534', // matches C.power
    h: '#ffd060',
    w: '#fff8e0',
  },
  grid: [
    '............',
    '.....wo.....',
    '.....wo.....',
    '..d.mwo.m.d.',
    '.odmmwmmmod.',
    '.dmhwwwwhmd.',
    '.dmhwwwwhmd.',
    '.odmmwmmmod.',
    '..d.mwo.m.d.',
    '.....wo.....',
    '............',
    '............',
  ],
};

// type_photo — camera body with lens, purple
const type_photo: Sprite = {
  id: 'type_photo',
  w: 12,
  h: 12,
  palette: {
    o: '#1a0828',
    d: '#4a2070',
    m: '#b06bd6', // matches C.photo
    h: '#d8a0f0',
    l: '#3a1060',
    g: '#9ae0ff',
    w: '#ffffff',
  },
  grid: [
    '............',
    '..oooooooo..',
    '.odmmmmmmdo.',
    '.omhhhhhhmo.',
    '.omhlllhmo..',
    '.omhlggwmo..',
    '.omhlgghmo..',
    '.omhlllhmo..',
    '.omhhhhhhmo.',
    '.odmmmmmmdo.',
    '..oooooooo..',
    '............',
  ],
};

// ===========================================================================
// 14x14 MAP-NODE icons (~28x28 inside ⌀52 node circle)
// ===========================================================================

// node_combat — two crossed swords, X
const node_combat: Sprite = {
  id: 'node_combat',
  w: 14,
  h: 14,
  palette: {
    o: '#2a0808',
    d: '#7a1010',
    m: '#d94436',
    h: '#ff8060',
    g: '#ffd0a0',
  },
  grid: [
    '..............',
    'g...........g.',
    'mg.........gm.',
    'omg.......gmo.',
    '.omg.....gmo..',
    '..omg...gmo...',
    '...omg.gmo....',
    '....omgmo.....',
    '...omg.gmo....',
    '..omg...gmo...',
    '.omg.....gmo..',
    'omg.......gmo.',
    'mg.........gm.',
    'g...........g.',
  ],
};

// node_elite — skull with purple eye glow
const node_elite: Sprite = {
  id: 'node_elite',
  w: 14,
  h: 14,
  palette: {
    o: '#2a0408',
    s: '#5a3030',
    b: '#d8c8b0',
    h: '#fff0d8',
    e: '#b06bd6', // elite purple
    d: '#3a1018',
  },
  grid: [
    '..............',
    '...oooooooo...',
    '..ohbbbbbbho..',
    '.ohbbhhbbhbo..',
    '.obeeeeeebbo..',
    '.obeessoeebo..',
    '.obeeesoeebo..',
    '.obbbsssbbo...',
    '..odboobdo....',
    '..odbdodbdo...',
    '..odbdodbdo...',
    '...odododo....',
    '....ooooo.....',
    '..............',
  ],
};

// node_campfire — flame over logs, amber
const node_campfire: Sprite = {
  id: 'node_campfire',
  w: 14,
  h: 14,
  palette: {
    o: '#2a1408',
    w: '#5a3010',
    d: '#7a4a10', // matches amberDark
    m: '#e6a23c', // matches C.amber
    h: '#ffd24a',
    g: '#ffe8a0',
  },
  grid: [
    '..............',
    '......gg......',
    '.....ghhg.....',
    '....ghmmhg....',
    '...ghmmmmhg...',
    '..ghmmggmmhg..',
    '..hmmggggmmh..',
    '..ommggggmmo..',
    '.odmmmmmmmmdo.',
    '.owwdwwwdwwwo.',
    'owwdwdwdwdwwo.',
    'odddddddddddo.',
    '.ooooooooooo..',
    '..............',
  ],
};

// node_shop — striped canopy tent with sign, blue
const node_shop: Sprite = {
  id: 'node_shop',
  w: 14,
  h: 14,
  palette: {
    o: '#0a1830',
    d: '#1a3a70',
    m: '#3d7fd6', // matches C.shop
    h: '#7ab0ff',
    c: '#ffd060',
    s: '#2a2050',
  },
  grid: [
    '..............',
    '....cccc......',
    '..occccccco...',
    '.ocmmmmmmco...',
    'ocmmsmsmmco...',
    'ocmmsssmmco...',
    'oddddddddddo..',
    '.odhhhhhhhdo..',
    '.odhmmmmmhdo..',
    '.odhmcccmhdo..',
    '.odhmcccmhdo..',
    '.odhhhhhhhdo..',
    '.odddddddddo..',
    '..............',
  ],
};

// node_event — question mark, green
const node_event: Sprite = {
  id: 'node_event',
  w: 14,
  h: 14,
  palette: {
    o: '#082008',
    d: '#106018',
    m: '#5fe06a', // matches C.event
    h: '#a0ffa0',
    g: '#e0ffe0',
  },
  grid: [
    '..............',
    '....hhhh......',
    '...hmmmmh.....',
    '..hmmdmmhh....',
    '..hmmdmdmh....',
    '..hmmmddmh....',
    '..hmddmmmh....',
    '..hmdmmddmh...',
    '..hmmdmmmmh...',
    '..hmmddmmmh...',
    '..hmddmmmmh...',
    '...hmmmmmh....',
    '....hhhh......',
    '..............',
  ],
};

// node_boss — spiked crown with jewel, red
const node_boss: Sprite = {
  id: 'node_boss',
  w: 14,
  h: 14,
  palette: {
    o: '#2a0408',
    d: '#7a1010',
    m: '#ff3b3b', // matches C.boss
    h: '#ffb0a0',
    j: '#ffd040', // crown jewel gold
    g: '#fff0c0', // jewel gleam
  },
  grid: [
    '..............',
    'o..o..oo..o..o',
    'oj.ojommjo.jo.',
    '.ojjoommmojjo.',
    '.ojmmmmmmmojo.',
    '.ommhhhhhhmmo.',
    'ommhgjjghhmmo.',
    'ommhgjjghhmmo.',
    'ommhhhhhhhmmo.',
    '.ommddddddmmo.',
    '.odmmmmmmmmdo.',
    '..odmmmmmmdo..',
    '...oooooooo...',
    '..............',
  ],
};

// ===========================================================================
// 12x12 INTENT icons (~24x24 inside ⌀44 intent badge)
// ===========================================================================

// intent_attack — single sword, red
const intent_attack: Sprite = {
  id: 'intent_attack',
  w: 12,
  h: 12,
  palette: {
    o: '#2a0808',
    d: '#7a1010',
    m: '#ff6b6b',
    h: '#ffa080',
    g: '#ffd0c0',
  },
  grid: [
    '............',
    '.......gg...',
    '......gmmo..',
    '.....gmmoo..',
    '....gmmoo...',
    '...ommmo....',
    '..ommmo.....',
    '.odmmo......',
    '.ddmo.......',
    '.doo........',
    '............',
    '............',
  ],
};

// intent_defend — shield with crest, blue
const intent_defend: Sprite = {
  id: 'intent_defend',
  w: 12,
  h: 12,
  palette: {
    o: '#08182a',
    d: '#1a3a60',
    m: '#6bb6ff',
    h: '#a0d0ff',
    g: '#d8eaff',
    c: '#ffd060',
  },
  grid: [
    '............',
    '...oggo.....',
    '..ogmmgo....',
    '.ogmhhmgo...',
    '.omhhhhmo...',
    '.omhhchhmo..',
    '.omhhchhmo..',
    '.omhhhhhmo..',
    '.omhhhhhoo..',
    '..oddddddo..',
    '...oooooo...',
    '............',
  ],
};

// intent_charge — lightning bolt, gold
const intent_charge: Sprite = {
  id: 'intent_charge',
  w: 12,
  h: 12,
  palette: {
    o: '#2a2008',
    d: '#7a5810',
    m: '#ffd24a',
    h: '#ffe880',
    g: '#ffffd0',
  },
  grid: [
    '............',
    '....gm......',
    '...gmmo.....',
    '..gmmho.....',
    '.gmmhoo.....',
    'ommhooo.....',
    '.ommmho.....',
    '..ommmoo....',
    '...ommmoo...',
    '....ommo....',
    '.....oo.....',
    '............',
  ],
};

// intent_sleep — crescent moon with Z, cool blue
const intent_sleep: Sprite = {
  id: 'intent_sleep',
  w: 12,
  h: 12,
  palette: {
    o: '#0a1828',
    d: '#1a2a50',
    m: '#7090c0',
    h: '#a8c4e8',
    g: '#e0eaff',
    z: '#b0c8e0',
  },
  grid: [
    '............',
    '.......zg...',
    '......zmmg..',
    '.....zmmdg..',
    '....zmmddo..',
    '...zmmddoo..',
    '..ommmdddo..',
    '..omdddddo..',
    '..omddddoo..',
    '..odddddoo..',
    '...oooooo...',
    '............',
  ],
};

// ===========================================================================
// Sprite registry
// ===========================================================================

export const SPRITES: Record<string, Sprite> = {
  enemy_faded_echo,
  enemy_negative_wraith,
  enemy_overexposed_titan,
  enemy_lightleak_phantom,
  enemy_darkroom_tyrant,

  type_attack,
  type_skill,
  type_power,
  type_photo,

  node_combat,
  node_elite,
  node_campfire,
  node_shop,
  node_event,
  node_boss,

  intent_attack,
  intent_defend,
  intent_charge,
  intent_sleep,
};
