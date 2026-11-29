import React, { useState } from 'react';
import { AiLabScreen } from './components/AiLabScreen';
import { BattleScreen } from './components/BattleScreen';
import { BuilderScreen } from './components/BuilderScreen';
import { CpuSession } from './components/CpuSession';
import { DeckScreen } from './components/DeckScreen';
import { HotseatGate } from './components/HotseatGate';
import { OnlineLobbyScreen } from './components/OnlineLobbyScreen';
import { OnlineSession } from './components/OnlineSession';
import { ResultScreen } from './components/ResultScreen';
import { TitleScreen } from './components/TitleScreen';
import { createDefaultDeck } from './engine';
import { PeerSessionHandle } from './network/onlinePeer';
import { useGameController } from './state/useGameController';

const DEV_UNLOCK_STORAGE_KEY = 'code_clash_dev_unlocked_v1';

function detectUrlDevMode(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  return (
    path === '/dev' ||
    params.get('mode') === 'dev' ||
    params.get('dev') === '1' ||
    window.location.hash === '#dev'
  );
}

function loadDevUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (detectUrlDevMode()) {
      window.localStorage.setItem(DEV_UNLOCK_STORAGE_KEY, '1');
      return true;
    }
    return window.localStorage.getItem(DEV_UNLOCK_STORAGE_KEY) === '1';
  } catch {
    return detectUrlDevMode();
  }
}

export const App: React.FC = () => {
  const ctrl = useGameController();
  const [isDeveloperMode, setIsDeveloperMode] = useState<boolean>(() => detectUrlDevMode());
  const [isDevUnlocked, setIsDevUnlocked] = useState<boolean>(() => loadDevUnlocked());
  const [subMode, setSubMode] = useState<
    'NONE' | 'ONLINE_LOBBY' | 'ONLINE_ACTIVE' | 'CPU' | 'DECK_MANAGER' | 'AI_LAB'
  >('NONE');
  const [peerSession, setPeerSession] = useState<PeerSessionHandle | null>(null);

  const handleToggleDevMode = (dev: boolean) => {
    setIsDeveloperMode(dev);
    if (dev) {
      setIsDevUnlocked(true);
      try {
        window.localStorage.setItem(DEV_UNLOCK_STORAGE_KEY, '1');
      } catch {
        // ignore storage errors
      }
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('mode');
      url.searchParams.delete('dev');
      url.hash = '';
      url.pathname = dev ? '/dev' : '/';
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore URL update errors
    }
  };

  const handleLockDevDevice = () => {
    setIsDeveloperMode(false);
    setIsDevUnlocked(false);
    try {
      window.localStorage.removeItem(DEV_UNLOCK_STORAGE_KEY);
      const url = new URL(window.location.href);
      url.searchParams.delete('mode');
      url.searchParams.delete('dev');
      url.hash = '';
      url.pathname = '/';
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  if (subMode === 'AI_LAB') {
    return (
      <div className="app-shell">
        <AiLabScreen onBack={() => setSubMode('NONE')} />
      </div>
    );
  }

  if (subMode === 'DECK_MANAGER') {
    return (
      <div className="app-shell">
        <DeckScreen
          playerId="P1"
          initialDeck={createDefaultDeck()}
          onConfirm={() => setSubMode('NONE')}
          onBack={() => setSubMode('NONE')}
          standaloneMode
        />
      </div>
    );
  }

  if (subMode === 'CPU') {
    return (
      <div className="app-shell">
        <CpuSession onExit={() => setSubMode('NONE')} />
      </div>
    );
  }

  if (subMode === 'ONLINE_LOBBY') {
    return (
      <div className="app-shell">
        <OnlineLobbyScreen
          onSessionReady={(session) => {
            setPeerSession(session);
            setSubMode('ONLINE_ACTIVE');
          }}
          onBack={() => setSubMode('NONE')}
        />
      </div>
    );
  }

  if (subMode === 'ONLINE_ACTIVE' && peerSession) {
    return (
      <div className="app-shell">
        <OnlineSession
          session={peerSession}
          onExit={() => {
            setPeerSession(null);
            setSubMode('NONE');
          }}
        />
      </div>
    );
  }

  return (
    <div className="app-shell">
      {ctrl.phase === 'TITLE' && (
        <TitleScreen
          isDeveloperMode={isDeveloperMode}
          isDevUnlocked={isDevUnlocked}
          onToggleDeveloperMode={handleToggleDevMode}
          onLockDeveloperDevice={handleLockDevDevice}
          onStartLocal={ctrl.startFromTitle}
          onStartOnline={() => setSubMode('ONLINE_LOBBY')}
          onStartCpu={() => setSubMode('CPU')}
          onOpenDeckManager={() => setSubMode('DECK_MANAGER')}
          onOpenAiLab={() => setSubMode('AI_LAB')}
        />
      )}

      {ctrl.phase === 'DECK_P1' && (
        <DeckScreen
          playerId="P1"
          initialDeck={ctrl.decks.P1}
          onConfirm={ctrl.confirmDeckP1}
          onBack={ctrl.backToTitle}
        />
      )}

      {ctrl.phase === 'DECK_P2' && (
        <DeckScreen
          playerId="P2"
          initialDeck={ctrl.decks.P2}
          onConfirm={ctrl.confirmDeckP2}
          onBack={() => ctrl.rematchChangeDecks()}
        />
      )}

      {ctrl.phase === 'GATE_P1' && (
        <HotseatGate
          mode="P1_BUILD"
          matchState={ctrl.matchState}
          onProceed={ctrl.openBuildP1}
        />
      )}

      {ctrl.phase === 'BUILD_P1' && (
        <BuilderScreen
          key={`local_p1_turn_${ctrl.matchState.turn}`}
          playerId="P1"
          matchState={ctrl.matchState}
          initialProgram={ctrl.draftPrograms.P1}
          onMulligan={() => ctrl.mulliganPlayer('P1')}
          onSubmit={ctrl.submitProgramP1}
        />
      )}

      {ctrl.phase === 'GATE_P2' && (
        <HotseatGate
          mode="P2_BUILD"
          matchState={ctrl.matchState}
          onProceed={ctrl.openBuildP2}
          onUndoPreviousSubmit={ctrl.cancelSubmitP1}
        />
      )}

      {ctrl.phase === 'BUILD_P2' && (
        <BuilderScreen
          key={`local_p2_turn_${ctrl.matchState.turn}`}
          playerId="P2"
          matchState={ctrl.matchState}
          initialProgram={ctrl.draftPrograms.P2}
          onMulligan={() => ctrl.mulliganPlayer('P2')}
          onSubmit={ctrl.submitProgramP2}
        />
      )}

      {ctrl.phase === 'GATE_BATTLE' && (
        <HotseatGate
          mode="READY_BATTLE"
          matchState={ctrl.matchState}
          onProceed={ctrl.startBattlePlayback}
          onUndoPreviousSubmit={ctrl.cancelSubmitP2}
        />
      )}

      {ctrl.phase === 'BATTLE' && ctrl.currentSimulation && (
        <BattleScreen
          simulation={ctrl.currentSimulation}
          initialPlayers={ctrl.matchState.players}
          zones={ctrl.matchState.zones}
          onFinish={ctrl.finishBattlePlayback}
        />
      )}

      {ctrl.phase === 'RESULT' && (
        <ResultScreen
          matchState={ctrl.matchState}
          history={ctrl.history}
          onRematchSameDecks={ctrl.rematchSameDecks}
          onRematchChangeDecks={ctrl.rematchChangeDecks}
          onBackToTitle={ctrl.backToTitle}
        />
      )}
    </div>
  );
};
