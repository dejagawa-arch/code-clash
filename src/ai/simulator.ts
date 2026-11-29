import {
  countProgramBlocks,
  createInitialMatchState,
  GameRulesConfig,
  performMulligan,
  PlayerId,
  Program,
  resolveRules,
  simulateTurn,
  SYNTAX_CATALOG,
  SyntaxCategory,
  SyntaxKind,
} from '../engine';
import {
  AiDepth,
  chooseAiDeck,
  chooseAiProgram,
  createInitialMetaWeights,
  MetaWeights,
  shouldAiMulligan,
} from './planner';
import {
  extractUsedSyntaxes,
  formatProgramSignature,
} from './syntaxCatalog';

export type BalanceVerdict = 'OP' | 'HIGH' | 'BALANCED' | 'LOW';

export interface SyntaxStatRow {
  key: SyntaxKind;
  label: string;
  category: SyntaxCategory;
  maxInDeck: number;
  slotFillRate: number;          // 【メイン指標】上限枠に対する投入率 (0..100%) ※枚数上限の有利不利なし！
  lateSlotFillRate: number;      // 後半40%試合（AI収束後）の上限枠投入率 (0..100%)
  handPickRate: number;          // 手札にあった時にAIが実際に優先して盤面に出した割合 (0..100%)
  deckAdoptionRate: number;      // デッキに1枚以上入った割合 (参考値 0..100%)
  lateDeckAdoptionRate: number;  // 後半40%試合でデッキに1枚以上入った割合 (0..100%)
  avgCopiesInDeck: number;       // 後半での平均投入枚数
  turnPlayRate: number;          // 全ターンに対する盤面登場率 (%)
  winRateWhenInDeck: number;     // デッキ投入時の勝率 (%)
  winRateWhenPlayed: number;     // 実戦使用時の勝率 (%)
  verdict: BalanceVerdict;
  suggestion: string;
}

export interface ComboStatRow {
  signature: string;
  uses: number;
  useShare: number;
  winRate: number;
}

export interface SimulationOptions {
  matchCount: number;
  depth: AiDepth;
  enableEvolution: boolean;
  rules?: Partial<GameRulesConfig>;
}

export interface SimulationProgress {
  completedMatches: number;
  totalMatches: number;
  percent: number;
  elapsedMs?: number;
}

export interface BalanceReport {
  totalMatches: number;
  elapsedMs: number;
  depth: AiDepth;
  enableEvolution: boolean;
  rulesUsed: GameRulesConfig;
  p1WinRate: number;
  p2WinRate: number;
  drawRate: number;
  koRate: number;
  mulliganRate: number;
  avgTurns: number;
  syntaxStats: SyntaxStatRow[];
  topCombos: ComboStatRow[];
  learnedMeta: MetaWeights;
}

interface SyntaxAccum {
  deckIncludes: number;
  lateDeckIncludes: number;
  totalCopies: number;
  lateCopies: number;
  deckWinPoints: number;
  handOpportunities: number; // 手札に存在したカード枚数延べ合計
  handChosenCount: number;   // そのうち実際に盤面に置かれた枚数合計
  playedTurns: number;
  playedMatches: number;
  playedWinPoints: number;
}

function emptyAccum(): SyntaxAccum {
  return {
    deckIncludes: 0,
    lateDeckIncludes: 0,
    totalCopies: 0,
    lateCopies: 0,
    deckWinPoints: 0,
    handOpportunities: 0,
    handChosenCount: 0,
    playedTurns: 0,
    playedMatches: 0,
    playedWinPoints: 0,
  };
}

function judgeBalance(
  slotFillRate: number,
  handPickRate: number,
  playedWinRate: number
): { verdict: BalanceVerdict; suggestion: string } {
  if ((slotFillRate >= 62 && playedWinRate >= 53) || (slotFillRate >= 72) || playedWinRate >= 58.5) {
    return {
      verdict: 'OP',
      suggestion: '上限枠近くまで優先投入され勝率も高い強構文です。威力・効果量の下方修正を検討してください。',
    };
  }
  if (slotFillRate >= 45 || (handPickRate >= 62 && playedWinRate >= 52.5)) {
    return {
      verdict: 'HIGH',
      suggestion: 'AIからの評価が高く主力として使われています。上位互換になっていないか確認してください。',
    };
  }
  if (slotFillRate <= 16 || (handPickRate <= 30 && playedWinRate <= 47.5)) {
    return {
      verdict: 'LOW',
      suggestion: '他の上位構文に枠を奪われています。基礎数値の引き上げや独自効果の強化を検討してください。',
    };
  }
  return {
    verdict: 'BALANCED',
    suggestion: '上限枠・手札起用率ともに適正範囲でバランスよく使われています。',
  };
}

