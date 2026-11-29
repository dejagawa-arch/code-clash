import {
  AEGIS_CONVERT_DMG_RATIO,
  AEGIS_CONVERT_HP_RATIO,
  ATTACK_FLAT_BONUS,
  BLIGHT_BASE_DMG,
  BLIGHT_EXCESS_HP_RATIO,
  BLIGHT_HEAL_BLOCK_ADD_TURNS,
  BLIGHT_HP_RATIO,
  BLOCK_BREAK_SHIELD_SHRED,
  BLOCK_DAMAGE_MULTIPLIER,
  BLOCK_FLAT_BONUS,
  BLOCK_GEN_PER_TURN,
  BLOCK_STEAL_MAX,
  BLOCK_VITALITY_MAX_TRIGGERS,
  BUFF_HEAL_PERCENT,
  COMBO_BONUS_PER_HIT,
  CURSE_INITIAL_DAMAGE,
  DAMAGE_CAP_VALUE,
  DISPEL_STAT_RECOVER,
  EXCESS_BOMB_MULTIPLIER,
  EXECUTE_MULTIPLIER,
  FORTIFY_FLAT_BLOCK,
  FORTIFY_MULTIPLIER,
  GameRulesConfig,
  HEAL_BOOST_PERCENT,
  HOLY_NOVA_BASE_DMG,
  HOLY_NOVA_HEAL,
  HOLY_NOVA_TOTAL_HEAL_RATIO,
  INITIAL_SHIELD,
  MAX_STEPS_PER_TURN,
  OVERHEAL_WARD_MAX_PERCENT,
  OVERHEAL_WARD_PERCENT,
  OVERLOAD_MULTIPLIER,
  OVERLOAD_SELF_DAMAGE,
  REFLECT_RATIO,
  REGEN_AMOUNT,
  resolveRules,
  SANCTUARY_CLEANSE_BONUS_HEAL,
  SANCTUARY_HEAL,
  SHIELD_BASH_BASE_RATIO,
  SHIELD_BASH_SHIELD_RATIO,
  SIPHON_RATIO,
  THORNS_INIT_BLOCK,
  THORNS_MAX_PERCENT,
  THORNS_PERCENT_GAIN,
  VITAL_SACRIFICE_BOOST_PERCENT,
  VITAL_SACRIFICE_HEAL,
  VITAL_SACRIFICE_MAXHP_DROP,
  VITAL_SACRIFICE_MIN_MAXHP,
  WEAKEN_ALL_MAXHP_DROP,
  WEAKEN_ALL_STAT_DROP,
} from './constants';
import { getOpponentId } from './evaluator';
import { ProgramCursor } from './interpreter';
import {
  ActionNode,
  BattleEvent,
  CardInstance,
  DeckConfig,
  MatchResult,
  MatchState,
  PlayerBattleState,
  PlayerCardZones,
  PlayerId,
  Program,
  StepLog,
  SYNTAX_CATALOG,
  SyntaxKind,
  TurnSimulationResult,
} from './types';
import { countProgramBlocks, createDefaultDeck, sanitizeProgram } from './validator';

let cardSeq = 1;

