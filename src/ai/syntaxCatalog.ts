import {
  ActionNode,
  BuffTarget,
  CardInstance,
  Condition,
  DebuffTarget,
  DeckConfig,
  formatCondition,
  GameRulesConfig,
  IF_CONDITION_PRESETS,
  MatchState,
  PlayerId,
  PRESET_DECKS,
  Program,
  ProgramNode,
  SYNTAX_CATALOG,
  SyntaxKind,
  validateProgram,
} from '../engine';

/**
 * コンボ相性（シナジー）定義テーブル：
 * AIがサンプルデッキに頼らず自力でデッキを組む際、既にデッキに入れたカードと
 * 相性の良いコンボパーツを引き寄せることで、コンボビルド（超過回復・要塞・バフ起爆等）も自然に成立させる。
 */
const SYNERGY_MAP: Partial<Record<SyntaxKind, ReadonlyArray<{ partner: SyntaxKind; bonus: number }>>> = {
  EXCESS_BOMB: [
    { partner: 'HEAL', bonus: 0.75 },
    { partner: 'HEAL_BOOST', bonus: 0.85 },
    { partner: 'OVERHEAL_WARD', bonus: 0.8 },
    { partner: 'VITAL_SACRIFICE', bonus: 0.85 },
    { partner: 'SANCTUARY', bonus: 0.65 },
    { partner: 'REGENERATE', bonus: 0.65 },
    { partner: 'SIPHON', bonus: 0.55 },
  ],
  HOLY_NOVA: [
    { partner: 'HEAL', bonus: 0.55 },
    { partner: 'HEAL_BOOST', bonus: 0.6 },
    { partner: 'SANCTUARY', bonus: 0.45 },
    { partner: 'REGENERATE', bonus: 0.5 },
    { partner: 'OVERHEAL_WARD', bonus: 0.5 },
  ],
  OVERHEAL_WARD: [
    { partner: 'HEAL', bonus: 0.65 },
    { partner: 'REGENERATE', bonus: 0.6 },
    { partner: 'SANCTUARY', bonus: 0.5 },
    { partner: 'EXCESS_BOMB', bonus: 0.7 },
    { partner: 'SHIELD_BASH', bonus: 0.55 },
  ],
  VITAL_SACRIFICE: [
    { partner: 'EXCESS_BOMB', bonus: 0.85 },
    { partner: 'HEAL', bonus: 0.6 },
    { partner: 'HOLY_NOVA', bonus: 0.5 },
    { partner: 'OVERHEAL_WARD', bonus: 0.55 },
  ],
  SANCTUARY: [
    { partner: 'HEAL_BOOST', bonus: 0.55 },
    { partner: 'HOLY_NOVA', bonus: 0.5 },
    { partner: 'OVERHEAL_WARD', bonus: 0.55 },
    { partner: 'EXCESS_BOMB', bonus: 0.55 },
  ],
  HEAL_BOOST: [
    { partner: 'HEAL', bonus: 0.6 },
    { partner: 'HOLY_NOVA', bonus: 0.55 },
    { partner: 'REGENERATE', bonus: 0.6 },
    { partner: 'SANCTUARY', bonus: 0.45 },
    { partner: 'SIPHON', bonus: 0.5 },
    { partner: 'EXCESS_BOMB', bonus: 0.75 },
  ],
  HEAL: [
    { partner: 'HEAL_BOOST', bonus: 0.5 },
    { partner: 'HOLY_NOVA', bonus: 0.5 },
    { partner: 'OVERHEAL_WARD', bonus: 0.55 },
    { partner: 'EXCESS_BOMB', bonus: 0.65 },
    { partner: 'BUFF', bonus: 0.35 },
  ],
  REGENERATE: [
    { partner: 'HEAL_BOOST', bonus: 0.55 },
    { partner: 'HOLY_NOVA', bonus: 0.45 },
    { partner: 'OVERHEAL_WARD', bonus: 0.55 },
    { partner: 'EXCESS_BOMB', bonus: 0.55 },
    { partner: 'BLOCK', bonus: 0.35 },
  ],
  SHIELD_BASH: [
    { partner: 'BLOCK', bonus: 0.8 },
    { partner: 'FORTIFY', bonus: 0.9 },
    { partner: 'BLOCK_GENERATION', bonus: 0.85 },
    { partner: 'THORNS', bonus: 0.6 },
  ],
  FORTIFY: [
    { partner: 'BLOCK', bonus: 0.85 },
    { partner: 'SHIELD_BASH', bonus: 0.9 },
    { partner: 'BLOCK_VITALITY', bonus: 0.85 },
    { partner: 'AEGIS_CONVERT', bonus: 0.75 },
    { partner: 'BLOCK_GENERATION', bonus: 0.7 },
  ],
  THORNS: [
    { partner: 'BLOCK', bonus: 0.75 },
    { partner: 'FORTIFY', bonus: 0.75 },
    { partner: 'BLOCK_GENERATION', bonus: 0.7 },
    { partner: 'SHIELD_BASH', bonus: 0.55 },
  ],
  AEGIS_CONVERT: [
    { partner: 'FORTIFY', bonus: 0.85 },
    { partner: 'BLOCK', bonus: 0.75 },
    { partner: 'BLOCK_GENERATION', bonus: 0.8 },
    { partner: 'SHIELD_BASH', bonus: 0.6 },
  ],
  BLOCK_VITALITY: [
    { partner: 'BLOCK', bonus: 0.75 },
    { partner: 'FORTIFY', bonus: 0.85 },
    { partner: 'BLOCK_GENERATION', bonus: 0.9 },
    { partner: 'BLOCK_STEAL', bonus: 0.55 },
    { partner: 'BUFF', bonus: 0.4 },
  ],
  BLOCK_DAMAGE: [
    { partner: 'BLOCK', bonus: 0.75 },
    { partner: 'FORTIFY', bonus: 0.75 },
    { partner: 'BLOCK_GENERATION', bonus: 0.85 },
    { partner: 'BLOCK_STEAL', bonus: 0.6 },
  ],
  BLOCK_GENERATION: [
    { partner: 'SHIELD_BASH', bonus: 0.85 },
    { partner: 'FORTIFY', bonus: 0.75 },
    { partner: 'BLOCK_VITALITY', bonus: 0.85 },
    { partner: 'BLOCK_DAMAGE', bonus: 0.8 },
    { partner: 'BLOCK', bonus: 0.45 },
  ],
  BLOCK: [
    { partner: 'FORTIFY', bonus: 0.65 },
    { partner: 'SHIELD_BASH', bonus: 0.7 },
    { partner: 'BLOCK_VITALITY', bonus: 0.5 },
    { partner: 'BLOCK_DAMAGE', bonus: 0.5 },
  ],
  DETONATE: [
    { partner: 'BUFF', bonus: 0.9 },
    { partner: 'FOR', bonus: 0.45 },
  ],
  COMBO: [
    { partner: 'FOR', bonus: 0.7 },
    { partner: 'BLOCK_BREAK', bonus: 0.55 },
    { partner: 'COPY', bonus: 0.5 },
  ],
  WEAKEN_ALL: [
    { partner: 'COPY', bonus: 0.75 },
    { partner: 'DEBUFF', bonus: 0.45 },
  ],
  CURSE: [
    { partner: 'SKIP', bonus: 0.45 },
    { partner: 'BLIGHT', bonus: 0.55 },
    { partner: 'HEAL_BLOCK', bonus: 0.5 },
  ],
  BLIGHT: [
    { partner: 'CURSE', bonus: 0.55 },
    { partner: 'EXECUTE', bonus: 0.55 },
    { partner: 'HEAL_BLOCK', bonus: 0.45 },
  ],
  IF: [
    { partner: 'EXECUTE', bonus: 0.55 },
    { partner: 'BLOCK_BREAK', bonus: 0.55 },
    { partner: 'HEAL', bonus: 0.4 },
  ],
};

