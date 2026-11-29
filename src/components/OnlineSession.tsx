import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDefaultDeck,
  createInitialMatchState,
  DeckConfig,
  MatchState,
  performMulligan,
  PlayerId,
  Program,
  simulateTurn,
  TurnSimulationResult,
} from '../engine';
import { OnlineMessage, PeerSessionHandle } from '../network/onlinePeer';
import { TurnHistoryItem } from '../state/useGameController';
import { BattleScreen } from './BattleScreen';
import { BuilderScreen } from './BuilderScreen';
import { DeckScreen } from './DeckScreen';
import { ResultScreen } from './ResultScreen';

interface OnlineSessionProps {
  session: PeerSessionHandle;
  onExit: () => void;
}

type OnlinePhase = 'DECK' | 'BUILD' | 'BATTLE' | 'RESULT';

export const OnlineSession: React.FC<OnlineSessionProps> = ({ session, onExit }) => {
  const myPlayerId: PlayerId = session.role === 'HOST' ? 'P1' : 'P2';
  const isHost = session.role === 'HOST';

  const [phase, setPhase] = useState<OnlinePhase>('DECK');
  const [disconnectMsg, setDisconnectMsg] = useState<string | null>(null);

  const [myDeck, setMyDeck] = useState<DeckConfig>(() => createDefaultDeck());
  const [myDeckReady, setMyDeckReady] = useState(false);
  const [oppDeckReady, setOppDeckReady] = useState(false);

  const [matchState, setMatchState] = useState<MatchState>(() => createInitialMatchState());
  const [mySubmitted, setMySubmitted] = useState(false);
  const [oppSubmitted, setOppSubmitted] = useState(false);

  const [currentSimulation, setCurrentSimulation] = useState<TurnSimulationResult | null>(null);
  const [battleInitialState, setBattleInitialState] = useState<MatchState | null>(null);
  const [history, setHistory] = useState<TurnHistoryItem[]>([]);

  const [myNextReady, setMyNextReady] = useState(false);
  const [oppNextReady, setOppNextReady] = useState(false);

  const [myRematchReady, setMyRematchReady] = useState(false);
  const [oppRematchReady, setOppRematchReady] = useState(false);

  const hostDeckRef = useRef<DeckConfig | null>(null);
  const guestDeckRef = useRef<DeckConfig | null>(null);
  const matchStateRef = useRef<MatchState>(matchState);
  matchStateRef.current = matchState;

  const p1ProgRef = useRef<Program | null>(null);
  const p2ProgRef = useRef<Program | null>(null);
  const currentSimRef = useRef<TurnSimulationResult | null>(null);
  currentSimRef.current = currentSimulation;

  const hostNextTurnRef = useRef(false);
  const guestNextTurnRef = useRef(false);
  const hostRematchRef = useRef(false);
  const guestRematchRef = useRef(false);

  const beginTurnOnBoth = useCallback(
    (nextMatchState: MatchState, resetHistory = false) => {
      p1ProgRef.current = null;
      p2ProgRef.current = null;
      hostNextTurnRef.current = false;
      guestNextTurnRef.current = false;
      hostRematchRef.current = false;
      guestRematchRef.current = false;

      setMatchState(nextMatchState);
      matchStateRef.current = nextMatchState;
      setMySubmitted(false);
      setOppSubmitted(false);
      setMyNextReady(false);
      setOppNextReady(false);
      setMyRematchReady(false);
      setOppRematchReady(false);
      if (resetHistory) setHistory([]);
      setPhase('BUILD');

      if (isHost) {
        session.send({ type: 'START_TURN', matchState: nextMatchState });
      }
    },
    [isHost, session]
  );

  const tryResolveHostDeckStart = useCallback(() => {
    if (!isHost) return;
    if (hostDeckRef.current && guestDeckRef.current) {
      const fresh = createInitialMatchState({
        P1: hostDeckRef.current,
        P2: guestDeckRef.current,
      });
      beginTurnOnBoth(fresh, true);
    }
  }, [beginTurnOnBoth, isHost]);

  const tryResolveHostTurnSimulation = useCallback(() => {
    if (!isHost) return;
    if (p1ProgRef.current !== null && p2ProgRef.current !== null) {
      const initSnapshot = matchStateRef.current;
      const sim = simulateTurn(initSnapshot, {
        P1: p1ProgRef.current,
        P2: p2ProgRef.current,
      });
      p1ProgRef.current = null;
      p2ProgRef.current = null;

      setBattleInitialState(initSnapshot);
      setCurrentSimulation(sim);
      setHistory((prev) => [...prev, { turn: sim.turn, simulation: sim }]);
      setMyNextReady(false);
      setOppNextReady(false);
      setPhase('BATTLE');

      session.send({
        type: 'TURN_SIMULATION',
        simulation: sim,
        initialState: initSnapshot,
      });
    }
  }, [isHost, session]);

  const tryResolveHostNextTurn = useCallback(() => {
    if (!isHost) return;
    if (hostNextTurnRef.current && guestNextTurnRef.current && currentSimRef.current) {
      beginTurnOnBoth(currentSimRef.current.stateAfterTurn, false);
    }
  }, [beginTurnOnBoth, isHost]);

  const tryResolveHostRematch = useCallback(() => {
    if (!isHost) return;
    if (hostRematchRef.current && guestRematchRef.current) {
      const fresh = createInitialMatchState(matchStateRef.current.decks);
      beginTurnOnBoth(fresh, true);
    }
  }, [beginTurnOnBoth, isHost]);

  const resetToDeckSelect = useCallback(() => {
    hostDeckRef.current = null;
    guestDeckRef.current = null;
    setMyDeckReady(false);
    setOppDeckReady(false);
    setHistory([]);
    setCurrentSimulation(null);
    setPhase('DECK');
  }, []);

  useEffect(() => {
    session.onDisconnect((reason) => {
      setDisconnectMsg(reason);
    });

    session.onMessage((msg: OnlineMessage) => {
      switch (msg.type) {
        case 'WELCOME':
          break;

        case 'DECK_READY':
          setOppDeckReady(true);
          if (isHost) {
            guestDeckRef.current = msg.deck;
            tryResolveHostDeckStart();
          }
          break;

        case 'CANCEL_DECK_READY':
          setOppDeckReady(false);
          if (isHost) {
            guestDeckRef.current = null;
          }
          break;

        case 'START_TURN':
          setMatchState(msg.matchState);
          matchStateRef.current = msg.matchState;
          if (msg.matchState.turn === 1) setHistory([]);
          setMySubmitted(false);
          setOppSubmitted(false);
          setMyNextReady(false);
          setOppNextReady(false);
          setMyRematchReady(false);
          setOppRematchReady(false);
          setPhase('BUILD');
          break;

        case 'REQUEST_MULLIGAN':
          if (isHost && p2ProgRef.current === null) {
            const updated = performMulligan(matchStateRef.current, 'P2');
            matchStateRef.current = updated;
            setMatchState(updated);
            session.send({ type: 'MULLIGAN_SYNC', guestZone: updated.zones.P2 });
          }
          break;

        case 'MULLIGAN_SYNC':
          if (!isHost) {
            setMatchState((prev) => ({
              ...prev,
              zones: {
                ...prev.zones,
                P2: msg.guestZone,
              },
            }));
          }
          break;

        case 'SUBMIT_PROGRAM':
          if (isHost) {
            setOppSubmitted(true);
            p2ProgRef.current = msg.program;
            tryResolveHostTurnSimulation();
          }
          break;

        case 'CANCEL_SUBMIT_PROGRAM':
          if (isHost && phase !== 'BATTLE') {
            setOppSubmitted(false);
            p2ProgRef.current = null;
          }
          break;

        case 'OPPONENT_SUBMITTED':
          setOppSubmitted(true);
          break;

        case 'OPPONENT_UNSUBMITTED':
          setOppSubmitted(false);
          break;

        case 'TURN_SIMULATION':
          setBattleInitialState(msg.initialState);
          setCurrentSimulation(msg.simulation);
          setHistory((prev) => [...prev, { turn: msg.simulation.turn, simulation: msg.simulation }]);
          setMyNextReady(false);
          setOppNextReady(false);
          setPhase('BATTLE');
          break;

        case 'NEXT_TURN_READY':
          setOppNextReady(true);
          if (isHost) {
            guestNextTurnRef.current = true;
            tryResolveHostNextTurn();
          }
          break;

        case 'REMATCH_SAME_DECK':
          setOppRematchReady(true);
          if (isHost) {
            guestRematchRef.current = true;
            tryResolveHostRematch();
          }
          break;

        case 'REMATCH_CHANGE_DECK':
        case 'START_DECK_SELECT':
          resetToDeckSelect();
          if (isHost && msg.type === 'REMATCH_CHANGE_DECK') {
            session.send({ type: 'START_DECK_SELECT' });
          }
          break;
      }
    });
  }, [
    isHost,
    resetToDeckSelect,
    session,
    tryResolveHostDeckStart,
    tryResolveHostNextTurn,
    tryResolveHostRematch,
    tryResolveHostTurnSimulation,
  ]);

  const handleLeave = () => {
    session.destroy();
    onExit();
  };

  const handleConfirmDeck = (deck: DeckConfig) => {
    setMyDeck(deck);
    setMyDeckReady(true);
    session.send({ type: 'DECK_READY', deck });
    if (isHost) {
      hostDeckRef.current = deck;
      tryResolveHostDeckStart();
    }
  };

  const handleCancelDeckReady = () => {
    setMyDeckReady(false);
    session.send({ type: 'CANCEL_DECK_READY' });
    if (isHost) {
      hostDeckRef.current = null;
    }
  };

  const handleCancelSubmitProgram = useCallback(() => {
    setMySubmitted(false);
    if (isHost) {
      p1ProgRef.current = null;
      session.send({ type: 'OPPONENT_UNSUBMITTED', turn: matchStateRef.current.turn });
    } else {
      session.send({ type: 'CANCEL_SUBMIT_PROGRAM', turn: matchStateRef.current.turn });
    }
  }, [isHost, session]);

  const handleMulligan = useCallback(() => {
    if (isHost) {
      const updated = performMulligan(matchStateRef.current, 'P1');
      matchStateRef.current = updated;
      setMatchState(updated);
    } else {
      session.send({ type: 'REQUEST_MULLIGAN' });
    }
  }, [isHost, session]);

  const handleSubmitProgram = useCallback(
    (program: Program) => {
      setMySubmitted(true);
      if (isHost) {
        p1ProgRef.current = program;
        session.send({ type: 'OPPONENT_SUBMITTED', turn: matchStateRef.current.turn });
        tryResolveHostTurnSimulation();
      } else {
        session.send({
          type: 'SUBMIT_PROGRAM',
          turn: matchStateRef.current.turn,
          program,
        });
      }
    },
    [isHost, session, tryResolveHostTurnSimulation]
  );

  const handleFinishBattle = () => {
    if (!currentSimulation) return;
    if (currentSimulation.stateAfterTurn.result.status === 'FINISHED') {
      setMatchState(currentSimulation.stateAfterTurn);
      setPhase('RESULT');
      return;
    }
    setMyNextReady(true);
    session.send({ type: 'NEXT_TURN_READY', turn: currentSimulation.turn });
    if (isHost) {
      hostNextTurnRef.current = true;
      tryResolveHostNextTurn();
    }
  };

  const handleRematchSame = () => {
    setMyRematchReady(true);
    session.send({ type: 'REMATCH_SAME_DECK' });
    if (isHost) {
      hostRematchRef.current = true;
      tryResolveHostRematch();
    }
  };

  const handleRematchChangeDeck = () => {
    if (isHost) {
      session.send({ type: 'START_DECK_SELECT' });
      resetToDeckSelect();
    } else {
      session.send({ type: 'REMATCH_CHANGE_DECK' });
      resetToDeckSelect();
    }
  };

  if (disconnectMsg) {
    return (
      <div className="screen-container center-screen">
        <div className="gate-card">
          <h2>通信が切断されました</h2>
          <p className="muted-text" style={{ marginBottom: 24 }}>
            {disconnectMsg}
          </p>
          <button className="btn btn-primary btn-lg" onClick={handleLeave}>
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
          ROOM: <strong>{session.roomCode}</strong>
        </span>
        <span>
          あなた: <strong>{myPlayerId === 'P1' ? 'PLAYER 1 (ホスト)' : 'PLAYER 2 (ゲスト)'}</strong>
        </span>
        <button type="button" className="btn-leave-mini" onClick={handleLeave}>
          退出する
        </button>
      </div>

      {phase === 'DECK' && (
        <DeckScreen
          playerId={myPlayerId}
          initialDeck={myDeck}
          onConfirm={handleConfirmDeck}
          onCancelReady={handleCancelDeckReady}
          onBack={handleLeave}
          isOnline
          locked={myDeckReady}
          opponentReady={oppDeckReady}
        />
      )}

      {phase === 'BUILD' && (
        <BuilderScreen
          key={`online_build_turn_${matchState.turn}`}
          playerId={myPlayerId}
          matchState={matchState}
          onMulligan={handleMulligan}
          onSubmit={handleSubmitProgram}
          onCancelSubmit={handleCancelSubmitProgram}
          isOnline
          submittedWaiting={mySubmitted}
          opponentSubmitted={oppSubmitted}
        />
      )}

      {phase === 'BATTLE' && currentSimulation && battleInitialState && (
        <BattleScreen
          key={`online_battle_turn_${currentSimulation.turn}`}
          simulation={currentSimulation}
          initialPlayers={battleInitialState.players}
          zones={battleInitialState.zones}
          onFinish={handleFinishBattle}
          myPlayerId={myPlayerId}
          waitingOpponentNext={myNextReady}
          opponentNextReady={oppNextReady}
        />
      )}

      {phase === 'RESULT' && (
        <ResultScreen
          matchState={matchState}
          history={history}
          onRematchSameDecks={handleRematchSame}
          onRematchChangeDecks={handleRematchChangeDeck}
          onBackToTitle={handleLeave}
          myPlayerId={myPlayerId}
          waitingRematch={myRematchReady}
          opponentRematchReady={oppRematchReady}
        />
      )}
    </>
  );
};
