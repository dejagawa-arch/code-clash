# CODE CLASH 基本・詳細設計書
**Version 1.0（要件定義書 v1.0 準拠）**

---

## 1. 技術スタック・システム全体構成

### 1.1 技術スタック選定
ビジュアルプログラミングのネスト表現（可変高さのコンテナブロック・条件式ドロップダウン）の操作性と、将来のオンライン対戦拡張を見据えたロジック分離を両立するため、以下のWeb標準スタックを採用する。

| レイヤー | 採用技術 | 選定理由 |
|---|---|---|
| 言語 | **TypeScript (Strict mode)** | AST（抽象構文木）やステータス遷移の型安全性を保証し、仕様バグをコンパイル時に防止するため |
| ビルド / 開発環境 | **Vite** | 高速なローカル起動とシンプルなバンドル構成 |
| UIフレームワーク | **React 18+ / CSS Modules (または Tailwind CSS)** | ネストされたブロック構造の再帰的レンダリングと、ステップ再生時のハイライト状態管理に最適 |
| 実行エンジン層 | **Pure TypeScript（UI非依存）** | React等のUIライブラリを一切インポートしない純粋関数群として実装し、将来のWebSocketサーバー権威実行にそのまま流用可能にする |
| テスト | **Vitest** | 同時実行・バフ／デバフ・相打ち・ネスト評価などの全境界ケースをミリ秒単位で自動検証するため |

### 1.2 アーキテクチャ概要

```text
+-------------------------------------------------------------------+
|                        Presentation Layer (UI)                    |
|  TitleScreen -> DeckSelect -> HotseatGate -> Builder -> BattleUI  |
+---------------------------------+---------------------------------+
                                  | AST構築 / StepLog再生
                                  v
+-------------------------------------------------------------------+
|                      Application State Layer                      |
|         MatchController (フェーズ遷移・60秒タイマー・再生制御)       |
+---------------------------------+---------------------------------+
                                  | 純粋データ入出力 (JSON Serializable)
                                  v
+-------------------------------------------------------------------+
|                   Core Domain / Engine Layer (独立)                |
|  - Validator   : 配置上限(4個)・各構文上限・不完全ノード検証/無害化   |
|  - Interpreter : コールスタック方式の1ステップ命令抽出器             |
|  - CombatEngine: 4サブフェーズ同時解決・ダメージ/バフ/勝敗判定       |
+-------------------------------------------------------------------+
```

### 1.3 ディレクトリ構成案

```text
src/
├── engine/                  # 【UI完全非依存】コア実行エンジン
│   ├── types.ts             # AST・ステータス・StepLog・イベント型定義
│   ├── constants.ts         # 初期値定数 (HP=200, ATK=20, BLOCK=20, MAX_BLOCKS=4 等)
│   ├── validator.ts         # デッキ検証・プログラム配置制限検証・時間切れサニタイズ
│   ├── interpreter.ts       # ASTステップ実行イテレータ (IF/FOR 0ステップ評価)
│   ├── evaluator.ts         # IF条件式・算術式の評価器
│   ├── combat.ts            # 1ターン同時実行シミュレーション (4サブフェーズ解決)
│   └── __tests__/           # 仕様網羅ユニットテスト群
├── state/
│   └── useMatchStore.ts     # 試合進行ステート管理 (フェーズ遷移・プレイヤー交代)
├── components/
│   ├── deck/                # デッキ構築UI
│   ├── builder/             # ビジュアルプログラミングUI (パレット・ASTキャンバス・60秒タイマー)
│   ├── battle/              # 戦闘再生UI (HP/シールドバー・ASTハイライト・再生速度制御・ログ)
│   └── common/              # ホットシート交代マスク画面・モーダル等
└── App.tsx
```

---

## 2. データ構造設計

すべてのコアデータはシリアライズ可能なプレーンオブジェクト（JSON互換）として定義する。

### 2.1 構文・AST（抽象構文木）データ構造

