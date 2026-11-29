import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AiDepth,
  BalanceReport,
  BalanceVerdict,
  runBalanceSimulationAsync,
  SimulationProgress,
  SyntaxStatRow,
} from '../ai';
import { DEFAULT_GAME_RULES, GameRulesConfig, SYNTAX_CATALOG, SyntaxCategory } from '../engine';
import { SyntaxTooltip } from './SyntaxTooltip';

interface AiLabScreenProps {
  onBack: () => void;
}

const STORAGE_KEY = 'code_clash_ai_lab_saved_v2_1';
const MAX_SAFE_MATCHES = 100000;
const PRESET_COUNTS = [100, 300, 500, 1000, 3000, 5000, 10000, 30000];

const CATEGORY_FILTER: ReadonlyArray<{ key: 'ALL' | SyntaxCategory; label: string }> = [
  { key: 'ALL', label: `全${SYNTAX_CATALOG.length}構文` },
  { key: 'BASIC', label: '基本' },
  { key: 'CONTROL', label: '制御・複製' },
  { key: 'OFFENSE', label: '攻撃系' },
  { key: 'DEFENSE', label: '防御・Block系' },
  { key: 'HEAL', label: '回復・超過HP系' },
  { key: 'DISRUPT', label: '妨害・弱体系' },
];

interface PersistedLabData {
  savedAt: string;
  matchCount: number;
  depth: AiDepth;
  enableEvolution: boolean;
  rules: GameRulesConfig;
  report: BalanceReport | null;
  prevReport: BalanceReport | null;
}

function loadSavedLabData(): PersistedLabData | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedLabData;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function verdictBadge(v: BalanceVerdict): { text: string; cls: string } {
  switch (v) {
    case 'OP':
      return { text: '要下方修正（突出）', cls: 'verdict-op' };
    case 'HIGH':
      return { text: '上位人気', cls: 'verdict-high' };
    case 'LOW':
      return { text: '要強化（低採用）', cls: 'verdict-low' };
    case 'BALANCED':
      return { text: '適正バランス', cls: 'verdict-ok' };
  }
}

function formatDiff(current: number, prev?: number): React.ReactNode {
  if (prev === undefined) return null;
  const diff = current - prev;
  if (Math.abs(diff) < 0.1) return <span className="diff-neutral">(±0.0%)</span>;
  if (diff > 0) return <span className="diff-up">(▲+{diff.toFixed(1)}%)</span>;
  return <span className="diff-down">(▼{diff.toFixed(1)}%)</span>;
}

function buildMarkdownSummary(report: BalanceReport): string {
  const lines: string[] = [];
  lines.push(`# CODE CLASH v2.1 AIバランス検証レポート`);
  lines.push(
    `- テスト試合数: ${report.totalMatches}試合 / 思考深さ: ${report.depth} / 平均決着ターン: ${report.avgTurns.toFixed(2)}`
  );
  lines.push(
    `- 勝敗: P1 ${report.p1WinRate.toFixed(1)}% / P2 ${report.p2WinRate.toFixed(1)}% / 引分 ${report.drawRate.toFixed(1)}% (KO率 ${report.koRate.toFixed(1)}% / マリガン率 ${report.mulliganRate.toFixed(1)}%)`
  );
  lines.push('');
  lines.push('## 全構文 枠採用率・手札起用率・勝率ランキング');
  lines.push('| 構文 | 枠採用率(上限比) | 平均枚数/上限 | 手札起用率 | 使用時勝率 | 判定 |');
  lines.push('|---|---:|---:|---:|---:|---|');
  for (const s of report.syntaxStats) {
    lines.push(
      `| ${s.label} | ${s.lateSlotFillRate.toFixed(1)}% | ${s.avgCopiesInDeck.toFixed(2)}/${s.maxInDeck}枚 | ${s.handPickRate.toFixed(1)}% | ${s.winRateWhenPlayed.toFixed(1)}% | ${verdictBadge(s.verdict).text} |`
    );
  }
  return lines.join('\n');
}

