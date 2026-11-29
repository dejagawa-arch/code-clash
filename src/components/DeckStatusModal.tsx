import React, { useMemo } from 'react';
import {
  PlayerCardZones,
  PlayerId,
  SYNTAX_CATALOG,
  SYNTAX_META_MAP,
  SyntaxKind,
} from '../engine';
import { SyntaxTooltip } from './SyntaxTooltip';

interface DeckStatusModalProps {
  playerId: PlayerId;
  zone: PlayerCardZones;
  placedCardIds?: Set<string>;
  onClose: () => void;
}

interface CardStatusRow {
  kind: SyntaxKind;
  inDrawPile: number;
  inHand: number;
  inDiscard: number;
  total: number;
}

/**
 * 対戦中に自身の15枚デッキ内訳（未ドロー山札 / 現在手札 / 使用済み捨て札）を一覧確認するモーダル。
 * ※山札の順番がバレないよう、常にカタログ固定順で集計表示する。
 */
export const DeckStatusModal: React.FC<DeckStatusModalProps> = ({
  playerId,
  zone,
  placedCardIds,
  onClose,
}) => {
  const rows: CardStatusRow[] = useMemo(() => {
    const map = new Map<SyntaxKind, CardStatusRow>();

    const ensure = (kind: SyntaxKind): CardStatusRow => {
      let r = map.get(kind);
      if (!r) {
        r = { kind, inDrawPile: 0, inHand: 0, inDiscard: 0, total: 0 };
        map.set(kind, r);
      }
      return r;
    };

    for (const c of zone.drawPile) {
      const r = ensure(c.kind);
      r.inDrawPile += 1;
      r.total += 1;
    }
    for (const c of zone.hand) {
      const r = ensure(c.kind);
      r.inHand += 1;
      r.total += 1;
    }
    for (const c of zone.discardPile) {
      const r = ensure(c.kind);
      r.inDiscard += 1;
      r.total += 1;
    }

    return SYNTAX_CATALOG.map((m) => map.get(m.kind)).filter(
      (r): r is CardStatusRow => Boolean(r && r.total > 0)
    );
  }, [zone]);

  const placedCount = placedCardIds ? placedCardIds.size : 0;

  return (
    <div className="waiting-overlay" onClick={onClose}>
      <div
        className="deck-tracker-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dtm-header">
          <div>
            <span className={`player-pill ${playerId === 'P1' ? 'pill-p1' : 'pill-p2'}`}>
              {playerId === 'P1' ? 'PLAYER 1' : 'PLAYER 2'} のデッキ内訳
            </span>
            <h3>デッキ・残り山札確認（全{zone.drawPile.length + zone.hand.length + zone.discardPile.length}枚）</h3>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            閉じる ×
          </button>
        </div>

        <div className="dtm-summary-badges">
          <span className="dtm-badge badge-draw">
            未ドロー（山札残り）: <strong>{zone.drawPile.length}枚</strong>
          </span>
          <span className="dtm-badge badge-hand">
            現在の手札: <strong>{zone.hand.length}枚</strong>
            {placedCount > 0 ? `（うち配置中 ${placedCount}枚）` : ''}
          </span>
          <span className="dtm-badge badge-discard">
            使用済み（捨て札）: <strong>{zone.discardPile.length}枚</strong>
          </span>
        </div>

        <div className="dtm-list">
          {rows.map((row) => {
            const meta = SYNTAX_META_MAP[row.kind];
            const allUsed = row.inDrawPile === 0 && row.inHand === 0;
            return (
              <div
                key={row.kind}
                className={`dtm-row cat-border-${meta.category.toLowerCase()} ${
                  allUsed ? 'dtm-row-exhausted' : ''
                }`}
              >
                <div className="dtm-row-info">
                  <SyntaxTooltip kind={row.kind}>
                    <strong className="ro-hoverable">
                      {meta.shortLabel} <span className="syntax-help-mark">?</span>
                    </strong>
                  </SyntaxTooltip>
                  <span className="muted-tiny">計 {row.total}枚</span>
                </div>
                <div className="dtm-row-pills">
                  {row.inDrawPile > 0 && (
                    <span className="dtm-tag tag-draw">山札残り {row.inDrawPile}</span>
                  )}
                  {row.inHand > 0 && (
                    <span className="dtm-tag tag-hand">手札 {row.inHand}</span>
                  )}
                  {row.inDiscard > 0 && (
                    <span className="dtm-tag tag-discard">使用済 {row.inDiscard}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
