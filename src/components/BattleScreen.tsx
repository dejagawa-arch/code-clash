import React, { useEffect, useMemo, useState } from 'react';
import {
  ControlTrace,
  formatCondition,
  INITIAL_ATK,
  INITIAL_BLOCK,
  MAX_TURNS,
  PlayerBattleState,
  PlayerCardZones,
  PlayerId,
  Program,
  ProgramNode,
  SYNTAX_META_MAP,
  TurnSimulationResult,
} from '../engine';
import { DeckStatusModal } from './DeckStatusModal';
import { BranchIcon, LoopIcon, ShieldIcon } from './Icons';
import { SyntaxTooltip } from './SyntaxTooltip';

interface BattleScreenProps {
  simulation: TurnSimulationResult;
  initialPlayers: Record<PlayerId, PlayerBattleState>;
  zones?: Record<PlayerId, PlayerCardZones>;
  onFinish: () => void;
  myPlayerId?: PlayerId;
  waitingOpponentNext?: boolean;
  opponentNextReady?: boolean;
}

const ReadonlyProgramTree: React.FC<{
  program: Program;
  activeActionId: string | null;
  traces: ControlTrace[];
}> = ({ program, activeActionId, traces }) => {
  const traceByNode = useMemo(() => {
    const map = new Map<string, ControlTrace>();
    for (const t of traces) map.set(t.nodeId, t);
    return map;
  }, [traces]);

  const renderNodes = (nodes: ProgramNode[]) => {
    return nodes.map((node) => {
      const meta = SYNTAX_META_MAP[node.kind];
      const isActionActive = activeActionId === node.id;
      const trace = traceByNode.get(node.id);
      const isTraceActive = Boolean(trace);

      return (
        <div
          key={node.id}
          className={`ro-node cat-border-${meta.category.toLowerCase()} ${
            isActionActive ? 'ro-active-action' : ''
          } ${isTraceActive ? 'ro-active-trace' : ''}`}
        >
          <div className="ro-header">
            <SyntaxTooltip
              kind={node.kind}
              buffTarget={node.kind === 'BUFF' ? node.target : undefined}
              debuffTarget={node.kind === 'DEBUFF' ? node.target : undefined}
              conditionText={node.kind === 'IF' ? formatCondition(node.condition) : undefined}
            >
              <span className="ro-title ro-hoverable">
                {node.kind === 'IF' && <BranchIcon size={15} />}
                {node.kind === 'FOR' && <LoopIcon size={15} />}
                {node.kind === 'BUFF' || node.kind === 'DEBUFF'
                  ? `${node.kind}(${node.target})`
                  : node.kind === 'IF'
                    ? `IF (${formatCondition(node.condition)})`
                    : meta.shortLabel}
                <span className="syntax-help-mark">?</span>
              </span>
            </SyntaxTooltip>

            {isActionActive && <span className="exec-badge">実行中!</span>}
            {trace && trace.kind === 'IF_EVAL' && (
              <span className={`trace-badge ${trace.resultBool ? 'trace-true' : 'trace-false'}`}>
                {trace.resultBool ? '成立 (THEN)' : '不成立 (ELSE)'}
              </span>
            )}
            {trace && (trace.kind === 'FOR_ENTER' || trace.kind === 'FOR_ITERATE') && (
              <span className="trace-badge trace-loop">
                {trace.currentIter} / {trace.totalIter}回目
              </span>
            )}
          </div>

          {node.kind === 'IF' && (
            <div className="ro-children">
              <div className="ro-branch-label">THEN:</div>
              <div className="ro-branch-box">{renderNodes(node.thenBranch)}</div>
              {node.hasElse && (
                <>
                  <div className="ro-branch-label">ELSE:</div>
                  <div className="ro-branch-box">{renderNodes(node.elseBranch)}</div>
                </>
              )}
            </div>
          )}

          {node.kind === 'FOR' && (
            <div className="ro-children">
              <div className="ro-branch-box">{renderNodes(node.body)}</div>
            </div>
          )}
        </div>
      );
    });
  };

  if (program.length === 0) {
    return <div className="ro-empty">（手札温存：このターンは行動なし）</div>;
  }

  return <div className="ro-tree">{renderNodes(program)}</div>;
};

