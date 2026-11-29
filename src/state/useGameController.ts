import { useCallback, useState } from 'react';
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

export type ScreenPhase =
  | 'TITLE'
  | 'DECK_P1'
  | 'DECK_P2'
  | 'GATE_P1'
  | 'BUILD_P1'
  | 'GATE_P2'
  | 'BUILD_P2'
  | 'GATE_BATTLE'
  | 'BATTLE'
  | 'RESULT';

export interface TurnHistoryItem {
  turn: number;
  simulation: TurnSimulationResult;
}

export function useGameController() {
  const [phase, setPhase] = useState<ScreenPhase>('TITLE');
  const [decks, setDecks] = useState<Record<PlayerId, DeckConfig>>({
    P1: createDefaultDeck(),
    P2: createDefaultDeck(),
  });
  const [matchState, setMatchState] = useState<MatchState>(() => createInitialMatchState());
  const [draftPrograms, setDraftPrograms] = useState<Record<PlayerId, Program>>({
    P1: [],
    P2: [],
  });
  const [currentSimulation, setCurrentSimulation] = useState<TurnSimulationResult | null>(null);
  const [history, setHistory] = useState<TurnHistoryItem[]>([]);

  const startFromTitle = useCallback(() => {
    setPhase('DECK_P1');
  }, []);

  const confirmDeckP1 = useCallback((deck: DeckConfig) => {
    setDecks((prev) => ({ ...prev, P1: deck }));
    setPhase('DECK_P2');
  }, []);

  const confirmDeckP2 = useCallback(
    (deckP2: DeckConfig) => {
      const nextDecks: Record<PlayerId, DeckConfig> = {
        P1: decks.P1,
        P2: deckP2,
      };
      setDecks(nextDecks);
      setMatchState(createInitialMatchState(nextDecks));
      setDraftPrograms({ P1: [], P2: [] });
      setCurrentSimulation(null);
      setHistory([]);
      setPhase('GATE_P1');
    },
    [decks.P1]
  );

  const openBuildP1 = useCallback(() => {
    setPhase('BUILD_P1');
  }, []);

  const mulliganPlayer = useCallback((playerId: PlayerId) => {
    setMatchState((prev) => performMulligan(prev, playerId));
  }, []);

  const submitProgramP1 = useCallback((program: Program) => {
    setDraftPrograms((prev) => ({ ...prev, P1: program }));
    setPhase('GATE_P2');
  }, []);

  const cancelSubmitP1 = useCallback(() => {
    setPhase('BUILD_P1');
  }, []);

  const openBuildP2 = useCallback(() => {
    setPhase('BUILD_P2');
  }, []);

  const cancelSubmitP2 = useCallback(() => {
    setCurrentSimulation(null);
    setHistory((prev) => prev.slice(0, -1));
    setPhase('BUILD_P2');
  }, []);

  const submitProgramP2 = useCallback(
    (programP2: Program) => {
      const bothPrograms: Record<PlayerId, Program> = {
        P1: draftPrograms.P1,
        P2: programP2,
      };
      setDraftPrograms(bothPrograms);
      const sim = simulateTurn(matchState, bothPrograms);
      setCurrentSimulation(sim);
      setHistory((prev) => [...prev, { turn: matchState.turn, simulation: sim }]);
      setPhase('GATE_BATTLE');
    },
    [draftPrograms.P1, matchState]
  );

  const startBattlePlayback = useCallback(() => {
    setPhase('BATTLE');
  }, []);

  const finishBattlePlayback = useCallback(() => {
    if (!currentSimulation) return;
    const nextState = currentSimulation.stateAfterTurn;
    setMatchState(nextState);
    if (nextState.result.status === 'FINISHED') {
      setPhase('RESULT');
    } else {
      setDraftPrograms({ P1: [], P2: [] });
      setCurrentSimulation(null);
      setPhase('GATE_P1');
    }
  }, [currentSimulation]);

  const rematchSameDecks = useCallback(() => {
    setMatchState(createInitialMatchState(decks));
    setDraftPrograms({ P1: [], P2: [] });
    setCurrentSimulation(null);
    setHistory([]);
    setPhase('GATE_P1');
  }, [decks]);

  const rematchChangeDecks = useCallback(() => {
    setPhase('DECK_P1');
  }, []);

  const backToTitle = useCallback(() => {
    setPhase('TITLE');
  }, []);

  return {
    phase,
    decks,
    matchState,
    draftPrograms,
    currentSimulation,
    history,
    startFromTitle,
    confirmDeckP1,
    confirmDeckP2,
    openBuildP1,
    mulliganPlayer,
    submitProgramP1,
    cancelSubmitP1,
    openBuildP2,
    submitProgramP2,
    cancelSubmitP2,
    startBattlePlayback,
    finishBattlePlayback,
    rematchSameDecks,
    rematchChangeDecks,
    backToTitle,
  };
}
