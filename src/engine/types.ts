export type PlayerId = 'P1' | 'P2';

export type BuffTarget = 'ATTACK' | 'BLOCK' | 'FOR' | 'DEBUFF' | 'HEAL_AMOUNT';
export type DebuffTarget = 'ATK' | 'BLOCK';

export type ActionSyntaxKind =
  | 'ATTACK'
  | 'BLOCK'
  | 'HEAL'
  | 'BUFF'
  | 'DEBUFF'
  | 'SKIP'
  | 'COPY'
  | 'BLOCK_BREAK'
  | 'COMBO'
  | 'EXECUTE'
  | 'SIPHON'
  | 'OVERLOAD'
  | 'DETONATE'
  | 'REFLECT'
  | 'PURGE'
  | 'DISPEL'
  | 'CURSE'
  | 'REGENERATE'
  | 'IMMORTAL'
  | 'EXCESS_BOMB'
  | 'HEAL_BLOCK'
  | 'BLOCK_STEAL'
  | 'BLOCK_DAMAGE'
  | 'BLOCK_VITALITY'
  | 'DAMAGE_CAP'
  | 'HEAL_BOOST'
  | 'BLOCK_GENERATION'
  | 'WEAKEN_ALL'
  | 'SHIELD_BASH'
  | 'FORTIFY'
  | 'THORNS'
  | 'AEGIS_CONVERT'
  | 'HOLY_NOVA'
  | 'OVERHEAL_WARD'
  | 'VITAL_SACRIFICE'
  | 'SANCTUARY'
  | 'BLIGHT';

export type SyntaxKind = ActionSyntaxKind | 'IF' | 'FOR';

export type SyntaxCategory =
  | 'BASIC'
  | 'CONTROL'
  | 'OFFENSE'
  | 'DEFENSE'
  | 'HEAL'
  | 'DISRUPT';

export interface SyntaxMeta {
  kind: SyntaxKind;
  label: string;
  shortLabel: string;
  category: SyntaxCategory;
  maxInDeck: number;
  description: string;
}