const PlayerStatusPanel: React.FC<{
  playerId: PlayerId;
  state: PlayerBattleState;
  isMe?: boolean;
}> = ({ playerId, state, isMe }) => {
  const isP1 = playerId === 'P1';
  const hpPercent = Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100));
  const isOverhealed = state.hp > state.maxHp;

  return (
    <div className={`battle-stat-card ${isP1 ? 'bstat-p1' : 'bstat-p2'}`}>
      <div className="bstat-top">
        <span className={`player-pill ${isP1 ? 'pill-p1' : 'pill-p2'}`}>
          {isP1 ? 'PLAYER 1' : 'PLAYER 2'}
          {isMe ? ' (あなた)' : ''}
        </span>
        <div className="shield-pill">
          <ShieldIcon size={16} />
          <span>持ち越しBlock: </span>
          <strong>{state.shield}</strong>
        </div>
      </div>

      <div className="hp-bar-wrap">
        <div className="hp-bar-labels">
          <span>HP {isOverhealed ? '（超過回復中！）' : ''}</span>
          <strong className={isOverhealed ? 'hp-overhealed' : ''}>
            {state.hp} <span>/ {state.maxHp}</span>
          </strong>
        </div>
        <div className="hp-bar-track">
          <div
            className={`hp-bar-fill ${
              isOverhealed ? 'hp-fill-overheal' : isP1 ? 'hp-fill-p1' : 'hp-fill-p2'
            }`}
            style={{ width: `${hpPercent}%` }}
          />
        </div>
      </div>

      <div className="bstat-subrow">
        <div className="substat-chip">
          <span>ATK基礎値</span>
          <strong className={state.baseAtk < INITIAL_ATK ? 'stat-debuffed' : ''}>
            {state.baseAtk}
          </strong>
        </div>
        <div className="substat-chip">
          <span>BLOCK基礎値</span>
          <strong className={state.baseBlock < INITIAL_BLOCK ? 'stat-debuffed' : ''}>
            {state.baseBlock}
          </strong>
        </div>
      </div>

      <div className="bstat-buffs">
        {state.buffs.attack > 0 && <span className="buff-chip">ATKバフ +{state.buffs.attack}</span>}
        {state.buffs.block > 0 && <span className="buff-chip">BLOCKバフ +{state.buffs.block}</span>}
        {state.buffs.forLoop > 0 && <span className="buff-chip">FORバフ +{state.buffs.forLoop}回</span>}
        {state.buffs.debuff > 0 && <span className="buff-chip">DEBUFFバフ +{state.buffs.debuff}</span>}
        {state.buffs.healAmount > 0 && <span className="buff-chip">回復バフ +{state.buffs.healAmount}%</span>}
        {state.healBoostPercent > 0 && <span className="buff-chip">永続回復強化 +{state.healBoostPercent}%</span>}
        {state.healWardPercent > 0 && <span className="buff-chip">生命結晶化 +{state.healWardPercent}%</span>}
        {state.totalHealed > 0 && <span className="buff-chip">累計回復量 {state.totalHealed}</span>}
        {state.blockGenPerTurn > 0 && <span className="buff-chip">毎ターン自動Block +{state.blockGenPerTurn}</span>}
        {state.thornsPercent > 0 && <span className="buff-chip">棘カウンター {state.thornsPercent}%</span>}
        {state.attackCount > 0 && <span className="buff-chip">連撃カウント ×{state.attackCount}</span>}
        {state.reflectCharges > 0 && <span className="buff-chip">反射バリア ×{state.reflectCharges}</span>}
        {state.regenPerTurn > 0 && <span className="buff-chip">毎ターン回復 +{state.regenPerTurn}</span>}
        {state.immortalThisTurn && <span className="buff-chip">不死身 (HP1耐え)</span>}
        {state.damageCapThisTurn !== null && (
          <span className="buff-chip">被ダメ上限 {state.damageCapThisTurn}</span>
        )}
        {state.skipCharges > 0 && <span className="debuff-chip">次回行動SKIP予約 ×{state.skipCharges}</span>}
        {state.curseStacks > 0 && <span className="debuff-chip">カース ×{state.curseStacks}</span>}
        {state.healBlockTurns > 0 && (
          <span className="debuff-chip">回復封印（残り{state.healBlockTurns}ターン）</span>
        )}
        {state.baseAtk < INITIAL_ATK && (
          <span className="debuff-chip">ATK低下 (-{INITIAL_ATK - state.baseAtk})</span>
        )}
        {state.baseBlock < INITIAL_BLOCK && (
          <span className="debuff-chip">BLOCK低下 (-{INITIAL_BLOCK - state.baseBlock})</span>
        )}
      </div>
    </div>
  );
};

