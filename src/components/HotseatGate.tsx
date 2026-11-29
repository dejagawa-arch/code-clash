import React from 'react';
import { INITIAL_ATK, INITIAL_BLOCK, MAX_TURNS, MatchState } from '../engine';

interface HotseatGateProps {
  mode: 'P1_BUILD' | 'P2_BUILD' | 'READY_BATTLE';
  matchState: MatchState;
  onProceed: () => void;
  onUndoPreviousSubmit?: () => void;
}

export const HotseatGate: React.FC<HotseatGateProps> = ({
  mode,
  matchState,
  onProceed,
  onUndoPreviousSubmit,
}) => {
  const p1 = matchState.players.P1;
  const p2 = matchState.players.P2;

  return (
    <div className="screen-container center-screen">
      <div className="gate-card">
        <div className="turn-banner">
          TURN {matchState.turn} <span>/ {MAX_TURNS}</span>
        </div>

        <div className="gate-status-summary">
          {(['P1', 'P2'] as const).map((pid) => {
            const p = pid === 'P1' ? p1 : p2;
            const z = matchState.zones[pid];
            return (
              <div key={pid} className={`mini-stat-card ${pid === 'P1' ? 'mini-p1' : 'mini-p2'}`}>
                <div className="mini-header">
                  <span className={`player-pill ${pid === 'P1' ? 'pill-p1' : 'pill-p2'}`}>
                    {pid === 'P1' ? 'PLAYER 1' : 'PLAYER 2'}
                  </span>
                  <span className="mini-hp">
                    HP <strong className={p.hp > p.maxHp ? 'hp-overhealed' : ''}>{p.hp}</strong> / {p.maxHp}
                  </span>
                </div>
                <div className="mini-row">
                  <span>Block: <strong>{p.shield}</strong></span>
                  <span>
                    ATK:{' '}
                    <strong className={p.baseAtk < INITIAL_ATK ? 'stat-debuffed' : ''}>
                      {p.baseAtk}
                    </strong>
                  </span>
                  <span>
                    基礎BLK:{' '}
                    <strong className={p.baseBlock < INITIAL_BLOCK ? 'stat-debuffed' : ''}>
                      {p.baseBlock}
                    </strong>
                  </span>
                </div>
                <div className="muted-tiny" style={{ marginTop: 6 }}>
                  手札 {z.hand.length}枚 / 山札 {z.drawPile.length}枚 / 捨て札 {z.discardPile.length}枚
                </div>
              </div>
            );
          })}
        </div>

        {mode === 'P1_BUILD' && (
          <div className="gate-message">
            <h2>PLAYER 1 のプログラム構築フェーズ</h2>
            <p>
              手札は非公開です！相手（PLAYER 2）に画面が見えない状態にしてから開始してください。
              <br />
              制限時間は <strong>60秒</strong> です。
            </p>
            <button className="btn btn-primary btn-xl" onClick={onProceed}>
              PLAYER 1 手札確認 ＆ 構築スタート
            </button>
          </div>
        )}

        {mode === 'P2_BUILD' && (
          <div className="gate-message">
            <h2>PLAYER 1 のプログラムを秘匿保存しました！</h2>
            <p>
              パソコンを交代し、相手（PLAYER 1）に画面が見えない状態で開始してください。
              <br />
              制限時間は <strong>60秒</strong> です。
            </p>
            <div className="hero-actions">
              <button className="btn btn-accent btn-xl" onClick={onProceed}>
                PLAYER 2 手札確認 ＆ 構築スタート
              </button>
              {onUndoPreviousSubmit && (
                <button className="btn btn-ghost btn-sm" onClick={onUndoPreviousSubmit}>
                  ← P1が誤って確定した場合はやり直す
                </button>
              )}
            </div>
          </div>
        )}

        {mode === 'READY_BATTLE' && (
          <div className="gate-message">
            <h2>両プレイヤーのプログラム提出完了！</h2>
            <p>
              ここからは <strong>2人一緒に画面を見てください！</strong>
              <br />
              両者のプログラムを公開し、同時実行を開始します。
            </p>
            <div className="hero-actions">
              <button className="btn btn-battle btn-xl" onClick={onProceed}>
                プログラム公開 ＆ 同時実行スタート！
              </button>
              {onUndoPreviousSubmit && (
                <button className="btn btn-ghost btn-sm" onClick={onUndoPreviousSubmit}>
                  ← P2が誤って確定した場合はやり直す
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