class SimulationAggregator {
  private rules: GameRulesConfig;
  private totalMatches: number;
  private enableEvolution: boolean;
  private depth: AiDepth;

  public meta: MetaWeights = createInitialMetaWeights();

  private p1Wins = 0;
  private p2Wins = 0;
  private draws = 0;
  private koMatches = 0;
  private mulligansUsed = 0;
  private totalTurnsPlayed = 0;
  private totalPlayerTurns = 0;
  private latePlayerMatches = 0;

  private accums = new Map<SyntaxKind, SyntaxAccum>();
  private comboBuckets = new Map<string, { uses: number; winPoints: number }>();

  constructor(options: SimulationOptions) {
    this.rules = resolveRules(options.rules);
    this.totalMatches = Math.max(1, Math.floor(options.matchCount));
    this.enableEvolution = options.enableEvolution;
    this.depth = options.depth;

    for (const m of SYNTAX_CATALOG) {
      this.accums.set(m.kind, emptyAccum());
    }
  }

  public runSingleMatch(matchIndex: number) {
    const progressRatio = matchIndex / this.totalMatches;
    const isLateMeta = progressRatio >= 0.6;

    // プリセット混入なし（allowPresetMix: false）。序盤は広く試し、後半はシャープに強いカードへ収束させる
    const explorationRate = this.enableEvolution
      ? Math.max(0.05, 0.65 * Math.pow(1 - progressRatio, 1.4))
      : 0.5;
    const temperature = this.enableEvolution
      ? Math.max(12, 36 * (1 - progressRatio * 0.65))
      : 24;

    const p1Deck = chooseAiDeck({
      meta: this.meta,
      explorationRate,
      rules: this.rules,
      allowPresetMix: false,
    });
    const p2Deck = chooseAiDeck({
      meta: this.meta,
      explorationRate,
      rules: this.rules,
      allowPresetMix: false,
    });

    let state = createInitialMatchState({ P1: p1Deck, P2: p2Deck }, this.rules);

    for (const pid of ['P1', 'P2'] as const) {
      if (shouldAiMulligan(state, pid)) {
        state = performMulligan(state, pid, this.rules);
        this.mulligansUsed += 1;
      }
    }

    const matchPrograms: Record<PlayerId, Program[]> = { P1: [], P2: [] };

    while (state.result.status === 'ONGOING') {
      const p1HandBefore = state.zones.P1.hand;
      const p2HandBefore = state.zones.P2.hand;

      const p1Prog = chooseAiProgram(state, 'P1', {
        depth: this.depth,
        temperature,
        meta: this.meta,
        rules: this.rules,
      });
      const p2Prog = chooseAiProgram(state, 'P2', {
        depth: this.depth,
        temperature,
        meta: this.meta,
        rules: this.rules,
      });

      // 手札にあったのに使われなかったカード vs 優先して使われたカードを記録！
      for (const [handBefore, prog] of [
        [p1HandBefore, p1Prog],
        [p2HandBefore, p2Prog],
      ] as const) {
        const usedCounts = countProgramBlocks(prog).byKind;
        for (const c of handBefore) {
          this.accums.get(c.kind)!.handOpportunities += 1;
        }
        for (const m of SYNTAX_CATALOG) {
          const cnt = usedCounts[m.kind] ?? 0;
          if (cnt > 0) {
            this.accums.get(m.kind)!.handChosenCount += cnt;
          }
        }
      }

      matchPrograms.P1.push(p1Prog);
      matchPrograms.P2.push(p2Prog);

      const sim = simulateTurn(state, { P1: p1Prog, P2: p2Prog }, this.rules);
      state = sim.stateAfterTurn;
    }

    this.totalTurnsPlayed += matchPrograms.P1.length;

    const winner = state.result.winner;
    if (winner === 'P1') this.p1Wins += 1;
    else if (winner === 'P2') this.p2Wins += 1;
    else this.draws += 1;

    if (state.result.reason === 'KO') {
      this.koMatches += 1;
    }

    for (const pid of ['P1', 'P2'] as const) {
      if (isLateMeta) this.latePlayerMatches += 1;

      const pts = winner === 'DRAW' ? 0.5 : winner === pid ? 1.0 : 0.0;
      const deck = pid === 'P1' ? p1Deck : p2Deck;

      for (const meta of SYNTAX_CATALOG) {
        const copies = deck[meta.kind] ?? 0;
        if (copies > 0) {
          const ac = this.accums.get(meta.kind)!;
          ac.deckIncludes += 1;
          ac.totalCopies += copies;
          ac.deckWinPoints += pts;
          if (isLateMeta) {
            ac.lateDeckIncludes += 1;
            ac.lateCopies += copies;
          }
        }
      }

      const playedInMatch = new Set<SyntaxKind>();
      for (const prog of matchPrograms[pid]) {
        this.totalPlayerTurns += 1;
        const used = extractUsedSyntaxes(prog);
        for (const k of used) {
          const ac = this.accums.get(k)!;
          ac.playedTurns += 1;
          playedInMatch.add(k);
        }

        const sig = formatProgramSignature(prog);
        const cb = this.comboBuckets.get(sig) ?? { uses: 0, winPoints: 0 };
        cb.uses += 1;
        cb.winPoints += pts;
        this.comboBuckets.set(sig, cb);
      }

      for (const k of playedInMatch) {
        const ac = this.accums.get(k)!;
        ac.playedMatches += 1;
        ac.playedWinPoints += pts;
      }
    }

    // 15枚デッキ向けに最適化した進化重み更新：
    // ①実戦勝率 + ②デッキ勝率 に加え、③「手札に来たときにAIが優先起用した率（下位互換カードの自動淘汰！）」を反映！
    if (this.enableEvolution) {
      const sharpness = Math.min(18.0, 4.0 + progressRatio * 15.0);
      for (const meta of SYNTAX_CATALOG) {
        const ac = this.accums.get(meta.kind)!;
        if (ac.deckIncludes > 0) {
          const deckWr = (ac.deckWinPoints + 2.0) / (ac.deckIncludes + 4.0);
          const playWr =
            ac.playedMatches > 0
              ? (ac.playedWinPoints + 2.0) / (ac.playedMatches + 4.0)
              : deckWr;
          const handPref =
            ac.handOpportunities > 0
              ? (ac.handChosenCount + 1.5) / (ac.handOpportunities + 3.0)
              : 0.45;

          // 勝率スコア（0.5中心）＋ 手札起用選好（約0.45中心）を合成
          const compositeAdvantage =
            (playWr - 0.5) * 0.55 + (deckWr - 0.5) * 0.25 + (handPref - 0.45) * 0.35;

          this.meta.syntaxWeights[meta.kind] = Math.max(
            0.04,
            Math.min(25.0, Math.exp(compositeAdvantage * sharpness))
          );
        }
      }
    }
  }