export const BattleScreen: React.FC<BattleScreenProps> = ({
  simulation,
  initialPlayers,
  zones,
  onFinish,
  myPlayerId,
  waitingOpponentNext = false,
  opponentNextReady = false,
}) => {
  const totalSteps = simulation.steps.length;
  const [cursor, setCursor] = useState<number>(totalSteps === 0 ? 0 : -1);
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<'SLOW' | 'NORMAL' | 'FAST'>('NORMAL');
  const [mobileLogOpen, setMobileLogOpen] = useState<boolean>(false);
  const [viewingDeckPlayer, setViewingDeckPlayer] = useState<PlayerId | null>(null);

  const activeZones = zones ?? simulation.stateAfterTurn.zones;

  const isDone = cursor >= totalSteps;

  useEffect(() => {
    if (!playing || isDone) return;
    const delayMs =
      cursor === -1
        ? 850
        : speed === 'SLOW'
          ? 1550
          : speed === 'FAST'
            ? 520
            : 1000;

    const timer = window.setTimeout(() => {
      setCursor((prev) => Math.min(totalSteps, prev + 1));
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [playing, isDone, cursor, speed, totalSteps]);

  const currentStep = cursor >= 0 && cursor < totalSteps ? simulation.steps[cursor] : null;

  const displayedPlayers: Record<PlayerId, PlayerBattleState> = useMemo(() => {
    if (cursor < 0) return initialPlayers;
    if (cursor < totalSteps) return simulation.steps[cursor].stateAfter;
    return simulation.stateAfterTurn.players;
  }, [cursor, initialPlayers, simulation, totalSteps]);

  const visibleSteps = useMemo(() => {
    if (cursor < 0) return [];
    const endIdx = Math.min(totalSteps, cursor + 1);
    return simulation.steps.slice(0, endIdx);
  }, [cursor, simulation.steps, totalSteps]);

  const matchEnded = simulation.stateAfterTurn.result.status === 'FINISHED';

  return (
    <div className="screen-container battle-layout">
      <header className="battle-topbar">
        <div className="battle-turn-title">
          <span className="turn-chip">
            TURN {simulation.turn} / {MAX_TURNS}
          </span>
          <h2>
            {cursor < 0
              ? 'プログラム同時公開！'
              : !isDone
                ? `同時実行中 — STEP ${cursor + 1} / ${totalSteps}`
                : matchEnded
                  ? '試合決着！'
                  : `TURN ${simulation.turn} 完了（Blockは次ターンへ持ち越し）`}
          </h2>
        </div>

        <div className="playback-controls">
          {!isDone && (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? '一時停止' : '再生'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setPlaying(false);
                  setCursor((prev) => Math.min(totalSteps, prev + 1));
                }}
              >
                1ステップ進む
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setPlaying(false);
                  setCursor(totalSteps);
                }}
              >
                結果までスキップ
              </button>
            </>
          )}
          <div className="speed-pills">
            {(
              [
                ['SLOW', '0.7x'],
                ['NORMAL', '1x'],
                ['FAST', '2x'],
              ] as const
            ).map(([sp, label]) => (
              <button
                key={sp}
                type="button"
                className={`pill-btn ${speed === sp ? 'pill-active' : ''}`}
                onClick={() => setSpeed(sp)}
              >
                {label}
              </button>
            ))}
          </div>
          {myPlayerId ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setViewingDeckPlayer(myPlayerId)}
            >
              📋 デッキ確認
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setViewingDeckPlayer('P1')}
              >
                📋 P1デッキ
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setViewingDeckPlayer('P2')}
              >
                📋 P2デッキ
              </button>
            </>
          )}
        </div>
      </header>

      <div className="battle-arena-grid">
        <div className="area-stat-p1">
          <PlayerStatusPanel
            playerId="P1"
            state={displayedPlayers.P1}
            isMe={myPlayerId === 'P1'}
          />
        </div>

        <div className="area-stat-p2">
          <PlayerStatusPanel
            playerId="P2"
            state={displayedPlayers.P2}
            isMe={myPlayerId === 'P2'}
          />
        </div>

        <div className="area-clash clash-stage">
          {cursor < 0 && (
            <div className="clash-announce">両プレイヤーのプログラムを実行開始します…</div>
          )}
          {currentStep && (
            <div className="clash-step-box">
              <div className="clash-step-num">STEP {currentStep.stepNumber}</div>
              <div className="clash-vs-row">
                <div className="clash-actor actor-p1">
                  <span>P1</span>
                  {currentStep.actions.P1 ? (
                    <SyntaxTooltip
                      kind={currentStep.actions.P1.kind}
                      buffTarget={
                        currentStep.actions.P1.kind === 'BUFF'
                          ? currentStep.actions.P1.target
                          : undefined
                      }
                      debuffTarget={
                        currentStep.actions.P1.kind === 'DEBUFF'
                          ? currentStep.actions.P1.target
                          : undefined
                      }
                    >
                      <strong className="ro-hoverable">
                        {currentStep.actions.P1.kind === 'BUFF' ||
                        currentStep.actions.P1.kind === 'DEBUFF'
                          ? `${currentStep.actions.P1.kind}(${currentStep.actions.P1.target})`
                          : currentStep.actions.P1.kind}
                      </strong>
                    </SyntaxTooltip>
                  ) : (
                    <strong>待機</strong>
                  )}
                </div>
                <span className="vs-divider">VS</span>
                <div className="clash-actor actor-p2">
                  <span>P2</span>
                  {currentStep.actions.P2 ? (
                    <SyntaxTooltip
                      kind={currentStep.actions.P2.kind}
                      buffTarget={
                        currentStep.actions.P2.kind === 'BUFF'
                          ? currentStep.actions.P2.target
                          : undefined
                      }
                      debuffTarget={
                        currentStep.actions.P2.kind === 'DEBUFF'
                          ? currentStep.actions.P2.target
                          : undefined
                      }
                    >
                      <strong className="ro-hoverable">
                        {currentStep.actions.P2.kind === 'BUFF' ||
                        currentStep.actions.P2.kind === 'DEBUFF'
                          ? `${currentStep.actions.P2.kind}(${currentStep.actions.P2.target})`
                          : currentStep.actions.P2.kind}
                      </strong>
                    </SyntaxTooltip>
                  ) : (
                    <strong>待機</strong>
                  )}
                </div>
              </div>
              <div className="clash-step-events">
                {currentStep.events.map((ev, idx) => (
                  <div key={idx} className="clash-event-line">
                    {ev.message}
                  </div>
                ))}
              </div>
            </div>
          )}
          {isDone && (
            <div className="clash-done-box">
              {simulation.turnEndEvents.length > 0 && (
                <div className="clash-step-events" style={{ marginBottom: 8 }}>
                  {simulation.turnEndEvents.map((ev, idx) => (
                    <div key={idx}>{ev.message}</div>
                  ))}
                </div>
              )}
              <h3>
                {totalSteps === 0
                  ? '両者とも手札温存でターン終了'
                  : matchEnded
                    ? simulation.stateAfterTurn.result.status === 'FINISHED' &&
                      simulation.stateAfterTurn.result.winner === 'DRAW'
                      ? '引き分け（DRAW）！'
                      : `${
                          simulation.stateAfterTurn.result.status === 'FINISHED' &&
                          simulation.stateAfterTurn.result.winner === 'P1'
                            ? 'PLAYER 1'
                            : 'PLAYER 2'
                        } の勝利！`
                    : `TURN ${simulation.turn} 終了（Block持ち越し・次ターン5枚補充）`}
              </h3>
              {!matchEnded && opponentNextReady && !waitingOpponentNext && (
                <p className="muted-tiny" style={{ marginBottom: 6, color: '#6ee7b7' }}>
                  ✓ 相手は次のターンの準備ができています
                </p>
              )}
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={waitingOpponentNext}
                onClick={onFinish}
              >
                {matchEnded
                  ? '最終結果画面へ進む'
                  : waitingOpponentNext
                    ? '相手の確認を待っています…'
                    : `次のターン（TURN ${simulation.turn + 1}）へ進む`}
              </button>
            </div>
          )}
        </div>

        <div className="area-prog-p1 program-box">
          <div className="prog-box-head">
            <h4>P1 プログラム</h4>
            <span className="muted-tiny">※構文にカーソルを合わせると効果を表示</span>
          </div>
          <ReadonlyProgramTree
            program={simulation.sanitizedPrograms.P1}
            activeActionId={currentStep?.actions.P1?.id ?? null}
            traces={currentStep?.traces.P1 ?? []}
          />
        </div>

        <div className="area-prog-p2 program-box">
          <div className="prog-box-head">
            <h4>P2 プログラム</h4>
            <span className="muted-tiny">※構文にカーソルを合わせると効果を表示</span>
          </div>
          <ReadonlyProgramTree
            program={simulation.sanitizedPrograms.P2}
            activeActionId={currentStep?.actions.P2?.id ?? null}
            traces={currentStep?.traces.P2 ?? []}
          />
        </div>

        <div className="area-log battle-log-panel">
          <div className="log-header-row">
            <h4>実行ログ ({visibleSteps.length} step)</h4>
            <button
              type="button"
              className="btn btn-ghost btn-sm mobile-log-toggle"
              onClick={() => setMobileLogOpen((v) => !v)}
            >
              {mobileLogOpen ? '▲ ログを閉じる' : '▼ 詳細ログを表示'}
            </button>
          </div>
          <div className={`battle-log-scroll ${mobileLogOpen ? 'mobile-log-expanded' : ''}`}>
            {visibleSteps.length === 0 && (
              <p className="muted-tiny">ステップ進行に合わせてログが表示されます…</p>
            )}
            {visibleSteps.map((st) => (
              <div key={st.stepNumber} className="log-step-group">
                <div className="log-step-header">--- STEP {st.stepNumber} ---</div>
                {st.traces.P1.map((t, idx) => (
                  <div key={`p1t_${idx}`} className="log-trace">
                    [P1] {t.message}
                  </div>
                ))}
                {st.traces.P2.map((t, idx) => (
                  <div key={`p2t_${idx}`} className="log-trace">
                    [P2] {t.message}
                  </div>
                ))}
                {st.events.map((ev, idx) => (
                  <div key={`ev_${idx}`} className="log-event">
                    {ev.message}
                  </div>
                ))}
              </div>
            ))}
            {isDone &&
              simulation.turnEndEvents.map((ev, idx) => (
                <div key={`te_${idx}`} className="log-event">
                  {ev.message}
                </div>
              ))}
          </div>
        </div>
      </div>
      {viewingDeckPlayer && (
        <DeckStatusModal
          playerId={viewingDeckPlayer}
          zone={activeZones[viewingDeckPlayer]}
          onClose={() => setViewingDeckPlayer(null)}
        />
      )}
    </div>
  );
};