```typescript
export type PlayerId = 'P1' | 'P2';

// 基本構文パラメータ
export type BuffTarget = 'ATTACK' | 'BLOCK' | 'FOR' | 'DEBUFF';
export type DebuffTarget = 'ATK' | 'BLOCK';

// 条件式用オペランド・演算子
export type StatTargetOwner = 'SELF' | 'OPPONENT';
export type StatType = 'HP' | 'ATK' | 'BLOCK_SHIELD' | 'BLOCK_BASE';
export type CompareOp = 'EQ' | 'GT' | 'LT' | 'GTE' | 'LTE';
export type ArithOp = 'ADD' | 'SUB';

export type ValueOperand =
  | { kind: 'CONSTANT'; value: number }
  | { kind: 'STAT'; owner: StatTargetOwner; stat: StatType };

export interface Expression {
  left: ValueOperand;
  arithOp?: ArithOp;       // 任意の1段階加減算（例: 自分HP + 20）
  rightOperand?: ValueOperand;
}

export interface Condition {
  left: Expression;
  op: CompareOp;
  right: Expression;
}

// ASTノード定義（すべてのブロックはUIハイライト用の一意な id を持つ）
export type ActionNode =
  | { id: string; kind: 'ATTACK' }
  | { id: string; kind: 'BLOCK' }
  | { id: string; kind: 'BUFF'; target: BuffTarget }
  | { id: string; kind: 'DEBUFF'; target: DebuffTarget };

export interface IfNode {
  id: string;
  kind: 'IF';
  condition: Condition | null; // null の場合は未入力（時間切れ時はスキップ扱い）
  thenBranch: ProgramNode[];
  hasElse: boolean;            // ELSE枠を展開しているか（配置数には含めない）
  elseBranch: ProgramNode[];
}

export interface ForNode {
  id: string;
  kind: 'FOR';
  body: ProgramNode[];
}

export type ProgramNode = ActionNode | IfNode | ForNode;
export type Program = ProgramNode[];
```

### 2.2 デッキおよび戦闘ステータス構造

```typescript
export interface DeckConfig {
  ifCount: number;   // 0..2
  forCount: number;  // 0..1
  // 将来拡張用: total <= 5
}

export interface BuffStacks {
  attack: number;    // +10 単位で加算保持（例: 2回なら 20）
  block: number;     // +10 単位で加算保持
  forLoop: number;   // +2 単位で加算保持（例: 1回なら 2）
  debuff: number;    // +10 単位で加算保持
}

export interface PlayerBattleState {
  playerId: PlayerId;
  hp: number;          // 初期値 200, 最小 0 (ターン間引継ぎ)
  baseAtk: number;     // 初期値 20,  最小 0 (ターン間引継ぎ・BUFF(ATTACK)で20に回復)
  baseBlock: number;   // 初期値 20,  最小 0 (ターン間引継ぎ・BUFF(BLOCK)で20に回復)
  shield: number;      // BLOCK残量: 毎ターン開始時 0, 終了時 0 にリセット
  buffs: BuffStacks;   // ターン間引継ぎ, 対象構文使用時に消費
}

export type MatchResult =
  | { status: 'ONGOING' }
  | { status: 'FINISHED'; winner: PlayerId | 'DRAW'; reason: 'KO' | 'TURN_LIMIT' };

export interface MatchState {
  turn: number; // 1..3
  players: Record<PlayerId, PlayerBattleState>;
  decks: Record<PlayerId, DeckConfig>;
  result: MatchResult;
}
```

### 2.3 ステップ実行ログ構造（UI再生用）

戦闘エンジンはターン開始時の `MatchState` と両者の `Program` を受け取り、ステップごとの全経過を記録した `TurnSimulationResult` を一括生成する。

