import {
  GameRulesConfig,
  resolveRules,
} from './constants';
import {
  CardInstance,
  DeckConfig,
  Program,
  ProgramNode,
  SYNTAX_CATALOG,
  SYNTAX_META_MAP,
  SyntaxKind,
} from './types';

export interface PresetDeck {
  id: string;
  name: string;
  description: string;
  deck: DeckConfig;
}

export const PRESET_DECKS: readonly PresetDeck[] = [
  {
    id: 'balanced',
    name: 'スタンダード（万能バランス型）',
    description: '攻防・回復・貫通・分岐をバランスよく備えた扱いやすい構成',
    deck: {
      ATTACK: 3,
      BLOCK: 2,
      HEAL: 2,
      BUFF: 2,
      DEBUFF: 1,
      BLOCK_BREAK: 1,
      SIPHON: 1,
      REFLECT: 1,
      IF: 1,
      FOR: 1,
    },
  },
  {
    id: 'aggro_combo',
    name: '連撃ブレイカー（高火力速攻型）',
    description: 'FOR連撃・COMBO・OVERLOAD・防御貫通で一気にHPを削り切る構成',
    deck: {
      ATTACK: 3,
      COMBO: 2,
      OVERLOAD: 2,
      EXECUTE: 2,
      BLOCK_BREAK: 2,
      BUFF: 2,
      COPY: 1,
      FOR: 1,
    },
  },
  {
    id: 'fortress',
    name: '鉄壁フォートレス（要塞強打＆倍加型）',
    description: 'FORTIFYとBLOCK_GENERATIONで装甲を倍加し、Blockを維持したままSHIELD_BASHとTHORNSで粉砕する構成',
    deck: {
      BLOCK: 3,
      FORTIFY: 2,
      SHIELD_BASH: 2,
      THORNS: 2,
      BLOCK_VITALITY: 2,
      BLOCK_GENERATION: 2,
      AEGIS_CONVERT: 1,
      FOR: 1,
    },
  },
  {
    id: 'overheal',
    name: '聖域オーバーヒール（結晶バリア＆起爆型）',
    description: 'OVERHEAL_WARDで回復と同時にBlockを張り、HOLY_NOVAとEXCESS_BOMBで攻防一体に制圧する構成',
    deck: {
      HEAL: 3,
      HOLY_NOVA: 2,
      OVERHEAL_WARD: 2,
      HEAL_BOOST: 2,
      EXCESS_BOMB: 2,
      SANCTUARY: 1,
      VITAL_SACRIFICE: 1,
      IF: 1,
      FOR: 1,
    },
  },
  {
    id: 'control',
    name: '妨害コントロール（SKIP＆カース腐食型）',
    description: 'SKIPで相手を止め、強化されたCURSE・BLIGHT・HEAL_BLOCKで相手の耐久プランを崩壊させる構成',
    deck: {
      SKIP: 2,
      REFLECT: 2,
      CURSE: 2,
      BLIGHT: 2,
      HEAL_BLOCK: 1,
      PURGE: 1,
      DEBUFF: 2,
      ATTACK: 1,
      COPY: 1,
      IF: 1,
    },
  },
];

export function createDefaultDeck(): DeckConfig {
  return { ...PRESET_DECKS[0].deck };
}

export function countDeckCards(deck: DeckConfig): number {
  let sum = 0;
  for (const val of Object.values(deck)) {
    sum += val ?? 0;
  }
  return sum;
}

export function validateDeck(
  deck: DeckConfig,
  partialRules?: Partial<GameRulesConfig>
): { valid: boolean; total: number; errors: string[] } {
  const rules = resolveRules(partialRules);
  const errors: string[] = [];
  const total = countDeckCards(deck);

  if (total !== rules.deckSize) {
    errors.push(`デッキ枚数はちょうど ${rules.deckSize}枚 にする必要があります（現在 ${total}枚）。`);
  }

  for (const meta of SYNTAX_CATALOG) {
    const cnt = deck[meta.kind] ?? 0;
    if (cnt < 0) {
      errors.push(`${meta.shortLabel} の枚数が不正です。`);
    }
    if (cnt > meta.maxInDeck) {
      errors.push(`${meta.shortLabel} はデッキに最大 ${meta.maxInDeck}枚 までしか入れられません（現在 ${cnt}枚）。`);
    }
  }

  return { valid: errors.length === 0, total, errors };
}

export interface ProgramBlockCounts {
  total: number;
  byKind: Record<SyntaxKind, number>;
  usedCardIds: string[];
}

export function countProgramBlocks(program: Program): ProgramBlockCounts {
  const byKind = Object.fromEntries(
    SYNTAX_CATALOG.map((m) => [m.kind, 0])
  ) as Record<SyntaxKind, number>;
  const usedCardIds: string[] = [];
  let total = 0;

  function walk(nodes: ProgramNode[]) {
    for (const node of nodes) {
      total += 1;
      byKind[node.kind] = (byKind[node.kind] ?? 0) + 1;
      if (node.cardId) {
        usedCardIds.push(node.cardId);
      }
      if (node.kind === 'IF') {
        walk(node.thenBranch);
        if (node.hasElse) {
          walk(node.elseBranch);
        }
      } else if (node.kind === 'FOR') {
        walk(node.body);
      }
    }
  }

  walk(program);
  return { total, byKind, usedCardIds };
}

export interface ValidationResult {
  valid: boolean;
  limitErrors: string[];
  incompleteWarnings: string[];
  counts: ProgramBlockCounts;
}