export function extractUsedSyntaxes(program: Program): Set<SyntaxKind> {
  const used = new Set<SyntaxKind>();
  function walk(nodes: ProgramNode[]) {
    for (const node of nodes) {
      used.add(node.kind);
      if (node.kind === 'IF') {
        walk(node.thenBranch);
        if (node.hasElse) walk(node.elseBranch);
      } else if (node.kind === 'FOR') {
        walk(node.body);
      }
    }
  }
  walk(program);
  return used;
}

export function formatProgramSignature(program: Program): string {
  if (program.length === 0) return '（温存：ブロック未配置）';

  function fmtNodes(nodes: ProgramNode[]): string {
    return nodes
      .map((n) => {
        if (n.kind === 'BUFF' || n.kind === 'DEBUFF') return `${n.kind}(${n.target})`;
        if (n.kind === 'FOR') return `FOR { ${fmtNodes(n.body)} }`;
        if (n.kind === 'IF') {
          const condStr = formatCondition(n.condition);
          if (n.hasElse && n.elseBranch.length > 0) {
            return `IF(${condStr}) { ${fmtNodes(n.thenBranch)} } ELSE { ${fmtNodes(n.elseBranch)} }`;
          }
          return `IF(${condStr}) { ${fmtNodes(n.thenBranch)} }`;
        }
        return n.kind;
      })
      .join(' → ');
  }

  return fmtNodes(program);
}