export const SYNTAX_CATALOG: readonly SyntaxMeta[] = [
  // 基本構文
  { kind: 'ATTACK', label: 'ATTACK（通常強撃）', shortLabel: 'ATTACK', category: 'BASIC', maxInDeck: 4, description: '相手に「ATK + 100」のダメージを与える（初期200・最低100保証）。' },
  { kind: 'BLOCK', label: 'BLOCK（防御獲得）', shortLabel: 'BLOCK', category: 'BASIC', maxInDeck: 4, description: '「BLOCK基礎値 + 100」のBlockを獲得（初期+200）。次ターン以降も持ち越す。' },
  { kind: 'HEAL', label: 'HEAL（オーバーヒール回復）', shortLabel: 'HEAL', category: 'HEAL', maxInDeck: 3, description: 'HPを145回復する。最大HPを超えて回復でき、超過分も維持される。' },
  { kind: 'BUFF', label: 'BUFF（自己強化＆解除）', shortLabel: 'BUFF', category: 'BASIC', maxInDeck: 3, description: '指定対象（ATK/BLOCK/FOR/DEBUFF/HEAL_AMOUNT）を強化。使用ターン終了まで有効、未使用なら持ち越し。' },
  { kind: 'DEBUFF', label: 'DEBUFF（基礎値＆連撃弱体）', shortLabel: 'DEBUFF', category: 'DISRUPT', maxInDeck: 3, description: '相手のATKまたはBLOCK基礎値を永続で50下げる（ATK指定時は相手の連撃数も2減らす）。' },

  // 制御・プログラム操作系
  { kind: 'IF', label: 'IF（条件分岐）', shortLabel: 'IF', category: 'CONTROL', maxInDeck: 2, description: '最新ステータスを判定して処理を分岐する（ELSE付随・プリセット対応）。' },
  { kind: 'FOR', label: 'FOR（3回ループ ※内部1個制限）', shortLabel: 'FOR', category: 'CONTROL', maxInDeck: 1, description: '内部の構文1個を基本3回繰り返す（デッキ持ち込み最大1枚・内部1ブロックのみ）。' },
  { kind: 'SKIP', label: 'SKIP（相手行動スキップ）', shortLabel: 'SKIP', category: 'DISRUPT', maxInDeck: 2, description: '相手の行動1回分を強制スキップ（無効化）させる。' },
  { kind: 'COPY', label: 'COPY（直前行動の複製）', shortLabel: 'COPY', category: 'CONTROL', maxInDeck: 2, description: '自分が直前に実行した行動構文をもう1度そのまま実行する。' },

  // 攻撃・ダメージ応用系
  { kind: 'BLOCK_BREAK', label: 'BLOCK_BREAK（貫通＆シールド削り）', shortLabel: 'BLOCK_BREAK', category: 'OFFENSE', maxInDeck: 2, description: '相手のBlockを最大150削り、さらにシールド無視でATK分の直接HPダメージを与える。' },
  { kind: 'COMBO', label: 'COMBO（連撃成長攻撃）', shortLabel: 'COMBO', category: 'OFFENSE', maxInDeck: 2, description: '累計連撃数×25をATKに加算して攻撃（Blockで防がれても攻撃ごとに連撃数+1される）。' },
  { kind: 'EXECUTE', label: 'EXECUTE（処刑の一撃）', shortLabel: 'EXECUTE', category: 'OFFENSE', maxInDeck: 2, description: '相手HPが最大HPの50%以下のとき威力が2倍になる攻撃。' },
  { kind: 'SIPHON', label: 'SIPHON（吸血攻撃）', shortLabel: 'SIPHON', category: 'OFFENSE', maxInDeck: 2, description: '攻撃で与えた実HPダメージの50%分、自分のHPを回復（超過維持）する。' },
  { kind: 'OVERLOAD', label: 'OVERLOAD（過負荷強撃）', shortLabel: 'OVERLOAD', category: 'OFFENSE', maxInDeck: 2, description: '自分のHPを80消費する代わりに、ATK×1.8倍の大ダメージを与える。' },
  { kind: 'DETONATE', label: 'DETONATE（バフ起爆攻撃）', shortLabel: 'DETONATE', category: 'OFFENSE', maxInDeck: 2, description: '保持中の全バフを消費し、ATK＋消費バフ総量×2のダメージを与える。' },

  // 妨害・反射・解除系
  { kind: 'REFLECT', label: 'REFLECT（半減カウンター反射）', shortLabel: 'REFLECT', category: 'DEFENSE', maxInDeck: 2, description: '次に受ける攻撃ダメージを50%軽減し、軽減したダメージ分を上限なしでそのまま相手に跳ね返す。' },
  { kind: 'PURGE', label: 'PURGE（相手バフ半減＆連撃阻害）', shortLabel: 'PURGE', category: 'DISRUPT', maxInDeck: 2, description: '相手の保持バフ・回復強化・結晶化を半減し、自動Block-60・棘-25%・反射1回解除・継続回復-40・連撃数-2を与える。' },
  { kind: 'DISPEL', label: 'DISPEL（デバフ段階浄化）', shortLabel: 'DISPEL', category: 'HEAL', maxInDeck: 2, description: '下げられた自身のATK・BLOCK基礎値を50戻し、自身のカースを1スタック解除・回復封印を1ターン短縮する。' },
  { kind: 'CURSE', label: 'CURSE（行動カース）', shortLabel: 'CURSE', category: 'DISRUPT', maxInDeck: 2, description: '即座に45の防御無視HPダメージを与え、以降相手が行動するたびに50の防御無視HPダメージを受けるカースを付与する。' },

  // 回復応用・オーバーヒール・回復対策系
  { kind: 'REGENERATE', label: 'REGENERATE（継続回復）', shortLabel: 'REGENERATE', category: 'HEAL', maxInDeck: 2, description: '毎ターン終了時にHPを80回復する継続効果を自身に付与する。' },
  { kind: 'IMMORTAL', label: 'IMMORTAL（不死身耐え）', shortLabel: 'IMMORTAL', category: 'DEFENSE', maxInDeck: 1, description: 'このターン中、致死ダメージを受けてもHP1で必ず生存する。' },
  { kind: 'EXCESS_BOMB', label: 'EXCESS_BOMB（超過HP起爆）', shortLabel: 'EXCESS_BOMB', category: 'HEAL', maxInDeck: 2, description: '最大HPを超えている超過HPをすべて消費し、消費量×1.5倍の防御無視ダメージ（上限なし）！' },
  { kind: 'HEAL_BLOCK', label: 'HEAL_BLOCK（回復封印）', shortLabel: 'HEAL_BLOCK', category: 'DISRUPT', maxInDeck: 2, description: '2ターンの間、相手のあらゆるHP回復効果を完全に無効化する。' },

  // Block参照・要塞系
  { kind: 'BLOCK_STEAL', label: 'BLOCK_STEAL（防御吸収）', shortLabel: 'BLOCK_STEAL', category: 'DEFENSE', maxInDeck: 2, description: '相手の現在Blockを最大100奪い、自分のBlockに加算する。' },
  { kind: 'BLOCK_DAMAGE', label: 'BLOCK_DAMAGE（防御変換攻撃）', shortLabel: 'BLOCK_DAMAGE', category: 'DEFENSE', maxInDeck: 2, description: '自分の現在Blockをすべて消費し、消費量×1.4倍のダメージを与える（上限なし）。' },
  { kind: 'BLOCK_VITALITY', label: 'BLOCK_VITALITY（要塞生命化）', shortLabel: 'BLOCK_VITALITY', category: 'DEFENSE', maxInDeck: 2, description: '現在Blockが閾値(200)以上のとき発動し、最大HPと現在HPを永続+200増加（最大2回）。' },
  { kind: 'DAMAGE_CAP', label: 'DAMAGE_CAP（被ダメ上限バリア）', shortLabel: 'DAMAGE_CAP', category: 'DEFENSE', maxInDeck: 2, description: 'このターン中、1回の攻撃で受けるHPダメージを最大120までに制限する。' },
  { kind: 'HEAL_BOOST', label: 'HEAL_BOOST（回復量永続強化）', shortLabel: 'HEAL_BOOST', category: 'HEAL', maxInDeck: 2, description: '自身の回復効果（超過回復含む）を試合中永続で +40% 増加させる。' },
  { kind: 'BLOCK_GENERATION', label: 'BLOCK_GENERATION（毎ターンBlock生成）', shortLabel: 'BLOCK_GENERATION', category: 'DEFENSE', maxInDeck: 2, description: '永続効果を獲得し、以降の自分のターン開始時ごとに Block +120 を自動獲得する。' },
  { kind: 'WEAKEN_ALL', label: 'WEAKEN_ALL（全ステータス弱体化）', shortLabel: 'WEAKEN_ALL', category: 'DISRUPT', maxInDeck: 1, description: '敵のATK基礎値-40・BLOCK基礎値-40・最大HP-100・連撃数-2を一括で永続低下させる（上限1枚）。' },

  // ブロック軸強化構文（スケーリング上限撤廃）
  { kind: 'SHIELD_BASH', label: 'SHIELD_BASH（重装強打）', shortLabel: 'SHIELD_BASH', category: 'DEFENSE', maxInDeck: 2, description: 'Blockを消費せず「BLOCK基礎値 ＋ 現在Block×0.6」のダメージを与える（上限なし）。' },
  { kind: 'FORTIFY', label: 'FORTIFY（装甲倍加）', shortLabel: 'FORTIFY', category: 'DEFENSE', maxInDeck: 2, description: 'Block +80 を得たあと、現在Blockを 1.4倍 に増幅する（上限なし）。' },
  { kind: 'THORNS', label: 'THORNS（棘の鎧）', shortLabel: 'THORNS', category: 'DEFENSE', maxInDeck: 2, description: 'Block +100 を得て、以降Blockで軽減した被ダメージの60%（重ねがけ最大100%）を相手に返す。' },
  { kind: 'AEGIS_CONVERT', label: 'AEGIS_CONVERT（終焉変換）', shortLabel: 'AEGIS_CONVERT', category: 'DEFENSE', maxInDeck: 1, description: '現在Blockをすべて消費し、消費量の70%分HPを獲得（超過維持）＆40%のダメージを与える（上限なし）。' },

  // ヒール軸強化構文 ＆ 対回復メタ構文
  { kind: 'HOLY_NOVA', label: 'HOLY_NOVA（聖光脈動）', shortLabel: 'HOLY_NOVA', category: 'HEAL', maxInDeck: 2, description: 'HPを35回復し、「40 ＋ 試合中の累計HP回復総量×0.25」のダメージを与える（上限なし）。' },
  { kind: 'OVERHEAL_WARD', label: 'OVERHEAL_WARD（生命結晶化）', shortLabel: 'OVERHEAL_WARD', category: 'HEAL', maxInDeck: 2, description: '永続でHPを回復するたび、実回復量の40%（重ねがけ最大80%）のBlockも同時に獲得する。' },
  { kind: 'VITAL_SACRIFICE', label: 'VITAL_SACRIFICE（最大HP圧縮）', shortLabel: 'VITAL_SACRIFICE', category: 'HEAL', maxInDeck: 2, description: '最大HPを永続-200（下限400）する代わりに、HP+90回復 ＆ 永続回復強化+25%を得る。' },
  { kind: 'SANCTUARY', label: 'SANCTUARY（聖域展開）', shortLabel: 'SANCTUARY', category: 'HEAL', maxInDeck: 2, description: '自身のカースを1スタック解除・回復封印を1ターン短縮してHPを90回復（軽減成功時はさらに+50回復）。' },
  { kind: 'BLIGHT', label: 'BLIGHT（生命腐食）', shortLabel: 'BLIGHT', category: 'DISRUPT', maxInDeck: 2, description: '相手に回復封印1ターン付与＆継続回復を半減し、「60＋敵HP(最大HPまで)×8%＋敵超過HP×60%」の防御無視ダメージ！' },
];