  public finalizeReport(elapsedMs: number, actualCompletedMatches?: number): BalanceReport {
    const effectiveMatches = Math.max(1, actualCompletedMatches ?? this.totalMatches);
    this.totalMatches = effectiveMatches;
    const totalPlayerMatches = effectiveMatches * 2;
    const lateDenom = this.latePlayerMatches > 0 ? this.latePlayerMatches : totalPlayerMatches;

    const syntaxStats: SyntaxStatRow[] = SYNTAX_CATALOG.map((meta) => {
      const ac = this.accums.get(meta.kind)!;
      const deckAdoptionRate = (ac.deckIncludes / totalPlayerMatches) * 100;
      const lateDeckAdoptionRate =
        this.latePlayerMatches > 0
          ? (ac.lateDeckIncludes / lateDenom) * 100
          : deckAdoptionRate;

      const overallAvgCopies = ac.totalCopies / totalPlayerMatches;
      const avgCopiesInDeck =
        this.latePlayerMatches > 0 ? ac.lateCopies / lateDenom : overallAvgCopies;

      // 上限枚数（maxInDeck）に対する枠消化率（上限4枚のATTACKも上限2枚のSIPHONも公平に0〜100%で比較できる！）
      const slotFillRate = Math.min(100, (overallAvgCopies / meta.maxInDeck) * 100);
      const lateSlotFillRate = Math.min(100, (avgCopiesInDeck / meta.maxInDeck) * 100);

      const handPickRate =
        ac.handOpportunities > 0
          ? Math.min(100, (ac.handChosenCount / ac.handOpportunities) * 100)
          : 0;

      const turnPlayRate =
        this.totalPlayerTurns > 0 ? (ac.playedTurns / this.totalPlayerTurns) * 100 : 0;
      const winRateWhenInDeck =
        ac.deckIncludes > 0 ? (ac.deckWinPoints / ac.deckIncludes) * 100 : 50;
      const winRateWhenPlayed =
        ac.playedMatches > 0 ? (ac.playedWinPoints / ac.playedMatches) * 100 : winRateWhenInDeck;

      const rateForJudge = this.enableEvolution ? lateSlotFillRate : slotFillRate;
      const { verdict, suggestion } = judgeBalance(
        rateForJudge,
        handPickRate,
        winRateWhenPlayed
      );

      return {
        key: meta.kind,
        label: meta.label,
        category: meta.category,
        maxInDeck: meta.maxInDeck,
        slotFillRate,
        lateSlotFillRate,
        handPickRate,
        deckAdoptionRate,
        lateDeckAdoptionRate,
        avgCopiesInDeck,
        turnPlayRate,
        winRateWhenInDeck,
        winRateWhenPlayed,
        verdict,
        suggestion,
      };
    }).sort((a, b) => b.lateSlotFillRate - a.lateSlotFillRate);

    const topCombos: ComboStatRow[] = Array.from(this.comboBuckets.entries())
      .filter(([sig]) => !sig.includes('ブロック未配置'))
      .map(([signature, val]) => ({
        signature,
        uses: val.uses,
        useShare: this.totalPlayerTurns > 0 ? (val.uses / this.totalPlayerTurns) * 100 : 0,
        winRate: val.uses > 0 ? (val.winPoints / val.uses) * 100 : 50,
      }))
      .sort((a, b) => b.uses - a.uses)
      .slice(0, 12);

    return {
      totalMatches: this.totalMatches,
      elapsedMs,
      depth: this.depth,
      enableEvolution: this.enableEvolution,
      rulesUsed: this.rules,
      p1WinRate: (this.p1Wins / this.totalMatches) * 100,
      p2WinRate: (this.p2Wins / this.totalMatches) * 100,
      drawRate: (this.draws / this.totalMatches) * 100,
      koRate: (this.koMatches / this.totalMatches) * 100,
      mulliganRate: (this.mulligansUsed / totalPlayerMatches) * 100,
      avgTurns: this.totalTurnsPlayed / this.totalMatches,
      syntaxStats,
      topCombos,
      learnedMeta: this.meta,
    };
  }
}

