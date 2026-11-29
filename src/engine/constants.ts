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

export const HEAL_BOOST_PERCENT = 50;
export const BLOCK_GEN_PER_TURN = 120;
export const WEAKEN_ALL_STAT_DROP = 40;
export const WEAKEN_ALL_MAXHP_DROP = 100;

export const ATTACK_FLAT_BONUS = 100;
export const BLOCK_FLAT_BONUS = 100;
export const BLOCK_BREAK_SHIELD_SHRED = 150;
export const REFLECT_RATIO = 0.5;
export const REFLECT_MAX_DAMAGE = 200;
export const DISPEL_STAT_RECOVER = 50;

export const HEAL_AMOUNT = 160;
export const REGEN_AMOUNT = 90;
export const CURSE_DAMAGE = 30;
export const OVERLOAD_SELF_DAMAGE = 80;
export const OVERLOAD_MULTIPLIER = 1.8;
export const EXECUTE_MULTIPLIER = 2.0;
export const COMBO_BONUS_PER_HIT = 25;
export const SIPHON_RATIO = 0.5;
export const BLOCK_STEAL_MAX = 100;
export const BLOCK_DAMAGE_MAX_CONSUME = 200;
export const BLOCK_DAMAGE_MULTIPLIER = 1.5;
export const BLOCK_VITALITY_THRESHOLD = 200;
export const BLOCK_VITALITY_GAIN = 200;
export const BLOCK_VITALITY_MAX_TRIGGERS = 2;
export const EXCESS_BOMB_MULTIPLIER = 1.5;
export const DAMAGE_CAP_VALUE = 120;

// ブロック軸・ヒール軸 強化追加構文の定数
export const SHIELD_BASH_BASE_RATIO = 1.0;
export const SHIELD_BASH_SHIELD_RATIO = 0.7;
export const SHIELD_BASH_MAX_SHIELD_BONUS = 300;

export const FORTIFY_FLAT_BLOCK = 100;
export const FORTIFY_MULTIPLIER = 1.5;
export const FORTIFY_MAX_MULT_BONUS = 280;

export const THORNS_INIT_BLOCK = 100;
export const THORNS_PERCENT_GAIN = 60;
export const THORNS_MAX_PERCENT = 100;

export const AEGIS_CONVERT_PRE_BLOCK = 60;
export const AEGIS_CONVERT_MAX_SHIELD = 500;
export const AEGIS_CONVERT_HP_RATIO = 1.0;
export const AEGIS_CONVERT_DMG_RATIO = 0.5;

export const HOLY_NOVA_HEAL = 40;
export const HOLY_NOVA_BASE_DMG = 40;
export const HOLY_NOVA_TOTAL_HEAL_RATIO = 0.32;
export const HOLY_NOVA_MAX_SCALING = 200;

export const OVERHEAL_WARD_PERCENT = 50;
export const OVERHEAL_WARD_MAX_PERCENT = 100;

export const VITAL_SACRIFICE_MAXHP_DROP = 200;
export const VITAL_SACRIFICE_MIN_MAXHP = 400;
export const VITAL_SACRIFICE_HEAL = 90;
export const VITAL_SACRIFICE_BOOST_PERCENT = 25;

export const SANCTUARY_HEAL = 80;
export const SANCTUARY_REGEN = 40;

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
  blockDamageMaxConsume: number;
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
  blockDamageMaxConsume: BLOCK_DAMAGE_MAX_CONSUME,
  blockVitalityThreshold: BLOCK_VITALITY_THRESHOLD,
  blockVitalityGain: BLOCK_VITALITY_GAIN,
};

export function resolveRules(partial?: Partial<GameRulesConfig>): GameRulesConfig {
  if (!partial) return DEFAULT_GAME_RULES;
  return { ...DEFAULT_GAME_RULES, ...partial };
}