export const SYNTAX_META_MAP: Record<SyntaxKind, SyntaxMeta> = Object.fromEntries(
  SYNTAX_CATALOG.map((m) => [m.kind, m])
) as Record<SyntaxKind, SyntaxMeta>;

export type StatTargetOwner = 'SELF' | 'OPPONENT';
export type StatType =
  | 'HP'
  | 'MAX_HP'
  | 'HP_PERCENT'
  | 'EXCESS_HP'
  | 'ATK'
  | 'BLOCK_SHIELD'
  | 'BLOCK_BASE'
  | 'HEAL_BLOCK_TURNS';
export type CompareOp = 'EQ' | 'GT' | 'LT' | 'GTE' | 'LTE';
export type ArithOp = 'ADD' | 'SUB';

export type ValueOperand =
  | { kind: 'CONSTANT'; value: number }
  | { kind: 'STAT'; owner: StatTargetOwner; stat: StatType };

export interface Expression {
  left: ValueOperand;
  arithOp?: ArithOp;
  rightOperand?: ValueOperand;
}

export interface Condition {
  left: Expression;
  op: CompareOp;
  right: Expression;
}

export type ActionNode =
  | { id: string; cardId?: string; kind: 'BUFF'; target: BuffTarget }
  | { id: string; cardId?: string; kind: 'DEBUFF'; target: DebuffTarget }
  | {
      id: string;
      cardId?: string;
      kind: Exclude<ActionSyntaxKind, 'BUFF' | 'DEBUFF'>;
    };

