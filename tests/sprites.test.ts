import { describe, it, expect } from 'vitest';
import { SPRITES, Sprite, drawSprite } from '../src/sprites';

describe('SPRITES — data invariants', () => {
  const EXPECTED_IDS = [
    // enemies (16x16)
    'enemy_faded_echo',
    'enemy_negative_wraith',
    'enemy_overexposed_titan',
    'enemy_lightleak_phantom',
    'enemy_darkroom_tyrant',
    // card types (12x12)
    'type_attack',
    'type_skill',
    'type_power',
    'type_photo',
    // map nodes (14x14)
    'node_combat',
    'node_elite',
    'node_campfire',
    'node_shop',
    'node_event',
    'node_boss',
    // intents (12x12)
    'intent_attack',
    'intent_defend',
    'intent_charge',
    'intent_sleep',
  ] as const;

  it('has exactly the 19 expected sprite ids', () => {
    const ids = Object.keys(SPRITES).sort();
    expect(ids).toEqual([...EXPECTED_IDS].sort());
  });

  for (const id of EXPECTED_IDS) {
    describe(`sprite "${id}"`, () => {
      const sprite: Sprite = SPRITES[id];

      it('grid row count matches h', () => {
        expect(sprite.grid.length).toBe(sprite.h);
      });

      it('every grid row has width w', () => {
        for (const row of sprite.grid) {
          expect(row.length).toBe(sprite.w);
        }
      });

      it('every non-transparent char is in palette', () => {
        const transparent = new Set([' ', '.']);
        const used = new Set<string>();
        for (const row of sprite.grid) {
          for (const ch of row) {
            if (!transparent.has(ch)) used.add(ch);
          }
        }
        for (const ch of used) {
          expect(sprite.palette, `char "${ch}" used but not in palette`).toHaveProperty(ch);
          expect(sprite.palette[ch], `char "${ch}" maps to null/undefined`).toBeTruthy();
        }
      });

      it('palette has no duplicate color values', () => {
        const seen = new Map<string, string>(); // color -> first key
        for (const [key, color] of Object.entries(sprite.palette)) {
          if (color == null) continue;
          if (seen.has(color)) {
            throw new Error(
              `duplicate color "${color}" between keys "${seen.get(color)}" and "${key}"`,
            );
          }
          seen.set(color, key);
        }
      });

      it('has at least one non-transparent pixel', () => {
        const transparent = new Set([' ', '.']);
        let nonEmpty = false;
        for (const row of sprite.grid) {
          for (const ch of row) {
            if (!transparent.has(ch) && sprite.palette[ch]) {
              nonEmpty = true;
              break;
            }
          }
        }
        expect(nonEmpty).toBe(true);
      });

      it('palette uses between 4 and 8 colors', () => {
        const count = Object.values(sprite.palette).filter(
          (c) => c != null && c !== '',
        ).length;
        expect(count).toBeGreaterThanOrEqual(4);
        expect(count).toBeLessThanOrEqual(8);
      });
    });
  }
});

describe('drawSprite', () => {
  it('is a pure function (no global state) that calls fillRect per pixel', () => {
    const calls: { x: number; y: number; w: number; h: number; fill: string }[] = [];
    const fakeCtx = {
      fillRect(x: number, y: number, w: number, h: number) {
        calls.push({ x, y, w, h, fill: (this as any).fillStyle });
      },
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D;

    const sprite: Sprite = {
      id: 'test',
      w: 2,
      h: 2,
      palette: { a: '#ff0000', b: '#00ff00' },
      grid: ['ab', ' a'],
    };
    // pixelSize 2 -> 4x4 px region centered at (10,10)
    // x0 = round(10 - 2*2/2) = 8, y0 = 8
    drawSprite(fakeCtx, sprite, 10, 10, 2);
    // grid: row0='ab', row1=' a' -> (0,0)=a, (1,0)=b, (0,1)=space(skip), (1,1)=a
    // x0=round(10-2)=8, y0=8; pixelSize 2
    expect(calls.length).toBe(3);
    expect(calls[0]).toEqual({ x: 8, y: 8, w: 2, h: 2, fill: '#ff0000' }); // a
    expect(calls[1]).toEqual({ x: 10, y: 8, w: 2, h: 2, fill: '#00ff00' }); // b
    expect(calls[2]).toEqual({ x: 10, y: 10, w: 2, h: 2, fill: '#ff0000' }); // a at (1,1)
  });

  it('treats both space and dot as transparent', () => {
    const calls: number[] = [];
    const fakeCtx = {
      fillRect(x: number, y: number, w: number, h: number) {
        calls.push(x + y + w + h);
      },
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D;
    const sprite: Sprite = {
      id: 't',
      w: 3,
      h: 1,
      palette: { a: '#fff' },
      grid: ['a.a'],
    };
    drawSprite(fakeCtx, sprite, 0, 0, 1);
    // x = round(0 - 3/2) = -2 -> pixels at x=-2 (a), x=-1 (.), x=0 (a)
    expect(calls.length).toBe(2);
  });
});
