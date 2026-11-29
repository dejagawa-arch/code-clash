export const INITIAL_HP = 1000;
export const INITIAL_ATK = 100;
export const INITIAL_BLOCK = 100;
export const INITIAL_SHIELD = 0;

export const MAX_TURNS = 3;
export const BUILD_TIME_SECONDS = 60;

export const DECK_SIZE = 15;
export const HAND_DRAW_COUNT = 5;
export const MAX_BLOCKS_PER_TURN = 4;
export const MAX_FOR_BODY_LENGTH = 1;

export const BASE_FOR_ITERATIONS = 3;

export const BUFF_ATTACK_AMOUNT = 50;
export const BUFF_BLOCK_AMOUNT = 50;
export const BUFF_FOR_AMOUNT = 2;
export const BUFF_DEBUFF_AMOUNT = 50;
export const BUFF_HEAL_PERCENT = 50;
export const BASE_DEBUFF_AMOUNT = 50;

export const HEAL_BOOST_PERCENT = 40;
export const BLOCK_GEN_PER_TURN = 120;
export const WEAKEN_ALL_STAT_DROP = 40;
export const WEAKEN_ALL_MAXHP_DROP = 100;

export const ATTACK_FLAT_BONUS = 100;
export const BLOCK_FLAT_BONUS = 100;
export const BLOCK_BREAK_SHIELD_SHRED = 150;
export const REFLECT_RATIO = 0.5;
export const DISPEL_STAT_RECOVER = 50;

export const HEAL_AMOUNT = 145;
export const REGEN_AMOUNT = 80;
export const CURSE_INITIAL_DAMAGE = 45;
export const CURSE_DAMAGE = 50;
export const OVERLOAD_SELF_DAMAGE = 80;
export const OVERLOAD_MULTIPLIER = 1.8;
export const EXECUTE_MULTIPLIER = 2.0;
export const COMBO_BONUS_PER_HIT = 25;
export const SIPHON_RATIO = 0.5;
export const BLOCK_STEAL_MAX = 100;
export const BLOCK_DAMAGE_MULTIPLIER = 1.4;
export const BLOCK_VITALITY_THRESHOLD = 200;
export const BLOCK_VITALITY_GAIN = 200;
export const BLOCK_VITALITY_MAX_TRIGGERS = 2;
export const EXCESS_BOMB_MULTIPLIER = 1.5;
export const DAMAGE_CAP_VALUE = 120;

// ブロック軸・ヒール軸・対回復妨害 構文の定数（ダメージ上限撤廃済み）
export const SHIELD_BASH_BASE_RATIO = 1.0;
export const SHIELD_BASH_SHIELD_RATIO = 0.6;

export const FORTIFY_FLAT_BLOCK = 80;
export const FORTIFY_MULTIPLIER = 1.4;

export const THORNS_INIT_BLOCK = 100;
export const THORNS_PERCENT_GAIN = 60;
export const THORNS_MAX_PERCENT = 100;

export const AEGIS_CONVERT_HP_RATIO = 0.7;
export const AEGIS_CONVERT_DMG_RATIO = 0.4;

export const HOLY_NOVA_HEAL = 35;
export const HOLY_NOVA_BASE_DMG = 40;
export const HOLY_NOVA_TOTAL_HEAL_RATIO = 0.25;

export const OVERHEAL_WARD_PERCENT = 40;
export const OVERHEAL_WARD_MAX_PERCENT = 80;

export const VITAL_SACRIFICE_MAXHP_DROP = 200;
export const VITAL_SACRIFICE_MIN_MAXHP = 400;
export const VITAL_SACRIFICE_HEAL = 90;
export const VITAL_SACRIFICE_BOOST_PERCENT = 25;

export const SANCTUARY_HEAL = 90;
export const SANCTUARY_CLEANSE_BONUS_HEAL = 50;

export const BLIGHT_BASE_DMG = 60;
export const BLIGHT_HP_RATIO = 0.08;
export const BLIGHT_EXCESS_HP_RATIO = 0.6;
export const BLIGHT_HEAL_BLOCK_ADD_TURNS = 1;

export const MAX_STEPS_PER_TURN = 100;
export const MAX_CONTROL_EVALS_PER_STEP = 100;

export interface GameRulesConfig {
  initialHp: number;
  initialAtk: number;
  initialBlock: number;
  maxTurns: number;
  deckSize: number;
  handDrawCount: number;
  maxBlocksPerTurn: number;
  maxForBodyLength: number;
  baseForIterations: number;
  persistentBlock: boolean;
  buffAttackAmount: number;
  buffBlockAmount: number;
  buffForAmount: number;
  buffDebuffAmount: number;
  baseDebuffAmount: number;
  healAmount: number;
  curseDamage: number;
  blockVitalityThreshold: number;
  blockVitalityGain: number;
}

export const DEFAULT_GAME_RULES: GameRulesConfig = {
  initialHp: INITIAL_HP,
  initialAtk: INITIAL_ATK,
  initialBlock: INITIAL_BLOCK,
  maxTurns: MAX_TURNS,
  deckSize: DECK_SIZE,
  handDrawCount: HAND_DRAW_COUNT,
  maxBlocksPerTurn: MAX_BLOCKS_PER_TURN,
  maxForBodyLength: MAX_FOR_BODY_LENGTH,
  baseForIterations: BASE_FOR_ITERATIONS,
  persistentBlock: true,
  buffAttackAmount: BUFF_ATTACK_AMOUNT,
  buffBlockAmount: BUFF_BLOCK_AMOUNT,
  buffForAmount: BUFF_FOR_AMOUNT,
  buffDebuffAmount: BUFF_DEBUFF_AMOUNT,
  baseDebuffAmount: BASE_DEBUFF_AMOUNT,
  healAmount: HEAL_AMOUNT,
  curseDamage: CURSE_DAMAGE,
  blockVitalityThreshold: BLOCK_VITALITY_THRESHOLD,
  blockVitalityGain: BLOCK_VITALITY_GAIN,
};

export function resolveRules(partial?: Partial<GameRulesConfig>): GameRulesConfig {
  if (!partial) return DEFAULT_GAME_RULES;
  return { ...DEFAULT_GAME_RULES, ...partial };
}
