import React from 'react';
import { MatchState, PlayerId, Program, ProgramNode } from '../engine';
import { TurnHistoryItem } from '../state/useGameController';
import { SyntaxTooltip } from './SyntaxTooltip';

function flattenProgramNodes(nodes: ProgramNode[]): ProgramNode[] {
  const out: ProgramNode[] = [];
  for (const n of nodes) {
    out.push(n);
    if (n.kind === 'IF') {
      out.push(...flattenProgramNodes(n.thenBranch));
      if (n.hasElse) out.push(...flattenProgramNodes(n.elseBranch));
    } else if (n.kind === 'FOR') {
      out.push(...flattenProgramNodes(n.body));
    }
  }
  return out;
}

const ProgramSyntaxPills: React.FC<{ program: Program }> = ({ program }) => {
  const flat = flattenProgramNodes(program);
  if (flat.length === 0) return <span className="muted-tiny">（温存）</span>;
  return (
    <span className="opp-used-strip">
      {flat.map((n) => (
        <SyntaxTooltip
          key={n.id}
          kind={n.kind}
          buffTarget={n.kind === 'BUFF' ? n.target : undefined}
          debuffTarget={n.kind === 'DEBUFF' ? n.target : undefined}
        >
          <span className="opp-used-chip">
            {n.kind === 'BUFF' || n.kind === 'DEBUFF' ? `${n.kind}(${n.target})` : n.kind}
          </span>
        </SyntaxTooltip>
      ))}
    </span>
  );
};

interface ResultScreenProps {
  matchState: MatchState;
  history: TurnHistoryItem[];
  onRematchSameDecks: () => void;
  onRematchChangeDecks: () => void;
  onBackToTitle: () => void;
  myPlayerId?: PlayerId;
  waitingRematch?: boolean;
  opponentRematchReady?: boolean;
}

export const ResultScreen: React.FC<ResultScreenProps> = ({
  matchState,
  history,
  onRematchSameDecks,
  onRematchChangeDecks,
  onBackToTitle,
  myPlayerId,
  waitingRematch = false,
  opponentRematchReady = false,
}) => {
  const res = matchState.result;
  const winner = res.status === 'FINISHED' ? res.winner : 'DRAW';
  const reason = res.status === 'FINISHED' ? res.reason : 'TURN_LIMIT';

  const p1 = matchState.players.P1;
  const p2 = matchState.players.P2;

  return (
    <div className="screen-container center-screen">
      <div className="result-card">
        <div className="cyber-badge">MATCH FINISHED</div>
        <h1
          className={`result-headline ${
            winner === 'P1' ? 'win-p1' : winner === 'P2' ? 'win-p2' : 'win-draw'
          }`}
        >
          {winner === 'P1'
            ? 'PLAYER 1 WIN!'
            : winner === 'P2'
              ? 'PLAYER 2 WIN!'
              : 'DRAW GAME'}
        </h1>

        <p className="result-reason">
          {reason === 'KO'
            ? winner === 'DRAW'
              ? '同ステップでの相打ちノックアウト！'
              : '相手HPを 0 にしてノックアウト勝利！'
            : winner === 'DRAW'
              ? '3ターン終了時点で残りHPが同値のため引き分け！'
              : '3ターン終了時点の残りHP判定により勝利！'}
        </p>

        <div className="result-stats-grid">
          {(['P1', 'P2'] as const).map((pid) => {
            const p = pid === 'P1' ? p1 : p2;
            const isWin = winner === pid;
            return (
              <div
                key={pid}
                className={`result-player-box ${pid === 'P1' ? 'rbox-p1' : 'rbox-p2'} ${
                  isWin ? 'rbox-winner' : ''
                }`}
              >
                <div className="rbox-header">
                  <span className={`player-pill ${pid === 'P1' ? 'pill-p1' : 'pill-p2'}`}>
                    {pid === 'P1' ? 'PLAYER 1' : 'PLAYER 2'}
                    {myPlayerId === pid ? ' (あなた)' : ''}
                  </span>
                  {isWin && <span className="winner-crown">WINNER</span>}
                </div>
                <div className="rbox-hp">
                  最終HP <strong>{p.hp}</strong> <span>/ {p.maxHp}</span>
                </div>
                <div className="rbox-meta">
                  <span>最終Block: {p.shield}</span>
                  <span>基礎ATK: {p.baseAtk}</span>
                  <span>基礎BLK: {p.baseBlock}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="history-summary">
          <h3>ターン別サマリー（構文にカーソルを合わせると効果を表示）</h3>
          <div className="history-rows">
            {history.map((item) => {
              const after = item.simulation.stateAfterTurn.players;
              const progs = item.simulation.sanitizedPrograms;
              return (
                <div key={item.turn} className="history-row history-row-rich">
                  <div className="history-row-top">
                    <span className="turn-chip">TURN {item.turn}</span>
                    <span>総実行ステップ数: {item.simulation.steps.length}</span>
                    <span>
                      終了時HP — P1: <strong>{after.P1.hp}</strong> (Block {after.P1.shield}) / P2:{' '}
                      <strong>{after.P2.hp}</strong> (Block {after.P2.shield})
                    </span>
                  </div>
                  <div className="history-progs-line">
                    <span>P1使用: <ProgramSyntaxPills program={progs.P1} /></span>
                    <span>P2使用: <ProgramSyntaxPills program={progs.P2} /></span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {opponentRematchReady && !waitingRematch && (
          <p className="online-peer-banner">✓ 相手プレイヤーが再戦を希望しています！</p>
        )}

        <div className="result-actions">
          <button
            className="btn btn-primary btn-lg"
            disabled={waitingRematch}
            onClick={onRematchSameDecks}
          >
            {waitingRematch ? '相手の応答を待っています…' : '同じデッキですぐ再戦'}
          </button>
          <button className="btn btn-ghost" onClick={onRematchChangeDecks}>
            デッキを選び直して再戦
          </button>
          <button className="btn btn-ghost" onClick={onBackToTitle}>
            {myPlayerId ? 'ルームを退出してタイトルへ' : 'タイトルへ戻る'}
          </button>
        </div>
      </div>
    </div>
  );
};
