import { describe, expect, it } from 'vitest';
import {
  createInitialMatchState,
  decodeDeckCode,
  encodeDeckCode,
  performMulligan,
  PRESET_DECKS,
  Program,
  simulateTurn,
  validateDeck,
  validateProgram,
} from '../index';

function clearZonesForDirectTest(state: ReturnType<typeof createInitialMatchState>) {
  state.zones.P1 = { hand: [], drawPile: [], discardPile: [], mulliganUsed: false };
  state.zones.P2 = { hand: [], drawPile: [], discardPile: [], mulliganUsed: false };
  return state;
}

describe('CODE CLASH Engine v2.0 Specifications', () => {
  it('初期HPが1000であり、15枚デッキから初期手札5枚・山札10枚が配布されること', () => {
    const state = createInitialMatchState();
    expect(state.players.P1.hp).toBe(1000);
    expect(state.players.P1.maxHp).toBe(1000);
    expect(state.zones.P1.hand).toHaveLength(5);
    expect(state.zones.P1.drawPile).toHaveLength(10);
    expect(state.zones.P1.discardPile).toHaveLength(0);

    for (const preset of PRESET_DECKS) {
      expect(validateDeck(preset.deck).valid).toBe(true);
    }
  });

  it('1ターン目のみ手札の引き直し（マリガン）が可能で、2回目は無効になること', () => {
    let state = createInitialMatchState();
    expect(state.zones.P1.mulliganUsed).toBe(false);
    state = performMulligan(state, 'P1');
    expect(state.zones.P1.mulliganUsed).toBe(true);
    expect(state.zones.P1.hand).toHaveLength(5);
    expect(state.zones.P1.drawPile).toHaveLength(10);

    const handSnapshot = state.zones.P1.hand.map((c) => c.cardId);
    const secondTry = performMulligan(state, 'P1');
    expect(secondTry.zones.P1.hand.map((c) => c.cardId)).toEqual(handSnapshot);
  });

  it('使用した手札は捨て札（再利用不可）になり、残した手札＋次ターン5枚ドローが機能すること', () => {
    const state = createInitialMatchState();
    const firstCard = state.zones.P1.hand[0];
    // 制御構文以外を1枚だけ使うケースを作成
    const usable = state.zones.P1.hand.find((c) => c.kind !== 'IF' && c.kind !== 'FOR') ?? firstCard;
    const p1Prog: Program =
      usable.kind === 'BUFF'
        ? [{ id: '1', cardId: usable.cardId, kind: 'BUFF', target: 'ATTACK' }]
        : usable.kind === 'DEBUFF'
          ? [{ id: '1', cardId: usable.cardId, kind: 'DEBUFF', target: 'ATK' }]
          : usable.kind === 'IF' || usable.kind === 'FOR'
            ? []
            : [{ id: '1', cardId: usable.cardId, kind: usable.kind }];

    const usedCount = p1Prog.length;
    const res = simulateTurn(state, { P1: p1Prog, P2: [] });

    expect(res.stateAfterTurn.zones.P1.discardPile).toHaveLength(usedCount);
    // 残り(5 - usedCount)枚 + 新規ドロー5枚
    expect(res.stateAfterTurn.zones.P1.hand).toHaveLength(5 - usedCount + 5);
    expect(res.stateAfterTurn.zones.P1.drawPile).toHaveLength(5);
  });

  it('FORの持ち込み上限1枚、およびFOR内部には構文を1つしか入れられない制限が機能すること', () => {
    const twoItemsInFor: Program = [
      {
        id: 'f1',
        kind: 'FOR',
        body: [
          { id: 'a1', kind: 'ATTACK' },
          { id: 'b1', kind: 'BLOCK' },
        ],
      },
    ];
    const v = validateProgram(twoItemsInFor);
    expect(v.valid).toBe(false);
    expect(v.limitErrors.some((e) => e.includes('FOR の内部には構文を 1個'))).toBe(true);
  });

  it('Blockがターン終了後も消滅せず持ち越され、BLOCK_BREAKで最大150削り＆貫通ダメージが入ること', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    const t1 = simulateTurn(state, {
      P1: [{ id: 'f1', kind: 'FOR', body: [{ id: 'b1', kind: 'BLOCK' }] }], // Block (100+100)*3 = +600
      P2: [],
    });
    state = clearZonesForDirectTest(t1.stateAfterTurn);
    expect(state.players.P1.shield).toBe(600); // 消滅せず持ち越し！

    // Turn 2: P2が BLOCK_BREAK を実行 → P1のBlockが150削られて450残り、貫通100ダメでHPが1000 -> 900に減る
    const t2 = simulateTurn(state, {
      P1: [],
      P2: [{ id: 'bb', kind: 'BLOCK_BREAK' }],
    });
    expect(t2.stateAfterTurn.players.P1.shield).toBe(450);
    expect(t2.stateAfterTurn.players.P1.hp).toBe(900);
  });

  it('HEALのオーバーヒール維持と、EXCESS_BOMBによる超過HP起爆が機能すること', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    const t1 = simulateTurn(state, {
      P1: [{ id: 'f1', kind: 'FOR', body: [{ id: 'h1', kind: 'HEAL' }] }], // +145 * 3 = 1435 HP
      P2: [],
    });
    state = clearZonesForDirectTest(t1.stateAfterTurn);
    expect(state.players.P1.hp).toBe(1435); // 最大HP 1000を超えて維持！

    // Turn 2: EXCESS_BOMB → 超過435を消費して floor(435 * 1.5) = 652 の防御無視ダメージ！
    const t2 = simulateTurn(state, {
      P1: [{ id: 'eb', kind: 'EXCESS_BOMB' }],
      P2: [{ id: 'blk', kind: 'BLOCK' }],
    });
    expect(t2.stateAfterTurn.players.P1.hp).toBe(1000);
    expect(t2.stateAfterTurn.players.P2.hp).toBe(1000 - 652);
  });

  it('BLOCK_VITALITY（固定閾値到達で最大HP永続増加）と 上限撤廃された BLOCK_DAMAGE（全Block消費攻撃）が機能すること', () => {
    const state = clearZonesForDirectTest(createInitialMatchState());
    const res = simulateTurn(state, {
      P1: [
        { id: 'f1', kind: 'FOR', body: [{ id: 'b1', kind: 'BLOCK' }] }, // Block 200*3 = 600 (>= 閾値200)
        { id: 'bv', kind: 'BLOCK_VITALITY' }, // 最大HP 1000 -> 1200, HP 1200
        { id: 'bd', kind: 'BLOCK_DAMAGE' }, // Block 600を上限なくすべて消費 -> 600 * 1.4 = 840ダメージ！
      ],
      P2: [],
    });
    expect(res.stateAfterTurn.players.P1.maxHp).toBe(1200);
    expect(res.stateAfterTurn.players.P1.shield).toBe(0);
    expect(res.stateAfterTurn.players.P2.hp).toBe(160);
  });

  it('SKIPが相手の行動を飛ばすこと', () => {
    const state = clearZonesForDirectTest(createInitialMatchState());
    const res = simulateTurn(state, {
      P1: [{ id: 'sk', kind: 'SKIP' }],
      P2: [{ id: 'atk', kind: 'ATTACK' }],
    });
    // P2のATTACKがスキップされたためP1は無傷（HP 1000）
    expect(res.stateAfterTurn.players.P1.hp).toBe(1000);
  });

  it('BUFFが対象構文を使ったターンの全行動（FOR 3連撃すべて）に乗り、未使用なら次ターンへ持ち越すこと', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    // Turn 1: P1はBUFF(ATTACK)のみ（攻撃しない → 次ターンに持ち越される）
    const t1 = simulateTurn(state, {
      P1: [{ id: 'bf1', kind: 'BUFF', target: 'ATTACK' }],
      P2: [],
    });
    state = clearZonesForDirectTest(t1.stateAfterTurn);
    expect(state.players.P1.buffs.attack).toBe(50);

    // Turn 2: P1がさらにBUFF(ATTACK)を足して(+100)、ATTACK(基礎100+固定100+バフ100 = 300) × 3回 = 900ダメージ！
    // そして攻撃を使用したのでターン終了時に攻撃バフが0にリセットされる
    const t2 = simulateTurn(state, {
      P1: [
        { id: 'bf2', kind: 'BUFF', target: 'ATTACK' },
        { id: 'f1', kind: 'FOR', body: [{ id: 'a1', kind: 'ATTACK' }] },
      ],
      P2: [],
    });
    expect(t2.stateAfterTurn.players.P2.hp).toBe(100);
    expect(t2.stateAfterTurn.players.P1.buffs.attack).toBe(0);
  });

  it('デッキコードの発行と復元が全プリセットデッキで完全一致し、改ざんコードを弾くこと', () => {
    for (const preset of PRESET_DECKS) {
      const code = encodeDeckCode(preset.deck);
      expect(code.startsWith('CC3-')).toBe(true);
      const decoded = decodeDeckCode(code);
      expect(decoded.ok).toBe(true);
      if (decoded.ok) {
        expect(decoded.deck).toEqual(preset.deck);
      }
    }
    const tampered = decodeDeckCode('CC3-AAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect(tampered.ok).toBe(false);
  });

  it('新構文 HEAL_BOOST / BUFF(HEAL_AMOUNT) / BLOCK_GENERATION / WEAKEN_ALL と HP割合条件が正しく動作すること', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    // Turn 1: P1が HEAL_BOOST(+40%) + BUFF(HEAL_AMOUNT, +50%) + HEAL(基礎145 -> +90%で floor(145*1.9)=+275回復) + BLOCK_GENERATION(+120/T)
    // P2が WEAKEN_ALL (相手ATK-40, BLOCK-40, 最大HP-100)
    const t1 = simulateTurn(state, {
      P1: [
        { id: 'hb', kind: 'HEAL_BOOST' },
        { id: 'bh', kind: 'BUFF', target: 'HEAL_AMOUNT' },
        { id: 'h1', kind: 'HEAL' },
        { id: 'bg', kind: 'BLOCK_GENERATION' },
      ],
      P2: [{ id: 'wa', kind: 'WEAKEN_ALL' }],
    });

    state = clearZonesForDirectTest(t1.stateAfterTurn);
    expect(state.players.P1.maxHp).toBe(900);
    expect(state.players.P1.hp).toBe(1275);
    expect(state.players.P1.baseAtk).toBe(60);
    expect(state.players.P1.baseBlock).toBe(60);
    expect(state.players.P1.buffs.healAmount).toBe(0);
    expect(state.players.P1.healBoostPercent).toBe(40);
    expect(state.players.P1.shield).toBe(120);
  });

  it('上限撤廃されたブロック軸構文（FORTIFY / SHIELD_BASH / THORNS / AEGIS_CONVERT）が連動して動作すること', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    // Turn 1:
    // Step 1: P1 THORNS (+100 Block & 60%棘) vs P2 BUFF(FOR)
    // Step 2: P1 BLOCK (+200 -> 300 Block) vs P2 ATTACK (200威力 -> 200全てBlock軽減、P2に棘120反射！残Block 100)
    // Step 3: P1 FORTIFY ((100+80)*1.4 = 252 Block)
    // Step 4: P1 SHIELD_BASH (Block消費せず 100 + floor(252*0.6)=100+151=251ダメ)
    const t1 = simulateTurn(state, {
      P1: [
        { id: 'th', kind: 'THORNS' },
        { id: 'bl', kind: 'BLOCK' },
        { id: 'ft', kind: 'FORTIFY' },
        { id: 'sb', kind: 'SHIELD_BASH' },
      ],
      P2: [
        { id: 'bf', kind: 'BUFF', target: 'FOR' },
        { id: 'at', kind: 'ATTACK' },
      ],
    });
    state = clearZonesForDirectTest(t1.stateAfterTurn);
    expect(state.players.P1.hp).toBe(1000);
    expect(state.players.P1.shield).toBe(252);
    expect(state.players.P2.hp).toBe(1000 - 120 - 251); // 629

    // Turn 2: AEGIS_CONVERT → Block 252 を全消費して HP +floor(252*0.7)=+176 (1176) ＆ floor(252*0.4)=100ダメージ！
    const t2 = simulateTurn(state, {
      P1: [{ id: 'ac', kind: 'AEGIS_CONVERT' }],
      P2: [],
    });
    expect(t2.stateAfterTurn.players.P1.shield).toBe(0);
    expect(t2.stateAfterTurn.players.P1.hp).toBe(1176);
    expect(t2.stateAfterTurn.players.P2.hp).toBe(629 - 100);
  });

  it('SANCTUARYの1段階解除化・CURSE強化・対回復メタBLIGHTが正しく動作すること', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    state.players.P1.hp = 900;
    state.players.P1.curseStacks = 2; // カース2スタック
    state.players.P1.healBlockTurns = 2; // 回復封印2ターン

    // Step 1: P1が SANCTUARY → カース 2→1（残り1スタック分の50ダメを受ける！）、回復封印 2→1（まだ1ターン残っているので回復は封印される！）
    // Step 2: P1がもう一度 SANCTUARY → カース 1→0、回復封印 1→0 に完全解除され、浄化ボーナス込みで HP +140 回復！
    const t1 = simulateTurn(state, {
      P1: [
        { id: 's1', kind: 'SANCTUARY' },
        { id: 's2', kind: 'SANCTUARY' },
        { id: 'ow', kind: 'OVERHEAL_WARD' },
        { id: 'vs', kind: 'VITAL_SACRIFICE' }, // 最大HP 1000->800, 回復強化+25%, HP +floor(90*1.25)=+112 (結晶Block +44)
      ],
      P2: [],
    });

    state = clearZonesForDirectTest(t1.stateAfterTurn);
    expect(state.players.P1.curseStacks).toBe(0);
    expect(state.players.P1.healBlockTurns).toBe(0);
    // HP推移: 900 - 50(Step1残カース1) + 0(Step1封印中) + 140(Step2解除&回復) + 112(Step4) = 1102 / 最大800（超過HP 302！）
    expect(state.players.P1.maxHp).toBe(800);
    expect(state.players.P1.hp).toBe(1102);

    // Turn 2: P2が CURSE（即時45ダメ＋行動ごと50カース）と BLIGHT（超過HP302特効 ＆ 回復封印+1ターン）を使用！
    // Step 1: P2 CURSE → P1 HP 1102 - 45 = 1057（超過HP 257）
    // Step 2: P2 BLIGHT → 60 + floor(800*0.08=64) + floor(257*0.6=154) = 278 防御無視ダメージ ＆ 回復封印1T！
    const t2 = simulateTurn(state, {
      P1: [],
      P2: [
        { id: 'cu', kind: 'CURSE' },
        { id: 'blg', kind: 'BLIGHT' },
      ],
    });
    expect(t2.stateAfterTurn.players.P1.hp).toBe(1057 - 278);
    expect(t2.stateAfterTurn.players.P1.curseStacks).toBe(1);
  });

  it('COMBOが相手のBlockに防がれて実HPダメージ0でも連撃カウントが増加して威力が成長すること', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    state.players.P2.shield = 500; // 高Block状態

    // P1が FOR { COMBO } を実行：
    // 1発目: 100ダメ（すべてBlock吸収） → 連撃カウント 1
    // 2発目: 125ダメ（すべてBlock吸収） → 連撃カウント 2
    // 3発目: 150ダメ（すべてBlock吸収） → 連撃カウント 3（合計 375 Block削り → 残Block 125）
    const res = simulateTurn(state, {
      P1: [{ id: 'f1', kind: 'FOR', body: [{ id: 'c1', kind: 'COMBO' }] }],
      P2: [],
    });

    expect(res.stateAfterTurn.players.P2.hp).toBe(1000); // 実HPダメ0だったにもかかわらず
    expect(res.stateAfterTurn.players.P1.attackCount).toBe(3); // 連撃カウントはしっかり3まで増加！
    expect(res.stateAfterTurn.players.P2.shield).toBe(500 - (100 + 125 + 150));
  });
});
