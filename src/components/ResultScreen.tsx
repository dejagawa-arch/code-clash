import React from 'react';
import { MatchState, PlayerId } from '../engine';
import { TurnHistoryItem } from '../state/useGameController';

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
          <h3>ターン別サマリー</h3>
          <div className="history-rows">
            {history.map((item) => {
              const after = item.simulation.stateAfterTurn.players;
              return (
                <div key={item.turn} className="history-row">
                  <span className="turn-chip">TURN {item.turn}</span>
                  <span>総実行ステップ数: {item.simulation.steps.length}</span>
                  <span>
                    終了時HP — P1: <strong>{after.P1.hp}</strong> (Block {after.P1.shield}) / P2:{' '}
                    <strong>{after.P2.hp}</strong> (Block {after.P2.shield})
                  </span>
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
