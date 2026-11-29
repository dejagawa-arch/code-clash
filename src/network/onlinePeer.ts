import Peer, { DataConnection } from 'peerjs';
import {
  DeckConfig,
  MatchState,
  PlayerCardZones,
  Program,
  TurnSimulationResult,
} from '../engine';

const PEER_PREFIX = 'code-clash-v2-room-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export type OnlineMessage =
  | { type: 'WELCOME' }
  | { type: 'DECK_READY'; deck: DeckConfig }
  | { type: 'CANCEL_DECK_READY' }
  | { type: 'START_TURN'; matchState: MatchState }
  | { type: 'REQUEST_MULLIGAN' }
  | { type: 'MULLIGAN_SYNC'; guestZone: PlayerCardZones }
  | { type: 'SUBMIT_PROGRAM'; turn: number; program: Program }
  | { type: 'CANCEL_SUBMIT_PROGRAM'; turn: number }
  | { type: 'OPPONENT_SUBMITTED'; turn: number }
  | { type: 'OPPONENT_UNSUBMITTED'; turn: number }
  | { type: 'TURN_SIMULATION'; simulation: TurnSimulationResult; initialState: MatchState }
  | { type: 'NEXT_TURN_READY'; turn: number }
  | { type: 'REMATCH_SAME_DECK' }
  | { type: 'REMATCH_CHANGE_DECK' }
  | { type: 'START_DECK_SELECT' };

export function generateRoomCode(length = 5): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * CODE_CHARS.length);
    code += CODE_CHARS[idx];
  }
  return code;
}

export function normalizeRoomCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export interface PeerSessionHandle {
  role: 'HOST' | 'GUEST';
  roomCode: string;
  send: (msg: OnlineMessage) => void;
  onMessage: (handler: (msg: OnlineMessage) => void) => void;
  onDisconnect: (handler: (reason: string) => void) => void;
  destroy: () => void;
}

export function createHostSession(callbacks: {
  onRoomCreated: (roomCode: string) => void;
  onGuestConnected: (session: PeerSessionHandle) => void;
  onError: (errMessage: string) => void;
}): { cancel: () => void } {
  let destroyed = false;
  let activePeer: Peer | null = null;
  let activeConn: DataConnection | null = null;
  let attempts = 0;

  const tryCreate = () => {
    if (destroyed) return;
    attempts += 1;
    const roomCode = generateRoomCode(5);
    const peerId = `${PEER_PREFIX}${roomCode}`;

    const peer = new Peer(peerId, {
      config: { iceServers: ICE_SERVERS },
    });
    activePeer = peer;

    peer.on('open', () => {
      if (destroyed) {
        peer.destroy();
        return;
      }
      callbacks.onRoomCreated(roomCode);
    });

    peer.on('connection', (conn) => {
      if (activeConn) {
        conn.close();
        return;
      }
      activeConn = conn;

      let msgHandler: ((m: OnlineMessage) => void) | null = null;
      let dcHandler: ((reason: string) => void) | null = null;

      conn.on('open', () => {
        const handle: PeerSessionHandle = {
          role: 'HOST',
          roomCode,
          send: (msg) => {
            if (conn.open) conn.send(msg);
          },
          onMessage: (h) => {
            msgHandler = h;
          },
          onDisconnect: (h) => {
            dcHandler = h;
          },
          destroy: () => {
            destroyed = true;
            conn.close();
            peer.destroy();
          },
        };

        conn.send({ type: 'WELCOME' } satisfies OnlineMessage);
        callbacks.onGuestConnected(handle);
      });

      conn.on('data', (raw) => {
        if (msgHandler && raw && typeof raw === 'object' && 'type' in raw) {
          msgHandler(raw as OnlineMessage);
        }
      });

      conn.on('close', () => {
        if (!destroyed && dcHandler) {
          dcHandler('相手との通信が切断されました。');
        }
      });

      conn.on('error', () => {
        if (!destroyed && dcHandler) {
          dcHandler('通信エラーが発生しました。');
        }
      });
    });

    peer.on('error', (err) => {
      if (destroyed) return;
      if (err.type === 'unavailable-id' && attempts < 5) {
        peer.destroy();
        tryCreate();
        return;
      }
      callbacks.onError('通信サーバーへの接続に失敗しました。インターネット接続を確認してください。');
    });
  };

  tryCreate();

  return {
    cancel: () => {
      destroyed = true;
      activeConn?.close();
      activePeer?.destroy();
    },
  };
}

export function joinGuestSession(
  rawCode: string,
  callbacks: {
    onConnected: (session: PeerSessionHandle) => void;
    onError: (errMessage: string) => void;
  }
): { cancel: () => void } {
  const roomCode = normalizeRoomCode(rawCode);
  let destroyed = false;
  let connected = false;

  const peer = new Peer({
    config: { iceServers: ICE_SERVERS },
  });

  const timeout = window.setTimeout(() => {
    if (!connected && !destroyed) {
      destroyed = true;
      peer.destroy();
      callbacks.onError('接続がタイムアウトしました。ルームコードが正しいか確認してください。');
    }
  }, 15000);

  peer.on('open', () => {
    if (destroyed) return;
    const conn = peer.connect(`${PEER_PREFIX}${roomCode}`, { reliable: true });

    let msgHandler: ((m: OnlineMessage) => void) | null = null;
    let dcHandler: ((reason: string) => void) | null = null;

    const finalizeConnect = () => {
      if (connected || destroyed) return;
      connected = true;
      window.clearTimeout(timeout);

      const handle: PeerSessionHandle = {
        role: 'GUEST',
        roomCode,
        send: (msg) => {
          if (conn.open) conn.send(msg);
        },
        onMessage: (h) => {
          msgHandler = h;
        },
        onDisconnect: (h) => {
          dcHandler = h;
        },
        destroy: () => {
          destroyed = true;
          conn.close();
          peer.destroy();
        },
      };

      callbacks.onConnected(handle);
    };

    conn.on('open', finalizeConnect);

    conn.on('data', (raw) => {
      if (!connected) finalizeConnect();
      if (msgHandler && raw && typeof raw === 'object' && 'type' in raw) {
        msgHandler(raw as OnlineMessage);
      }
    });

    conn.on('close', () => {
      if (!destroyed && dcHandler) {
        dcHandler('ホストとの通信が切断されました。');
      }
    });

    conn.on('error', () => {
      if (!destroyed) {
        window.clearTimeout(timeout);
        if (connected && dcHandler) {
          dcHandler('通信エラーが発生しました。');
        } else {
          callbacks.onError('ルームへの接続に失敗しました。');
        }
      }
    });
  });

  peer.on('error', (err) => {
    if (destroyed) return;
    window.clearTimeout(timeout);
    if (err.type === 'peer-unavailable') {
      callbacks.onError(`ルーム「${roomCode}」が見つかりません。コードを確認してください。`);
    } else {
      callbacks.onError('通信サーバーへの接続に失敗しました。');
    }
  });

  return {
    cancel: () => {
      destroyed = true;
      window.clearTimeout(timeout);
      peer.destroy();
    },
  };
}
