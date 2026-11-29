import {
  countProgramBlocks,
  DeckConfig,
  GameRulesConfig,
  getOpponentId,
  MatchState,
  PlayerId,
  Program,
  resolveRules,
  simulateTurn,
  SYNTAX_CATALOG,
  SyntaxKind,
} from '../engine';
import {
  buildWeightedRandomDeck,
  extractUsedSyntaxes,
  generateCandidateProgramsFromHand,
} from './syntaxCatalog';

export type AiDepth = 'FAST' | 'STANDARD' | 'DEEP';

export interface MetaWeights {
  syntaxWeights: Record<SyntaxKind, number>;
}

export function createInitialMetaWeights(): MetaWeights {
  const syntaxWeights = {} as Record<SyntaxKind, number>;
  for (const m of SYNTAX_CATALOG) {
    syntaxWeights[m.kind] = 1.0;
  }
  return { syntaxWeights };
}

/**
 * 1ターン目のAI手札引き直し（マリガン）判断：
 * 攻撃も防御も回復もない事故手札や、コンボ専用パーツのみの手札なら引き直す
 */
export function shouldAiMulligan(state: MatchState, selfId: PlayerId): boolean {
  if (state.turn !== 1 || state.zones[selfId].mulliganUsed) return false;
  const hand = state.zones[selfId].hand;
  const kinds = new Set(hand.map((c) => c.kind));

  const hasProactive =
    kinds.has('ATTACK') ||
    kinds.has('BLOCK') ||
    kinds.has('FORTIFY') ||
    kinds.has('THORNS') ||
    kinds.has('HEAL') ||
    kinds.has('HOLY_NOVA') ||
    kinds.has('SANCTUARY') ||
    kinds.has('OVERHEAL_WARD') ||
    kinds.has('COMBO') ||
    kinds.has('SIPHON') ||
    kinds.has('OVERLOAD') ||
    kinds.has('BLOCK_BREAK') ||
    kinds.has('BLIGHT') ||
    kinds.has('CURSE') ||
    kinds.has('REGENERATE') ||
    kinds.has('BLOCK_GENERATION') ||
    kinds.has('WEAKEN_ALL');

  if (!hasProactive) return true;

  // コンボ専用カード（EXCESS_BOMB / BLOCK_VITALITY / BLOCK_DAMAGE / AEGIS_CONVERT）が相方なしで浮いている場合
  const hasHealSource =
    kinds.has('HEAL') ||
    kinds.has('SIPHON') ||
    kinds.has('SANCTUARY') ||
    kinds.has('VITAL_SACRIFICE') ||
    kinds.has('HOLY_NOVA');
  const hasBlockSource =
    kinds.has('BLOCK') ||
    kinds.has('FORTIFY') ||
    kinds.has('THORNS') ||
    kinds.has('BLOCK_GENERATION');

  const deadCards = hand.filter(
    (c) =>
      (c.kind === 'EXCESS_BOMB' && !hasHealSource) ||
      ((c.kind === 'BLOCK_VITALITY' || c.kind === 'BLOCK_DAMAGE' || c.kind === 'AEGIS_CONVERT') &&
        !hasBlockSource)
  ).length;

  return deadCards >= 2;
}

/**
 * ターン終了時点の盤面有利度を評価するヒューリスティック関数（HP 1000・持ち越しBlock・最大HP増加対応）
 */
