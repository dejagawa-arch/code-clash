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
      P1: [{ id: 'f1', kind: 'FOR', body: [{ id: 'h1', kind: 'HEAL' }] }], // +160 * 3 = 1480 HP
      P2: [],
    });
    state = clearZonesForDirectTest(t1.stateAfterTurn);
    expect(state.players.P1.hp).toBe(1480); // 最大HP 1000を超えて維持！

    // Turn 2: EXCESS_BOMB → 超過480を消費して 480 * 1.5 = 720 の防御無視ダメージ！
    const t2 = simulateTurn(state, {
      P1: [{ id: 'eb', kind: 'EXCESS_BOMB' }],
      P2: [{ id: 'blk', kind: 'BLOCK' }],
    });
    expect(t2.stateAfterTurn.players.P1.hp).toBe(1000);
    expect(t2.stateAfterTurn.players.P2.hp).toBe(280);
  });

  it('BLOCK_VITALITY（固定閾値到達で最大HP永続増加）と BLOCK_DAMAGE（Block消費攻撃）が機能すること', () => {
    const state = clearZonesForDirectTest(createInitialMatchState());
    const res = simulateTurn(state, {
      P1: [
        { id: 'f1', kind: 'FOR', body: [{ id: 'b1', kind: 'BLOCK' }] }, // Block 200*3 = 600 (>= 閾値200)
        { id: 'bv', kind: 'BLOCK_VITALITY' }, // 最大HP 1000 -> 1200, HP 1200
        { id: 'bd', kind: 'BLOCK_DAMAGE' }, // Block 200消費 -> 300ダメージ、残Block 400
      ],
      P2: [],
    });
    expect(res.stateAfterTurn.players.P1.maxHp).toBe(1200);
    expect(res.stateAfterTurn.players.P1.shield).toBe(400);
    expect(res.stateAfterTurn.players.P2.hp).toBe(700);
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
    // Turn 1: P1が HEAL_BOOST(+50%) + BUFF(HEAL_AMOUNT, +50%) + HEAL(基礎160 -> +100%で +320回復) + BLOCK_GENERATION(+120/T)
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
    // P1: 最大HP 1000 - 100(WEAKEN_ALL) = 900、HP 1000 + 320 = 1320（オーバーヒール維持！）
    expect(state.players.P1.maxHp).toBe(900);
    expect(state.players.P1.hp).toBe(1320);
    expect(state.players.P1.baseAtk).toBe(60);
    expect(state.players.P1.baseBlock).toBe(60);
    // HEALを使用したので BUFF(HEAL_AMOUNT) はターン終了時消費され0、永続の HEAL_BOOST(50%) は残る
    expect(state.players.P1.buffs.healAmount).toBe(0);
    expect(state.players.P1.healBoostPercent).toBe(50);
    // Turn 2 開始時に BLOCK_GENERATION により自動で Block +120 を獲得していること！
    expect(state.players.P1.shield).toBe(120);
  });

  it('ブロック軸新構文（FORTIFY / SHIELD_BASH / THORNS / AEGIS_CONVERT）が連動して動作すること', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    // Turn 1:
    // Step 1: P1 THORNS (+100 Block & 60%棘) vs P2 BUFF(FOR)
    // Step 2: P1 BLOCK (+200 -> 300 Block) vs P2 ATTACK (200威力 -> 200全てBlock軽減、P2に棘120反射！残Block 100)
    // Step 3: P1 FORTIFY ((100+100)*1.5 = 300 Block)
    // Step 4: P1 SHIELD_BASH (Block消費せず 100 + floor(300*0.7)=100+210=310ダメ)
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
    expect(state.players.P1.shield).toBe(300); // SHIELD_BASH で消費されていない！
    expect(state.players.P2.hp).toBe(1000 - 120 - 310); // 棘120 + SHIELD_BASH 310 = 570

    // Turn 2: AEGIS_CONVERT → Block 300 を全消費して HP +225 (1225) ＆ 120ダメージ！
    const t2 = simulateTurn(state, {
      P1: [{ id: 'ac', kind: 'AEGIS_CONVERT' }],
      P2: [],
    });
    expect(t2.stateAfterTurn.players.P1.shield).toBe(0);
    expect(t2.stateAfterTurn.players.P1.hp).toBe(1225);
    expect(t2.stateAfterTurn.players.P2.hp).toBe(570 - 120);
  });

  it('ヒール軸新構文（OVERHEAL_WARD / VITAL_SACRIFICE / HOLY_NOVA / SANCTUARY）と超過HP・封印IF条件が動作すること', () => {
    let state = clearZonesForDirectTest(createInitialMatchState());
    state.players.P1.hp = 850;
    state.players.P1.curseStacks = 2;
    state.players.P1.healBlockTurns = 2;

    // Step 1: IF(自分回復封印T > 0) → SANCTUARY（呪詛・回復封印全解除＋浄化ボーナス発動でHP+170=1020）
    // Step 2: OVERHEAL_WARD（以降の実回復50%をBlock同時生成）
    // Step 3: VITAL_SACRIFICE（最大HP 1000→800、回復強化+25%、HP floor(90*1.25)=+112 → HP 1132 / 800、結晶Block +56）
    const t1 = simulateTurn(state, {
      P1: [
        {
          id: 'if1',
          kind: 'IF',
          condition: {
            left: { left: { kind: 'STAT', owner: 'SELF', stat: 'HEAL_BLOCK_TURNS' } },
            op: 'GT',
            right: { left: { kind: 'CONSTANT', value: 0 } },
          },
          thenBranch: [{ id: 'sanc', kind: 'SANCTUARY' }],
          hasElse: false,
          elseBranch: [],
        },
        { id: 'ow', kind: 'OVERHEAL_WARD' },
        { id: 'vs', kind: 'VITAL_SACRIFICE' },
      ],
      P2: [],
    });

    state = clearZonesForDirectTest(t1.stateAfterTurn);
    expect(state.players.P1.curseStacks).toBe(0);
    expect(state.players.P1.healBlockTurns).toBe(0);
    expect(state.players.P1.maxHp).toBe(800);
    // Step1回復170 + Step3回復112 = 累計回復282、HP 850+282=1132
    expect(state.players.P1.totalHealed).toBe(282);
    expect(state.players.P1.hp).toBe(1132);
    expect(state.players.P1.shield).toBe(56);

    // Turn 2: IF(自分超過HP >= 200) → HOLY_NOVA 発動（回復 floor(40*1.25)=50 → 累計332、威力 40 + floor(332*0.32)=40+106=146）
    const t2 = simulateTurn(state, {
      P1: [
        {
          id: 'if2',
          kind: 'IF',
          condition: {
            left: { left: { kind: 'STAT', owner: 'SELF', stat: 'EXCESS_HP' } },
            op: 'GTE',
            right: { left: { kind: 'CONSTANT', value: 200 } },
          },
          thenBranch: [{ id: 'hn', kind: 'HOLY_NOVA' }],
          hasElse: false,
          elseBranch: [],
        },
      ],
      P2: [],
    });
    expect(t2.stateAfterTurn.players.P2.hp).toBe(1000 - 146);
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
