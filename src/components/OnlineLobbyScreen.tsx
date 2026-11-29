import React, { useEffect, useRef, useState } from 'react';
import {
  createHostSession,
  joinGuestSession,
  normalizeRoomCode,
  PeerSessionHandle,
} from '../network/onlinePeer';

interface OnlineLobbyScreenProps {
  onSessionReady: (session: PeerSessionHandle) => void;
  onBack: () => void;
}

export const OnlineLobbyScreen: React.FC<OnlineLobbyScreenProps> = ({
  onSessionReady,
  onBack,
}) => {
  const [tab, setTab] = useState<'CHOOSE' | 'HOST' | 'JOIN'>('CHOOSE');
  const [roomCode, setRoomCode] = useState<string>('');
  const [joinInput, setJoinInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const cancelRef = useRef<(() => void) | null>(null);
  const handedOffRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (!handedOffRef.current && cancelRef.current) {
        cancelRef.current();
      }
    };
  }, []);

  const startHosting = () => {
    setError(null);
    setRoomCode('');
    setLoading(true);
    setTab('HOST');

    const handle = createHostSession({
      onRoomCreated: (code) => {
        setRoomCode(code);
        setLoading(false);
      },
      onGuestConnected: (session) => {
        handedOffRef.current = true;
        onSessionReady(session);
      },
      onError: (msg) => {
        setLoading(false);
        setError(msg);
      },
    });
    cancelRef.current = handle.cancel;
  };

  const startJoining = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinInput);
    if (cleaned.length < 4) {
      setError('ルームコードを正しく入力してください。');
      return;
    }
    setError(null);
    setLoading(true);

    const handle = joinGuestSession(cleaned, {
      onConnected: (session) => {
        handedOffRef.current = true;
        onSessionReady(session);
      },
      onError: (msg) => {
        setLoading(false);
        setError(msg);
      },
    });
    cancelRef.current = handle.cancel;
  };

  const resetLobby = () => {
    if (cancelRef.current) {
      cancelRef.current();
      cancelRef.current = null;
    }
    setLoading(false);
    setError(null);
    setRoomCode('');
    setTab('CHOOSE');
  };

  const copyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="screen-container center-screen">
      <div className="online-lobby-card">
        <div className="cyber-badge">ONLINE P2P MATCH</div>
        <h2>オンライン通信対戦</h2>
        <p className="muted-text">
          ルームコード（合言葉）を共有するだけで、離れた友人とリアルタイム対戦できます。
        </p>

        {error && <div className="online-error-box">{error}</div>}

        {tab === 'CHOOSE' && (
          <div className="lobby-choice-grid">
            <button
              type="button"
              className="lobby-choice-btn choice-host"
              onClick={startHosting}
            >
              <span className="player-pill pill-p1">PLAYER 1 (ホスト)</span>
              <h3>ルームを作る</h3>
              <p>5文字のルームコードを発行して、友人の参加を待ちます。</p>
            </button>

            <button
              type="button"
              className="lobby-choice-btn choice-join"
              onClick={() => {
                setError(null);
                setTab('JOIN');
              }}
            >
              <span className="player-pill pill-p2">PLAYER 2 (ゲスト)</span>
              <h3>ルームに入る</h3>
              <p>友人から教えてもらったルームコードを入力して参加します。</p>
            </button>
          </div>
        )}

        {tab === 'HOST' && (
          <div className="lobby-wait-panel">
            {loading && <p className="pulse-text">ルームを作成しています…</p>}
            {roomCode && (
              <>
                <span className="muted-tiny">このルームコードを友人に伝えてください</span>
                <div className="room-code-display">
                  <strong>{roomCode}</strong>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={copyCode}>
                    {copied ? 'コピーしました！' : 'コードをコピー'}
                  </button>
                </div>
                <p className="pulse-text">友人がルームコードを入力するのを待っています…</p>
              </>
            )}
            <div className="lobby-sub-actions">
              <button type="button" className="btn btn-ghost" onClick={resetLobby}>
                キャンセル
              </button>
            </div>
          </div>
        )}

        {tab === 'JOIN' && (
          <form className="lobby-join-panel" onSubmit={startJoining}>
            <label className="join-label" htmlFor="room-code-input">
              ルームコードを入力（5文字）
            </label>
            <input
              id="room-code-input"
              type="text"
              className="room-code-input"
              placeholder="例: K7M4P"
              maxLength={8}
              value={joinInput}
              disabled={loading}
              onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
              autoFocus
            />
            <div className="lobby-sub-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={loading}
                onClick={resetLobby}
              >
                戻る
              </button>
              <button
                type="submit"
                className="btn btn-accent btn-lg"
                disabled={loading || normalizeRoomCode(joinInput).length < 4}
              >
                {loading ? '接続中…' : 'ルームに参加する！'}
              </button>
            </div>
          </form>
        )}

        {tab === 'CHOOSE' && (
          <div className="lobby-footer">
            <button type="button" className="btn btn-ghost" onClick={onBack}>
              タイトルへ戻る
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
