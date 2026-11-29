import React, { useMemo, useState } from 'react';
import {
  ActionSyntaxKind,
  BuffTarget,
  countDeckCards,
  DECK_SIZE,
  DeckConfig,
  decodeDeckCode,
  encodeDeckCode,
  IF_CONDITION_PRESETS,
  PlayerId,
  PRESET_DECKS,
  SYNTAX_CATALOG,
  SyntaxCategory,
  SyntaxKind,
  SyntaxMeta,
  validateDeck,
} from '../engine';
import {
  formatIfTemplateSummary,
  getAllIfTemplates,
  IfTemplateItem,
  loadCustomIfTemplates,
  saveCustomIfTemplates,
} from '../state/ifTemplateStorage';
import {
  createNewProfile,
  deleteDeckFromProfile,
  loadProfileStore,
  ProfileStoreData,
  saveDeckToProfile,
  saveProfileStore,
} from '../state/profileStorage';

interface DeckScreenProps {
  playerId: PlayerId;
  initialDeck: DeckConfig;
  onConfirm: (deck: DeckConfig) => void;
  onCancelReady?: () => void;
  onBack: () => void;
  isOnline?: boolean;
  locked?: boolean;
  opponentReady?: boolean;
  standaloneMode?: boolean;
}

type SortMode = 'CATEGORY' | 'SELECTED_DESC' | 'NAME_ASC' | 'MAX_DESC';

const CATEGORY_TABS: ReadonlyArray<{ key: 'ALL' | SyntaxCategory; label: string }> = [
  { key: 'ALL', label: 'すべて' },
  { key: 'BASIC', label: '基本' },
  { key: 'CONTROL', label: '制御・複製' },
  { key: 'OFFENSE', label: '攻撃系' },
  { key: 'DEFENSE', label: '防御・Block系' },
  { key: 'HEAL', label: '回復・超過HP系' },
  { key: 'DISRUPT', label: '妨害・弱体系' },
];

const CATEGORY_ORDER: Record<SyntaxCategory, number> = {
  BASIC: 1,
  CONTROL: 2,
  OFFENSE: 3,
  DEFENSE: 4,
  HEAL: 5,
  DISRUPT: 6,
};

