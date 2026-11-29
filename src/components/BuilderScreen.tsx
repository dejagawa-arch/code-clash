import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArithOp,
  BUILD_TIME_SECONDS,
  BuffTarget,
  CardInstance,
  CompareOp,
  DebuffTarget,
  Expression,
  IF_CONDITION_PRESETS,
  INITIAL_ATK,
  MAX_BLOCKS_PER_TURN,
  MAX_FOR_BODY_LENGTH,
  MAX_TURNS,
  MatchState,
  PlayerBattleState,
  PlayerId,
  Program,
  ProgramNode,
  SYNTAX_META_MAP,
  ValueOperand,
  validateProgram,
} from '../engine';
import { BranchIcon, ClockIcon, LoopIcon, ShieldIcon } from './Icons';
import { DeckStatusModal } from './DeckStatusModal';
import { SyntaxTooltip } from './SyntaxTooltip';
import {
  formatIfTemplateSummary,
  getAllIfTemplates,
  IfTemplateItem,
  loadCustomIfTemplates,
} from '../state/ifTemplateStorage';

interface BuilderScreenProps {
  playerId: PlayerId;
  matchState: MatchState;
  initialProgram?: Program;
  onMulligan?: () => void;
  onSubmit: (program: Program) => void;
  onCancelSubmit?: () => void;
  isOnline?: boolean;
  submittedWaiting?: boolean;
  opponentSubmitted?: boolean;
}

export type SlotTarget =
  | { container: 'ROOT' }
  | { container: 'IF_THEN'; nodeId: string }
  | { container: 'IF_ELSE'; nodeId: string }
  | { container: 'FOR_BODY'; nodeId: string };

let idSeq = 1;
function nextNodeId(prefix: string): string {
  idSeq += 1;
  return `${prefix}_${Date.now()}_${idSeq}`;
}

function createNodeFromCard(card: CardInstance): ProgramNode {
  if (card.kind === 'IF') {
    return {
      id: nextNodeId('if'),
      cardId: card.cardId,
      kind: 'IF',
      condition: IF_CONDITION_PRESETS[0].condition,
      thenBranch: [],
      hasElse: false,
      elseBranch: [],
    };
  }
  if (card.kind === 'FOR') {
    return {
      id: nextNodeId('for'),
      cardId: card.cardId,
      kind: 'FOR',
      body: [],
    };
  }
  if (card.kind === 'BUFF') {
    return {
      id: nextNodeId('buf'),
      cardId: card.cardId,
      kind: 'BUFF',
      target: 'ATTACK',
    };
  }
  if (card.kind === 'DEBUFF') {
    return {
      id: nextNodeId('deb'),
      cardId: card.cardId,
      kind: 'DEBUFF',
      target: 'ATK',
    };
  }
  return {
    id: nextNodeId(card.kind.toLowerCase()),
    cardId: card.cardId,
    kind: card.kind,
  };
}

function slotEquals(a: SlotTarget, b: SlotTarget): boolean {
  if (a.container !== b.container) return false;
  if (a.container === 'ROOT' && b.container === 'ROOT') return true;
  return 'nodeId' in a && 'nodeId' in b && a.nodeId === b.nodeId;
}

function slotAvailableInProgram(program: Program, slot: SlotTarget): boolean {
  if (slot.container === 'ROOT') return true;
  const targetId = slot.nodeId;
  const targetContainer = slot.container;
  let available = false;

  function walk(nodes: ProgramNode[]) {
    for (const n of nodes) {
      if (n.id === targetId) {
        if (targetContainer === 'IF_THEN' && n.kind === 'IF') available = true;
        if (targetContainer === 'IF_ELSE' && n.kind === 'IF' && n.hasElse) available = true;
        // FOR内部は1個未満のときだけ挿入可能！
        if (targetContainer === 'FOR_BODY' && n.kind === 'FOR' && n.body.length < MAX_FOR_BODY_LENGTH) {
          available = true;
        }
      }
      if (n.kind === 'IF') {
        walk(n.thenBranch);
        if (n.hasElse) walk(n.elseBranch);
      } else if (n.kind === 'FOR') {
        walk(n.body);
      }
    }
  }

  walk(program);
  return available;
}

