import {
  DEFAULT_GAME_RULES,
  GameRulesConfig,
  MAX_CONTROL_EVALS_PER_STEP,
} from './constants';
import { evaluateCondition } from './evaluator';
import {
  ActionNode,
  ControlTrace,
  PlayerBattleState,
  PlayerId,
  Program,
  ProgramNode,
} from './types';

type StackFrame =
  | { kind: 'SEQ'; nodes: ProgramNode[]; index: number }
  | {
      kind: 'FOR_LOOP';
      nodeId: string;
      body: ProgramNode[];
      currentIter: number;
      totalIter: number;
    };

export class ProgramCursor {
  private frames: StackFrame[];
  private rules: GameRulesConfig;

  constructor(program: Program, rules: GameRulesConfig = DEFAULT_GAME_RULES) {
    this.frames = program.length > 0 ? [{ kind: 'SEQ', nodes: program, index: 0 }] : [];
    this.rules = rules;
  }

  public isFinished(): boolean {
    return this.frames.length === 0;
  }

  public nextAction(
    selfId: PlayerId,
    players: Record<PlayerId, PlayerBattleState>
  ): { action: ActionNode | null; traces: ControlTrace[] } {
    const traces: ControlTrace[] = [];
    let evalCount = 0;

    while (this.frames.length > 0) {
      evalCount += 1;
      if (evalCount > MAX_CONTROL_EVALS_PER_STEP) {
        this.frames = [];
        break;
      }

      const top = this.frames[this.frames.length - 1];

      if (top.kind === 'SEQ') {
        if (top.index >= top.nodes.length) {
          this.frames.pop();
          continue;
        }

        const node = top.nodes[top.index];
        top.index += 1;

        if (node.kind === 'IF') {
          if (!node.condition) {
            continue;
          }
          const evalRes = evaluateCondition(node.condition, selfId, players);
          traces.push({
            nodeId: node.id,
            kind: 'IF_EVAL',
            resultBool: evalRes.result,
            message: `IF判定: ${evalRes.summary}`,
          });

          const nextBranch = evalRes.result
            ? node.thenBranch
            : node.hasElse
              ? node.elseBranch
              : [];

          if (nextBranch.length > 0) {
            this.frames.push({ kind: 'SEQ', nodes: nextBranch, index: 0 });
          }
          continue;
        }

        if (node.kind === 'FOR') {
          const bonus = players[selfId].buffs.forLoop;
          if (bonus > 0) {
            players[selfId].usedBuffsThisTurn.forLoop = true;
          }
          const totalIter = this.rules.baseForIterations + bonus;

          traces.push({
            nodeId: node.id,
            kind: 'FOR_ENTER',
            currentIter: 1,
            totalIter,
            consumedForBuff: bonus,
            message:
              bonus > 0
                ? `FOR開始: 1 / ${totalIter}回目 (BUFFにより+${bonus}回強化)`
                : `FOR開始: 1 / ${totalIter}回目`,
          });

          if (totalIter > 0 && node.body.length > 0) {
            this.frames.push({
              kind: 'FOR_LOOP',
              nodeId: node.id,
              body: node.body,
              currentIter: 1,
              totalIter,
            });
            this.frames.push({ kind: 'SEQ', nodes: node.body, index: 0 });
          }
          continue;
        }

        return { action: node, traces };
      } else {
        if (top.currentIter < top.totalIter) {
          top.currentIter += 1;
          traces.push({
            nodeId: top.nodeId,
            kind: 'FOR_ITERATE',
            currentIter: top.currentIter,
            totalIter: top.totalIter,
            message: `FOR継続: ${top.currentIter} / ${top.totalIter}回目`,
          });
          this.frames.push({ kind: 'SEQ', nodes: top.body, index: 0 });
          continue;
        } else {
          this.frames.pop();
          continue;
        }
      }
    }

    return { action: null, traces };
  }
}