```typescript
export interface ControlTrace {
  nodeId: string;
  kind: 'IF_EVAL' | 'FOR_ENTER' | 'FOR_ITERATE';
  detail: string; // 例: "自分HP(160) < 180 → TRUE", "FOR 開始 (全5回: 1回目)"
}

export interface StepLog {
  stepNumber: number; // 1..100
  traces: Record<PlayerId, ControlTrace[]>;      // この行動に至るまでに通過したIF/FOR評価履歴
  actions: Record<PlayerId, ActionNode | null>;  // このステップで実行した行動命令（終了済みならnull）
  events: BattleEvent[];                         // UI演出用の順序付きイベント列
  stateAfter: Record<PlayerId, PlayerBattleState>;
}

export interface TurnSimulationResult {
  steps: StepLog[];
  finalState: MatchState;
}
```

---

## 3. 実行エンジン設計

### 3.1 バリデータ＆時間切れサニタイズ仕様（`validator.ts`）

1. **配置制限チェック（リアルタイム＆提出時）**：
   - AST全体を再帰走査し、以下を検証する。
     - 総ノード数（`ActionNode` + `IfNode` + `ForNode`） $\le 4$（`elseBranch` 自体はノード数に含めず、内部の子ノードのみ数える）。
     - `ATTACK`, `BLOCK`, `BUFF`, `DEBUFF` の各出現数 $\le 1$。
     - `IF` の出現数 $\le \text{deck.ifCount}$（最大2）、`FOR` の出現数 $\le \text{deck.forCount}$（最大1）。
   - ※UIパレット側で上限に達したブロックはドラッグ無効化するため、通常操作で配置上限違反は発生しない。
2. **未完成チェック＆時間切れサニタイズ**：
   - 「手動確定」時は、`IfNode.condition === null` または `ForNode.body.length === 0`、あるいは `IfNode` の両分岐が空の場合に警告を出して修正を促す。
   - 「60秒タイムアウト自動提出」時は、`sanitizeProgram(program)` を通して不完全な `IfNode` / 空の `ForNode` を安全な空リストに除去し、有効なブロックのみを実行エンジンへ渡す。

### 3.2 コールスタック方式の命令抽出器（`interpreter.ts`）

`IF` と `FOR` がステップを消費せず、かつ実行時点の最新 `MatchState` を参照できるよう、各プレイヤーの実行カーソルをコールスタックで管理する。

```text
StackFrame =
  | { type: 'SEQ'; nodes: ProgramNode[]; index: number }
  | { type: 'FOR'; body: ProgramNode[]; currentIter: number; totalIter: number; bodyIndex: number }
```

**`fetchNextAction(cursor, currentMatchState)` のアルゴリズム：**
1. `evalGuardCounter = 0`（安全上限 `100`）を初期化する。
2. スタックが空になるまでループ：
   - `evalGuardCounter++ > 100` なら強制終了し `null` を返す。
   - スタック先頭フレームの次ノード `node` を取得（末尾に達していればフレームをpop、または `FOR` フレームなら `currentIter` を進めて次の反復へ）。
   - **`node.kind === 'IF'` の場合**：
     - 現在の最新 `currentMatchState` を用いて `node.condition` を評価し、`ControlTrace` に記録。
     - `true` なら `thenBranch`、`false` なら `elseBranch` を新しい `SEQ` フレームとしてスタックにpushし、**ステップを消費せずそのままループ継続**。
   - **`node.kind === 'FOR'` の場合**：
     - プレイヤーの `buffs.forLoop` を参照し、`totalIter = 3 + buffs.forLoop` を算出。
     - **この時点で `buffs.forLoop = 0` に消費**し、`ControlTrace` に記録。
     - `FOR` フレーム（`1 / totalIter` 回目）と初回の `SEQ(node.body)` フレームをpushし、**ステップを消費せずループ継続**。
   - **`node` が `ActionNode` の場合**：
     - この `node` と蓄積した `ControlTrace[]` を返却して一時停止（これで1ステップ分の命令確定）。
3. スタックが空になれば `null`（プログラム終了）を返す。

### 3.3 1ステップ同時解決フロー（`combat.ts`）

各ステップ `step = 1 .. 100` において以下を実行する：