function insertIntoSlot(program: Program, slot: SlotTarget, newNode: ProgramNode): Program {
  if (slot.container === 'ROOT') {
    return [...program, newNode];
  }
  const targetId = slot.nodeId;
  const targetContainer = slot.container;

  function mapNodes(nodes: ProgramNode[]): ProgramNode[] {
    return nodes.map((n) => {
      if (n.id === targetId) {
        if (n.kind === 'IF' && targetContainer === 'IF_THEN') {
          return { ...n, thenBranch: [...n.thenBranch, newNode] };
        }
        if (n.kind === 'IF' && targetContainer === 'IF_ELSE') {
          return { ...n, elseBranch: [...n.elseBranch, newNode] };
        }
        if (n.kind === 'FOR' && targetContainer === 'FOR_BODY') {
          if (n.body.length >= MAX_FOR_BODY_LENGTH) return n;
          return { ...n, body: [...n.body, newNode] };
        }
      }
      if (n.kind === 'IF') {
        return {
          ...n,
          thenBranch: mapNodes(n.thenBranch),
          elseBranch: mapNodes(n.elseBranch),
        };
      }
      if (n.kind === 'FOR') {
        return { ...n, body: mapNodes(n.body) };
      }
      return n;
    });
  }
  return mapNodes(program);
}

function updateNodeById(
  program: Program,
  nodeId: string,
  updater: (node: ProgramNode) => ProgramNode
): Program {
  return program.map((n) => {
    let current = n;
    if (current.id === nodeId) {
      current = updater(current);
    }
    if (current.kind === 'IF') {
      return {
        ...current,
        thenBranch: updateNodeById(current.thenBranch, nodeId, updater),
        elseBranch: updateNodeById(current.elseBranch, nodeId, updater),
      };
    }
    if (current.kind === 'FOR') {
      return {
        ...current,
        body: updateNodeById(current.body, nodeId, updater),
      };
    }
    return current;
  });
}

function removeNodeById(program: Program, nodeId: string): Program {
  return program
    .filter((n) => n.id !== nodeId)
    .map((n) => {
      if (n.kind === 'IF') {
        return {
          ...n,
          thenBranch: removeNodeById(n.thenBranch, nodeId),
          elseBranch: removeNodeById(n.elseBranch, nodeId),
        };
      }
      if (n.kind === 'FOR') {
        return {
          ...n,
          body: removeNodeById(n.body, nodeId),
        };
      }
      return n;
    });
}

function moveNodeInList(program: Program, nodeId: string, dir: -1 | 1): Program {
  function moveInArray(arr: ProgramNode[]): ProgramNode[] {
    const idx = arr.findIndex((x) => x.id === nodeId);
    if (idx !== -1) {
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= arr.length) return arr;
      const copy = [...arr];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    }
    return arr.map((n) => {
      if (n.kind === 'IF') {
        return {
          ...n,
          thenBranch: moveInArray(n.thenBranch),
          elseBranch: moveInArray(n.elseBranch),
        };
      }
      if (n.kind === 'FOR') {
        return { ...n, body: moveInArray(n.body) };
      }
      return n;
    });
  }
  return moveInArray(program);
}

const OPERAND_PRESETS: Array<{ label: string; value: string; operand: ValueOperand }> = [
  { label: '自分HP割合(%)', value: 'SELF:HP_PERCENT', operand: { kind: 'STAT', owner: 'SELF', stat: 'HP_PERCENT' } },
  { label: '相手HP割合(%)', value: 'OPPONENT:HP_PERCENT', operand: { kind: 'STAT', owner: 'OPPONENT', stat: 'HP_PERCENT' } },
  { label: '自分HP', value: 'SELF:HP', operand: { kind: 'STAT', owner: 'SELF', stat: 'HP' } },
  { label: '自分最大HP', value: 'SELF:MAX_HP', operand: { kind: 'STAT', owner: 'SELF', stat: 'MAX_HP' } },
  { label: '自分超過HP', value: 'SELF:EXCESS_HP', operand: { kind: 'STAT', owner: 'SELF', stat: 'EXCESS_HP' } },
  { label: '相手HP', value: 'OPPONENT:HP', operand: { kind: 'STAT', owner: 'OPPONENT', stat: 'HP' } },
  { label: '相手最大HP', value: 'OPPONENT:MAX_HP', operand: { kind: 'STAT', owner: 'OPPONENT', stat: 'MAX_HP' } },
  { label: '相手超過HP', value: 'OPPONENT:EXCESS_HP', operand: { kind: 'STAT', owner: 'OPPONENT', stat: 'EXCESS_HP' } },
  { label: '自分Block', value: 'SELF:BLOCK_SHIELD', operand: { kind: 'STAT', owner: 'SELF', stat: 'BLOCK_SHIELD' } },
  { label: '相手Block', value: 'OPPONENT:BLOCK_SHIELD', operand: { kind: 'STAT', owner: 'OPPONENT', stat: 'BLOCK_SHIELD' } },
  { label: '自分ATK', value: 'SELF:ATK', operand: { kind: 'STAT', owner: 'SELF', stat: 'ATK' } },
  { label: '相手ATK', value: 'OPPONENT:ATK', operand: { kind: 'STAT', owner: 'OPPONENT', stat: 'ATK' } },
  { label: '自分回復封印の残りターン', value: 'SELF:HEAL_BLOCK_TURNS', operand: { kind: 'STAT', owner: 'SELF', stat: 'HEAL_BLOCK_TURNS' } },
  { label: '数値', value: 'CONST', operand: { kind: 'CONSTANT', value: 50 } },
];

