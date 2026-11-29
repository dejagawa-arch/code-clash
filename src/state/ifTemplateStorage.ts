import {
  ActionSyntaxKind,
  BuffTarget,
  Condition,
  DebuffTarget,
  formatCondition,
  IF_CONDITION_PRESETS,
} from '../engine';

const IF_TEMPLATE_STORAGE_KEY = 'code_clash_if_templates_v1';

export interface IfTemplateItem {
  id: string;
  name: string;
  condition: Condition;
  thenAction: ActionSyntaxKind;
  thenBuffTarget?: BuffTarget;
  thenDebuffTarget?: DebuffTarget;
  elseAction: ActionSyntaxKind | 'NONE';
  elseBuffTarget?: BuffTarget;
  elseDebuffTarget?: DebuffTarget;
  isBuiltin?: boolean;
}

function presetById(id: string): Condition {
  const found = IF_CONDITION_PRESETS.find((p) => p.id === id);
  return found ? found.condition : IF_CONDITION_PRESETS[0].condition;
}

export const BUILTIN_IF_TEMPLATES: readonly IfTemplateItem[] = [
  {
    id: 'tpl_pinch_heal',
    name: 'ピンチ回復型',
    condition: presetById('self_hp_50p'),
    thenAction: 'HEAL',
    elseAction: 'ATTACK',
    isBuiltin: true,
  },
  {
    id: 'tpl_execute_finish',
    name: 'トドメ処刑型',
    condition: presetById('opp_hp_50p'),
    thenAction: 'EXECUTE',
    elseAction: 'ATTACK',
    isBuiltin: true,
  },
  {
    id: 'tpl_shield_pierce',
    name: '対シールド貫通型',
    condition: presetById('opp_has_block'),
    thenAction: 'BLOCK_BREAK',
    elseAction: 'ATTACK',
    isBuiltin: true,
  },
  {
    id: 'tpl_overheal_bomb',
    name: '超過HP起爆型',
    condition: presetById('self_excess_200'),
    thenAction: 'EXCESS_BOMB',
    elseAction: 'HEAL',
    isBuiltin: true,
  },
  {
    id: 'tpl_fortress_bash',
    name: '要塞強打型',
    condition: presetById('self_block_200'),
    thenAction: 'SHIELD_BASH',
    elseAction: 'FORTIFY',
    isBuiltin: true,
  },
  {
    id: 'tpl_sanctuary_cleanse',
    name: '封印浄化聖域型',
    condition: presetById('self_heal_blocked'),
    thenAction: 'SANCTUARY',
    elseAction: 'HEAL',
    isBuiltin: true,
  },
  {
    id: 'tpl_behind_guard',
    name: '劣勢ガード型',
    condition: presetById('self_hp_behind'),
    thenAction: 'BLOCK',
    elseAction: 'BUFF',
    elseBuffTarget: 'ATTACK',
    isBuiltin: true,
  },
];

export function formatTemplateActionLabel(
  action: ActionSyntaxKind | 'NONE',
  buffTarget?: BuffTarget,
  debuffTarget?: DebuffTarget
): string {
  if (action === 'NONE') return 'なし';
  if (action === 'BUFF') return `BUFF(${buffTarget ?? 'ATTACK'})`;
  if (action === 'DEBUFF') return `DEBUFF(${debuffTarget ?? 'ATK'})`;
  return action;
}

export function formatIfTemplateSummary(tpl: IfTemplateItem): string {
  const condStr = formatCondition(tpl.condition);
  const thenStr = formatTemplateActionLabel(
    tpl.thenAction,
    tpl.thenBuffTarget,
    tpl.thenDebuffTarget
  );
  const elseStr = formatTemplateActionLabel(
    tpl.elseAction,
    tpl.elseBuffTarget,
    tpl.elseDebuffTarget
  );
  return tpl.elseAction === 'NONE'
    ? `if (${condStr}) → ${thenStr}`
    : `if (${condStr}) → ${thenStr} / else → ${elseStr}`;
}

export function loadCustomIfTemplates(): IfTemplateItem[] {
  try {
    const raw = window.localStorage.getItem(IF_TEMPLATE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as IfTemplateItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomIfTemplates(customs: IfTemplateItem[]): void {
  try {
    window.localStorage.setItem(IF_TEMPLATE_STORAGE_KEY, JSON.stringify(customs));
  } catch {
    // ignore storage errors
  }
}

export function getAllIfTemplates(customs: IfTemplateItem[]): IfTemplateItem[] {
  return [...BUILTIN_IF_TEMPLATES, ...customs];
}