export function evaluateMatchState(
  state: MatchState,
  selfId: PlayerId,
  rules: GameRulesConfig
): number {
  const oppId = getOpponentId(selfId);
  const me = state.players[selfId];
  const opp = state.players[oppId];

  if (state.result.status === 'FINISHED') {
    if (state.result.winner === selfId) {
      return 5000 + (me.hp - opp.hp) * 1.2 - state.turn * 100;
    }
    if (state.result.winner === oppId) {
      return -5000 + (me.hp - opp.hp) * 1.2 + state.turn * 100;
    }
    return 0;
  }

  const remainingTurns = Math.max(0, rules.maxTurns - state.turn + 1);

  // HP優位 ＋ 持ち越しBlock優位 ＋ 最大HP成長優位
  const hpDiff = (me.hp - opp.hp) * 2.0;
  const shieldDiff = rules.persistentBlock ? (me.shield - opp.shield) * 1.45 : 0;
  const maxHpDiff = (me.maxHp - opp.maxHp) * 0.6;

  // 永続基礎ステータス差
  const atkAdv = (me.baseAtk - opp.baseAtk) * remainingTurns * 1.8;
  const blkAdv = (me.baseBlock - opp.baseBlock) * remainingTurns * 1.1;

  // 保持バフ・反射・リジェネ・回復ブースト・結晶化・棘・毎ターンBlock生成・カース・スキップ等の状態評価
  const myStatusScore =
    me.buffs.forLoop * (rules.initialAtk * 0.8) +
    me.buffs.attack * 1.3 +
    me.buffs.block * 1.1 +
    me.buffs.debuff * 1.1 +
    me.buffs.healAmount * 1.2 +
    me.healBoostPercent * remainingTurns * 1.35 +
    me.healWardPercent * remainingTurns * 1.35 +
    me.totalHealed * 0.18 +
    me.blockGenPerTurn * remainingTurns * 1.35 +
    me.thornsPercent * remainingTurns * 1.3 +
    me.attackCount * remainingTurns * 14 +
    me.reflectCharges * 115 +
    me.regenPerTurn * remainingTurns * 1.45 +
    me.skipCharges * -120 +
    me.curseStacks * -(rules.curseDamage * 2.4) * remainingTurns +
    (me.healBlockTurns > 0 ? -85 * me.healBlockTurns : 0);

  const oppStatusScore =
    opp.buffs.forLoop * (rules.initialAtk * 0.8) +
    opp.buffs.attack * 1.3 +
    opp.buffs.block * 1.1 +
    opp.buffs.debuff * 1.1 +
    opp.buffs.healAmount * 1.2 +
    opp.healBoostPercent * remainingTurns * 1.35 +
    opp.healWardPercent * remainingTurns * 1.35 +
    opp.totalHealed * 0.18 +
    opp.blockGenPerTurn * remainingTurns * 1.35 +
    opp.thornsPercent * remainingTurns * 1.3 +
    opp.attackCount * remainingTurns * 14 +
    opp.reflectCharges * 115 +
    opp.regenPerTurn * remainingTurns * 1.45 +
    opp.skipCharges * -120 +
    opp.curseStacks * -(rules.curseDamage * 2.4) * remainingTurns +
    (opp.healBlockTurns > 0 ? -85 * opp.healBlockTurns : 0);

  // 残り手札枚数の余裕（最終ターン以外で無駄遣いしすぎない評価）
  const handAdv =
    remainingTurns > 0
      ? (state.zones[selfId].hand.length - state.zones[oppId].hand.length) * 25
      : 0;

  return hpDiff + shieldDiff + maxHpDiff + atkAdv + blkAdv + (myStatusScore - oppStatusScore) + handAdv;
}

function programPriorWeight(program: Program, meta?: MetaWeights): number {
  if (!meta) return 1.0;
  const used = extractUsedSyntaxes(program);
  if (used.size === 0) return 0.35;
  let sum = 0;
  for (const k of used) {
    sum += meta.syntaxWeights[k] ?? 1.0;
  }
  return Math.max(0.15, sum / used.size);
}