function operandToKey(op: ValueOperand): string {
  if (op.kind === 'CONSTANT') return 'CONST';
  return `${op.owner}:${op.stat}`;
}

const OperandPicker: React.FC<{
  operand: ValueOperand;
  onChange: (next: ValueOperand) => void;
}> = ({ operand, onChange }) => {
  const key = operandToKey(operand);
  return (
    <span className="operand-picker">
      <select
        className="cond-select"
        value={key}
        onChange={(e) => {
          const val = e.target.value;
          if (val === 'CONST') {
            onChange({ kind: 'CONSTANT', value: 500 });
          } else {
            const preset = OPERAND_PRESETS.find((p) => p.value === val);
            if (preset) onChange(preset.operand);
          }
        }}
      >
        {OPERAND_PRESETS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
      {operand.kind === 'CONSTANT' && (
        <input
          type="number"
          className="cond-num-input"
          min={0}
          max={9999}
          step={50}
          value={operand.value}
          onChange={(e) => {
            const num = Math.max(0, Math.min(9999, Number(e.target.value) || 0));
            onChange({ kind: 'CONSTANT', value: num });
          }}
        />
      )}
    </span>
  );
};

const ExpressionEditor: React.FC<{
  expr: Expression;
  onChange: (next: Expression) => void;
}> = ({ expr, onChange }) => {
  return (
    <div className="expr-editor">
      <OperandPicker operand={expr.left} onChange={(left) => onChange({ ...expr, left })} />
      <select
        className="cond-select cond-arith-select"
        value={expr.arithOp ?? 'NONE'}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'NONE') {
            onChange({ left: expr.left });
          } else {
            onChange({
              left: expr.left,
              arithOp: v as ArithOp,
              rightOperand: expr.rightOperand ?? { kind: 'CONSTANT', value: 100 },
            });
          }
        }}
      >
        <option value="NONE">±なし</option>
        <option value="ADD">＋</option>
        <option value="SUB">−</option>
      </select>
      {expr.arithOp && expr.rightOperand && (
        <OperandPicker
          operand={expr.rightOperand}
          onChange={(rightOperand) => onChange({ ...expr, rightOperand })}
        />
      )}
    </div>
  );
};

const MiniBuffBadges: React.FC<{ state: PlayerBattleState }> = ({ state }) => {
  const items: string[] = [];
  if (state.buffs.attack > 0) items.push(`ATK+${state.buffs.attack}`);
  if (state.buffs.block > 0) items.push(`BLK+${state.buffs.block}`);
  if (state.buffs.forLoop > 0) items.push(`FOR+${state.buffs.forLoop}回`);
  if (state.buffs.debuff > 0) items.push(`DEB+${state.buffs.debuff}`);
  if (state.buffs.healAmount > 0) items.push(`回復バフ+${state.buffs.healAmount}%`);
  if (state.healBoostPercent > 0) items.push(`回復強化+${state.healBoostPercent}%`);
  if (state.healWardPercent > 0) items.push(`結晶BLK+${state.healWardPercent}%`);
  if (state.totalHealed > 0) items.push(`累計回復${state.totalHealed}`);
  if (state.blockGenPerTurn > 0) items.push(`毎ターン自動BLK+${state.blockGenPerTurn}`);
  if (state.thornsPercent > 0) items.push(`棘${state.thornsPercent}%`);
  if (state.attackCount > 0) items.push(`連撃×${state.attackCount}`);
  if (state.reflectCharges > 0) items.push(`反射×${state.reflectCharges}`);
  if (state.regenPerTurn > 0) items.push(`再生+${state.regenPerTurn}`);
  if (state.curseStacks > 0) items.push(`カース×${state.curseStacks}`);
  if (state.healBlockTurns > 0) items.push(`回復封印(残${state.healBlockTurns}ターン)`);
  if (items.length === 0) return null;
  return (
    <span className="mini-buff-list">
      {items.map((t) => (
        <span key={t} className="mini-buff-tag">
          {t}
        </span>
      ))}
    </span>
  );
};