export const DeckScreen: React.FC<DeckScreenProps> = ({
  playerId,
  initialDeck,
  onConfirm,
  onCancelReady,
  onBack,
  isOnline = false,
  locked = false,
  opponentReady = false,
  standaloneMode = false,
}) => {
  const [profileStore, setProfileStore] = useState<ProfileStoreData>(() => loadProfileStore());
  const activeProfileId = profileStore.activeProfileIdBySlot[playerId] ?? profileStore.profiles[0].id;
  const activeProfile =
    profileStore.profiles.find((p) => p.id === activeProfileId) ?? profileStore.profiles[0];

  const [deck, setDeck] = useState<DeckConfig>(() => ({
    ...(activeProfile?.lastActiveDeck ?? initialDeck),
  }));
  const [activeTab, setActiveTab] = useState<'ALL' | SyntaxCategory>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('CATEGORY');
  const [onlySelected, setOnlySelected] = useState<boolean>(false);

  // プレイヤー登録・マイデッキ保存・コード入出力用UIステート
  const [showProfilePanel, setShowProfilePanel] = useState<boolean>(true);
  const [newPlayerName, setNewPlayerName] = useState<string>('');
  const [addingPlayer, setAddingPlayer] = useState<boolean>(false);
  const [deckSaveName, setDeckSaveName] = useState<string>('');
  const [codeInput, setCodeInput] = useState<string>('');
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  // IFテンプレート管理ステート
  const [showIfTplPanel, setShowIfTplPanel] = useState<boolean>(false);
  const [customIfTpls, setCustomIfTpls] = useState<IfTemplateItem[]>(() => loadCustomIfTemplates());
  const [tplName, setTplName] = useState<string>('');
  const [tplCondId, setTplCondId] = useState<string>(IF_CONDITION_PRESETS[0].id);
  const [tplThen, setTplThen] = useState<ActionSyntaxKind>('HEAL');
  const [tplThenBuff, setTplThenBuff] = useState<BuffTarget>('ATTACK');
  const [tplElse, setTplElse] = useState<ActionSyntaxKind | 'NONE'>('ATTACK');
  const [tplElseBuff, setTplElseBuff] = useState<BuffTarget>('ATTACK');

  const actionOptions = useMemo(
    () => SYNTAX_CATALOG.filter((m) => m.kind !== 'IF' && m.kind !== 'FOR'),
    []
  );
  const allIfTemplates = useMemo(() => getAllIfTemplates(customIfTpls), [customIfTpls]);

  const totalCards = useMemo(() => countDeckCards(deck), [deck]);
  const validation = useMemo(() => validateDeck(deck), [deck]);
  const currentDeckCode = useMemo(() => encodeDeckCode(deck), [deck]);
  const isP1 = playerId === 'P1';
  const overLimitCount = Math.max(0, totalCards - DECK_SIZE);

  const showNotice = (text: string, isError = false) => {
    setFeedbackMsg({ text, isError });
    window.setTimeout(() => {
      setFeedbackMsg((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  };

  /**
   * 構築中は15枚を超過しても各カードのmaxInDeckまで自由に追加可能とし、
   * 候補を並べてから削る組み方に対応する（対戦開始時のみ15枚ちょうどを必須化）
   */
  const changeCount = (kind: SyntaxKind, maxInDeck: number, delta: number) => {
    if (locked) return;
    const cur = deck[kind] ?? 0;
    const next = cur + delta;
    if (next < 0 || next > maxInDeck) return;

    setDeck((prev) => {
      const copy = { ...prev };
      if (next === 0) delete copy[kind];
      else copy[kind] = next;
      return copy;
    });
  };

  const handleSelectProfile = (nextProfId: string) => {
    const nextStore: ProfileStoreData = {
      ...profileStore,
      activeProfileIdBySlot: {
        ...profileStore.activeProfileIdBySlot,
        [playerId]: nextProfId,
      },
    };
    saveProfileStore(nextStore);
    setProfileStore(nextStore);

    const prof = nextStore.profiles.find((p) => p.id === nextProfId);
    if (prof?.lastActiveDeck && !locked) {
      setDeck({ ...prof.lastActiveDeck });
    }
  };

  const handleCreatePlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlayerName.trim()) return;
    const updated = createNewProfile(profileStore, newPlayerName, playerId);
    setProfileStore(updated);
    setNewPlayerName('');
    setAddingPlayer(false);
    showNotice(`プレイヤー「${newPlayerName.trim()}」を作成しました！`);
  };

  const handleSaveCurrentDeck = () => {
    const name = deckSaveName.trim() || `マイデッキ${activeProfile.savedDecks.length + 1}`;
    const updated = saveDeckToProfile(profileStore, activeProfile.id, name, deck);
    setProfileStore(updated);
    setDeckSaveName('');
    showNotice(`「${activeProfile.playerName}」のマイデッキとして「${name}」を保存しました！`);
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showNotice(`デッキコード（${code}）をコピーしました！`);
    } catch {
      showNotice('クリップボードへのコピーに失敗しました。', true);
    }
  };

  const handleImportCode = () => {
    const res = decodeDeckCode(codeInput);
    if (!res.ok) {
      showNotice(res.error, true);
      return;
    }
    setDeck(res.deck);
    setCodeInput('');
    showNotice('デッキコードからデッキを読み込みました！');
  };

  const displayedSyntaxes: SyntaxMeta[] = useMemo(() => {
    let list = SYNTAX_CATALOG.filter((m) => {
      if (activeTab !== 'ALL' && m.category !== activeTab) return false;
      if (onlySelected && (deck[m.kind] ?? 0) <= 0) return false;
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortMode === 'SELECTED_DESC') {
        const diff = (deck[b.kind] ?? 0) - (deck[a.kind] ?? 0);
        if (diff !== 0) return diff;
      } else if (sortMode === 'NAME_ASC') {
        return a.shortLabel.localeCompare(b.shortLabel);
      } else if (sortMode === 'MAX_DESC') {
        const diff = b.maxInDeck - a.maxInDeck;
        if (diff !== 0) return diff;
      }
      return CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
    });

    return list;
  }, [activeTab, deck, onlySelected, sortMode]);

  return (
    <div className="screen-container">
      <div className={`deck-builder-v2 ${isP1 ? 'theme-p1' : 'theme-p2'}`}>
        <div className="deck-header">
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {!standaloneMode && (
                <span className={`player-pill ${isP1 ? 'pill-p1' : 'pill-p2'}`}>
                  {isP1 ? 'PLAYER 1' : 'PLAYER 2'}
                </span>
              )}
              <span className="turn-chip">使用プレイヤー: {activeProfile.playerName}</span>
            </div>
            <h2>{standaloneMode ? 'マイデッキ編成 ＆ デッキコード管理' : 'デッキ構築（15枚ちょうどで試合開始）'}</h2>
            <p className="muted-text">
              ※構築中は15枚を超えて候補を入れてから不要なカードを削ることもできます（FORは最大1枚）。
            </p>
          </div>

          <div
            className={`slot-meter ${
              totalCards === DECK_SIZE
                ? 'meter-ready'
                : totalCards > DECK_SIZE
                  ? 'meter-over'
                  : ''
            }`}
          >
            <span className="slot-label">現在枚数</span>
            <strong className="slot-value">
              {totalCards} <span>/ {DECK_SIZE}枚</span>
            </strong>
          </div>
        </div>

        {/* 通知メッセージ */}
        {feedbackMsg && (
          <div className={feedbackMsg.isError ? 'online-error-box' : 'online-peer-banner'} style={{ margin: 0 }}>
            {feedbackMsg.text}
          </div>
        )}

        {/* 上限超過時の明確な警告表示 */}
        {overLimitCount > 0 && (
          <div className="warning-banner">
            <strong>
              ⚠️ デッキ上限（{DECK_SIZE}枚）を {overLimitCount}枚 超過しています！
            </strong>{' '}
            「選択中のみ表示」や「枚数順」を使って不要なカードを {overLimitCount}枚 減らしてください（超過中は対戦を開始できません）。
          </div>
        )}

        {/* プレイヤー紐付けマイデッキ保存 ＆ デッキコード管理パネル */}
        <div className="profile-deck-box">
          <div className="pdb-header">
            <div className="pdb-player-select">
              <span className="muted-tiny">プレイヤー切替:</span>
              <select
                className="cond-select"
                disabled={locked}
                value={activeProfile.id}
                onChange={(e) => handleSelectProfile(e.target.value)}
              >
                {profileStore.profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.playerName}（保存デッキ {p.savedDecks.length}件）
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="pill-btn"
                disabled={locked}
                onClick={() => setAddingPlayer((v) => !v)}
              >
                {addingPlayer ? '閉じる' : '＋ 新規プレイヤー登録'}
              </button>
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowIfTplPanel((v) => !v)}
            >
              {showIfTplPanel ? '▲ IFテンプレート編集を閉じる' : '⚡ IFテンプレート作成・確認'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowProfilePanel((v) => !v)}
            >
              {showProfilePanel ? '▲ 保存・コード欄をたたむ' : '▼ マイデッキ保存・デッキコードを開く'}
            </button>
          </div>

          {addingPlayer && (
            <form className="pdb-row" onSubmit={handleCreatePlayer}>
              <input
                type="text"
                className="pdb-text-input"
                placeholder="登録するプレイヤー名（例: たろう）"
                maxLength={20}
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                登録して切り替え
              </button>
            </form>
          )}

          {showIfTplPanel && (
            <div className="pdb-subcard">
              <h4>⚡ IFテンプレート一覧・新規作成（戦闘中に1クリックで条件＆処理を展開できます）</h4>
              <div className="pdb-row" style={{ marginBottom: 8 }}>
                <input
                  type="text"
                  className="pdb-text-input"
                  placeholder="テンプレ名（例: ピンチ超回復）"
                  maxLength={20}
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                />
                <select
                  className="cond-select"
                  value={tplCondId}
                  onChange={(e) => setTplCondId(e.target.value)}
                >
                  {IF_CONDITION_PRESETS.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      条件: {pr.label}
                    </option>
                  ))}
                </select>
                <select
                  className="cond-select"
                  value={tplThen}
                  onChange={(e) => setTplThen(e.target.value as ActionSyntaxKind)}
                >
                  {actionOptions.map((a) => (
                    <option key={a.kind} value={a.kind}>
                      成立時: {a.shortLabel}
                    </option>
                  ))}
                </select>
                {tplThen === 'BUFF' && (
                  <select
                    className="cond-select"
                    value={tplThenBuff}
                    onChange={(e) => setTplThenBuff(e.target.value as BuffTarget)}
                  >
                    <option value="ATTACK">BUFF対象: ATTACK</option>
                    <option value="BLOCK">BUFF対象: BLOCK</option>
                    <option value="FOR">BUFF対象: FOR</option>
                    <option value="DEBUFF">BUFF対象: DEBUFF</option>
                    <option value="HEAL_AMOUNT">BUFF対象: HEAL_AMOUNT</option>
                  </select>
                )}
                <select
                  className="cond-select"
                  value={tplElse}
                  onChange={(e) => setTplElse(e.target.value as ActionSyntaxKind | 'NONE')}
                >
                  <option value="NONE">ELSE: なし</option>
                  {actionOptions.map((a) => (
                    <option key={a.kind} value={a.kind}>
                      ELSE時: {a.shortLabel}
                    </option>
                  ))}
                </select>
                {tplElse === 'BUFF' && (
                  <select
                    className="cond-select"
                    value={tplElseBuff}
                    onChange={(e) => setTplElseBuff(e.target.value as BuffTarget)}
                  >
                    <option value="ATTACK">ELSE BUFF: ATTACK</option>
                    <option value="BLOCK">ELSE BUFF: BLOCK</option>
                    <option value="FOR">ELSE BUFF: FOR</option>
                    <option value="DEBUFF">ELSE BUFF: DEBUFF</option>
                    <option value="HEAL_AMOUNT">ELSE BUFF: HEAL_AMOUNT</option>
                  </select>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const preset =
                      IF_CONDITION_PRESETS.find((p) => p.id === tplCondId) ??
                      IF_CONDITION_PRESETS[0];
                    const item: IfTemplateItem = {
                      id: `ctpl_${Date.now()}`,
                      name: tplName.trim() || `カスタムIF ${customIfTpls.length + 1}`,
                      condition: preset.condition,
                      thenAction: tplThen,
                      thenBuffTarget: tplThen === 'BUFF' ? tplThenBuff : undefined,
                      elseAction: tplElse,
                      elseBuffTarget: tplElse === 'BUFF' ? tplElseBuff : undefined,
                    };
                    const next = [...customIfTpls, item];
                    setCustomIfTpls(next);
                    saveCustomIfTemplates(next);
                    setTplName('');
                    showNotice(`IFテンプレート「${item.name}」を保存しました！`);
                  }}
                >
                  テンプレ保存
                </button>
              </div>

              <div className="saved-deck-list">
                {allIfTemplates.map((t) => (
                  <div key={t.id} className="saved-deck-item">
                    <div>
                      <strong>{t.name}</strong>{' '}
                      <span className="muted-tiny">{formatIfTemplateSummary(t)}</span>
                    </div>
                    {!t.isBuiltin && (
                      <button
                        type="button"
                        className="pill-btn btn-delete"
                        onClick={() => {
                          const next = customIfTpls.filter((c) => c.id !== t.id);
                          setCustomIfTpls(next);
                          saveCustomIfTemplates(next);
                        }}
                      >
                        削除
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {showProfilePanel && (
            <div className="pdb-grid">
              {/* 左：プレイヤー紐付けデッキ保存 */}
              <div className="pdb-subcard">
                <h4>「{activeProfile.playerName}」のマイデッキ保存</h4>
                <div className="pdb-row">
                  <input
                    type="text"
                    className="pdb-text-input"
                    placeholder="デッキ名を入力（例: 要塞カウンター）"
                    maxLength={24}
                    disabled={locked}
                    value={deckSaveName}
                    onChange={(e) => setDeckSaveName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={locked || totalCards === 0}
                    onClick={handleSaveCurrentDeck}
                  >
                    現在の構成を保存
                  </button>
                </div>

                {activeProfile.savedDecks.length === 0 ? (
                  <p className="muted-tiny" style={{ margin: '6px 0 0' }}>
                    保存されたマイデッキはまだありません。
                  </p>
                ) : (
                  <div className="saved-deck-list">
                    {activeProfile.savedDecks.map((sd) => {
                      const cnt = countDeckCards(sd.deck);
                      return (
                        <div key={sd.id} className="saved-deck-item">
                          <div>
                            <strong>{sd.name}</strong>{' '}
                            <span className="muted-tiny">({cnt}枚)</span>
                          </div>
                          <div className="saved-deck-btns">
                            <button
                              type="button"
                              className="pill-btn"
                              disabled={locked}
                              onClick={() => {
                                setDeck({ ...sd.deck });
                                showNotice(`マイデッキ「${sd.name}」を読み込みました！`);
                              }}
                            >
                              読込
                            </button>
                            <button
                              type="button"
                              className="pill-btn"
                              onClick={() => handleCopyCode(sd.deckCode)}
                            >
                              コードコピー
                            </button>
                            <button
                              type="button"
                              className="pill-btn btn-delete"
                              disabled={locked}
                              onClick={() => {
                                const next = deleteDeckFromProfile(
                                  profileStore,
                                  activeProfile.id,
                                  sd.id
                                );
                                setProfileStore(next);
                              }}
                            >
                              削除
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 右：デッキコード発行＆読み込み */}
              <div className="pdb-subcard">
                <h4>デッキコード発行・読み込み</h4>
                <div className="pdb-row">
                  <code className="deck-code-box">{currentDeckCode}</code>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => handleCopyCode(currentDeckCode)}
                  >
                    現在のコードをコピー
                  </button>
                </div>
                <div className="pdb-row" style={{ marginTop: 8 }}>
                  <input
                    type="text"
                    className="pdb-text-input"
                    placeholder="コード貼付 (例: CC2-...)"
                    disabled={locked}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={locked || !codeInput.trim()}
                    onClick={handleImportCode}
                  >
                    コードから読込
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* プリセットデッキ選択バー */}
        <div className="preset-deck-bar">
          <span className="muted-tiny">サンプル読込:</span>
          {PRESET_DECKS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={locked}
              className="pill-btn"
              title={p.description}
              onClick={() => setDeck({ ...p.deck })}
            >
              {p.name}
            </button>
          ))}
          <button
            type="button"
            disabled={locked || totalCards === 0}
            className="pill-btn btn-delete"
            onClick={() => setDeck({})}
          >
            全クリア (0枚)
          </button>
        </div>

        {/* カテゴリ絞り込み ＆ 並び替えバー */}
        <div className="deck-filter-sort-bar">
          <div className="category-tabs">
            {CATEGORY_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`pill-btn ${activeTab === t.key ? 'pill-active' : ''}`}
                onClick={() => setActiveTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="sort-controls">
            <label className="evo-checkbox" style={{ margin: 0 }}>
              <input
                type="checkbox"
                checked={onlySelected}
                onChange={(e) => setOnlySelected(e.target.checked)}
              />
              <span>選択中のみ表示</span>
            </label>
            <select
              className="cond-select"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
            >
              <option value="CATEGORY">並び順: カテゴリ順</option>
              <option value="SELECTED_DESC">並び順: 投入枚数が多い順</option>
              <option value="NAME_ASC">並び順: 名前順 (A→Z)</option>
              <option value="MAX_DESC">並び順: 上限枚数順</option>
            </select>
          </div>
        </div>

        {/* 構文カード一覧グリッド */}
        <div className="syntax-catalog-grid">
          {displayedSyntaxes.map((meta) => {
            const count = deck[meta.kind] ?? 0;
            return (
              <div
                key={meta.kind}
                className={`catalog-card cat-${meta.category.toLowerCase()} ${
                  count > 0 ? 'card-selected' : ''
                }`}
              >
                <div className="cc-top">
                  <strong>{meta.shortLabel}</strong>
                  <span className="limit-tag">上限 {meta.maxInDeck}枚</span>
                </div>
                <p className="cc-desc">{meta.description}</p>
                <div className="cc-controls">
                  <button
                    type="button"
                    className="btn-counter"
                    disabled={locked || count <= 0}
                    onClick={() => changeCount(meta.kind, meta.maxInDeck, -1)}
                  >
                    −
                  </button>
                  <span className="counter-num">{count}</span>
                  <button
                    type="button"
                    className="btn-counter"
                    disabled={locked || count >= meta.maxInDeck}
                    onClick={() => changeCount(meta.kind, meta.maxInDeck, 1)}
                  >
                    ＋
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {isOnline && (
          <div className="online-peer-banner">
            {opponentReady
              ? '✓ 相手プレイヤーはデッキ構築を完了しています！'
              : '… 相手プレイヤーがデッキを構築中です'}
          </div>
        )}

        <div className="deck-footer">
          <button className="btn btn-ghost" onClick={onBack}>
            {standaloneMode ? 'ホーム画面へ戻る' : isOnline ? 'ルームを退出' : '戻る'}
          </button>

          {!standaloneMode && (
            <div className="deck-submit-right">
              {!validation.valid && (
                <span className="muted-tiny" style={{ color: totalCards > DECK_SIZE ? '#fca5a5' : '#fcd34d', fontWeight: 700 }}>
                  {totalCards > DECK_SIZE
                    ? `⚠️ ${totalCards - DECK_SIZE}枚超過しています（開始不可）`
                    : `あと ${DECK_SIZE - totalCards} 枚選んでください`}
                </span>
              )}
              {isOnline && locked && onCancelReady ? (
                <button
                  type="button"
                  className="btn btn-accent btn-lg"
                  onClick={onCancelReady}
                >
                  準備完了をキャンセルして編集に戻る
                </button>
              ) : (
                <button
                  className="btn btn-primary btn-lg"
                  disabled={locked || !validation.valid}
                  onClick={() => {
                    // 使用したデッキをこのプレイヤーの前回デッキとして記憶
                    const nextStore: ProfileStoreData = {
                      ...profileStore,
                      profiles: profileStore.profiles.map((p) =>
                        p.id === activeProfile.id ? { ...p, lastActiveDeck: { ...deck } } : p
                      ),
                    };
                    saveProfileStore(nextStore);
                    onConfirm(deck);
                  }}
                >
                  {isOnline
                    ? '15枚デッキ確定・準備完了！'
                    : isP1
                      ? 'PLAYER 1 のデッキを確定 → P2へ'
                      : 'PLAYER 2 のデッキを確定 → 試合開始！'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