export interface IfNode {
  id: string;
  cardId?: string;
  kind: 'IF';
  condition: Condition | null;
  thenBranch: ProgramNode[];
  hasElse: boolean;
  elseBranch: ProgramNode[];
}

export interface ForNode {
  id: string;
  cardId?: string;
  kind: 'FOR';
  body: ProgramNode[]; // ルールにより最大1個
}

export type ProgramNode = ActionNode | IfNode | ForNode;
export type Program = ProgramNode[];

/**
 * 15枚デッキの構成（各SyntaxKindの枚数マップ）
 */
export type DeckConfig = Partial<Record<SyntaxKind, number>>;

export interface CardInstance {
  cardId: string;
  kind: SyntaxKind;
}

export interface PlayerCardZones {
  drawPile: CardInstance[];
  hand: CardInstance[];
  discardPile: CardInstance[];
  mulliganUsed: boolean;
}

export interface BuffStacks {
  attack: number;
  block: number;
  forLoop: number;
  debuff: number;
  healAmount: number; // +50 (%) 単位
}

export interface BuffUsedFlags {
  attack: boolean;
  block: boolean;
  forLoop: boolean;
  debuff: boolean;
  healAmount: boolean;
}

export interface PlayerBattleState {
  playerId: PlayerId;
  hp: number;
  maxHp: number;
  baseAtk: number;
  baseBlock: number;
  shield: number; // ターン持ち越しBlock
  buffs: BuffStacks;
  usedBuffsThisTurn: BuffUsedFlags;
  // 拡張状態
  healBoostPercent: number;
  healWardPercent: number;
  totalHealed: number;
  blockGenPerTurn: number;
  thornsPercent: number;
  skipCharges: number;
  reflectCharges: number;
  curseStacks: number;
  regenPerTurn: number;
  healBlockTurns: number;
  immortalThisTurn: boolean;
  damageCapThisTurn: number | null;
  attackCount: number;
  vitalityTriggers: number;
  lastAction: ActionNode | null;
}