export const BuilderScreen: React.FC<BuilderScreenProps> = ({
  playerId,
  matchState,
  initialProgram,
  onMulligan,
  onSubmit,
  onCancelSubmit,
  isOnline = false,
  submittedWaiting = false,
  opponentSubmitted = false,
}) => {
  const [program, setProgram] = useState<Program>(() => initialProgram ?? []);
  const [selectedSlot, setSelectedSlot] = useState<SlotTarget>({ container: 'ROOT' });
  const [secondsLeft, setSecondsLeft] = useState<number>(BUILD_TIME_SECONDS);
  const [confirmIncomplete, setConfirmIncomplete] = useState(false);
  const [showDeckModal, setShowDeckModal] = useState(false);
  const ifTemplates = useMemo(() => getAllIfTemplates(loadCustomIfTemplates()), []);

  const zone = matchState.zones[playerId];
  const hand = zone.hand;
  const canMulligan = matchState.turn === 1 && !zone.mulliganUsed && Boolean(onMulligan) && !submittedWaiting;

  const programRef = useRef<Program>(program);
  programRef.current = program;
  const submittedRef = useRef(false);

  const activeSlot: SlotTarget = useMemo(
    () => (slotAvailableInProgram(program, selectedSlot) ? selectedSlot : { container: 'ROOT' }),
    [program, selectedSlot]
  );

  const validation = useMemo(() => validateProgram(program, hand), [program, hand]);
  const counts = validation.counts;
  const usedCardIdSet = useMemo(() => new Set(counts.usedCardIds), [counts.usedCardIds]);
  const isP1 = playerId === 'P1';

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          if (!submittedRef.current) {
            submittedRef.current = true;
            onSubmit(programRef.current);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [onSubmit]);

  const addHandCardToSlot = (card: CardInstance, targetSlot: SlotTarget = activeSlot) => {
    if (submittedWaiting) return;
    if (usedCardIdSet.has(card.cardId)) return;
    if (counts.total >= MAX_BLOCKS_PER_TURN) return;
    if (!slotAvailableInProgram(program, targetSlot)) return;

    const node = createNodeFromCard(card);
    setProgram((prev) => insertIntoSlot(prev, targetSlot, node));
    setConfirmIncomplete(false);

    if (node.kind === 'FOR') {
      setSelectedSlot({ container: 'FOR_BODY', nodeId: node.id });
    } else if (node.kind === 'IF') {
      setSelectedSlot({ container: 'IF_THEN', nodeId: node.id });
    } else if (targetSlot.container === 'FOR_BODY') {
      // FOR内部は1個入れたら自動でルート末尾へフォーカスを戻す！
      setSelectedSlot({ container: 'ROOT' });
    }
  };

  const handleMulliganClick = () => {
    if (!canMulligan || !onMulligan) return;
    setProgram([]);
    setSelectedSlot({ container: 'ROOT' });
    setConfirmIncomplete(false);
    onMulligan();
  };

  /**
   * IFテンプレートから一発でIFブロック（＋手札にある対応THEN/ELSEカード）を構築する
   */
  const applyIfTemplateFromHand = (tpl: IfTemplateItem) => {
    if (submittedWaiting) return;
    const unusedIf = hand.find((c) => c.kind === 'IF' && !usedCardIdSet.has(c.cardId));
    if (!unusedIf || counts.total >= MAX_BLOCKS_PER_TURN) return;

    const claimedCardIds = new Set(usedCardIdSet);
    claimedCardIds.add(unusedIf.cardId);
    let remainingBudget = MAX_BLOCKS_PER_TURN - (counts.total + 1);

    const thenNodes: ProgramNode[] = [];
    if (remainingBudget > 0) {
      const matchThen = hand.find(
        (c) => c.kind === tpl.thenAction && !claimedCardIds.has(c.cardId)
      );
      if (matchThen) {
        claimedCardIds.add(matchThen.cardId);
        remainingBudget -= 1;
        let tn = createNodeFromCard(matchThen);
        if (tn.kind === 'BUFF' && tpl.thenBuffTarget) {
          tn = { ...tn, target: tpl.thenBuffTarget };
        }
        if (tn.kind === 'DEBUFF' && tpl.thenDebuffTarget) {
          tn = { ...tn, target: tpl.thenDebuffTarget };
        }
        thenNodes.push(tn);
      }
    }

    const elseNodes: ProgramNode[] = [];
    const wantElse = tpl.elseAction !== 'NONE';
    if (wantElse && remainingBudget > 0) {
      const matchElse = hand.find(
        (c) => c.kind === tpl.elseAction && !claimedCardIds.has(c.cardId)
      );
      if (matchElse) {
        claimedCardIds.add(matchElse.cardId);
        remainingBudget -= 1;
        let en = createNodeFromCard(matchElse);
        if (en.kind === 'BUFF' && tpl.elseBuffTarget) {
          en = { ...en, target: tpl.elseBuffTarget };
        }
        if (en.kind === 'DEBUFF' && tpl.elseDebuffTarget) {
          en = { ...en, target: tpl.elseDebuffTarget };
        }
        elseNodes.push(en);
      }
    }

    const newIfNode: ProgramNode = {
      id: nextNodeId('if'),
      cardId: unusedIf.cardId,
      kind: 'IF',
      condition: JSON.parse(JSON.stringify(tpl.condition)),
      thenBranch: thenNodes,
      hasElse: wantElse,
      elseBranch: elseNodes,
    };

    const targetSlot = slotAvailableInProgram(program, activeSlot)
      ? activeSlot
      : { container: 'ROOT' as const };
    setProgram((prev) => insertIntoSlot(prev, targetSlot, newIfNode));
    setConfirmIncomplete(false);

    if (thenNodes.length === 0) {
      setSelectedSlot({ container: 'IF_THEN', nodeId: newIfNode.id });
    } else if (wantElse && elseNodes.length === 0) {
      setSelectedSlot({ container: 'IF_ELSE', nodeId: newIfNode.id });
    }
  };

  const handleManualSubmit = () => {
    if (submittedRef.current) return;
    if (validation.incompleteWarnings.length > 0 && !confirmIncomplete) {
      setConfirmIncomplete(true);
      return;
    }
    submittedRef.current = true;
    onSubmit(program);
  };

  const handleCancelSubmitted = () => {
    if (secondsLeft <= 0 || !onCancelSubmit) return;
    submittedRef.current = false;
    onCancelSubmit();
  };

  const handleDropOnSlot = (e: React.DragEvent, slot: SlotTarget) => {
    e.preventDefault();
    e.stopPropagation();
    const cardId = e.dataTransfer.getData('application/code-clash-cardid');
    const card = hand.find((c) => c.cardId === cardId);
    if (card) {
      setSelectedSlot(slot);
      addHandCardToSlot(card, slot);
    }
  };

  const renderSlotButton = (slot: SlotTarget, label: string, lockedMessage?: string) => {
    if (lockedMessage) {
      return <div className="slot-dropzone slot-full">{lockedMessage}</div>;
    }
    const isSelected = slotEquals(activeSlot, slot);
    const full = counts.total >= MAX_BLOCKS_PER_TURN;
    return (
      <div
        className={`slot-dropzone ${isSelected ? 'slot-selected' : ''} ${full ? 'slot-full' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedSlot(slot);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => handleDropOnSlot(e, slot)}
      >
        <span>
          {full
            ? `1ターンの配置上限（${MAX_BLOCKS_PER_TURN} / ${MAX_BLOCKS_PER_TURN}）に達しています`
            : isSelected
              ? `● 挿入先に選択中：${label}（左の手札カードをクリックまたはドロップ）`
              : `＋ ここを選択して追加（${label}）`}
        </span>
      </div>
    );
  };

  const renderNodeList = (nodes: ProgramNode[]) => {
    return nodes.map((node, idx) => {
      const meta = SYNTAX_META_MAP[node.kind];
      return (
        <div
          key={node.id}
          className={`ast-block cat-border-${meta.category.toLowerCase()}`}
        >
          <div className="ast-block-header">
            <div className="ast-block-title">
              <SyntaxTooltip
                kind={node.kind}
                buffTarget={node.kind === 'BUFF' ? node.target : undefined}
                debuffTarget={node.kind === 'DEBUFF' ? node.target : undefined}
              >
                <span className="ro-title ro-hoverable">
                  {node.kind === 'IF' && <BranchIcon size={17} />}
                  {node.kind === 'FOR' && <LoopIcon size={17} />}
                  <strong>{meta.shortLabel}</strong>
                </span>
              </SyntaxTooltip>

              {node.kind === 'BUFF' && (
                <div className="param-pills">
                  {(
                    [
                      ['ATTACK', 'ATTACK (+50 & デバフ全解除)'],
                      ['BLOCK', 'BLOCK (+50 & デバフ全解除)'],
                      ['FOR', 'FOR (+2回)'],
                      ['DEBUFF', 'DEBUFF (+50)'],
                      ['HEAL_AMOUNT', 'HEAL_AMOUNT (+50% & 回復封印1ターン短縮)'],
                    ] as Array<[BuffTarget, string]>
                  ).map(([val, text]) => (
                    <button
                      key={val}
                      type="button"
                      className={`pill-btn ${node.target === val ? 'pill-active' : ''}`}
                      onClick={() =>
                        setProgram((prev) =>
                          updateNodeById(prev, node.id, (n) =>
                            n.kind === 'BUFF' ? { ...n, target: val } : n
                          )
                        )
                      }
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}

              {node.kind === 'DEBUFF' && (
                <div className="param-pills">
                  {(
                    [
                      ['ATK', '相手ATK -50'],
                      ['BLOCK', '相手BLOCK基礎値 -50'],
                    ] as Array<[DebuffTarget, string]>
                  ).map(([val, text]) => (
                    <button
                      key={val}
                      type="button"
                      className={`pill-btn ${node.target === val ? 'pill-active' : ''}`}
                      onClick={() =>
                        setProgram((prev) =>
                          updateNodeById(prev, node.id, (n) =>
                            n.kind === 'DEBUFF' ? { ...n, target: val } : n
                          )
                        )
                      }
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}

              {node.kind !== 'BUFF' && node.kind !== 'DEBUFF' && node.kind !== 'IF' && (
                <span className="ast-desc">{meta.description}</span>
              )}
            </div>

            <div className="ast-block-controls">
              {node.kind === 'IF' && (
                <button
                  type="button"
                  className="btn-else-toggle"
                  onClick={() => {
                    const nextHasElse = !node.hasElse;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.kind === 'IF' ? { ...n, hasElse: nextHasElse } : n
                      )
                    );
                    if (nextHasElse) {
                      setSelectedSlot({ container: 'IF_ELSE', nodeId: node.id });
                    }
                  }}
                >
                  {node.hasElse ? 'ELSEを閉じる' : '＋ ELSE分岐を追加 (0枠)'}
                </button>
              )}
              <button
                type="button"
                className="icon-ctrl-btn"
                disabled={idx === 0}
                title="上へ移動"
                onClick={() => setProgram((prev) => moveNodeInList(prev, node.id, -1))}
              >
                ↑
              </button>
              <button
                type="button"
                className="icon-ctrl-btn"
                disabled={idx === nodes.length - 1}
                title="下へ移動"
                onClick={() => setProgram((prev) => moveNodeInList(prev, node.id, 1))}
              >
                ↓
              </button>
              <button
                type="button"
                className="icon-ctrl-btn btn-delete"
                title="手札へ戻す"
                onClick={() => setProgram((prev) => removeNodeById(prev, node.id))}
              >
                ×
              </button>
            </div>
          </div>

          {node.kind === 'IF' && node.condition && (
            <div className="if-editor-wrap">
              <div className="if-preset-bar">
                <span className="muted-tiny">テンプレ切替:</span>
                <select
                  className="cond-select"
                  defaultValue=""
                  onChange={(e) => {
                    const tpl = ifTemplates.find((t) => t.id === e.target.value);
                    if (!tpl) return;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.kind === 'IF'
                          ? {
                              ...n,
                              condition: JSON.parse(JSON.stringify(tpl.condition)),
                              hasElse: tpl.elseAction !== 'NONE' || n.hasElse,
                            }
                          : n
                      )
                    );
                    e.target.value = '';
                  }}
                >
                  <option value="" disabled>
                    ⚡ IFテンプレートを適用…
                  </option>
                  {ifTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}（{formatIfTemplateSummary(t)}）
                    </option>
                  ))}
                </select>
                <span className="muted-tiny">条件プリセット:</span>
                {IF_CONDITION_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    className="pill-btn"
                    onClick={() =>
                      setProgram((prev) =>
                        updateNodeById(prev, node.id, (n) =>
                          n.kind === 'IF' ? { ...n, condition: pr.condition } : n
                        )
                      )
                    }
                  >
                    {pr.label}
                  </button>
                ))}
              </div>

              <div className="if-condition-bar">
                <span className="cond-keyword">条件式:</span>
                <ExpressionEditor
                  expr={node.condition.left}
                  onChange={(left) =>
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.kind === 'IF' && n.condition
                          ? { ...n, condition: { ...n.condition, left } }
                          : n
                      )
                    )
                  }
                />
                <select
                  className="cond-select cond-op-select"
                  value={node.condition.op}
                  onChange={(e) => {
                    const op = e.target.value as CompareOp;
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.kind === 'IF' && n.condition
                          ? { ...n, condition: { ...n.condition, op } }
                          : n
                      )
                    );
                  }}
                >
                  <option value="LT">&lt;</option>
                  <option value="LTE">&lt;=</option>
                  <option value="EQ">==</option>
                  <option value="GTE">&gt;=</option>
                  <option value="GT">&gt;</option>
                </select>
                <ExpressionEditor
                  expr={node.condition.right}
                  onChange={(right) =>
                    setProgram((prev) =>
                      updateNodeById(prev, node.id, (n) =>
                        n.kind === 'IF' && n.condition
                          ? { ...n, condition: { ...n.condition, right } }
                          : n
                      )
                    )
                  }
                />
              </div>
            </div>
          )}

          {node.kind === 'IF' && (
            <div className="nested-branches">
              <div className="nested-container">
                <div className="nested-label label-then">成立時（THEN）</div>
                <div className="nested-body">
                  {renderNodeList(node.thenBranch)}
                  {renderSlotButton({ container: 'IF_THEN', nodeId: node.id }, 'IF成立時の中身')}
                </div>
              </div>

              {node.hasElse && (
                <div className="nested-container nested-else">
                  <div className="nested-label label-else">不成立時（ELSE ※枠消費なし）</div>
                  <div className="nested-body">
                    {renderNodeList(node.elseBranch)}
                    {renderSlotButton({ container: 'IF_ELSE', nodeId: node.id }, 'ELSE不成立時の中身')}
                  </div>
                </div>
              )}
            </div>
          )}

          {node.kind === 'FOR' && (
            <div className="nested-branches">
              <div className="nested-container">
                <div className="nested-label label-for">
                  FOR ループ内部（最大 {MAX_FOR_BODY_LENGTH} ブロックまで）
                </div>
                <div className="nested-body">
                  {renderNodeList(node.body)}
                  {renderSlotButton(
                    { container: 'FOR_BODY', nodeId: node.id },
                    'FORループの中身（1個のみ）',
                    node.body.length >= MAX_FOR_BODY_LENGTH
                      ? 'FOR内部は1ブロック制限のため配置済みです（1 / 1）'
                      : undefined
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    });
  };

  const selfState = matchState.players[playerId];
  const oppId: PlayerId = isP1 ? 'P2' : 'P1';
  const oppState = matchState.players[oppId];
  const oppDiscarded = matchState.zones[oppId].discardPile;

  return (
    <div className="screen-container builder-layout">
      <header className={`builder-topbar ${isP1 ? 'topbar-p1' : 'topbar-p2'}`}>
        <div className="topbar-left">
          <span className={`player-pill ${isP1 ? 'pill-p1' : 'pill-p2'}`}>
            {isP1 ? 'PLAYER 1 構築中' : 'PLAYER 2 構築中'}
          </span>
          <span className="turn-chip">
            TURN {matchState.turn} / {MAX_TURNS}
          </span>
          {isOnline && (
            <span className={`peer-submit-badge ${opponentSubmitted ? 'peer-done' : ''}`}>
              {opponentSubmitted ? '相手: 提出完了！' : '相手: 構築中…'}
            </span>
          )}
        </div>

        <div className="topbar-stats">
          <div className="hud-stat-box">
            <span className="hud-who">自分 ({playerId})</span>
            <span>
              HP <strong className={selfState.hp > selfState.maxHp ? 'hp-overhealed' : ''}>{selfState.hp}</strong>/{selfState.maxHp}
            </span>
            <span className="hud-block-val">
              <ShieldIcon size={13} /> Block <strong>{selfState.shield}</strong>
            </span>
            <span>
              ATK <strong className={selfState.baseAtk < INITIAL_ATK ? 'stat-debuffed' : ''}>{selfState.baseAtk}</strong>
            </span>
            <MiniBuffBadges state={selfState} />
          </div>

          <div className="hud-stat-box hud-opp">
            <span className="hud-who">相手 ({oppId})</span>
            <span>
              HP <strong className={oppState.hp > oppState.maxHp ? 'hp-overhealed' : ''}>{oppState.hp}</strong>/{oppState.maxHp}
            </span>
            <span className="hud-block-val">
              <ShieldIcon size={13} /> Block <strong>{oppState.shield}</strong>
            </span>
            <span>
              ATK <strong className={oppState.baseAtk < INITIAL_ATK ? 'stat-debuffed' : ''}>{oppState.baseAtk}</strong>
            </span>
            <MiniBuffBadges state={oppState} />
            {oppDiscarded.length > 0 && (
              <span className="opp-used-strip" title="前ターンまでに相手が使用した構文（カーソルを合わせると効果表示）">
                <span className="opp-used-label">相手使用済:</span>
                {oppDiscarded.map((c) => (
                  <SyntaxTooltip key={c.cardId} kind={c.kind}>
                    <span className="opp-used-chip">{c.kind}</span>
                  </SyntaxTooltip>
                ))}
              </span>
            )}
          </div>
        </div>

        <div className="topbar-right">
          <div className={`block-counter-badge ${counts.total >= MAX_BLOCKS_PER_TURN ? 'counter-max' : ''}`}>
            <span>配置数</span>
            <strong>
              {counts.total} / {MAX_BLOCKS_PER_TURN}
            </strong>
          </div>
          <div className={`timer-badge ${secondsLeft <= 10 ? 'timer-danger' : secondsLeft <= 20 ? 'timer-warn' : ''}`}>
            <ClockIcon size={18} />
            <strong>{secondsLeft}s</strong>
          </div>
        </div>
      </header>

      <div className="builder-main">
        {/* 左：現在の手札（ランダム配布）＆ 山札／捨て札情報 */}
        <aside className="palette-panel">
          <div className="hand-header">
            <div>
              <h3>手札（{hand.length - usedCardIdSet.size} / {hand.length}枚）</h3>
              <p className="palette-hint">使用したカードは試合中「捨て札」になります</p>
            </div>
            <div className="pile-counters">
              <button
                type="button"
                className="pile-pill pile-btn"
                onClick={() => setShowDeckModal(true)}
              >
                📋 デッキ確認（山札{zone.drawPile.length} / 捨{zone.discardPile.length}）
              </button>
            </div>
          </div>

          {canMulligan && (
            <button
              type="button"
              className="btn btn-battle btn-sm mulligan-btn"
              onClick={handleMulliganClick}
            >
              ↻ 手札5枚を引き直す（1ターン目・1回限定）
            </button>
          )}
          {matchState.turn === 1 && zone.mulliganUsed && (
            <div className="muted-tiny" style={{ textAlign: 'center' }}>
              ✓ 手札の引き直しを使用済みです
            </div>
          )}

          <div className="hand-card-list">
            {hand.map((card) => {
              const meta = SYNTAX_META_MAP[card.kind];
              const isPlaced = usedCardIdSet.has(card.cardId);
              const canPlace =
                !isPlaced &&
                counts.total < MAX_BLOCKS_PER_TURN &&
                slotAvailableInProgram(program, activeSlot);

              return (
                <button
                  key={card.cardId}
                  type="button"
                  draggable={canPlace}
                  onDragStart={(e) =>
                    e.dataTransfer.setData('application/code-clash-cardid', card.cardId)
                  }
                  disabled={!canPlace}
                  onClick={() => addHandCardToSlot(card)}
                  className={`palette-btn cat-border-${meta.category.toLowerCase()} ${
                    isPlaced ? 'hand-card-placed' : ''
                  }`}
                >
                  <div className="pal-text">
                    <strong>{meta.shortLabel}</strong>
                    <span>{meta.description}</span>
                  </div>
                  <span className="pal-remain">{isPlaced ? '配置中' : '手札'}</span>
                </button>
              );
            })}
          </div>

          <div className="palette-footer-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={program.length === 0 || submittedWaiting}
              onClick={() => {
                setProgram([]);
                setSelectedSlot({ container: 'ROOT' });
                setConfirmIncomplete(false);
              }}
            >
              配置をすべて手札に戻す
            </button>
          </div>
        </aside>

        {/* 右：プログラム構築キャンバス */}
        <section className="canvas-panel">
          <div className="canvas-header">
            <div>
              <h3>プログラム実行ツリー（最大{MAX_BLOCKS_PER_TURN}個配置・残した手札は次ターンに温存）</h3>
              <span className="muted-tiny">
                このターンに提出したブロックのみ捨て札になり、使わなかった手札は手元に残ります（次ターン開始時に山札から5枚追加ドロー）
              </span>
            </div>
          </div>

          {hand.some((c) => c.kind === 'IF' && !usedCardIdSet.has(c.cardId)) &&
            counts.total < MAX_BLOCKS_PER_TURN && (
              <div className="if-quick-launch-bar">
                <span className="cond-keyword">⚡ IFテンプレート一発セット:</span>
                {ifTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="pill-btn"
                    title={formatIfTemplateSummary(tpl)}
                    onClick={() => applyIfTemplateFromHand(tpl)}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            )}

          <div className="canvas-body">
            {renderNodeList(program)}
            {renderSlotButton({ container: 'ROOT' }, 'メインプログラム末尾')}
          </div>

          {validation.incompleteWarnings.length > 0 && (
            <div className="warning-banner">
              <div>
                <strong>未完成の制御ブロックがあります：</strong>
                <ul>
                  {validation.incompleteWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
                {confirmIncomplete && (
                  <p className="confirm-note">
                    ※このまま提出すると空のブロックは自動スキップされます。もう一度「そのまま確定する」を押すと提出します。
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="canvas-submit-bar">
            <span className="muted-text">
              {submittedWaiting
                ? 'プログラム提出済み！相手プレイヤーの提出を待っています…'
                : program.length === 0
                  ? '※未配置のまま確定すると手札をすべて温存してターンを終えます'
                  : `今回の消費手札: ${counts.total}枚（最大${MAX_BLOCKS_PER_TURN}枚）`}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={submittedWaiting}
              onClick={handleManualSubmit}
            >
              {submittedWaiting
                ? '相手の提出待ち…'
                : confirmIncomplete
                  ? 'そのまま確定する'
                  : 'プログラム提出・確定！'}
            </button>
          </div>
        </section>
      </div>

      {submittedWaiting && (
        <div className="waiting-overlay">
          <div className="waiting-modal">
            <h3>プログラム提出完了！</h3>
            <p className="pulse-text">
              相手プレイヤーがプログラムを提出するのを待っています…
              <br />
              両者の提出が揃いしだい自動で同時バトルが始まります！
            </p>
            {onCancelSubmit && secondsLeft > 0 && (
              <div style={{ marginTop: 18 }}>
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={handleCancelSubmitted}
                >
                  提出をキャンセルして組み直す（残り {secondsLeft}秒）
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {showDeckModal && (
        <DeckStatusModal
          playerId={playerId}
          zone={zone}
          placedCardIds={usedCardIdSet}
          onClose={() => setShowDeckModal(false)}
        />
      )}
    </div>
  );
};