export function runBalanceSimulationSync(options: SimulationOptions): BalanceReport {
  const start = performance.now();
  const agg = new SimulationAggregator(options);
  const count = Math.max(1, Math.floor(options.matchCount));
  for (let i = 0; i < count; i++) {
    agg.runSingleMatch(i);
  }
  return agg.finalizeReport(performance.now() - start);
}

export async function runBalanceSimulationAsync(
  options: SimulationOptions,
  onProgress?: (p: SimulationProgress) => void,
  shouldAbort?: () => boolean
): Promise<BalanceReport | null> {
  const start = performance.now();
  const count = Math.max(1, Math.floor(options.matchCount));
  const agg = new SimulationAggregator(options);

  let completed = 0;
  while (completed < count) {
    if (shouldAbort?.()) {
      return completed > 0 ? agg.finalizeReport(performance.now() - start, completed) : null;
    }

    const sliceStart = performance.now();
    while (completed < count && performance.now() - sliceStart < 32) {
      if (shouldAbort?.()) break;
      agg.runSingleMatch(completed);
      completed += 1;
    }

    onProgress?.({
      completedMatches: completed,
      totalMatches: count,
      percent: Math.round((completed / count) * 100),
      elapsedMs: performance.now() - start,
    });

    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  }

  return agg.finalizeReport(performance.now() - start, completed);
}