```mermaid
flowchart TD
    S["ステップ開始 (最新ステータス確定)"] --> F["P1 / P2 それぞれ fetchNextAction() 実行<br/>※IF判定・FOR開始(BUFF(FOR)消費)はここで最新値を参照"]
    F --> C{"両者とも Action === null ?"}
    C -- Yes --> E["ターン実行終了 (残存shieldを0にリセット)"]
    C -- No --> P1["サブフェーズ1: BUFF<br/>・BUFF(ATTACK/BLOCK): 自身の対応デバフ解除(基礎値→20) + スタック加算(+10)<br/>・BUFF(FOR/DEBUFF): スタック加算(+2 / +10)"]
    P1 --> P2["サブフェーズ2: DEBUFF<br/>・DEBUFF(ATK/BLOCK): BUFF(DEBUFF)を消費し、<br/>相手のbaseAtk / baseBlockを -(10 + bonus) 低下 (下限0)"]
    P2 --> P3["サブフェーズ3: BLOCK<br/>・BLOCK: BUFF(BLOCK)を消費し、<br/>自身のshieldに +(baseBlock + bonus) を加算"]
    P3 --> P4["サブフェーズ4: ATTACK (同時ダメージ計算)<br/>・ATTACK: BUFF(ATTACK)を消費し finalAtk = baseAtk + bonus 算出<br/>・P1→P2, P2→P1 のダメージとshield消費を独立計算し同時反映"]
    P4 --> K{"いずれかの HP == 0 ?"}
    K -- Yes --> KO["即座に試合終了<br/>・両方0: DRAW<br/>・片方0: 生存側の勝利"]
    K -- No --> NEXT["次のステップへ (step + 1)"]
```

**この4サブフェーズ順序の設計意図（対称性の証明）：**
- **同ステップの `BLOCK` vs `ATTACK`**：サブフェーズ3でシールドが貼られてからサブフェーズ4で攻撃が当たるため、相手の攻撃ステップに合わせた防御が直感通り機能する。
- **同ステップの `DEBUFF(ATK)` vs `ATTACK` / `DEBUFF(BLOCK)` vs `BLOCK`**：いずれもサブフェーズ2で基礎値低下が入ってからサブフェーズ3（防御）・4（攻撃）が計算されるため、`ATK` と `BLOCK` のデバフ挙動が完全に対称となる。
- **同ステップの `BUFF(ATTACK)` vs `DEBUFF(ATK)`**：サブフェーズ1で「過去のデバフ解除＋次回バフ獲得」が行われ、サブフェーズ2で「今回の新規デバフ（-10）」が入るため、どちらの命令も無駄にならず順序依存の不公平が発生しない。

---

## 4. UI / UX・画面遷移設計

### 4.1 画面状態遷移（State Machine）

```mermaid
stateDiagram-v2
    [*] --> TITLE
    TITLE --> DECK_P1 : 対戦開始
    DECK_P1 --> DECK_P2 : P1デッキ確定
    DECK_P2 --> GATE_P1 : P2デッキ確定 (Turn 1開始)
    GATE_P1 --> BUILD_P1 : P1 準備OK (画面表示)
    BUILD_P1 --> GATE_P2 : 確定 または 60秒経過 (プログラム秘匿保存)
    GATE_P2 --> BUILD_P2 : P2 準備OK (画面表示)
    BUILD_P2 --> BATTLE_PLAYBACK : 確定 または 60秒経過 (同時実行開始)
    BATTLE_PLAYBACK --> GATE_P1 : ターン終了 (Turn < 3 かつ 未決着)
    BATTLE_PLAYBACK --> RESULT : HP 0 決着 または Turn 3 終了
    RESULT --> GATE_P1 : 同じデッキで再戦
    RESULT --> DECK_P1 : デッキ変更して再戦
    RESULT --> TITLE : タイトルへ
```

### 4.2 プログラム構築画面（`Builder`）のUX工夫
- **ブロック色分け**：
  - `ATTACK`：レッド系 / `BLOCK`：ブルー系 / `BUFF`：グリーン系 / `DEBUFF`：パープル系 / `IF`・`FOR`：アンバー（制御構造枠）