let aiNodeSeq = 0;
function nextAiId(): string {
  aiNodeSeq = (aiNodeSeq + 1) % 1_000_000;
  return `ain_${aiNodeSeq}`;
}

function makeActionFromCard(
  card: CardInstance,
  state: MatchState,
  selfId: PlayerId,
  preferredBuff?: BuffTarget,
  preferredDebuff?: DebuffTarget
): ActionNode | null {
  if (card.kind === 'IF' || card.kind === 'FOR') return null;

  const me = state.players[selfId];
  const opp = state.players[selfId === 'P1' ? 'P2' : 'P1'];
  const handKinds = new Set(state.zones[selfId].hand.map((c) => c.kind));

  if (card.kind === 'BUFF') {
    let target: BuffTarget = preferredBuff ?? 'ATTACK';
    if (!preferredBuff) {
      if (me.baseAtk < 100) target = 'ATTACK';
      else if (me.baseBlock < 100) target = 'BLOCK';
      else if (handKinds.has('HEAL') || handKinds.has('REGENERATE')) target = 'HEAL_AMOUNT';
    }
    return { id: nextAiId(), cardId: card.cardId, kind: 'BUFF', target };
  }

  if (card.kind === 'DEBUFF') {
    const target: DebuffTarget =
      preferredDebuff ?? (opp.shield >= 150 || opp.baseAtk === 0 ? 'BLOCK' : 'ATK');
    return { id: nextAiId(), cardId: card.cardId, kind: 'DEBUFF', target };
  }

  return {
    id: nextAiId(),
    cardId: card.cardId,
    kind: card.kind,
  };
}

function pickBestPresetCondition(state: MatchState, selfId: PlayerId): Condition {
  const me = state.players[selfId];
  const opp = state.players[selfId === 'P1' ? 'P2' : 'P1'];

  const byId = (id: string) =>
    IF_CONDITION_PRESETS.find((p) => p.id === id)?.condition ?? IF_CONDITION_PRESETS[0].condition;

  if (me.healBlockTurns > 0) {
    return byId('self_heal_blocked');
  }
  if (me.hp - me.maxHp >= 200) {
    return byId('self_excess_200');
  }
  if (opp.shield > 0) {
    return byId('opp_has_block');
  }
  if (me.hp > me.maxHp) {
    return byId('self_overhealed');
  }
  if (opp.hp <= opp.maxHp * 0.5) {
    return byId('opp_hp_50p');
  }
  return byId('self_hp_50p');
}

