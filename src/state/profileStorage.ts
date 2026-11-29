import { createDefaultDeck, DeckConfig, encodeDeckCode } from '../engine';

const PROFILE_STORAGE_KEY = 'code_clash_player_profiles_v1';

export interface SavedDeckEntry {
  id: string;
  name: string;
  deck: DeckConfig;
  deckCode: string;
  updatedAt: string;
}

export interface PlayerProfile {
  id: string;
  playerName: string;
  savedDecks: SavedDeckEntry[];
  lastActiveDeck?: DeckConfig;
}

export interface ProfileStoreData {
  profiles: PlayerProfile[];
  activeProfileIdBySlot: {
    P1: string;
    P2: string;
  };
}

function createInitialStore(): ProfileStoreData {
  const defaultDeck = createDefaultDeck();
  const p1Id = 'profile_p1_default';
  const p2Id = 'profile_p2_default';
  const now = new Date().toLocaleString('ja-JP');

  return {
    profiles: [
      {
        id: p1Id,
        playerName: 'プレイヤー1',
        savedDecks: [
          {
            id: 'deck_init_1',
            name: 'マイ標準デッキ',
            deck: defaultDeck,
            deckCode: encodeDeckCode(defaultDeck),
            updatedAt: now,
          },
        ],
        lastActiveDeck: defaultDeck,
      },
      {
        id: p2Id,
        playerName: 'プレイヤー2',
        savedDecks: [],
        lastActiveDeck: defaultDeck,
      },
    ],
    activeProfileIdBySlot: {
      P1: p1Id,
      P2: p2Id,
    },
  };
}

export function loadProfileStore(): ProfileStoreData {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createInitialStore();
    const parsed = JSON.parse(raw) as ProfileStoreData;
    if (!parsed || !Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      return createInitialStore();
    }
    return parsed;
  } catch {
    return createInitialStore();
  }
}

export function saveProfileStore(data: ProfileStoreData): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function createNewProfile(
  store: ProfileStoreData,
  playerName: string,
  slot: 'P1' | 'P2'
): ProfileStoreData {
  const trimmed = playerName.trim() || `プレイヤー${store.profiles.length + 1}`;
  const newId = `profile_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const next: ProfileStoreData = {
    profiles: [
      ...store.profiles,
      {
        id: newId,
        playerName: trimmed,
        savedDecks: [],
        lastActiveDeck: createDefaultDeck(),
      },
    ],
    activeProfileIdBySlot: {
      ...store.activeProfileIdBySlot,
      [slot]: newId,
    },
  };
  saveProfileStore(next);
  return next;
}

export function saveDeckToProfile(
  store: ProfileStoreData,
  profileId: string,
  deckName: string,
  deck: DeckConfig,
  overwriteDeckId?: string
): ProfileStoreData {
  const cleanName = deckName.trim() || 'マイデッキ';
  const now = new Date().toLocaleString('ja-JP');
  const code = encodeDeckCode(deck);

  const nextProfiles = store.profiles.map((prof) => {
    if (prof.id !== profileId) return prof;

    let nextSaved: SavedDeckEntry[];
    if (overwriteDeckId && prof.savedDecks.some((d) => d.id === overwriteDeckId)) {
      nextSaved = prof.savedDecks.map((d) =>
        d.id === overwriteDeckId
          ? { ...d, name: cleanName, deck: { ...deck }, deckCode: code, updatedAt: now }
          : d
      );
    } else {
      const entry: SavedDeckEntry = {
        id: `sdeck_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        name: cleanName,
        deck: { ...deck },
        deckCode: code,
        updatedAt: now,
      };
      nextSaved = [entry, ...prof.savedDecks];
    }

    return {
      ...prof,
      savedDecks: nextSaved,
      lastActiveDeck: { ...deck },
    };
  });

  const next = { ...store, profiles: nextProfiles };
  saveProfileStore(next);
  return next;
}

export function deleteDeckFromProfile(
  store: ProfileStoreData,
  profileId: string,
  deckId: string
): ProfileStoreData {
  const nextProfiles = store.profiles.map((prof) => {
    if (prof.id !== profileId) return prof;
    return {
      ...prof,
      savedDecks: prof.savedDecks.filter((d) => d.id !== deckId),
    };
  });
  const next = { ...store, profiles: nextProfiles };
  saveProfileStore(next);
  return next;
}