function sampleSubset<T>(items: T[], maxCount: number, weightFn: (item: T) => number): T[] {
  if (items.length <= maxCount) return items;
  const scored = items.map((item) => ({
    item,
    score: weightFn(item) * (0.75 + Math.random() * 0.5),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxCount).map((s) => s.item);
}

function softmaxPick<T>(scored: Array<{ item: T; score: number }>, temperature: number): T {
  if (scored.length === 1) return scored[0].item;
  if (temperature <= 0.5) {
    let best = scored[0];
    for (const s of scored) {
      if (s.score > best.score) best = s;
    }
    return best.item;
  }

  const maxScore = Math.max(...scored.map((s) => s.score));
  const weights = scored.map((s) => Math.exp((s.score - maxScore) / temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < scored.length; i++) {
    r -= weights[i];
    if (r <= 0) return scored[i].item;
  }
  return scored[scored.length - 1].item;
}

/**
 * 自分の現在手札から組める候補プログラムをシミュレーション比較して最善手を選ぶ。
 * （相手の手札は非公開なので、シミュレーション時は相手の残り山札＋手札プールから仮想手札を推定する）
 */
export function chooseAiProgram(
  state: MatchState,
  selfId: PlayerId,
  options?: {
    depth?: AiDepth;
    temperature?: number;
    meta?: MetaWeights;
    rules?: Partial<GameRulesConfig>;
  }
): Program {
  const rules = resolveRules(options?.rules);
  const depth = options?.depth ?? 'STANDARD';
  const oppId = getOpponentId(selfId);

  const allMyCandidates = generateCandidateProgramsFromHand(state, selfId, rules);

  // 相手の未知手札を「未公開プール（相手hand + 相手drawPile）」からランダム抽出して想定する（カンニング防止）
  const unseenOppPool = [...state.zones[oppId].hand, ...state.zones[oppId].drawPile];
  const oppHandSize = state.zones[oppId].hand.length || rules.handDrawCount;
  const sampledOppHand = unseenOppPool.slice(0, oppHandSize);

  const hypotheticalState: MatchState = {
    ...state,
    zones: {
      ...state.zones,
      [oppId]: {
        ...state.zones[oppId],
        hand: sampledOppHand,
      },
    },
  };

  const allOppCandidates = generateCandidateProgramsFromHand(hypotheticalState, oppId, rules);

  const [myLimit, oppLimit] =
    depth === 'FAST' ? [16, 6] : depth === 'DEEP' ? [32, 14] : [22, 9];

  const myCandidates = sampleSubset(allMyCandidates, myLimit, (p) =>
    programPriorWeight(p, options?.meta)
  );
  const oppCandidates = sampleSubset(allOppCandidates, oppLimit, (p) =>
    programPriorWeight(p, options?.meta)
  );

  const oppPriors = oppCandidates.map((op) => programPriorWeight(op, options?.meta));
  const oppPriorSum = oppPriors.reduce((a, b) => a + b, 0) || 1;

  const evaluated = myCandidates.map((myProg) => {
    let weightedSum = 0;
    let worstCase = Infinity;

    for (let j = 0; j < oppCandidates.length; j++) {
      const oppProg = oppCandidates[j];
      const pair =
        selfId === 'P1'
          ? { P1: myProg, P2: oppProg }
          : { P1: oppProg, P2: myProg };

      const sim = simulateTurn(hypotheticalState, pair, rules);
      // 未使用の手札を無駄に捨て札にするだけのプログラム（勝ち確KO時の不要なIF抱き合わせ等）を防ぐ微小コスト
      const usedCardsPenalty = countProgramBlocks(myProg).total * 1.5;
      const val = evaluateMatchState(sim.stateAfterTurn, selfId, rules) - usedCardsPenalty;
      weightedSum += val * (oppPriors[j] / oppPriorSum);
      if (val < worstCase) worstCase = val;
    }

    const priorBonus = Math.log(programPriorWeight(myProg, options?.meta)) * 12;
    const finalScore = weightedSum * 0.85 + worstCase * 0.15 + priorBonus;
    return { item: myProg, score: finalScore };
  });

  // HP1000基準で50HP差（評価値100差）を明確に識別できるよう温度をシャープに設定
  const defaultTemp = depth === 'FAST' ? 35 : depth === 'DEEP' ? 12 : 22;
  const temperature = options?.temperature ?? defaultTemp;

  return softmaxPick(evaluated, temperature);
}

export function chooseAiDeck(options?: {
  meta?: MetaWeights;
  explorationRate?: number;
  rules?: Partial<GameRulesConfig>;
  allowPresetMix?: boolean;
}): DeckConfig {
  const rules = resolveRules(options?.rules);
  const exploration = options?.explorationRate ?? 0.2;
  return buildWeightedRandomDeck(
    options?.meta?.syntaxWeights ?? {},
    rules,
    exploration,
    options?.allowPresetMix ?? false
  );
}
