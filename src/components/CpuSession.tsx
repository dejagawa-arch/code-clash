import React, { useCallback, useState } from 'react';
import { AiDepth, chooseAiDeck, chooseAiProgram, shouldAiMulligan } from '../ai';
import {
  createDefaultDeck,
  createInitialMatchState,
  DeckConfig,
  MatchState,
  performMulligan,
  Program,
  simulateTurn,
  TurnSimulationResult,
} from '../engine';
import { TurnHistoryItem } from '../state/useGameController';
import { BattleScreen } from './BattleScreen';
import { BuilderScreen } from './BuilderScreen';
import { DeckScreen } from './DeckScreen';
import { ResultScreen } from './ResultScreen';

interface CpuSessionProps {
  onExit: () => void;
}

type CpuPhase = 'DIFFICULTY' | 'DECK' | 'BUILD' | 'BATTLE' | 'RESULT';

export const CpuSession: React.FC<CpuSessionProps> = ({ onExit }) => {
  const [phase, setPhase] = useState<CpuPhase>('DIFFICULTY');
  const [difficulty, setDifficulty] = useState<{ label: string; depth: AiDepth; temp: number }>({
    label: '標準AI',
    depth: 'STANDARD',
    temp: 55,
  });

  const [myDeck, setMyDeck] = useState<DeckConfig>(() => createDefaultDeck());
  const [matchState, setMatchState] = useState<MatchState>(() => createInitialMatchState());
  const [battleInitial, setBattleInitial] = useState<MatchState | null>(null);
  const [currentSim, setCurrentSim] = useState<TurnSimulationResult | null>(null);
  const [history, setHistory] = useState<TurnHistoryItem[]>([]);

  const initCpuMatch = (p1Deck: DeckConfig) => {
    const cpuDeck = chooseAiDeck({ explorationRate: difficulty.depth === 'FAST' ? 0.5 : 0.15 });
    let fresh = createInitialMatchState({ P1: p1Deck, P2: cpuDeck });
    if (shouldAiMulligan(fresh, 'P2')) {
      fresh = performMulligan(fresh, 'P2');
    }
    setMatchState(fresh);
    setHistory([]);
    setPhase('BUILD');
  };

  const handleConfirmDeck = (p1Deck: DeckConfig) => {
    setMyDeck(p1Deck);
    initCpuMatch(p1Deck);
  };

  const handleMulligan = useCallback(() => {
    setMatchState((prev) => performMulligan(prev, 'P1'));
  }, []);

  const handleSubmitProgram = useCallback(
    (p1Program: Program) => {
      const cpuProgram = chooseAiProgram(matchState, 'P2', {
        depth: difficulty.depth,
        temperature: difficulty.temp,
      });
      const sim = simulateTurn(matchState, { P1: p1Program, P2: cpuProgram });
      setBattleInitial(matchState);
      setCurrentSim(sim);
      setHistory((prev) => [...prev, { turn: matchState.turn, simulation: sim }]);
      setPhase('BATTLE');
    },
    [difficulty, matchState]
  );

  const handleFinishBattle = () => {
    if (!currentSim) return;
    const nextState = currentSim.stateAfterTurn;
    setMatchState(nextState);
    if (nextState.result.status === 'FINISHED') {
      setPhase('RESULT');
    } else {
      setPhase('BUILD');
    }
  };

  if (phase === 'DIFFICULTY') {
    return (
      <div className="screen-container center-screen">
        <div className="online-lobby-card">
          <div className="cyber-badge">SINGLE PLAYER VS AI</div>
          <h2>CPU対戦モード（1人用）</h2>
          <p className="muted-text">AIの強さを選んで、15枚デッキ・新構文の動きをいつでも試せます。</p>

          <div className="cpu-diff-grid">
            {(
              [
                { label: '初級AI', desc: 'ランダム性が高く練習向け', depth: 'FAST' as AiDepth, temp: 120 },
                { label: '標準AI', desc: '手札から攻防とコンボを組み立てる', depth: 'STANDARD' as AiDepth, temp: 55 },
                { label: '上級AI', desc: '持ち越しBlockや貫通まで読む強敵', depth: 'DEEP' as AiDepth, temp: 15 },
              ]
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                className="lobby-choice-btn choice-host"
                onClick={() => {
                  setDifficulty({ label: opt.label, depth: opt.depth, temp: opt.temp });
                  setPhase('DECK');
                }}
              >
                <h3>{opt.label}</h3>
                <p>{opt.desc}</p>
              </button>
            ))}
          </div>

          <button type="button" className="btn btn-ghost" onClick={onExit}>
            タイトルへ戻る
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="online-status-strip">
        <span>
          対戦相手: <strong>{difficulty.label} (PLAYER 2)</strong>
        </span>
        <button type="button" className="btn-leave-mini" onClick={onExit}>
          終了する
        </button>
      </div>

      {phase === 'DECK' && (
        <DeckScreen
          playerId="P1"
          initialDeck={myDeck}
          onConfirm={handleConfirmDeck}
          onBack={() => setPhase('DIFFICULTY')}
        />
      )}

      {phase === 'BUILD' && (
        <BuilderScreen
          key={`cpu_build_turn_${matchState.turn}`}
          playerId="P1"
          matchState={matchState}
          onMulligan={handleMulligan}
          onSubmit={handleSubmitProgram}
        />
      )}

      {phase === 'BATTLE' && currentSim && battleInitial && (
        <BattleScreen
          key={`cpu_battle_turn_${currentSim.turn}`}
          simulation={currentSim}
          initialPlayers={battleInitial.players}
          zones={battleInitial.zones}
          onFinish={handleFinishBattle}
          myPlayerId="P1"
        />
      )}

      {phase === 'RESULT' && (
        <ResultScreen
          matchState={matchState}
          history={history}
          onRematchSameDecks={() => initCpuMatch(myDeck)}
          onRematchChangeDecks={() => setPhase('DECK')}
          onBackToTitle={onExit}
          myPlayerId="P1"
        />
      )}
    </>
  );
};