/**
 * 手札（hand）および1ターン制限（最大4ブロック・FOR内1ブロック制限）に対してプログラムを検証する
 */
export function validateProgram(
  program: Program,
  availableHand?: CardInstance[],
  partialRules?: Partial<GameRulesConfig>
): ValidationResult {
  const rules = resolveRules(partialRules);
  const counts = countProgramBlocks(program);
  const limitErrors: string[] = [];
  const incompleteWarnings: string[] = [];

  if (counts.total > rules.maxBlocksPerTurn) {
    limitErrors.push(
      `1ターンに配置できる構文は最大 ${rules.maxBlocksPerTurn}個 までです（現在 ${counts.total}個）。`
    );
  }

  // 手札チェック（指定されている場合）
  if (availableHand) {
    const handKindAvailable: Record<string, number> = {};
    for (const c of availableHand) {
      handKindAvailable[c.kind] = (handKindAvailable[c.kind] ?? 0) + 1;
    }
    for (const [k, usedCnt] of Object.entries(counts.byKind)) {
      if (usedCnt > 0) {
        const haveCnt = handKindAvailable[k] ?? 0;
        if (usedCnt > haveCnt) {
          const label = SYNTAX_META_MAP[k as SyntaxKind]?.shortLabel ?? k;
          limitErrors.push(`手札にある ${label} の枚数（${haveCnt}枚）を超えて配置しています。`);
        }
      }
    }
  } else {
    // 手札指定なし（単体テスト等）の場合はデッキ上限に準拠
    if (counts.byKind.FOR > 1) {
      limitErrors.push('FOR は最大1個までしか配置できません。');
    }
  }

  function checkStructure(nodes: ProgramNode[]) {
    for (const node of nodes) {
      if (node.kind === 'IF') {
        if (!node.condition) {
          incompleteWarnings.push('条件式が未設定の IF ブロックがあります。');
        }
        if (node.thenBranch.length === 0) {
          incompleteWarnings.push('IF の成立時（THEN）の中身が空です。');
        }
        if (node.hasElse && node.elseBranch.length === 0) {
          incompleteWarnings.push('ELSE 分岐の中身が空です。');
        }
        checkStructure(node.thenBranch);
        if (node.hasElse) {
          checkStructure(node.elseBranch);
        }
      } else if (node.kind === 'FOR') {
        if (node.body.length === 0) {
          incompleteWarnings.push('FOR ループの中身が空です。');
        }
        if (node.body.length > rules.maxForBodyLength) {
          limitErrors.push(
            `FOR の内部には構文を ${rules.maxForBodyLength}個 しか配置できません（現在 ${node.body.length}個）。`
          );
        }
        checkStructure(node.body);
      }
    }
  }

  checkStructure(program);

  return {
    valid: limitErrors.length === 0 && incompleteWarnings.length === 0,
    limitErrors,
    incompleteWarnings,
    counts,
  };
}

/**
 * 60秒時間切れ時などに不完全ノードやFOR内部超過・手札超過を安全に整形する
 */
export function sanitizeProgram(
  program: Program,
  availableHand?: CardInstance[],
  partialRules?: Partial<GameRulesConfig>
): Program {
  const rules = resolveRules(partialRules);
  let usedTotal = 0;
  const remainingByKind: Record<string, number> = {};

  if (availableHand) {
    for (const c of availableHand) {
      remainingByKind[c.kind] = (remainingByKind[c.kind] ?? 0) + 1;
    }
  } else {
    for (const m of SYNTAX_CATALOG) {
      remainingByKind[m.kind] = m.maxInDeck;
    }
  }

  function canConsume(kind: SyntaxKind): boolean {
    if (usedTotal >= rules.maxBlocksPerTurn) return false;
    if ((remainingByKind[kind] ?? 0) <= 0) return false;
    return true;
  }

  function cleanNodes(nodes: ProgramNode[], limitCount?: number): ProgramNode[] {
    const result: ProgramNode[] = [];
    for (const node of nodes) {
      if (limitCount !== undefined && result.length >= limitCount) {
        break;
      }
      if (!canConsume(node.kind)) {
        continue;
      }

      if (node.kind === 'IF') {
        if (!node.condition) continue;
        usedTotal += 1;
        remainingByKind.IF -= 1;

        const cleanThen = cleanNodes(node.thenBranch);
        const cleanElse = node.hasElse ? cleanNodes(node.elseBranch) : [];

        if (cleanThen.length === 0 && cleanElse.length === 0) {
          usedTotal -= 1;
          remainingByKind.IF += 1;
          continue;
        }
        result.push({
          ...node,
          thenBranch: cleanThen,
          elseBranch: cleanElse,
          hasElse: node.hasElse && cleanElse.length > 0,
        });
      } else if (node.kind === 'FOR') {
        usedTotal += 1;
        remainingByKind.FOR -= 1;
        // FOR内部は必ず maxForBodyLength (1個) までに制限
        const cleanBody = cleanNodes(node.body, rules.maxForBodyLength);
        if (cleanBody.length === 0) {
          usedTotal -= 1;
          remainingByKind.FOR += 1;
          continue;
        }
        result.push({
          ...node,
          body: cleanBody,
        });
      } else {
        usedTotal += 1;
        remainingByKind[node.kind] -= 1;
        result.push({ ...node });
      }
    }
    return result;
  }

  return cleanNodes(program);
}