export type MatchResult =
  | { status: 'ONGOING' }
  | { status: 'FINISHED'; winner: PlayerId | 'DRAW'; reason: 'KO' | 'TURN_LIMIT' };

export interface MatchState {
  turn: number;
  players: Record<PlayerId, PlayerBattleState>;
  decks: Record<PlayerId, DeckConfig>;
  zones: Record<PlayerId, PlayerCardZones>;
  result: MatchResult;
}

export interface ControlTrace {
  nodeId: string;
  kind: 'IF_EVAL' | 'FOR_ENTER' | 'FOR_ITERATE';
  resultBool?: boolean;
  currentIter?: number;
  totalIter?: number;
  consumedForBuff?: number;
  message: string;
}

export interface BattleEvent {
  playerId?: PlayerId;
  kind:
    | 'INFO'
    | 'SKIP'
    | 'BUFF'
    | 'DEBUFF'
    | 'BLOCK'
    | 'HEAL'
    | 'VITALITY'
    | 'ATTACK'
    | 'REFLECT'
    | 'CURSE'
    | 'MATCH_ENDED';
  message: string;
}

export interface StepLog {
  stepNumber: number;
  traces: Record<PlayerId, ControlTrace[]>;
  actions: Record<PlayerId, ActionNode | null>;
  events: BattleEvent[];
  stateBefore: Record<PlayerId, PlayerBattleState>;
  stateAfter: Record<PlayerId, PlayerBattleState>;
}

export interface TurnSimulationResult {
  turn: number;
  sanitizedPrograms: Record<PlayerId, Program>;
  steps: StepLog[];
  turnEndEvents: BattleEvent[];
  stateAfterTurn: MatchState;
}
