import React, { useRef, useState } from 'react';
import { SYNTAX_CATALOG } from '../engine';
import { BranchIcon, BuffIcon, DebuffIcon, LoopIcon, ShieldIcon, SwordIcon } from './Icons';

interface TitleScreenProps {
  isDeveloperMode: boolean;
  isDevUnlocked: boolean;
  onToggleDeveloperMode: (dev: boolean) => void;
  onLockDeveloperDevice: () => void;
  onStartLocal: () => void;
  onStartOnline: () => void;
  onStartCpu: () => void;
  onOpenDeckManager: () => void;
  onOpenAiLab: () => void;
}

const SECRET_TAP_REQUIRED = 5;
const SECRET_TAP_WINDOW_MS = 2500;

export const TitleScreen: React.FC<TitleScreenProps> = ({
  isDeveloperMode,
  isDevUnlocked,
  onToggleDeveloperMode,
  onLockDeveloperDevice,
  onStartLocal,
  onStartOnline,
  onStartCpu,
  onOpenDeckManager,
  onOpenAiLab,
}) => {
  const [showRules, setShowRules] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const tapCountRef = useRef<number>(0);
  const tapResetTimerRef = useRef<number | null>(null);

  const handleSecretLogoTap = () => {
    tapCountRef.current += 1;
    if (tapResetTimerRef.current !== null) {
      window.clearTimeout(tapResetTimerRef.current);
    }
    if (tapCountRef.current >= SECRET_TAP_REQUIRED) {
      tapCountRef.current = 0;
      onToggleDeveloperMode(true);
      return;
    }
    tapResetTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, SECRET_TAP_WINDOW_MS);
  };

  const copyShareUrl = async (kind: 'PLAY' | 'DEV') => {
    const origin = window.location.origin;
    const targetUrl = kind === 'PLAY' ? `${origin}/` : `${origin}/dev`;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopyFeedback(
        kind === 'PLAY'
          ? `✓ プレイ用URLをコピーしました: ${targetUrl}`
          : `✓ 開発者直行URLをコピーしました: ${targetUrl}`
      );
      window.setTimeout(() => setCopyFeedback(null), 2800);
    } catch {
      setCopyFeedback(`URL: ${targetUrl}`);
    }
  };

  // 開発者専用ホーム画面
  if (isDeveloperMode) {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return (
      <div className="screen-container center-screen">
        <div className="hero-card dev-hero-card">
          <div className="cyber-badge" style={{ color: '#34d399', borderColor: '#10b981' }}>
            DEVELOPER CONSOLE — 開発・バランス検証用ホーム
          </div>
          <h1 className="game-title">
            CODE <span>CLASH</span> <small style={{ fontSize: '1.2rem' }}>DEV</small>
          </h1>
          <p className="hero-subtitle">
            開発者専用モードです。この端末（ブラウザ）は開発者解放済みとして記憶されています。
            <br />
            <span className="muted-tiny">
              （新しい端末でもタイトルロゴ「CODE CLASH」を<strong>5回連続タップ</strong>するか、末尾 <code>/dev</code> でいつでも開けます）
            </span>
          </p>

          <div className="dev-url-share-box">
            <div className="dev-url-share-title">🔗 固定URLワンクリック共有（毎回同じURLで最新状態が反映されます）</div>
            <div className="dev-url-btn-row">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => copyShareUrl('PLAY')}>
                📋 プレイ用URLをコピー（{origin}/）
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyShareUrl('DEV')}>
                📋 開発者用URLをコピー（{origin}/dev）
              </button>
            </div>
            {copyFeedback && <div className="dev-copy-toast">{copyFeedback}</div>}
          </div>

          <div className="hero-actions">
            <button className="btn btn-lab btn-xl" onClick={onOpenAiLab}>
              AIバランス検証ラボを開く（全{SYNTAX_CATALOG.length}構文 採用率・勝率検証）
            </button>
          </div>

          <div className="hero-sub-actions" style={{ marginTop: 20 }}>
            <button className="btn btn-ghost" onClick={onOpenDeckManager}>
              マイデッキ編成・コード管理テスト
            </button>
            <button className="btn btn-ghost" onClick={onStartCpu}>
              CPU対戦テスト
            </button>
            <button className="btn btn-ghost" onClick={onStartLocal}>
              ローカル対戦テスト
            </button>
            <button className="btn btn-primary" onClick={() => onToggleDeveloperMode(false)}>
              一般プレイヤー用ホームへ戻る
            </button>
          </div>

          <div className="dev-footer-switch">
            <button
              type="button"
              className="dev-link-btn"
              onClick={onLockDeveloperDevice}
            >
              🔒 この端末の開発者ボタン表示を隠す（一般状態に戻す）
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 一般ユーザー用ホーム画面（AIバランス検証ラボは非表示）
  return (
    <div className="screen-container center-screen">
      <div className="hero-card">
        <div className="cyber-badge">1v1 TACTICAL PROGRAMMING CARD BATTLE</div>
        <h1
          className="game-title logo-secret-trigger"
          onClick={handleSecretLogoTap}
          title="CODE CLASH"
        >
          CODE <span>CLASH</span>
        </h1>
        <p className="hero-subtitle">
          全{SYNTAX_CATALOG.length}種の構文から15枚デッキを構築し、配られた5枚の手札で60秒プログラミング。
          <br />
          持ち越しBlock・オーバーヒール・IFテンプレート・行動スキップを読み切れ！
        </p>

        <div className="syntax-preview-row">
          <span className="chip chip-attack"><SwordIcon size={15} /> ATTACK / BLOCK_BREAK</span>
          <span className="chip chip-block"><ShieldIcon size={15} /> FORTIFY / SHIELD_BASH</span>
          <span className="chip chip-buff"><BuffIcon size={15} /> HEAL / HOLY_NOVA</span>
          <span className="chip chip-debuff"><DebuffIcon size={15} /> SKIP / THORNS / CURSE</span>
          <span className="chip chip-control"><BranchIcon size={15} /> IF (超過HP判定対応)</span>
          <span className="chip chip-control"><LoopIcon size={15} /> FOR (内部1個)</span>
        </div>

        <div className="hero-actions">
          <button className="btn btn-primary btn-xl" onClick={onStartOnline}>
            オンライン通信対戦（友人と対戦）
          </button>
          <button className="btn btn-battle btn-xl" onClick={onStartCpu}>
            CPU対戦（1人用・AI戦）
          </button>
          <button className="btn btn-accent btn-xl" onClick={onStartLocal}>
            ローカル2人対戦（1台のPC）
          </button>
        </div>

        <div className="hero-sub-actions">
          <button className="btn btn-ghost" onClick={onOpenDeckManager}>
            マイデッキ編成・デッキコード管理
          </button>
          <button className="btn btn-ghost" onClick={() => setShowRules((v) => !v)}>
            {showRules ? 'ルール早見表を閉じる' : 'ルール早見表を見る'}
          </button>
        </div>

        {showRules && (
          <div className="rules-panel">
            <h3>ルール早見表</h3>
            <div className="rules-grid">
              <div className="rule-box">
                <h4>デッキ＆手札システム</h4>
                <ul>
                  <li>全{SYNTAX_CATALOG.length}構文から <strong>15枚デッキ</strong> を構築（マイデッキ保存・デッキコード共有対応）</li>
                  <li>毎ターン <strong>5枚ずつランダム配布</strong>（1ターン目のみ<strong>1回だけ手札引き直し可</strong>）</li>
                  <li>使用したカードは <strong>捨て札（試合中再利用不可）</strong>、温存した手札は次ターンへ残せます</li>
                </ul>
              </div>
              <div className="rule-box">
                <h4>HP・オーバーヒール・持ち越しBlock</h4>
                <ul>
                  <li>全<strong>3ターン制</strong>・初期 <strong>HP 1000 / ATK 100 / BLOCK基礎値 100</strong></li>
                  <li><strong>Blockはターン終了後も消えずに次ターンへ持ち越し！</strong></li>
                  <li><code>HEAL</code> 等は最大HP(1000)を超えて回復でき、超過HPも維持されます</li>
                </ul>
              </div>
              <div className="rule-box">
                <h4>制御構文・バフのルール</h4>
                <ul>
                  <li>1ターンに配置できるブロックは合計 <strong>最大4個</strong> まで</li>
                  <li><code>FOR</code> はデッキ最大1枚・<strong><code>FOR</code> の中には構文を1つだけ</strong> 配置可能</li>
                  <li><code>BUFF</code> は対象構文を使ったターンの終わりまで全回数に乗り、未使用なら次ターンへ持ち越します</li>
                </ul>
              </div>
              <div className="rule-box">
                <h4>ビルド＆対策のポイント</h4>
                <ul>
                  <li><code>ATTACK</code> は単発200ダメージ（最低100保証）の主力打撃！</li>
                  <li><code>BLOCK_VITALITY</code> で最大HP増加、<code>EXCESS_BOMB</code> で超過HP起爆！</li>
                  <li>対戦中も上部の「📋デッキ確認」ボタンから残り山札と使用済みカードを確認できます</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {isDevUnlocked && (
          <div className="dev-footer-switch">
            <button
              type="button"
              className="dev-unlocked-pill"
              onClick={() => onToggleDeveloperMode(true)}
            >
              🔧 開発者コンソールへ切替（この端末のみ表示）
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