export function generateCandidateProgramsFromHand(
  state: MatchState,
  selfId: PlayerId,
  rules: GameRulesConfig
): Program[] {
  const hand = state.zones[selfId].hand;
  if (hand.length === 0) return [[]];

  const maxBlocks = rules.maxBlocksPerTurn;
  const rawCandidates: Program[] = [[]];

  const forCard = hand.find((c) => c.kind === 'FOR');
  const ifCards = hand.filter((c) => c.kind === 'IF');
  const actionCards = hand.filter((c) => c.kind !== 'IF' && c.kind !== 'FOR');

  const priorityOrder = (k: SyntaxKind): number => {
    switch (k) {
      case 'SANCTUARY':
      case 'DISPEL':
      case 'PURGE':
      case 'IMMORTAL':
      case 'DAMAGE_CAP':
      case 'REFLECT':
      case 'THORNS':
      case 'BLOCK_GENERATION':
      case 'HEAL_BOOST':
      case 'OVERHEAL_WARD':
      case 'VITAL_SACRIFICE':
        return 1;
      case 'BUFF':
      case 'DEBUFF':
      case 'WEAKEN_ALL':
      case 'CURSE':
      case 'BLIGHT':
      case 'HEAL_BLOCK':
      case 'SKIP':
        return 2;
      case 'BLOCK':
      case 'BLOCK_STEAL':
      case 'HEAL':
      case 'REGENERATE':
        return 3;
      case 'FORTIFY':
        return 3.5;
      case 'BLOCK_VITALITY':
        return 4;
      case 'BLOCK_BREAK':
      case 'ATTACK':
      case 'SIPHON':
      case 'COMBO':
      case 'OVERLOAD':
        return 5;
      case 'SHIELD_BASH':
      case 'HOLY_NOVA':
        return 5.5;
      case 'AEGIS_CONVERT':
      case 'BLOCK_DAMAGE':
      case 'EXCESS_BOMB':
      case 'DETONATE':
      case 'EXECUTE':
        return 6;
      case 'COPY':
        return 7;
      default:
        return 5;
    }
  };

  const sortedActions = [...actionCards].sort(
    (a, b) => priorityOrder(a.kind) - priorityOrder(b.kind)
  );

  for (const c of sortedActions) {
    const node = makeActionFromCard(c, state, selfId);
    if (node) rawCandidates.push([node]);
  }

  const nAct = sortedActions.length;
  for (let i = 0; i < nAct; i++) {
    for (let j = i + 1; j < nAct; j++) {
      const a1 = makeActionFromCard(sortedActions[i], state, selfId);
      const a2 = makeActionFromCard(sortedActions[j], state, selfId);
      if (a1 && a2) {
        rawCandidates.push([a1, a2]);
        if (maxBlocks >= 3) {
          for (let k = j + 1; k < nAct; k++) {
            const a3 = makeActionFromCard(sortedActions[k], state, selfId);
            if (a3) {
              rawCandidates.push([a1, a2, a3]);
              if (maxBlocks >= 4 && k + 1 < nAct) {
                const a4 = makeActionFromCard(sortedActions[k + 1], state, selfId);
                if (a4) rawCandidates.push([a1, a2, a3, a4]);
              }
            }
          }
        }
      }
    }
  }

  // BUFFの多様な対象バリエーション（FOR / BLOCK / HEAL_AMOUNT / ATTACK）
  const buffCard = actionCards.find((c) => c.kind === 'BUFF');
  if (buffCard) {
    const others = sortedActions.filter((c) => c.cardId !== buffCard.cardId);
    if (forCard && others.length >= 1 && maxBlocks >= 3) {
      const bfFor = makeActionFromCard(buffCard, state, selfId, 'FOR')!;
      const inner = makeActionFromCard(others[others.length - 1], state, selfId);
      if (inner) {
        rawCandidates.push([
          bfFor,
          { id: nextAiId(), cardId: forCard.cardId, kind: 'FOR', body: [inner] },
        ]);
      }
    }
    const blkCard = others.find((c) => c.kind === 'BLOCK');
    if (blkCard) {
      rawCandidates.push([
        makeActionFromCard(buffCard, state, selfId, 'BLOCK')!,
        makeActionFromCard(blkCard, state, selfId)!,
      ]);
    }
    const healCard = others.find((c) => c.kind === 'HEAL' || c.kind === 'SIPHON');
    if (healCard) {
      rawCandidates.push([
        makeActionFromCard(buffCard, state, selfId, 'HEAL_AMOUNT')!,
        makeActionFromCard(healCard, state, selfId)!,
      ]);
    }
  }

  // FOR ループ候補（内部1ブロック制限）
  if (forCard && maxBlocks >= 2) {
    for (const innerCard of sortedActions) {
      const innerNode = makeActionFromCard(innerCard, state, selfId);
      if (!innerNode) continue;

      rawCandidates.push([
        { id: nextAiId(), cardId: forCard.cardId, kind: 'FOR', body: [innerNode] },
      ]);

      const rest = sortedActions.filter((c) => c.cardId !== innerCard.cardId);
      if (maxBlocks >= 3 && rest.length >= 1) {
        const pre = makeActionFromCard(rest[0], state, selfId);
        if (pre) {
          rawCandidates.push([
            pre,
            {
              id: nextAiId(),
              cardId: forCard.cardId,
              kind: 'FOR',
              body: [makeActionFromCard(innerCard, state, selfId)!],
            },
          ]);
          rawCandidates.push([
            {
              id: nextAiId(),
              cardId: forCard.cardId,
              kind: 'FOR',
              body: [makeActionFromCard(innerCard, state, selfId)!],
            },
            makeActionFromCard(rest[rest.length - 1], state, selfId)!,
          ]);
        }
      }
      if (maxBlocks >= 4 && rest.length >= 2) {
        const pre1 = makeActionFromCard(rest[0], state, selfId);
        const post1 = makeActionFromCard(rest[rest.length - 1], state, selfId);
        if (pre1 && post1) {
          rawCandidates.push([
            pre1,
            {
              id: nextAiId(),
              cardId: forCard.cardId,
              kind: 'FOR',
              body: [makeActionFromCard(innerCard, state, selfId)!],
            },
            post1,
          ]);
        }
      }
    }
  }

  // IF 条件分岐候補（1ステップ目行動後の最新盤面に応じた2ステップ目反応型IF、および単体IF）
  if (ifCards.length >= 1 && sortedActions.length >= 2 && maxBlocks >= 3) {
    const ifCard = ifCards[0];
    const presetById = (id: string) =>
      IF_CONDITION_PRESETS.find((p) => p.id === id)?.condition ?? IF_CONDITION_PRESETS[0].condition;

    // 手札のカードに合わせた実戦的な条件＆分岐ペアを構築
    const pairs: Array<{ cond: Condition; thenCard: CardInstance; elseCard: CardInstance }> = [];
    const fallbackCard =
      sortedActions.find(
        (c) =>
          c.kind === 'ATTACK' ||
          c.kind === 'COMBO' ||
          c.kind === 'SHIELD_BASH' ||
          c.kind === 'HOLY_NOVA' ||
          c.kind === 'BLOCK' ||
          c.kind === 'HEAL'
      ) ?? sortedActions[sortedActions.length - 1];

    const brkCard = sortedActions.find((c) => c.kind === 'BLOCK_BREAK' || c.kind === 'BLOCK_STEAL');
    if (brkCard && brkCard.cardId !== fallbackCard.cardId) {
      pairs.push({ cond: presetById('opp_has_block'), thenCard: brkCard, elseCard: fallbackCard });
    }
    const exeCard = sortedActions.find((c) => c.kind === 'EXECUTE');
    if (exeCard && exeCard.cardId !== fallbackCard.cardId) {
      pairs.push({ cond: presetById('opp_hp_50p'), thenCard: exeCard, elseCard: fallbackCard });
    }
    const bombCard = sortedActions.find((c) => c.kind === 'EXCESS_BOMB');
    const healAlt = sortedActions.find((c) => c.kind === 'HEAL' || c.kind === 'REGENERATE') ?? fallbackCard;
    if (bombCard && bombCard.cardId !== healAlt.cardId) {
      pairs.push({ cond: presetById('self_excess_200'), thenCard: bombCard, elseCard: healAlt });
    }
    const bashOrVit = sortedActions.find(
      (c) => c.kind === 'SHIELD_BASH' || c.kind === 'BLOCK_VITALITY' || c.kind === 'AEGIS_CONVERT'
    );
    const blkAlt = sortedActions.find((c) => c.kind === 'FORTIFY' || c.kind === 'BLOCK') ?? fallbackCard;
    if (bashOrVit && bashOrVit.cardId !== blkAlt.cardId) {
      pairs.push({ cond: presetById('self_block_200'), thenCard: bashOrVit, elseCard: blkAlt });
    }
    const defOrHeal = sortedActions.find(
      (c) => c.kind === 'HEAL' || c.kind === 'SANCTUARY' || c.kind === 'IMMORTAL' || c.kind === 'BLOCK'
    );
    if (defOrHeal && defOrHeal.cardId !== fallbackCard.cardId) {
      pairs.push({ cond: presetById('self_hp_behind'), thenCard: defOrHeal, elseCard: fallbackCard });
    }

    if (pairs.length === 0) {
      pairs.push({
        cond: pickBestPresetCondition(state, selfId),
        thenCard: sortedActions[0],
        elseCard: sortedActions[sortedActions.length - 1],
      });
    }

    for (const pr of pairs.slice(0, 3)) {
      const thenNode = makeActionFromCard(pr.thenCard, state, selfId)!;
      const elseNode = makeActionFromCard(pr.elseCard, state, selfId)!;
      const ifNode: ProgramNode = {
        id: nextAiId(),
        cardId: ifCard.cardId,
        kind: 'IF',
        condition: pr.cond,
        thenBranch: [thenNode],
        hasElse: true,
        elseBranch: [elseNode],
      };

      // 4ブロック構成：ステップ1で1手動き、その結果（相手の防御や被弾）を見てステップ2でIF分岐！
      if (maxBlocks >= 4 && sortedActions.length >= 3) {
        const leadCard = sortedActions.find(
          (c) => c.cardId !== pr.thenCard.cardId && c.cardId !== pr.elseCard.cardId
        );
        if (leadCard) {
          const leadNode = makeActionFromCard(leadCard, state, selfId);
          if (leadNode) {
            rawCandidates.push([leadNode, ifNode]);
          }
        }
      }

      rawCandidates.push([ifNode]);
    }
  }

  const seen = new Set<string>();
  const valid: Program[] = [];
  for (const prog of rawCandidates) {
    const v = validateProgram(prog, hand, rules);
    if (!v.valid) continue;
    const sig = formatProgramSignature(prog);
    if (seen.has(sig)) continue;
    seen.add(sig);
    valid.push(prog);
  }

  return valid.length > 0 ? valid : [[]];
}

