import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BuffTarget,
  DebuffTarget,
  SYNTAX_META_MAP,
  SyntaxCategory,
  SyntaxKind,
} from '../engine';

interface SyntaxTooltipProps {
  kind: SyntaxKind;
  buffTarget?: BuffTarget;
  debuffTarget?: DebuffTarget;
  conditionText?: string;
  children: React.ReactNode;
  className?: string;
}

const CATEGORY_JP: Record<SyntaxCategory, string> = {
  BASIC: '基本構文',
  CONTROL: '制御・複製',
  OFFENSE: '攻撃系',
  DEFENSE: '防御・Block系',
  HEAL: '回復・超過HP系',
  DISRUPT: '妨害・弱体系',
};

const BUFF_DETAIL: Record<BuffTarget, string> = {
  ATTACK: 'このターンの全攻撃構文の威力 +50 ＆ 下げられた自身のATK基礎値を初期値に戻す（未使用なら次ターン持ち越し）',
  BLOCK: 'このターンのBLOCK・FORTIFY獲得量 +50 ＆ 下げられた自身のBLOCK基礎値を初期値に戻す（未使用なら次ターン持ち越し）',
  FOR: '次に実行する FOR ループの反復回数 +2回（基本3回 → 5回）',
  DEBUFF: 'このターンの DEBUFF・WEAKEN_ALL の低下効果量 +50',
  HEAL_AMOUNT: 'このターンの全HP回復量 +50% ＆ 自身の回復封印を1ターン短縮',
};

const DEBUFF_DETAIL: Record<DebuffTarget, string> = {
  ATK: '相手のATK基礎値を試合中永続で -50 低下させ、さらに相手の連撃カウントを -2 減らす',
  BLOCK: '相手のBLOCK基礎値を試合中永続で -50 低下させる',
};

const TOOLTIP_WIDTH = 310;

export const SyntaxTooltip: React.FC<SyntaxTooltipProps> = ({
  kind,
  buffTarget,
  debuffTarget,
  conditionText,
  children,
  className,
}) => {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; placeBelow: boolean }>({
    top: 0,
    left: 0,
    placeBelow: false,
  });

  const meta = SYNTAX_META_MAP[kind];

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const placeBelow = rect.top < 155;
    const centerLeft = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
    const clampedLeft = Math.max(
      12,
      Math.min(window.innerWidth - TOOLTIP_WIDTH - 12, centerLeft)
    );
    setPos({
      top: placeBelow ? rect.bottom + 8 : rect.top - 8,
      left: clampedLeft,
      placeBelow,
    });
  };

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => setOpen(false);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  if (!meta) {
    return <>{children}</>;
  }

  return (
    <span
      ref={triggerRef}
      className={`syntax-tooltip-trigger ${className ?? ''}`}
      onMouseEnter={() => {
        updatePosition();
        setOpen(true);
      }}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => {
        updatePosition();
        setOpen(true);
      }}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`syntax-floating-tooltip cat-border-${meta.category.toLowerCase()} ${
              pos.placeBelow ? 'tooltip-below' : 'tooltip-above'
            }`}
            style={{
              top: pos.top,
              left: pos.left,
              width: TOOLTIP_WIDTH,
            }}
            role="tooltip"
          >
            <div className="sft-header">
              <strong className="sft-title">{meta.label}</strong>
            </div>
            <div className="sft-meta-row">
              <span className={`sft-cat-badge cat-bg-${meta.category.toLowerCase()}`}>
                {CATEGORY_JP[meta.category]}
              </span>
              <span className="sft-limit">デッキ上限 {meta.maxInDeck}枚</span>
            </div>
            <p className="sft-desc">{meta.description}</p>
            {kind === 'BUFF' && buffTarget && (
              <div className="sft-subdetail">
                <strong>指定対象 BUFF({buffTarget}):</strong> {BUFF_DETAIL[buffTarget]}
              </div>
            )}
            {kind === 'DEBUFF' && debuffTarget && (
              <div className="sft-subdetail">
                <strong>指定対象 DEBUFF({debuffTarget}):</strong> {DEBUFF_DETAIL[debuffTarget]}
              </div>
            )}
            {kind === 'IF' && conditionText && (
              <div className="sft-subdetail">
                <strong>設定条件:</strong> {conditionText}
              </div>
            )}
          </div>,
          document.body
        )}
    </span>
  );
};