export const AiLabScreen: React.FC<AiLabScreenProps> = ({ onBack }) => {
  const initialSaved = useMemo(() => loadSavedLabData(), []);

  const [matchCount, setMatchCount] = useState<number>(initialSaved?.matchCount ?? 500);
  const [depth, setDepth] = useState<AiDepth>(initialSaved?.depth ?? 'STANDARD');
  const [enableEvolution, setEnableEvolution] = useState<boolean>(
    initialSaved?.enableEvolution ?? true
  );
  const [showRuleTweak, setShowRuleTweak] = useState<boolean>(false);
  const [rules, setRules] = useState<GameRulesConfig>(
    initialSaved?.rules ? { ...DEFAULT_GAME_RULES, ...initialSaved.rules } : { ...DEFAULT_GAME_RULES }
  );
  const [catFilter, setCatFilter] = useState<'ALL' | SyntaxCategory>('ALL');

  const [running, setRunning] = useState<boolean>(false);
  const [progress, setProgress] = useState<SimulationProgress | null>(null);
  const [report, setReport] = useState<BalanceReport | null>(initialSaved?.report ?? null);
  const [prevReport, setPrevReport] = useState<BalanceReport | null>(
    initialSaved?.prevReport ?? null
  );
  const [savedAt, setSavedAt] = useState<string | null>(initialSaved?.savedAt ?? null);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState<boolean>(false);

  const abortRef = useRef<boolean>(false);

  // 検証結果や設定が更新されたらブラウザの localStorage に自動永続化
  useEffect(() => {
    if (!report) return;
    const nowStr = new Date().toLocaleString('ja-JP');
    setSavedAt(nowStr);
    try {
      const payload: PersistedLabData = {
        savedAt: nowStr,
        matchCount,
        depth,
        enableEvolution,
        rules,
        report,
        prevReport,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [report, prevReport, matchCount, depth, enableEvolution, rules]);

  const clearSavedResults = () => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setReport(null);
    setPrevReport(null);
    setSavedAt(null);
    setLimitNotice(null);
  };

  const startSimulation = async () => {
    setLimitNotice(null);
    let sanitizedCount = Math.max(10, Math.floor(matchCount || 100));
    if (sanitizedCount > MAX_SAFE_MATCHES) {
      sanitizedCount = MAX_SAFE_MATCHES;
      setLimitNotice(
        `端末保護のため、1回の実行上限である ${MAX_SAFE_MATCHES.toLocaleString()} 試合に調整して実行します。`
      );
    }
    setMatchCount(sanitizedCount);
    abortRef.current = false;
    setRunning(true);
    setProgress({ completedMatches: 0, totalMatches: sanitizedCount, percent: 0, elapsedMs: 0 });

    const res = await runBalanceSimulationAsync(
      {
        matchCount: sanitizedCount,
        depth,
        enableEvolution,
        rules,
      },
      (p) => setProgress(p),
      () => abortRef.current
    );

    setRunning(false);
    if (abortRef.current && res) {
      setLimitNotice(
        `手動停止されたため、完了した ${res.totalMatches.toLocaleString()} 試合分のデータで集計しました。`
      );
    }
    if (res) {
      setPrevReport(report);
      setReport(res);
    }
  };

  const updateRuleNum = (key: keyof GameRulesConfig, val: number, min: number, max: number) => {
    const clamped = Math.max(min, Math.min(max, Math.floor(val)));
    setRules((prev) => ({ ...prev, [key]: clamped }));
  };

  const prevMap = useMemo(() => {
    const m = new Map<string, SyntaxStatRow>();
    if (prevReport) {
      for (const s of prevReport.syntaxStats) m.set(s.key, s);
    }
    return m;
  }, [prevReport]);

  const filteredStats = useMemo(() => {
    if (!report) return [];
    if (catFilter === 'ALL') return report.syntaxStats;
    return report.syntaxStats.filter((s) => s.category === catFilter);
  }, [catFilter, report]);

  const copyReport = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(buildMarkdownSummary(report));
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="screen-container lab-layout">
      <header className="lab-header">
        <div>
          <div className="cyber-badge">AI SELF-PLAY BALANCE ANALYZER v2.1</div>
          <h2>AIバランス検証ラボ（結果自動保存・安全保護付き）</h2>
          <p className="muted-text">
            ※この検証は100%お使いのブラウザ内のみで計算されるため、サーバーの無料枠や外部API料金は一切消費しません。
          </p>
        </div>
        <button type="button" className="btn btn-ghost" disabled={running} onClick={onBack}>
          タイトルへ戻る
        </button>
      </header>

      {savedAt && report && (
        <div className="online-peer-banner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 0 }}>
          <span>✓ 検証結果はブラウザに自動保存されています（画面を閉じて開き直しても維持されます / 最終保存: {savedAt}）</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={running} onClick={clearSavedResults}>
            保存結果をクリア
          </button>
        </div>
      )}

      {limitNotice && <div className="warning-banner">{limitNotice}</div>}

      <section className="lab-config-card">
        <div className="lab-config-grid">
          <div className="lab-field-block">
            <label className="lab-label">① テスト対戦回数（10〜{MAX_SAFE_MATCHES.toLocaleString()}試合）</label>
            <div className="count-input-row">
              <input
                type="number"
                className="lab-num-input"
                min={10}
                max={MAX_SAFE_MATCHES}
                step={50}
                disabled={running}
                value={matchCount}
                onChange={(e) => setMatchCount(Number(e.target.value))}
              />
              <span className="muted-tiny">試合</span>
              <div className="preset-pills">
                {PRESET_COUNTS.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={running}
                    className={`pill-btn ${matchCount === cnt ? 'pill-active' : ''}`}
                    onClick={() => setMatchCount(cnt)}
                  >
                    {cnt.toLocaleString()}回
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lab-field-block">
            <label className="lab-label">② AIの読みの深さ ＆ デッキ進化学習</label>
            <div className="depth-row">
              {(
                [
                  ['FAST', '高速（素早く傾向確認）'],
                  ['STANDARD', '標準（バランス推奨）'],
                  ['DEEP', '徹底探索（精密）'],
                ] as Array<[AiDepth, string]>
              ).map(([d, text]) => (
                <button
                  key={d}
                  type="button"
                  disabled={running}
                  className={`pill-btn ${depth === d ? 'pill-active' : ''}`}
                  onClick={() => setDepth(d)}
                >
                  {text}
                </button>
              ))}
              <label className="evo-checkbox">
                <input
                  type="checkbox"
                  disabled={running}
                  checked={enableEvolution}
                  onChange={(e) => setEnableEvolution(e.target.checked)}
                />
                <span>勝率の高い構文へ15枚デッキを進化させる</span>
              </label>
            </div>
          </div>
        </div>

        <div className="lab-tweak-toggle-row">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={running}
            onClick={() => setShowRuleTweak((v) => !v)}
          >
            {showRuleTweak
              ? '▲ 仮バランス数値の調整パネルを閉じる'
              : '▼ 仮バランス数値を変更してテストする（HP / ATK / HEAL / BLOCK閾値など）'}
          </button>
          {JSON.stringify(rules) !== JSON.stringify(DEFAULT_GAME_RULES) && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={running}
              onClick={() => setRules({ ...DEFAULT_GAME_RULES })}
            >
              標準設定（HP1000基準）に戻す
            </button>
          )}
        </div>

        {showRuleTweak && (
          <div className="tweak-grid">
            {(
              [
                ['initialHp', '初期HP', 100, 5000],
                ['initialAtk', '初期ATK', 10, 1000],
                ['initialBlock', '初期BLOCK基礎値', 0, 1000],
                ['healAmount', 'HEAL回復量', 10, 1000],
                ['blockVitalityThreshold', 'VITALITY発動Block閾値', 50, 2000],
                ['blockVitalityGain', 'VITALITY最大HP増加量', 50, 2000],
                ['blockDamageMaxConsume', 'BLOCK_DAMAGE最大消費', 50, 1000],
                ['baseForIterations', 'FOR基本回数', 1, 10],
                ['buffAttackAmount', 'BUFF(ATTACK)効果', 0, 500],
                ['buffBlockAmount', 'BUFF(BLOCK)効果', 0, 500],
                ['baseDebuffAmount', 'DEBUFF基本低下量', 0, 500],
                ['maxBlocksPerTurn', '1ターン配置上限', 1, 8],
              ] as Array<[keyof GameRulesConfig, string, number, number]>
            ).map(([k, label, min, max]) => (
              <div key={k} className="tweak-item">
                <span>{label}</span>
                <input
                  type="number"
                  className="cond-num-input"
                  min={min}
                  max={max}
                  disabled={running}
                  value={Number(rules[k])}
                  onChange={(e) => updateRuleNum(k, Number(e.target.value), min, max)}
                />
              </div>
            ))}
          </div>
        )}

        <div className="lab-run-bar">
          {!running ? (
            <button type="button" className="btn btn-primary btn-xl" onClick={startSimulation}>
              AI自己対戦テストを開始（{Math.min(MAX_SAFE_MATCHES, Math.max(10, matchCount || 100)).toLocaleString()}試合）
            </button>
          ) : (
            <div className="lab-progress-wrap">
              <div className="lab-progress-info">
                <strong>
                  AI対戦を実行中… {progress?.completedMatches.toLocaleString()} /{' '}
                  {progress?.totalMatches.toLocaleString()} 試合（{progress?.percent}%
                  {progress?.elapsedMs && progress.completedMatches > 0
                    ? ` ・ 経過 ${(progress.elapsedMs / 1000).toFixed(1)}秒 / 残り約 ${Math.max(
                        0,
                        Math.round(
                          ((progress.elapsedMs / progress.completedMatches) *
                            (progress.totalMatches - progress.completedMatches)) /
                            1000
                        )
                      )}秒`
                    : ''}
                  ）
                </strong>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    abortRef.current = true;
                  }}
                >
                  途中結果で集計して停止
                </button>
              </div>
              <div className="hp-bar-track">
                <div
                  className="hp-bar-fill hp-fill-p1"
                  style={{ width: `${progress?.percent ?? 0}%`, transition: 'width 0.1s linear' }}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {report && (
        <div className="lab-results">
          <div className="lab-summary-strip">
            <div className="summary-metric">
              <span>完了試合数 / 処理時間</span>
              <strong>
                {report.totalMatches.toLocaleString()}試合{' '}
                <small>({(report.elapsedMs / 1000).toFixed(2)}秒)</small>
              </strong>
            </div>
            <div className="summary-metric">
              <span>平均ターン / KO率 / 引き直し率</span>
              <strong>
                {report.avgTurns.toFixed(2)}T{' '}
                <small>
                  (KO {report.koRate.toFixed(1)}% / マリガン {report.mulliganRate.toFixed(1)}%)
                </small>
              </strong>
            </div>
            <div className="summary-metric">
              <span>P1勝率 / P2勝率 / 引分</span>
              <strong>
                {report.p1WinRate.toFixed(1)}% / {report.p2WinRate.toFixed(1)}% /{' '}
                {report.drawRate.toFixed(1)}%
              </strong>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copyReport}>
              {copiedMd ? 'コピー完了！' : '結果をMarkdownでコピー'}
            </button>
          </div>

          <section className="lab-report-card">
            <div className="report-card-head">
              <h3>1. 全{SYNTAX_CATALOG.length}構文 枠採用率・手札起用率・勝率ランキング（シナジー構築対応）</h3>
              <span className="muted-tiny">
                ※「枠採用率」＝上限枚数に対して何%積まれたか。「手札起用率」＝手札に来たとき優先して場に出された割合です。
              </span>
            </div>

            <div className="category-tabs" style={{ marginBottom: 14 }}>
              {CATEGORY_FILTER.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`pill-btn ${catFilter === c.key ? 'pill-active' : ''}`}
                  onClick={() => setCatFilter(c.key)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="syntax-table">
              {filteredStats.map((row) => {
                const badge = verdictBadge(row.verdict);
                const prev = prevMap.get(row.key);
                const displayRate = report.enableEvolution
                  ? row.lateSlotFillRate
                  : row.slotFillRate;

                return (
                  <div key={row.key} className="syntax-stat-row">
                    <div className="srow-top">
                      <div className="srow-title">
                        <SyntaxTooltip kind={row.key}>
                          <strong className="ro-hoverable">
                            {row.label} <span className="syntax-help-mark">?</span>
                          </strong>
                        </SyntaxTooltip>
                        <span className={`verdict-pill ${badge.cls}`}>{badge.text}</span>
                      </div>
                      <div className="srow-numbers">
                        <span>
                          枠採用率: <strong>{displayRate.toFixed(1)}%</strong>{' '}
                          {formatDiff(
                            displayRate,
                            prev
                              ? prevReport?.enableEvolution
                                ? prev.lateSlotFillRate
                                : prev.slotFillRate
                              : undefined
                          )}
                        </span>
                        <span className="muted-tiny">
                          ({row.avgCopiesInDeck.toFixed(2)} / {row.maxInDeck}枚 ・ 1枚以上率 {row.lateDeckAdoptionRate.toFixed(0)}%)
                        </span>
                        <span>
                          手札起用率: <strong>{row.handPickRate.toFixed(1)}%</strong>
                        </span>
                        <span>
                          使用時勝率: <strong>{row.winRateWhenPlayed.toFixed(1)}%</strong>
                        </span>
                      </div>
                    </div>

                    <div className="adoption-bar-track">
                      <div
                        className={`adoption-bar-fill fill-${row.verdict.toLowerCase()}`}
                        style={{ width: `${Math.min(100, displayRate)}%` }}
                      />
                    </div>

                    <div className="srow-advice">{row.suggestion}</div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lab-report-card">
            <h3>2. AIが多用した実戦プログラム構成 TOP12</h3>
            <div className="combo-list">
              {report.topCombos.map((c, idx) => (
                <div key={c.signature} className="combo-row">
                  <span className="combo-rank">#{idx + 1}</span>
                  <code className="combo-code">{c.signature}</code>
                  <div className="combo-metrics">
                    <span>
                      使用率 <strong>{c.useShare.toFixed(1)}%</strong> ({c.uses}回)
                    </span>
                    <span>
                      勝率 <strong>{c.winRate.toFixed(1)}%</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
