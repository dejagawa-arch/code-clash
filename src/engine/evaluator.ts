import {
  ArithOp,
  CompareOp,
  Condition,
  Expression,
  PlayerBattleState,
  PlayerId,
  StatTargetOwner,
  StatType,
  ValueOperand,
} from './types';

export function getOpponentId(playerId: PlayerId): PlayerId {
  return playerId === 'P1' ? 'P2' : 'P1';
}

export function evaluateOperand(
  operand: ValueOperand,
  selfId: PlayerId,
  players: Record<PlayerId, PlayerBattleState>
): number {
  if (operand.kind === 'CONSTANT') {
    return operand.value;
  }
  const targetId = operand.owner === 'SELF' ? selfId : getOpponentId(selfId);
  const target = players[targetId];
  switch (operand.stat) {
    case 'HP':
      return target.hp;
    case 'MAX_HP':
      return target.maxHp;
    case 'HP_PERCENT':
      return target.maxHp > 0 ? Math.round((target.hp / target.maxHp) * 100) : 0;
    case 'EXCESS_HP':
      return Math.max(0, target.hp - target.maxHp);
    case 'ATK':
      return target.baseAtk;
    case 'BLOCK_SHIELD':
      return target.shield;
    case 'BLOCK_BASE':
      return target.baseBlock;
    case 'HEAL_BLOCK_TURNS':
      return target.healBlockTurns;
  }
}

export function evaluateExpression(
  expr: Expression,
  selfId: PlayerId,
  players: Record<PlayerId, PlayerBattleState>
): number {
  const leftVal = evaluateOperand(expr.left, selfId, players);
  if (!expr.arithOp || !expr.rightOperand) {
    return leftVal;
  }
  const rightVal = evaluateOperand(expr.rightOperand, selfId, players);
  if (expr.arithOp === 'ADD') {
    return leftVal + rightVal;
  }
  return leftVal - rightVal;
}

export function compareValues(left: number, op: CompareOp, right: number): boolean {
  switch (op) {
    case 'EQ':
      return left === right;
    case 'GT':
      return left > right;
    case 'LT':
      return left < right;
    case 'GTE':
      return left >= right;
    case 'LTE':
      return left <= right;
  }
}

const OWNER_LABEL: Record<StatTargetOwner, string> = {
  SELF: '自分',
  OPPONENT: '相手',
};

const STAT_LABEL: Record<StatType, string> = {
  HP: 'HP',
  MAX_HP: '最大HP',
  HP_PERCENT: 'HP割合(%)',
  EXCESS_HP: '超過HP',
  ATK: 'ATK',
  BLOCK_SHIELD: 'Block',
  BLOCK_BASE: 'BLOCK基礎値',
  HEAL_BLOCK_TURNS: '回復封印の残りターン',
};

const COMPARE_SYMBOL: Record<CompareOp, string> = {
  EQ: '==',
  GT: '>',
  LT: '<',
  GTE: '>=',
  LTE: '<=',
};

const ARITH_SYMBOL: Record<ArithOp, string> = {
  ADD: '+',
  SUB: '-',
};

export function formatOperand(operand: ValueOperand): string {
  if (operand.kind === 'CONSTANT') {
    return String(operand.value);
  }
  return `${OWNER_LABEL[operand.owner]}${STAT_LABEL[operand.stat]}`;
}

export function formatExpression(expr: Expression): string {
  const leftStr = formatOperand(expr.left);
  if (!expr.arithOp || !expr.rightOperand) {
    return leftStr;
  }
  return `${leftStr} ${ARITH_SYMBOL[expr.arithOp]} ${formatOperand(expr.rightOperand)}`;
}

export function formatCondition(cond: Condition | null): string {
  if (!cond) {
    return '条件未設定';
  }
  return `${formatExpression(cond.left)} ${COMPARE_SYMBOL[cond.op]} ${formatExpression(cond.right)}`;
}

export function evaluateCondition(
  cond: Condition,
  selfId: PlayerId,
  players: Record<PlayerId, PlayerBattleState>
): { result: boolean; leftVal: number; rightVal: number; summary: string } {
  const leftVal = evaluateExpression(cond.left, selfId, players);
  const rightVal = evaluateExpression(cond.right, selfId, players);
  const result = compareValues(leftVal, cond.op, rightVal);
  const summary = `${formatCondition(cond)} (${leftVal} ${COMPARE_SYMBOL[cond.op]} ${rightVal} → ${
    result ? '成立' : '不成立'
  })`;
  return { result, leftVal, rightVal, summary };
}

export interface ConditionPreset {
  id: string;
  label: string;
  condition: Condition;
}

export const IF_CONDITION_PRESETS: readonly ConditionPreset[] = [
  {
    id: 'self_hp_50p',
    label: '自分HP <= 50%（ピンチ時）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'SELF', stat: 'HP_PERCENT' } },
      op: 'LTE',
      right: { left: { kind: 'CONSTANT', value: 50 } },
    },
  },
  {
    id: 'opp_hp_50p',
    label: '相手HP <= 50%（処刑圏内）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'OPPONENT', stat: 'HP_PERCENT' } },
      op: 'LTE',
      right: { left: { kind: 'CONSTANT', value: 50 } },
    },
  },
  {
    id: 'opp_hp_30p',
    label: '相手HP <= 30%（瀕死追撃）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'OPPONENT', stat: 'HP_PERCENT' } },
      op: 'LTE',
      right: { left: { kind: 'CONSTANT', value: 30 } },
    },
  },
  {
    id: 'opp_has_block',
    label: '相手Block > 0（敵シールド中）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'OPPONENT', stat: 'BLOCK_SHIELD' } },
      op: 'GT',
      right: { left: { kind: 'CONSTANT', value: 0 } },
    },
  },
  {
    id: 'self_block_200',
    label: '自分Block >= 200（閾値到達）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'SELF', stat: 'BLOCK_SHIELD' } },
      op: 'GTE',
      right: { left: { kind: 'CONSTANT', value: 200 } },
    },
  },
  {
    id: 'self_overhealed',
    label: '自分HP > 自分最大HP（超過HPあり）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'SELF', stat: 'HP' } },
      op: 'GT',
      right: { left: { kind: 'STAT', owner: 'SELF', stat: 'MAX_HP' } },
    },
  },
  {
    id: 'self_excess_200',
    label: '自分超過HP >= 200（起爆ライン）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'SELF', stat: 'EXCESS_HP' } },
      op: 'GTE',
      right: { left: { kind: 'CONSTANT', value: 200 } },
    },
  },
  {
    id: 'self_heal_blocked',
    label: '自分が回復封印中（残りターン > 0）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'SELF', stat: 'HEAL_BLOCK_TURNS' } },
      op: 'GT',
      right: { left: { kind: 'CONSTANT', value: 0 } },
    },
  },
  {
    id: 'self_hp_behind',
    label: '自分HP < 相手HP（体力劣勢）',
    condition: {
      left: { left: { kind: 'STAT', owner: 'SELF', stat: 'HP' } },
      op: 'LT',
      right: { left: { kind: 'STAT', owner: 'OPPONENT', stat: 'HP' } },
    },
  },
];