function calcSynergyMultiplier(candidate: SyntaxKind, currentDeck: DeckConfig): number {
  let bonusSum = 0;
  for (const [existingKind, copies] of Object.entries(currentDeck)) {
    if (!copies || copies <= 0) continue;
    const links = SYNERGY_MAP[existingKind as SyntaxKind];
    if (!links) continue;
    for (const link of links) {
      if (link.partner === candidate) {
        bonusSum += link.bonus * Math.min(2, copies);
      }
    }
  }
  return Math.min(3.2, 1.0 + bonusSum);
}

/**
 * 進化重み ＋ コンボ相性（シナジー）を考慮して15枚デッキを自律構築する（サンプルデッキ混入なし）
 */
export function buildWeightedRandomDeck(
  syntaxWeights: Partial<Record<SyntaxKind, number>>,
  rules: GameRulesConfig,
  explorationRate: number,
  allowPresetMix = false
): DeckConfig {
  if (allowPresetMix && Math.random() < 0.2 && rules.deckSize === 15) {
    const preset = PRESET_DECKS[Math.floor(Math.random() * PRESET_DECKS.length)];
    return { ...preset.deck };
  }

  const deck: DeckConfig = {};
  let count = 0;
  let guard = 0;

  while (count < rules.deckSize && guard < 300) {
    guard += 1;
    const available = SYNTAX_CATALOG.filter((m) => (deck[m.kind] ?? 0) < m.maxInDeck);
    if (available.length === 0) break;

    let chosenKind: SyntaxKind;
    if (Math.random() < explorationRate) {
      const slotWeights = available.map((m) => Math.max(1, m.maxInDeck - (deck[m.kind] ?? 0)));
      const slotSum = slotWeights.reduce((a, b) => a + b, 0);
      let r = Math.random() * slotSum;
      chosenKind = available[available.length - 1].kind;
      for (let i = 0; i < available.length; i++) {
        r -= slotWeights[i];
        if (r <= 0) {
          chosenKind = available[i].kind;
          break;
        }
      }
    } else {
      const weights = available.map((m) => {
        const baseW = Math.max(0.03, syntaxWeights[m.kind] ?? 1.0);
        const already = deck[m.kind] ?? 0;
        const remainingSlots = Math.max(1, m.maxInDeck - already);
        const synergy = calcSynergyMultiplier(m.kind, deck);
        // 残り枠数(remainingSlots)を掛けることで、上限1枚カードと上限4枚カードの枠採用率(slotFillRate)の初期期待値を完全に公平化する
        return (baseW * synergy * remainingSlots) / (1 + already * 0.12);
      });
      const sum = weights.reduce((a, b) => a + b, 0);
      let r = Math.random() * sum;
      chosenKind = available[available.length - 1].kind;
      for (let i = 0; i < available.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          chosenKind = available[i].kind;
          break;
        }
      }
    }

    deck[chosenKind] = (deck[chosenKind] ?? 0) + 1;
    count += 1;
  }

  return deck;
}
