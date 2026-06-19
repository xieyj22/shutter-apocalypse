import { describe, it, expect } from 'vitest';
import { IntentType, intentForTurn } from '../../src/enemies/intent';
import type { BehaviorScript } from '../../src/enemies/intent';

describe('intentForTurn', () => {
  it('按回合线性返回意图序列', () => {
    const b: BehaviorScript = {
      intents: [
        { type: IntentType.Attack, amount: 6 },
        { type: IntentType.Defend, amount: 5 },
      ],
    };
    expect(intentForTurn(b, 0)).toEqual({ type: IntentType.Attack, amount: 6 });
    expect(intentForTurn(b, 1)).toEqual({ type: IntentType.Defend, amount: 5 });
  });

  it('超过序列长度时取模循环', () => {
    const b: BehaviorScript = {
      intents: [
        { type: IntentType.Attack, amount: 6 },
        { type: IntentType.Charge, amount: 3 },
      ],
    };
    expect(intentForTurn(b, 2)).toEqual({ type: IntentType.Attack, amount: 6 });
    expect(intentForTurn(b, 3)).toEqual({ type: IntentType.Charge, amount: 3 });
  });

  it('空意图序列返回睡眠(不行动)', () => {
    const b: BehaviorScript = { intents: [] };
    expect(intentForTurn(b, 0)).toEqual({ type: IntentType.Sleep, amount: 0 });
    expect(intentForTurn(b, 5)).toEqual({ type: IntentType.Sleep, amount: 0 });
  });
});