- **クリック＆ドラッグ両対応**：
  - 60秒制限の中で素早く組めるよう、ドラッグ＆ドロップだけでなく「挿入先スロットを選択してパレットのブロックをクリックで追加」できる操作も併用サポートする。
- **リアルタイムカウンタ**：
  - 画面上部に大きく `BLOCKS: 3 / 4` と残り時間バー（残り10秒で警告色＋パルス演出）を表示。
- **`IF` ブロックの `ELSE` 切替**：
  - `IF` ブロック右上の `[+ ELSEを追加]` トグルで `ELSE` 分岐を開閉可能（`ELSE` 枠自体はブロック数を消費しないことをUI上にも明記）。

### 4.3 戦闘実行画面（`BattleUI`）のUX工夫
- 左右にP1・P2のステータスパネルと構築されたプログラムツリーを並べて同時公開する。
- 各ステップ（約1.0秒間隔、速度切替で `0.5x` / `1x` / `2x` および一時停止・1ステップ送り対応）ごとに、両者の現在実行中ブロックを光らせ、中央のバトルログと頭上ポップアップ（`ATK +10!`, `SHIELD +20`, `-20 DMG!`）で何が起きたかを明快に表示する。

---

## 5. 実装計画・テスト計画

### 5.1 フェーズ別実装計画

| フェーズ | 作業内容 | 完了条件（マイルストーン） |
|---|---|---|
| **Phase 1: コアエンジン実装＆単体テスト** | `src/engine/` 配下の型定義、ASTバリデータ、インタプリタ、4サブフェーズ戦闘エンジン、Vitestテスト作成 | UIなしで全仕様（バフ重複、デバフ解除、相打ち、IF最新値参照、FOR反復、100ステップ上限）の自動テストが100%パスすること |
| **Phase 2: プロジェクト基盤＆進行ステート** | Vite + React + TypeScript 構築、`useMatchStore` による画面遷移（タイトル〜デッキ選択〜ホットシートゲート〜結果画面）実装 | ダミープログラムを用いて3ターン進行〜勝敗結果〜再戦までの全画面ループが動作すること |
| **Phase 3: ビジュアルプログラミングUI** | ブロックパレット、ネスト対応ASTエディタ、条件式ビルダー、4個制限＆各構文制限、60秒タイマー＆自動サニタイズ提出 | マウス操作のみで `IF/ELSE`・`FOR` を含む全パターンの構築・編集・削除・制限チェックが快適に動作すること |
| **Phase 4: 戦闘再生UI＆演出ブラッシュアップ** | ステップ再生プレイヤー、実行中ブロックのハイライト、HP/シールドアニメーション、バフ／デバフバッジ、実行ログ | 両者のプログラムが1ステップずつ視覚的に分かりやすく同時再生され、ゲームとして楽しく遊べる状態になること |

### 5.2 主要ユニットテスト項目（`src/engine/__tests__/`）
1. **ダメージ＆アクティブBLOCK検証**：シールド消費・貫通・同ターン内持続・ターン終了時 `0` リセット。
2. **配置制限検証**：総数4個超過エラー、同一基本構文2個配置エラー（`IF` と `ELSE` に `ATTACK` 等）、`ELSE` 非カウント確認。
3. **同時実行の対称性検証**：P1とP2のプログラムを入れ替えても結果が完全に鏡像一致すること、同ステップ相打ちで `DRAW` になること。
4. **サブフェーズ順序検証**：同ステップの `ATTACK` vs `BLOCK`、同ステップの `ATTACK` vs `DEBUFF(ATK)`、同ステップの `BUFF(ATTACK)` vs `DEBUFF(ATK)`。
5. **制御構文＆バフ連携検証**：`BUFF(FOR)` + `FOR`（5回実行＆バフ消費）、`FOR` 内の `IF` が各反復で最新HPを参照して分岐変化すること。
6. **時間切れサニタイズ＆安全装置検証**：空の `IF`/`FOR` スキップ動作、100ステップ強制終了動作。