export function shuffleCards(cards: CardInstance[]): CardInstance[] {
  const arr = [...cards];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildCardZonesFromDeck(
  deck: DeckConfig,
  drawCount: number
): PlayerCardZones {
  const allCards: CardInstance[] = [];
  for (const meta of SYNTAX_CATALOG) {
    const cnt = deck[meta.kind] ?? 0;
    for (let i = 0; i < cnt; i++) {
      cardSeq += 1;
      allCards.push({
        cardId: `card_${meta.kind}_${cardSeq}`,
        kind: meta.kind,
      });
    }
  }
  const shuffled = shuffleCards(allCards);
  return {
    hand: shuffled.slice(0, drawCount),
    drawPile: shuffled.slice(drawCount),
    discardPile: [],
    mulliganUsed: false,
  };
}

/**
 * 1ターン目限定の手札引き直し（マリガン）処理
 */
export function performMulligan(
  matchState: MatchState,
  playerId: PlayerId,
  partialRules?: Partial<GameRulesConfig>
): MatchState {
  const rules = resolveRules(partialRules);
  const zone = matchState.zones[playerId];
  if (matchState.turn !== 1 || zone.mulliganUsed) {
    return matchState;
  }
  const combined = shuffleCards([...zone.hand, ...zone.drawPile]);
  const drawN = Math.min(rules.handDrawCount, combined.length);

  return {
    ...matchState,
    zones: {
      ...matchState.zones,
      [playerId]: {
        hand: combined.slice(0, drawN),
        drawPile: combined.slice(drawN),
        discardPile: [...zone.discardPile],
        mulliganUsed: true,
      },
    },
  };
}

function consumeUsedCardsAndDrawNext(
  zone: PlayerCardZones,
  usedProgram: Program,
  drawForNextTurn: boolean,
  drawCount: number
): PlayerCardZones {
  const counts = countProgramBlocks(usedProgram);
  const usedIds = new Set(counts.usedCardIds);

  const nextHand: CardInstance[] = [];
  const newlyDiscarded: CardInstance[] = [];

  // 1. cardId が一致するカードを優先消費
  const remainingByKindNeed: Record<string, number> = { ...counts.byKind };
  for (const c of zone.hand) {
    if (usedIds.has(c.cardId)) {
      newlyDiscarded.push(c);
      remainingByKindNeed[c.kind] = Math.max(0, (remainingByKindNeed[c.kind] ?? 0) - 1);
    } else {
      nextHand.push(c);
    }
  }

  // 2. AI生成プログラム等で cardId 未指定だった場合は kind 一致で手札から消費
  const finalHand: CardInstance[] = [];
  for (const c of nextHand) {
    const need = remainingByKindNeed[c.kind] ?? 0;
    if (need > 0) {
      remainingByKindNeed[c.kind] = need - 1;
      newlyDiscarded.push(c);
    } else {
      finalHand.push(c);
    }
  }

  let nextDrawPile = [...zone.drawPile];
  if (drawForNextTurn && nextDrawPile.length > 0) {
    const n = Math.min(drawCount, nextDrawPile.length);
    finalHand.push(...nextDrawPile.slice(0, n));
    nextDrawPile = nextDrawPile.slice(n);
  }

  return {
    hand: finalHand,
    drawPile: nextDrawPile,
    discardPile: [...zone.discardPile, ...newlyDiscarded],
    mulliganUsed: zone.mulliganUsed,
  };
}

export function createInitialPlayerState(
  playerId: PlayerId,
  partialRules?: Partial<GameRulesConfig>
): PlayerBattleState {
  const rules = resolveRules(partialRules);
  return {
    playerId,
    hp: rules.initialHp,
    maxHp: rules.initialHp,
    baseAtk: rules.initialAtk,
    baseBlock: rules.initialBlock,
    shield: INITIAL_SHIELD,
    buffs: {
      attack: 0,
      block: 0,
      forLoop: 0,
      debuff: 0,
      healAmount: 0,
    },
    usedBuffsThisTurn: {
      attack: false,
      block: false,
      forLoop: false,
      debuff: false,
      healAmount: false,
    },
    healBoostPercent: 0,
    healWardPercent: 0,
    totalHealed: 0,
    blockGenPerTurn: 0,
    thornsPercent: 0,
    skipCharges: 0,
    reflectCharges: 0,
    curseStacks: 0,
    regenPerTurn: 0,
    healBlockTurns: 0,
    immortalThisTurn: false,
    damageCapThisTurn: null,
    attackCount: 0,
    vitalityTriggers: 0,
    lastAction: null,
  };
}

export function createInitialMatchState(
  decks?: Record<PlayerId, DeckConfig>,
  partialRules?: Partial<GameRulesConfig>
): MatchState {
  const rules = resolveRules(partialRules);
  const resolvedDecks: Record<PlayerId, DeckConfig> = decks ?? {
    P1: createDefaultDeck(),
    P2: createDefaultDeck(),
  };

  return {
    turn: 1,
    players: {
      P1: createInitialPlayerState('P1', rules),
      P2: createInitialPlayerState('P2', rules),
    },
    decks: {
      P1: { ...resolvedDecks.P1 },
      P2: { ...resolvedDecks.P2 },
    },
    zones: {
      P1: buildCardZonesFromDeck(resolvedDecks.P1, rules.handDrawCount),
      P2: buildCardZonesFromDeck(resolvedDecks.P2, rules.handDrawCount),
    },
    result: { status: 'ONGOING' },
  };
}

function clonePlayer(p: PlayerBattleState): PlayerBattleState {
  return {
    ...p,
    buffs: { ...p.buffs },
    usedBuffsThisTurn: { ...p.usedBuffsThisTurn },
    lastAction: p.lastAction ? { ...p.lastAction } : null,
  };
}

function clonePlayers(
  players: Record<PlayerId, PlayerBattleState>
): Record<PlayerId, PlayerBattleState> {
  return {
    P1: clonePlayer(players.P1),
    P2: clonePlayer(players.P2),
  };
}

const PLAYER_IDS: readonly PlayerId[] = ['P1', 'P2'];

const OFFENSIVE_KINDS = new Set<SyntaxKind>([
  'ATTACK',
  'BLOCK_BREAK',
  'COMBO',
  'EXECUTE',
  'SIPHON',
  'OVERLOAD',
  'DETONATE',
  'BLOCK_DAMAGE',
  'EXCESS_BOMB',
  'SHIELD_BASH',
  'AEGIS_CONVERT',
  'HOLY_NOVA',
  'BLIGHT',
]);

/**
 * 1ターン分の両プレイヤーのプログラムを同時実行シミュレーションする純粋関数
 */
export function simulateTurn(
  matchState: MatchState,
  rawPrograms: Record<PlayerId, Program>,
  partialRules?: Partial<GameRulesConfig>
): TurnSimulationResult {
  const rules = resolveRules(partialRules);
  const workingPlayers = clonePlayers(matchState.players);

  // 非持ち越し設定の場合のみターン開始時0リセット（デフォルトは persistentBlock = true で持ち越し！）
  if (!rules.persistentBlock) {
    workingPlayers.P1.shield = 0;
    workingPlayers.P2.shield = 0;
  }

  // ターン限定状態の初期化
  for (const pid of PLAYER_IDS) {
    workingPlayers[pid].immortalThisTurn = false;
    workingPlayers[pid].damageCapThisTurn = null;
    workingPlayers[pid].usedBuffsThisTurn = {
      attack: false,
      block: false,
      forLoop: false,
      debuff: false,
      healAmount: false,
    };
  }

  const calcBoostedHeal = (me: PlayerBattleState, baseAmount: number, markBuffUsed: boolean): number => {
    if (markBuffUsed && me.buffs.healAmount > 0) {
      me.usedBuffsThisTurn.healAmount = true;
    }
    const pct = me.healBoostPercent + me.buffs.healAmount;
    return Math.max(0, Math.floor(baseAmount * (1 + pct / 100)));
  };

  const applyPlayerHeal = (
    me: PlayerBattleState,
    baseAmount: number,
    markBuffUsed: boolean
  ): { healed: number; wardShield: number } => {
    const healed = calcBoostedHeal(me, baseAmount, markBuffUsed);
    me.hp += healed;
    me.totalHealed += healed;
    let wardShield = 0;
    if (healed > 0 && me.healWardPercent > 0) {
      wardShield = Math.floor((healed * me.healWardPercent) / 100);
      me.shield += wardShield;
    }
    return { healed, wardShield };
  };

  const hasHandP1 = matchState.zones.P1.hand.length > 0 || matchState.zones.P1.discardPile.length > 0;
  const hasHandP2 = matchState.zones.P2.hand.length > 0 || matchState.zones.P2.discardPile.length > 0;

  const sanitizedPrograms: Record<PlayerId, Program> = {
    P1: sanitizeProgram(rawPrograms.P1, hasHandP1 ? matchState.zones.P1.hand : undefined, rules),
    P2: sanitizeProgram(rawPrograms.P2, hasHandP2 ? matchState.zones.P2.hand : undefined, rules),
  };

  const cursors: Record<PlayerId, ProgramCursor> = {
    P1: new ProgramCursor(sanitizedPrograms.P1, rules),
    P2: new ProgramCursor(sanitizedPrograms.P2, rules),
  };

  const steps: StepLog[] = [];
  let result: MatchResult = { ...matchState.result };

  for (let stepNumber = 1; stepNumber <= MAX_STEPS_PER_TURN; stepNumber++) {
    if (result.status === 'FINISHED') break;

    const stateBefore = clonePlayers(workingPlayers);

    const p1Next = cursors.P1.nextAction('P1', workingPlayers);
    const p2Next = cursors.P2.nextAction('P2', workingPlayers);

    const rawStepActions: Record<PlayerId, ActionNode | null> = {
      P1: p1Next.action,
      P2: p2Next.action,
    };

    if (!rawStepActions.P1 && !rawStepActions.P2) {
      if (p1Next.traces.length > 0 || p2Next.traces.length > 0) {
        steps.push({
          stepNumber,
          traces: { P1: p1Next.traces, P2: p2Next.traces },
          actions: rawStepActions,
          events: [],
          stateBefore,
          stateAfter: clonePlayers(workingPlayers),
        });
      }
      break;
    }

    const events: BattleEvent[] = [];
    const effectiveActions: Record<PlayerId, ActionNode | null> = {
      P1: rawStepActions.P1,
      P2: rawStepActions.P2,
    };

    // --- サブフェーズ0: 既存SKIPチャージ消費 ＆ 同ステップSKIP発動 ---
    for (const pid of PLAYER_IDS) {
      if (effectiveActions[pid] && workingPlayers[pid].skipCharges > 0) {
        workingPlayers[pid].skipCharges -= 1;
        events.push({
          playerId: pid,
          kind: 'SKIP',
          message: `[${pid}] SKIP効果によりこのステップの行動（${effectiveActions[pid]!.kind}）が飛ばされた！`,
        });
        effectiveActions[pid] = null;
      }
    }

    // 同ステップでSKIPを実行したプレイヤーの処理（対称解決）
    const p1CastSkip = effectiveActions.P1?.kind === 'SKIP';
    const p2CastSkip = effectiveActions.P2?.kind === 'SKIP';

    if (p1CastSkip && p2CastSkip) {
      workingPlayers.P2.skipCharges += 1;
      workingPlayers.P1.skipCharges += 1;
      events.push({
        kind: 'SKIP',
        message: '両者が同時に SKIP を発動！互いの次の行動を1回ずつ封じた！',
      });
    } else if (p1CastSkip) {
      if (effectiveActions.P2) {
        events.push({
          playerId: 'P1',
          kind: 'SKIP',
          message: `[P1] SKIP 発動 → P2 の ${effectiveActions.P2.kind} を強制スキップ！`,
        });
        effectiveActions.P2 = null;
      } else {
        workingPlayers.P2.skipCharges += 1;
        events.push({
          playerId: 'P1',
          kind: 'SKIP',
          message: '[P1] SKIP 発動 → P2 の次の行動1回を予約スキップ！',
        });
      }
    } else if (p2CastSkip) {
      if (effectiveActions.P1) {
        events.push({
          playerId: 'P2',
          kind: 'SKIP',
          message: `[P2] SKIP 発動 → P1 の ${effectiveActions.P1.kind} を強制スキップ！`,
        });
        effectiveActions.P1 = null;
      } else {
        workingPlayers.P1.skipCharges += 1;
        events.push({
          playerId: 'P2',
          kind: 'SKIP',
          message: '[P2] SKIP 発動 → P1 の次の行動1回を予約スキップ！',
        });
      }
    }

    // COPY の解決（直前の自分の行動に変化）
    for (const pid of PLAYER_IDS) {
      const act = effectiveActions[pid];
      if (act?.kind === 'COPY') {
        const last = workingPlayers[pid].lastAction;
        if (last) {
          effectiveActions[pid] = { ...last, id: act.id };
          events.push({
            playerId: pid,
            kind: 'INFO',
            message: `[${pid}] COPY 発動 → 直前の ${last.kind} を複製実行！`,
          });
        } else {
          effectiveActions[pid] = null;
          events.push({
            playerId: pid,
            kind: 'INFO',
            message: `[${pid}] COPY 不発（直前に実行した行動がありません）`,
          });
        }
      }
    }

    // SANCTUARY はカーススリップ判定の前に自身のカースを1スタック解除・回復封印を1ターン短縮する
    const sanctuaryCleansed: Record<PlayerId, boolean> = { P1: false, P2: false };
    for (const pid of PLAYER_IDS) {
      if (effectiveActions[pid]?.kind === 'SANCTUARY') {
        const me = workingPlayers[pid];
        sanctuaryCleansed[pid] = me.curseStacks > 0 || me.healBlockTurns > 0;
        me.curseStacks = Math.max(0, me.curseStacks - 1);
        me.healBlockTurns = Math.max(0, me.healBlockTurns - 1);
      }
    }

    // CURSE（カース）スリップダメージ（行動実行時）
    for (const pid of PLAYER_IDS) {
      if (effectiveActions[pid] && workingPlayers[pid].curseStacks > 0) {
        const cDmg = workingPlayers[pid].curseStacks * rules.curseDamage;
        const minHp = workingPlayers[pid].immortalThisTurn ? 1 : 0;
        workingPlayers[pid].hp = Math.max(minHp, workingPlayers[pid].hp - cDmg);
        events.push({
          playerId: pid,
          kind: 'CURSE',
          message: `[${pid}] カースダメージにより HP -${cDmg}！（残HP ${workingPlayers[pid].hp}）`,
        });
      }
    }

    // --- サブフェーズ1: 自己浄化・防御構え・BUFF・リジェネ付与 ---
    for (const pid of PLAYER_IDS) {
      const act = effectiveActions[pid];
      if (!act) continue;
      const me = workingPlayers[pid];

      if (act.kind === 'DISPEL') {
        if (me.baseAtk < rules.initialAtk) {
          me.baseAtk = Math.min(rules.initialAtk, me.baseAtk + DISPEL_STAT_RECOVER);
        }
        if (me.baseBlock < rules.initialBlock) {
          me.baseBlock = Math.min(rules.initialBlock, me.baseBlock + DISPEL_STAT_RECOVER);
        }
        me.curseStacks = Math.max(0, me.curseStacks - 1);
        me.healBlockTurns = Math.max(0, me.healBlockTurns - 1);
        events.push({
          playerId: pid,
          kind: 'BUFF',
          message: `[${pid}] DISPEL 発動 → 下げられた基礎値を+${DISPEL_STAT_RECOVER}戻し、カース1スタック解除・回復封印1ターン短縮！`,
        });
      } else if (act.kind === 'SANCTUARY') {
        if (me.healBlockTurns > 0) {
          events.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[${pid}] SANCTUARY 展開 → カース1スタック解除・回復封印1ターン短縮！（残り回復封印 ${me.healBlockTurns}ターンのためHP回復は不発）`,
          });
        } else {
          const baseHeal =
            SANCTUARY_HEAL + (sanctuaryCleansed[pid] ? SANCTUARY_CLEANSE_BONUS_HEAL : 0);
          const { healed, wardShield } = applyPlayerHeal(me, baseHeal, true);
          events.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[${pid}] SANCTUARY 展開 → ${
              sanctuaryCleansed[pid]
                ? 'カース1スタック解除・回復封印1ターン短縮（浄化ボーナス発動！）し、'
                : ''
            }HP +${healed} 回復${wardShield > 0 ? ` ＆ 結晶Block +${wardShield}` : ''}！`,
          });
        }
      } else if (act.kind === 'OVERHEAL_WARD') {
        me.healWardPercent = Math.min(
          OVERHEAL_WARD_MAX_PERCENT,
          me.healWardPercent + OVERHEAL_WARD_PERCENT
        );
        events.push({
          playerId: pid,
          kind: 'BUFF',
          message: `[${pid}] OVERHEAL_WARD 発動 → HP回復時の ${me.healWardPercent}% をBlockとして同時生成！`,
        });
      } else if (act.kind === 'VITAL_SACRIFICE') {
        const beforeMax = me.maxHp;
        me.maxHp = Math.max(VITAL_SACRIFICE_MIN_MAXHP, me.maxHp - VITAL_SACRIFICE_MAXHP_DROP);
        me.healBoostPercent += VITAL_SACRIFICE_BOOST_PERCENT;
        events.push({
          playerId: pid,
          kind: 'BUFF',
          message: `[${pid}] VITAL_SACRIFICE 発動 → 最大HP圧縮（${beforeMax} → ${me.maxHp}）＆ 永続回復強化 +${VITAL_SACRIFICE_BOOST_PERCENT}%！`,
        });
      } else if (act.kind === 'THORNS') {
        me.shield += THORNS_INIT_BLOCK;
        me.thornsPercent = Math.min(THORNS_MAX_PERCENT, me.thornsPercent + THORNS_PERCENT_GAIN);
        events.push({
          playerId: pid,
          kind: 'BLOCK',
          message: `[${pid}] THORNS 展開 → Block +${THORNS_INIT_BLOCK}（現在${me.shield}）＆ Block軽減分の ${me.thornsPercent}% カウンター付与！`,
        });
      } else if (act.kind === 'IMMORTAL') {
        me.immortalThisTurn = true;
        events.push({
          playerId: pid,
          kind: 'BUFF',
          message: `[${pid}] IMMORTAL 発動 → このターン中 HP1 未満にならない！`,
        });
      } else if (act.kind === 'DAMAGE_CAP') {
        me.damageCapThisTurn = DAMAGE_CAP_VALUE;
        events.push({
          playerId: pid,
          kind: 'BUFF',
          message: `[${pid}] DAMAGE_CAP 発動 → このターン1撃の被HPダメージ上限を ${DAMAGE_CAP_VALUE} に制限！`,
        });
      } else if (act.kind === 'REFLECT') {
        me.reflectCharges += 1;
        events.push({
          playerId: pid,
          kind: 'BUFF',
          message: `[${pid}] REFLECT 展開 → 次の被攻撃ダメージを反射するバリアを付与！`,
        });
      } else if (act.kind === 'REGENERATE') {
        me.regenPerTurn += REGEN_AMOUNT;
        events.push({
          playerId: pid,
          kind: 'HEAL',
          message: `[${pid}] REGENERATE 付与 → 毎ターン終了時の基礎HP回復 +${REGEN_AMOUNT}！`,
        });
      } else if (act.kind === 'HEAL_BOOST') {
        me.healBoostPercent += HEAL_BOOST_PERCENT;
        events.push({
          playerId: pid,
          kind: 'BUFF',
          message: `[${pid}] HEAL_BOOST 発動 → 自身の回復量が永続 +${HEAL_BOOST_PERCENT}%（現在+${me.healBoostPercent}%）！`,
        });
      } else if (act.kind === 'BLOCK_GENERATION') {
        me.blockGenPerTurn += BLOCK_GEN_PER_TURN;
        events.push({
          playerId: pid,
          kind: 'BLOCK',
          message: `[${pid}] BLOCK_GENERATION 発動 → 以降の毎ターン開始時に Block +${BLOCK_GEN_PER_TURN}（合計+${me.blockGenPerTurn}/T）を獲得！`,
        });
      } else if (act.kind === 'BUFF') {
        if (act.target === 'ATTACK') {
          const cleansed = me.baseAtk < rules.initialAtk;
          if (cleansed) me.baseAtk = rules.initialAtk;
          me.buffs.attack += rules.buffAttackAmount;
          events.push({
            playerId: pid,
            kind: 'BUFF',
            message: `[${pid}] BUFF(ATTACK) → ATKバフ +${rules.buffAttackAmount}（合計+${me.buffs.attack}）${cleansed ? '＆ATKデバフ解除！' : ''}`,
          });
        } else if (act.target === 'BLOCK') {
          const cleansed = me.baseBlock < rules.initialBlock;
          if (cleansed) me.baseBlock = rules.initialBlock;
          me.buffs.block += rules.buffBlockAmount;
          events.push({
            playerId: pid,
            kind: 'BUFF',
            message: `[${pid}] BUFF(BLOCK) → BLOCKバフ +${rules.buffBlockAmount}（合計+${me.buffs.block}）${cleansed ? '＆BLOCKデバフ解除！' : ''}`,
          });
        } else if (act.target === 'FOR') {
          me.buffs.forLoop += rules.buffForAmount;
          events.push({
            playerId: pid,
            kind: 'BUFF',
            message: `[${pid}] BUFF(FOR) → FOR回数バフ +${rules.buffForAmount}回！`,
          });
        } else if (act.target === 'DEBUFF') {
          me.buffs.debuff += rules.buffDebuffAmount;
          events.push({
            playerId: pid,
            kind: 'BUFF',
            message: `[${pid}] BUFF(DEBUFF) → DEBUFFバフ +${rules.buffDebuffAmount}（合計+${me.buffs.debuff}）！`,
          });
        } else if (act.target === 'HEAL_AMOUNT') {
          const cleansed = me.healBlockTurns > 0;
          if (cleansed) me.healBlockTurns = Math.max(0, me.healBlockTurns - 1);
          me.buffs.healAmount += BUFF_HEAL_PERCENT;
          events.push({
            playerId: pid,
            kind: 'BUFF',
            message: `[${pid}] BUFF(HEAL_AMOUNT) → 回復量バフ +${BUFF_HEAL_PERCENT}%（合計+${me.buffs.healAmount}%）${
              cleansed ? '＆回復封印を1ターン短縮！' : '！'
            }`,
          });
        }
      }
    }

    // --- サブフェーズ2: 妨害（PURGE / DEBUFF / CURSE / HEAL_BLOCK / BLOCK_STEAL） ---
    const pendingSteals: Record<PlayerId, number> = { P1: 0, P2: 0 };
    for (const pid of PLAYER_IDS) {
      if (effectiveActions[pid]?.kind === 'BLOCK_STEAL') {
        const opp = workingPlayers[getOpponentId(pid)];
        pendingSteals[pid] = Math.min(BLOCK_STEAL_MAX, opp.shield);
      }
    }
    for (const pid of PLAYER_IDS) {
      const stolen = pendingSteals[pid];
      if (effectiveActions[pid]?.kind === 'BLOCK_STEAL') {
        const oppId = getOpponentId(pid);
        workingPlayers[oppId].shield = Math.max(0, workingPlayers[oppId].shield - stolen);
        workingPlayers[pid].shield += stolen;
        events.push({
          playerId: pid,
          kind: 'BLOCK',
          message: `[${pid}] BLOCK_STEAL → ${oppId} から Block を ${stolen} 奪取！（現在Block ${workingPlayers[pid].shield}）`,
        });
      }
    }

    for (const pid of PLAYER_IDS) {
      const act = effectiveActions[pid];
      if (!act) continue;
      const me = workingPlayers[pid];
      const oppId = getOpponentId(pid);
      const opp = workingPlayers[oppId];

      if (act.kind === 'PURGE') {
        opp.buffs = {
          attack: Math.floor(opp.buffs.attack * 0.5),
          block: Math.floor(opp.buffs.block * 0.5),
          forLoop: Math.floor(opp.buffs.forLoop * 0.5),
          debuff: Math.floor(opp.buffs.debuff * 0.5),
          healAmount: Math.floor(opp.buffs.healAmount * 0.5),
        };
        opp.healBoostPercent = Math.floor(opp.healBoostPercent * 0.5);
        opp.healWardPercent = Math.floor(opp.healWardPercent * 0.5);
        opp.blockGenPerTurn = Math.max(0, opp.blockGenPerTurn - 60);
        opp.thornsPercent = Math.max(0, opp.thornsPercent - 25);
        opp.reflectCharges = Math.max(0, opp.reflectCharges - 1);
        opp.regenPerTurn = Math.max(0, opp.regenPerTurn - 40);
        opp.attackCount = Math.max(0, opp.attackCount - 2);
        events.push({
          playerId: pid,
          kind: 'DEBUFF',
          message: `[${pid}] PURGE 発動 → ${oppId} の保持バフ・回復強化・結晶化を半減し、自動Block-60・棘-25%・反射-1・再生-40・連撃-2！`,
        });
      } else if (act.kind === 'WEAKEN_ALL') {
        const bonus = me.buffs.debuff;
        if (bonus > 0) {
          me.usedBuffsThisTurn.debuff = true;
        }
        const statDrop = WEAKEN_ALL_STAT_DROP + Math.floor(bonus * 0.5);
        const maxHpDrop = WEAKEN_ALL_MAXHP_DROP + bonus;
        opp.baseAtk = Math.max(0, opp.baseAtk - statDrop);
        opp.baseBlock = Math.max(0, opp.baseBlock - statDrop);
        opp.maxHp = Math.max(200, opp.maxHp - maxHpDrop);
        opp.attackCount = Math.max(0, opp.attackCount - 2);
        events.push({
          playerId: pid,
          kind: 'DEBUFF',
          message: `[${pid}] WEAKEN_ALL 発動 → ${oppId} の全ステータス弱体化！（ATK-${statDrop}, BLOCK-${statDrop}, 最大HP-${maxHpDrop}, 連撃-2）`,
        });
      } else if (act.kind === 'CURSE') {
        opp.curseStacks += 1;
        const floorHp = opp.immortalThisTurn ? 1 : 0;
        opp.hp = Math.max(floorHp, opp.hp - CURSE_INITIAL_DAMAGE);
        events.push({
          playerId: pid,
          kind: 'DEBUFF',
          message: `[${pid}] CURSE 発動 → ${oppId} に即時 -${CURSE_INITIAL_DAMAGE} HPダメージ ＆ 行動ごと -${rules.curseDamage} HPのカースを付与！（現在カース ×${opp.curseStacks}）`,
        });
      } else if (act.kind === 'BLIGHT') {
        opp.healBlockTurns += BLIGHT_HEAL_BLOCK_ADD_TURNS;
        const beforeRegen = opp.regenPerTurn;
        opp.regenPerTurn = Math.floor(opp.regenPerTurn * 0.5);
        events.push({
          playerId: pid,
          kind: 'DEBUFF',
          message: `[${pid}] BLIGHT 腐食効果 → ${oppId} に回復封印 +${BLIGHT_HEAL_BLOCK_ADD_TURNS}ターン付与${
            beforeRegen > 0 ? ` ＆ 継続回復を半減（${beforeRegen} → ${opp.regenPerTurn}）` : ''
          }！`,
        });
      } else if (act.kind === 'HEAL_BLOCK') {
        opp.healBlockTurns = Math.max(opp.healBlockTurns, 2);
        events.push({
          playerId: pid,
          kind: 'DEBUFF',
          message: `[${pid}] HEAL_BLOCK 発動 → ${oppId} のHP回復を2ターン封印！`,
        });
      } else if (act.kind === 'DEBUFF') {
        const bonus = me.buffs.debuff;
        if (bonus > 0) {
          me.usedBuffsThisTurn.debuff = true;
        }
        const amt = rules.baseDebuffAmount + bonus;
        if (act.target === 'ATK') {
          const before = opp.baseAtk;
          opp.baseAtk = Math.max(0, opp.baseAtk - amt);
          opp.attackCount = Math.max(0, opp.attackCount - 2);
          events.push({
            playerId: pid,
            kind: 'DEBUFF',
            message: `[${pid}] DEBUFF(ATK) → ${oppId} のATK基礎値 ${before} → ${opp.baseAtk} (-${amt}) ＆ 連撃数-2`,
          });
        } else {
          const before = opp.baseBlock;
          opp.baseBlock = Math.max(0, opp.baseBlock - amt);
          events.push({
            playerId: pid,
            kind: 'DEBUFF',
            message: `[${pid}] DEBUFF(BLOCK) → ${oppId} のBLOCK基礎値 ${before} → ${opp.baseBlock} (-${amt})`,
          });
        }
      }
    }

    // --- サブフェーズ3: BLOCK獲得 / HEAL / BLOCK_VITALITY ---
    for (const pid of PLAYER_IDS) {
      const act = effectiveActions[pid];
      if (!act) continue;
      const me = workingPlayers[pid];

      if (act.kind === 'BLOCK') {
        const bonus = me.buffs.block;
        if (bonus > 0) {
          me.usedBuffsThisTurn.block = true;
        }
        const gain = me.baseBlock + BLOCK_FLAT_BONUS + bonus;
        me.shield += gain;
        events.push({
          playerId: pid,
          kind: 'BLOCK',
          message: `[${pid}] BLOCK 獲得 +${gain} → 現在Block ${me.shield}（ターン持ち越し）`,
        });
      } else if (act.kind === 'FORTIFY') {
        const bonus = me.buffs.block;
        if (bonus > 0) {
          me.usedBuffsThisTurn.block = true;
        }
        const addAmt = FORTIFY_FLAT_BLOCK + bonus;
        const afterAdd = me.shield + addAmt;
        const nextShield = Math.floor(Math.round(afterAdd * FORTIFY_MULTIPLIER * 100) / 100);
        const multGain = nextShield - afterAdd;
        me.shield = nextShield;
        events.push({
          playerId: pid,
          kind: 'BLOCK',
          message: `[${pid}] FORTIFY 発動 → Block +${addAmt} ＆ 装甲1.4倍増幅(+${multGain}) → 現在Block ${me.shield}！`,
        });
      } else if (act.kind === 'HEAL') {
        if (me.healBlockTurns > 0) {
          events.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[${pid}] HEAL 不発（回復封印中！）`,
          });
        } else {
          const { healed: actualHeal, wardShield } = applyPlayerHeal(me, rules.healAmount, true);
          events.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[${pid}] HEAL +${actualHeal}${
              wardShield > 0 ? `（＋結晶Block +${wardShield}）` : ''
            } → 現在HP ${me.hp} / 最大${me.maxHp}${
              me.hp > me.maxHp ? '（オーバーヒール！）' : ''
            }`,
          });
        }
      } else if (act.kind === 'HOLY_NOVA') {
        if (me.healBlockTurns > 0) {
          events.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[${pid}] HOLY_NOVA の回復部分が不発（回復封印中！）`,
          });
        } else {
          const { healed, wardShield } = applyPlayerHeal(me, HOLY_NOVA_HEAL, true);
          events.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[${pid}] HOLY_NOVA 聖光回復 +${healed}${
              wardShield > 0 ? `（＋結晶Block +${wardShield}）` : ''
            }（累計回復量 ${me.totalHealed}）`,
          });
        }
      } else if (act.kind === 'VITAL_SACRIFICE') {
        if (me.healBlockTurns === 0) {
          const { healed, wardShield } = applyPlayerHeal(me, VITAL_SACRIFICE_HEAL, true);
          events.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[${pid}] VITAL_SACRIFICE 生命還元 +${healed}${
              wardShield > 0 ? `（＋結晶Block +${wardShield}）` : ''
            } → 現在HP ${me.hp} / 最大${me.maxHp}${
              me.hp > me.maxHp ? '（強制オーバーヒール！）' : ''
            }`,
          });
        }
      } else if (act.kind === 'BLOCK_VITALITY') {
        if (me.vitalityTriggers >= BLOCK_VITALITY_MAX_TRIGGERS) {
          events.push({
            playerId: pid,
            kind: 'VITALITY',
            message: `[${pid}] BLOCK_VITALITY 上限到達済み（最大${BLOCK_VITALITY_MAX_TRIGGERS}回まで）`,
          });
        } else if (me.shield >= rules.blockVitalityThreshold) {
          me.vitalityTriggers += 1;
          me.maxHp += rules.blockVitalityGain;
          let wardShield = 0;
          if (me.healBlockTurns === 0) {
            wardShield = applyPlayerHeal(me, rules.blockVitalityGain, true).wardShield;
          }
          events.push({
            playerId: pid,
            kind: 'VITALITY',
            message: `[${pid}] BLOCK_VITALITY 発動！（Block ${me.shield} >= 閾値${rules.blockVitalityThreshold}）→ 最大HP永続 +${rules.blockVitalityGain}（最大HP ${me.maxHp}${
              wardShield > 0 ? ` / 結晶Block +${wardShield}` : ''
            }）！`,
          });
        } else {
          events.push({
            playerId: pid,
            kind: 'VITALITY',
            message: `[${pid}] BLOCK_VITALITY 不発（現在Block ${me.shield} < 必要閾値 ${rules.blockVitalityThreshold}）`,
          });
        }
      }
    }

    // --- サブフェーズ4: 全攻撃系構文の同時計算・同時反映 ---
    interface PendingStrike {
      attackerId: PlayerId;
      defenderId: PlayerId;
      syntax: SyntaxKind;
      rawPower: number;
      pierceShield: boolean;
      shieldShred: number;
      lifestealRatio: number;
    }

    const strikes: PendingStrike[] = [];

    for (const pid of PLAYER_IDS) {
      const act = effectiveActions[pid];
      if (!act || !OFFENSIVE_KINDS.has(act.kind)) continue;

      const me = workingPlayers[pid];
      const oppId = getOpponentId(pid);
      const opp = workingPlayers[oppId];

      let rawPower = 0;
      let pierceShield = false;
      let shieldShred = 0;
      let lifestealRatio = 0;

      const consumeAttackBuffForTurn = (): number => {
        if (me.buffs.attack > 0) {
          me.usedBuffsThisTurn.attack = true;
        }
        return me.buffs.attack;
      };

      if (act.kind === 'ATTACK') {
        const b = consumeAttackBuffForTurn();
        rawPower = me.baseAtk + ATTACK_FLAT_BONUS + b;
      } else if (act.kind === 'BLOCK_BREAK') {
        const b = consumeAttackBuffForTurn();
        rawPower = me.baseAtk + b;
        pierceShield = true;
        shieldShred = BLOCK_BREAK_SHIELD_SHRED;
      } else if (act.kind === 'COMBO') {
        const b = consumeAttackBuffForTurn();
        rawPower = me.baseAtk + b + me.attackCount * COMBO_BONUS_PER_HIT;
      } else if (act.kind === 'EXECUTE') {
        const b = consumeAttackBuffForTurn();
        const mult = opp.hp <= opp.maxHp * 0.5 ? EXECUTE_MULTIPLIER : 1.0;
        rawPower = Math.floor((me.baseAtk + b) * mult);
      } else if (act.kind === 'SIPHON') {
        const b = consumeAttackBuffForTurn();
        rawPower = me.baseAtk + b;
        lifestealRatio = SIPHON_RATIO;
      } else if (act.kind === 'OVERLOAD') {
        const b = consumeAttackBuffForTurn();
        me.hp = Math.max(1, me.hp - OVERLOAD_SELF_DAMAGE);
        rawPower = Math.floor((me.baseAtk + b) * OVERLOAD_MULTIPLIER);
        events.push({
          playerId: pid,
          kind: 'INFO',
          message: `[${pid}] OVERLOAD 反動で自身HP -${OVERLOAD_SELF_DAMAGE}（残HP ${me.hp}）`,
        });
      } else if (act.kind === 'DETONATE') {
        const totalBuffPower =
          me.buffs.attack +
          me.buffs.block +
          me.buffs.debuff +
          me.buffs.healAmount +
          me.buffs.forLoop * 25;
        me.buffs = { attack: 0, block: 0, forLoop: 0, debuff: 0, healAmount: 0 };
        me.usedBuffsThisTurn = {
          attack: false,
          block: false,
          forLoop: false,
          debuff: false,
          healAmount: false,
        };
        rawPower = me.baseAtk + totalBuffPower * 2;
      } else if (act.kind === 'BLOCK_DAMAGE') {
        const consumed = me.shield;
        me.shield = 0;
        rawPower = Math.floor(consumed * BLOCK_DAMAGE_MULTIPLIER);
      } else if (act.kind === 'EXCESS_BOMB') {
        const excess = Math.max(0, me.hp - me.maxHp);
        me.hp -= excess;
        rawPower = Math.floor(excess * EXCESS_BOMB_MULTIPLIER);
        pierceShield = true;
      } else if (act.kind === 'SHIELD_BASH') {
        const b = consumeAttackBuffForTurn();
        const shieldPart = Math.floor(me.shield * SHIELD_BASH_SHIELD_RATIO);
        rawPower = Math.floor(me.baseBlock * SHIELD_BASH_BASE_RATIO) + shieldPart + b;
      } else if (act.kind === 'AEGIS_CONVERT') {
        const consumed = me.shield;
        me.shield = 0;
        const hpConverted = Math.floor(consumed * AEGIS_CONVERT_HP_RATIO);
        me.hp += hpConverted;
        rawPower = Math.floor(consumed * AEGIS_CONVERT_DMG_RATIO);
        events.push({
          playerId: pid,
          kind: 'HEAL',
          message:
            consumed > 0
              ? `[${pid}] AEGIS_CONVERT 発動 → Block ${consumed} をすべて消費し HP +${hpConverted}（現在HP ${me.hp}）！`
              : `[${pid}] AEGIS_CONVERT 不発（消費できるBlockがありません）`,
        });
      } else if (act.kind === 'HOLY_NOVA') {
        const b = consumeAttackBuffForTurn();
        const healScale = Math.floor(me.totalHealed * HOLY_NOVA_TOTAL_HEAL_RATIO);
        rawPower = HOLY_NOVA_BASE_DMG + healScale + b;
      } else if (act.kind === 'BLIGHT') {
        const b = consumeAttackBuffForTurn();
        const normalHp = Math.min(opp.hp, opp.maxHp);
        const excessHp = Math.max(0, opp.hp - opp.maxHp);
        rawPower =
          BLIGHT_BASE_DMG +
          Math.floor(normalHp * BLIGHT_HP_RATIO) +
          Math.floor(excessHp * BLIGHT_EXCESS_HP_RATIO) +
          b;
        pierceShield = true;
      }

      strikes.push({
        attackerId: pid,
        defenderId: oppId,
        syntax: act.kind,
        rawPower: Math.max(0, rawPower),
        pierceShield,
        shieldShred,
        lifestealRatio,
      });
    }

    // 同時ダメージ解決用デルタ
    const hpDamageTo: Record<PlayerId, number> = { P1: 0, P2: 0 };
    const shieldNewVal: Record<PlayerId, number> = {
      P1: workingPlayers.P1.shield,
      P2: workingPlayers.P2.shield,
    };
    const siphonHealTo: Record<PlayerId, number> = { P1: 0, P2: 0 };

    for (const st of strikes) {
      const attacker = workingPlayers[st.attackerId];
      const def = workingPlayers[st.defenderId];
      let incomingPower = st.rawPower;

      // 半減カウンター反射判定（上限なしで軽減分をそのまま反射！）
      if (def.reflectCharges > 0) {
        def.reflectCharges -= 1;
        const reflectedDmg = Math.floor(incomingPower * REFLECT_RATIO);
        incomingPower = Math.max(0, incomingPower - reflectedDmg);
        let actualReflected = reflectedDmg;
        const atkCap = attacker.damageCapThisTurn;
        if (atkCap !== null) actualReflected = Math.min(actualReflected, atkCap);
        hpDamageTo[st.attackerId] += actualReflected;
        events.push({
          playerId: st.defenderId,
          kind: 'REFLECT',
          message: `[${st.defenderId}] REFLECT 発動！ 被ダメージを半減し ${st.attackerId} に ${actualReflected} カウンター反射！`,
        });
      }

      const currentDefShield = shieldNewVal[st.defenderId];
      let blocked = 0;
      let hpDmg = incomingPower;

      if (st.shieldShred > 0) {
        blocked = Math.min(st.shieldShred, currentDefShield);
        shieldNewVal[st.defenderId] = Math.max(0, currentDefShield - blocked);
      } else if (!st.pierceShield) {
        blocked = Math.min(incomingPower, currentDefShield);
        hpDmg = Math.max(0, incomingPower - currentDefShield);
        shieldNewVal[st.defenderId] = Math.max(0, currentDefShield - blocked);

        if (blocked > 0 && def.thornsPercent > 0) {
          let thornsDmg = Math.floor((blocked * def.thornsPercent) / 100);
          if (attacker.damageCapThisTurn !== null) {
            thornsDmg = Math.min(thornsDmg, attacker.damageCapThisTurn);
          }
          if (thornsDmg > 0) {
            hpDamageTo[st.attackerId] += thornsDmg;
            events.push({
              playerId: st.defenderId,
              kind: 'REFLECT',
              message: `[${st.defenderId}] THORNS 棘カウンター！ Block軽減分(${blocked})から ${st.attackerId} に ${thornsDmg} 固定ダメージ！`,
            });
          }
        }
      }

      if (def.damageCapThisTurn !== null && hpDmg > def.damageCapThisTurn) {
        hpDmg = def.damageCapThisTurn;
      }

      hpDamageTo[st.defenderId] += hpDmg;

      // 連撃カウント更新：Blockで防がれて実HPダメージが0でも、攻撃が発動していれば連撃+1！
      if (st.rawPower > 0) {
        attacker.attackCount += 1;
      }

      if (st.lifestealRatio > 0 && hpDmg > 0) {
        siphonHealTo[st.attackerId] += Math.floor(hpDmg * st.lifestealRatio);
      }

      events.push({
        playerId: st.attackerId,
        kind: 'ATTACK',
        message:
          st.shieldShred > 0
            ? `[${st.attackerId}] ${st.syntax}（貫通 ${incomingPower}）→ Block -${blocked} 削り ＆ ${st.defenderId} に ${hpDmg} HPダメージ！`
            : st.pierceShield
              ? `[${st.attackerId}] ${st.syntax}（防御無視 ${incomingPower}）→ ${st.defenderId} に ${hpDmg} ダメージ！`
              : `[${st.attackerId}] ${st.syntax}（威力 ${incomingPower}）→ Block軽減 ${blocked} / ${st.defenderId} に ${hpDmg} ダメージ！`,
      });
    }

    for (const pid of PLAYER_IDS) {
      workingPlayers[pid].shield = shieldNewVal[pid];
      if (hpDamageTo[pid] > 0) {
        const floorHp = workingPlayers[pid].immortalThisTurn ? 1 : 0;
        workingPlayers[pid].hp = Math.max(floorHp, workingPlayers[pid].hp - hpDamageTo[pid]);
      }
    }

    // 吸血回復は被ダメ反映後（ただし既に0なら生存時のみ）
    for (const pid of PLAYER_IDS) {
      if (siphonHealTo[pid] > 0 && workingPlayers[pid].hp > 0) {
        const me = workingPlayers[pid];
        if (me.healBlockTurns === 0) {
          const { healed: boosted, wardShield } = applyPlayerHeal(me, siphonHealTo[pid], true);
          events.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[${pid}] SIPHON 吸収回復 +${boosted}${
              wardShield > 0 ? `（＋結晶Block +${wardShield}）` : ''
            }（現在HP ${me.hp}）`,
          });
        }
      }
    }

    // 直前行動の記録（COPY以外の実行動を記録）
    for (const pid of PLAYER_IDS) {
      const act = effectiveActions[pid];
      if (act && rawStepActions[pid]?.kind !== 'COPY') {
        workingPlayers[pid].lastAction = { ...act };
      }
    }

    // 勝敗チェック
    const p1Dead = workingPlayers.P1.hp <= 0;
    const p2Dead = workingPlayers.P2.hp <= 0;
    if (p1Dead || p2Dead) {
      const winner: PlayerId | 'DRAW' = p1Dead && p2Dead ? 'DRAW' : p2Dead ? 'P1' : 'P2';
      result = { status: 'FINISHED', winner, reason: 'KO' };
      events.push({
        kind: 'MATCH_ENDED',
        message:
          winner === 'DRAW'
            ? '【決着】相打ちにより 引き分け（DRAW）！'
            : `【決着】${winner === 'P1' ? 'PLAYER 1' : 'PLAYER 2'} のノックアウト勝利！`,
      });
    }

    steps.push({
      stepNumber,
      traces: { P1: p1Next.traces, P2: p2Next.traces },
      actions: rawStepActions,
      events,
      stateBefore,
      stateAfter: clonePlayers(workingPlayers),
    });

    if (result.status === 'FINISHED') break;
  }

  // --- ターン終了処理 ---
  const turnEndEvents: BattleEvent[] = [];

  if (result.status === 'ONGOING') {
    for (const pid of PLAYER_IDS) {
      const p = workingPlayers[pid];
      if (p.regenPerTurn > 0) {
        if (p.healBlockTurns === 0) {
          const { healed: regenHeal, wardShield } = applyPlayerHeal(p, p.regenPerTurn, true);
          turnEndEvents.push({
            playerId: pid,
            kind: 'HEAL',
            message: `[ターン終了] ${pid} の REGENERATE により HP +${regenHeal}${
              wardShield > 0 ? ` ＆ 結晶Block +${wardShield}` : ''
            }（現在HP ${p.hp}）`,
          });
        }
      }
      if (p.healBlockTurns > 0) {
        p.healBlockTurns -= 1;
      }
      p.immortalThisTurn = false;
      p.damageCapThisTurn = null;

      // このターン中に対象構文を使用したバフのみターン終了時に消滅（未使用バフは次ターンへ持ち越し）
      if (p.usedBuffsThisTurn.attack) p.buffs.attack = 0;
      if (p.usedBuffsThisTurn.block) p.buffs.block = 0;
      if (p.usedBuffsThisTurn.forLoop) p.buffs.forLoop = 0;
      if (p.usedBuffsThisTurn.debuff) p.buffs.debuff = 0;
      if (p.usedBuffsThisTurn.healAmount) p.buffs.healAmount = 0;
      p.usedBuffsThisTurn = {
        attack: false,
        block: false,
        forLoop: false,
        debuff: false,
        healAmount: false,
      };

      if (!rules.persistentBlock) {
        p.shield = 0;
      }
    }
  }

  let nextTurn = matchState.turn;
  const willContinueToNextTurn = result.status === 'ONGOING' && matchState.turn < rules.maxTurns;

  if (result.status === 'ONGOING' && matchState.turn >= rules.maxTurns) {
    const winner: PlayerId | 'DRAW' =
      workingPlayers.P1.hp > workingPlayers.P2.hp
        ? 'P1'
        : workingPlayers.P2.hp > workingPlayers.P1.hp
          ? 'P2'
          : 'DRAW';
    result = { status: 'FINISHED', winner, reason: 'TURN_LIMIT' };
  } else if (willContinueToNextTurn) {
    nextTurn = matchState.turn + 1;
    // 次ターン開始時処理：BLOCK_GENERATION の永続効果により以降のターン開始時にBlockを獲得！
    for (const pid of PLAYER_IDS) {
      const p = workingPlayers[pid];
      if (p.blockGenPerTurn > 0) {
        p.shield += p.blockGenPerTurn;
        turnEndEvents.push({
          playerId: pid,
          kind: 'BLOCK',
          message: `[TURN ${nextTurn} 開始時] ${pid} の BLOCK_GENERATION により Block +${p.blockGenPerTurn} 自動獲得！（現在Block ${p.shield}）`,
        });
      }
    }
  }

  // 使用した手札を捨て札へ送り、次ターンがある場合は山札から5枚ドローする
  const nextZones: Record<PlayerId, PlayerCardZones> = {
    P1: consumeUsedCardsAndDrawNext(
      matchState.zones.P1,
      sanitizedPrograms.P1,
      willContinueToNextTurn,
      rules.handDrawCount
    ),
    P2: consumeUsedCardsAndDrawNext(
      matchState.zones.P2,
      sanitizedPrograms.P2,
      willContinueToNextTurn,
      rules.handDrawCount
    ),
  };

  return {
    turn: matchState.turn,
    sanitizedPrograms,
    steps,
    turnEndEvents,
    stateAfterTurn: {
      turn: nextTurn,
      players: workingPlayers,
      decks: {
        P1: { ...matchState.decks.P1 },
        P2: { ...matchState.decks.P2 },
      },
      zones: nextZones,
      result,
    },
  };
}
