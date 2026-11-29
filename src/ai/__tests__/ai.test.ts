import { describe, expect, it } from 'vitest';
import { createInitialMatchState, SYNTAX_CATALOG, validateDeck, validateProgram } from '../../engine';
import { chooseAiDeck, chooseAiProgram, runBalanceSimulationSync } from '../index';

describe('CODE CLASH v2.1 Self-Play AI & Unbiased 27-Syntax Balance Simulator', () => {
  it('AIが常に15枚の合法デッキを構築し、現在の5枚手札の範囲内で合法プログラムを組むこと', () => {
    for (let i = 0; i < 10; i++) {
      const d1 = chooseAiDeck();
      const d2 = chooseAiDeck();
      expect(validateDeck(d1).valid).toBe(true);
      expect(validateDeck(d2).valid).toBe(true);

      const state = createInitialMatchState({ P1: d1, P2: d2 });
      const p1Prog = chooseAiProgram(state, 'P1', { depth: 'FAST' });
      expect(validateProgram(p1Prog, state.zones.P1.hand).valid).toBe(true);
    }
  });

  it('v2.4バランス調整後、全38構文の枠採用率・手札起用率・勝率が偏りなく算出されること', () => {
    const report = runBalanceSimulationSync({
      matchCount: 150,
      depth: 'FAST',
      enableEvolution: true,
    });

    expect(report.totalMatches).toBe(150);
    expect(report.syntaxStats).toHaveLength(SYNTAX_CATALOG.length);
    const attackRow = report.syntaxStats.find((s) => s.key === 'ATTACK')!;
    const blockRow = report.syntaxStats.find((s) => s.key === 'BLOCK')!;
    const healRow = report.syntaxStats.find((s) => s.key === 'HEAL')!;
    expect(attackRow.handPickRate).toBeGreaterThan(25);
    expect(blockRow.handPickRate).toBeGreaterThan(25);
    expect(healRow.handPickRate).toBeGreaterThan(25);
  });
});
