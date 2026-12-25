export type Lang = 'zh-HK' | 'en';
export type RuleCategory =
  | 'basic'
  | 'runs'
  | 'pungs'
  | 'suits'
  | 'special'
  | 'custom';
export type RuleSource = 'auto' | 'context' | 'manual';
export type RuleFormula = 'fixed' | 'la_zhuang' | 'tail_streak';

export interface RuleItem {
  id: string;
  category: RuleCategory;
  nameZh: string;
  nameEn: string;
  faan: number;
  enabled: boolean;
  source: RuleSource;
  formula?: RuleFormula;
  noteZh?: string;
  noteEn?: string;
  isCustom?: boolean;
}

export interface CalcSettings {
  baseMoney: number;
  perFaan: number;
  showPayout: boolean;
  winRunCountsAsConcealed: boolean; // 出銃胡順子仍視為暗順
  mergeMenDing: boolean; // 門清+叮 自動轉為 門叮
  stackMenMo: boolean; // 門清+自摸 時額外加計門摸（否＝只計門摸取代兩者）
  strictPingHu: boolean; // 平糊須無字且出銃且非獨聽
  stackDragonWithBig: boolean; // 大小三元仍疊加單刻字牌
  stackFlowerWithSeat: boolean; // 正花仍計入花牌張數
}

export interface StoredAppState {
  lang: Lang;
  rules: RuleItem[];
  settings: CalcSettings;
}

export const STORAGE_KEY = 'tw_mj_faan_v2';

export const CATEGORY_ORDER: RuleCategory[] = [
  'basic',
  'runs',
  'pungs',
  'suits',
  'special',
  'custom',
];

export const CATEGORY_LABELS: Record<RuleCategory, { zh: string; en: string }> = {
  basic: { zh: '基本／花字／叮', en: 'Basic & Ding' },
  runs: { zh: '順子／步高', en: 'Runs & Steps' },
  pungs: { zh: '刻子／連刻／槓', en: 'Pungs & Kongs' },
  suits: { zh: '喜元／花色／歸', en: 'Suits & Sets' },
  special: { zh: '特殊／天地人', en: 'Special' },
  custom: { zh: '自訂', en: 'Custom' },
};

export const DEFAULT_SETTINGS: CalcSettings = {
  baseMoney: 0,
  perFaan: 1,
  showPayout: false,
  winRunCountsAsConcealed: true,
  mergeMenDing: true,
  stackMenMo: true,
  strictPingHu: true,
  stackDragonWithBig: false,
  stackFlowerWithSeat: false,
};

function r(
  id: string,
  category: RuleCategory,
  nameZh: string,
  nameEn: string,
  faan: number,
  source: RuleSource,
  extra?: Partial<Pick<RuleItem, 'enabled' | 'formula' | 'noteZh' | 'noteEn'>>
): RuleItem {
  return {
    id,
    category,
    nameZh,
    nameEn,
    faan,
    enabled: true,
    source,
    ...extra,
  };
}

// Defaults from 《港式十六張新章麻雀規則（通用版）》 p.18
export const DEFAULT_RULES: RuleItem[] = [
  // Col 1: Basic / Ding / Flowers / Honors / Dealer / Ping Hu
  r('ding', 'basic', '叮', 'Ready (Ding)', 5, 'context'),
  r('men_qing', 'basic', '門清', 'Concealed Hand', 5, 'auto'),
  r('self_draw', 'basic', '自摸', 'Self-Draw', 1, 'context'),
  r('men_ding', 'basic', '門叮', 'Concealed Ready', 15, 'context'),
  r('men_mo', 'basic', '門摸', 'Concealed Self-Draw', 5, 'auto'),
  r('jik_sik', 'basic', '即食', 'Instant Win (叮即)', 5, 'context'),
  r('sea_bottom', 'basic', '海底', 'Last Tile', 10, 'context'),
  r('rob_kong', 'basic', '搶槓', 'Robbing Kong', 10, 'context'),
  r('flower_draw', 'basic', '花摸', 'Flower Draw', 5, 'context'),
  r('kong_draw', 'basic', '槓摸', 'Kong Draw', 5, 'context'),
  r('tail_streak', 'basic', '尾牌連摸', 'Tail Streak', 5, 'context', {
    formula: 'tail_streak',
    noteZh: '公式：5×2^(n-1)',
    noteEn: 'Formula: 5×2^(n-1)',
  }),
  r('double_win', 'basic', '雙響', 'Double Ron', 5, 'context'),
  r('triple_win', 'basic', '三響', 'Triple Ron', 10, 'context'),
  r('no_honor', 'basic', '無字', 'No Honors', 1, 'auto'),
  r('honor_dragon', 'basic', '字牌', 'Dragon Pung', 1, 'auto', {
    noteZh: '每刻中／發／白計 1',
    noteEn: 'Per C/F/B pung',
  }),
  r('right_wind', 'basic', '正字', 'Seat/Round Wind', 1, 'auto', {
    noteZh: '門風／圈風各計 1',
    noteEn: 'Seat & round wind each',
  }),
  r('no_flower', 'basic', '無花', 'No Flowers', 1, 'auto'),
  r('flower_tile', 'basic', '花牌', 'Flower Tile', 1, 'auto', {
    noteZh: '預設不重複計正花',
    noteEn: 'Non-seat flower count',
  }),
  r('right_flower', 'basic', '正花', 'Seat Flower', 1, 'auto'),
  r('no_honor_flower', 'basic', '無字花', 'No Honors/Flowers', 5, 'auto'),
  r('one_set_flower', 'basic', '一台花', '4-Flower Set', 10, 'auto', {
    enabled: false,
  }),
  r('dui_peng', 'basic', '對碰', 'Dual-Pair Wait', 1, 'auto'),
  r('jia_du', 'basic', '假獨', 'Fake Single Wait', 1, 'manual'),
  r('du_du', 'basic', '獨獨', 'True Single Wait', 2, 'auto'),
  r('jiang_yan', 'basic', '將眼', '2/5/8 Pair', 2, 'auto'),
  r('dealer', 'basic', '莊家', 'Dealer', 1, 'context'),
  r('la_zhuang', 'basic', '拉莊', 'Dealer Streak', 2, 'context', {
    formula: 'la_zhuang',
    noteZh: '公式：2n',
    noteEn: 'Formula: 2n',
  }),
  r('ping_hu', 'basic', '平糊', 'All Runs', 5, 'auto'),
  r('da_ping', 'basic', '大平', 'Pure All Runs', 15, 'auto', {
    noteZh: '平糊＋無字花',
    noteEn: 'All runs + no honors/flowers',
  }),
  r('old_young_run', 'basic', '老少順', '123+789 (1 Suit)', 3, 'auto'),
  r('double_old_young_run', 'basic', '雙老少順', 'Double 123+789', 15, 'auto'),

  // Col 2: Runs / Steps / Chains
  r('xiang_feng', 'runs', '相逢', '2-Suit Same Run', 3, 'auto'),
  r('ming_san_xiang_feng', 'runs', '明三相逢', 'Open 3-Suit Run', 10, 'auto'),
  r('an_san_xiang_feng', 'runs', '暗三相逢', 'Closed 3-Suit Run', 20, 'auto'),
  r('ming_four_same_run', 'runs', '明四同順', 'Open 4 Same Run', 20, 'auto'),
  r('an_four_same_run', 'runs', '暗四同順', 'Closed 4 Same Run', 40, 'auto'),
  r('five_same_run', 'runs', '五同順', '5 Same Run', 60, 'auto'),
  r('double_same_run', 'runs', '雙同順', 'Double Same Run', 10, 'auto'),
  r('ming_mixed_dragon', 'runs', '明雜龍', 'Open Mixed Straight', 10, 'auto'),
  r('an_mixed_dragon', 'runs', '暗雜龍', 'Closed Mixed Straight', 20, 'auto'),
  r('ming_pure_dragon', 'runs', '明清龍', 'Open Pure Straight', 15, 'auto'),
  r('an_pure_dragon', 'runs', '暗清龍', 'Closed Pure Straight', 30, 'auto'),
  r('ming_mixed_step3', 'runs', '明雜三步高', 'Open Mixed 3-Step', 5, 'auto'),
  r('an_mixed_step3', 'runs', '暗雜三步高', 'Closed Mixed 3-Step', 10, 'auto'),
  r('ming_mixed_step4', 'runs', '明雜四步高', 'Open Mixed 4-Step', 15, 'auto'),
  r('an_mixed_step4', 'runs', '暗雜四步高', 'Closed Mixed 4-Step', 30, 'auto'),
  r('ming_mixed_step5', 'runs', '明雜五步高', 'Open Mixed 5-Step', 50, 'auto'),
  r('an_mixed_step5', 'runs', '暗雜五步高', 'Closed Mixed 5-Step', 100, 'auto'),
  r('ming_pure_step3', 'runs', '明清三步高', 'Open Pure 3-Step', 20, 'auto'),
  r('an_pure_step3', 'runs', '暗清三步高', 'Closed Pure 3-Step', 40, 'auto'),
  r('ming_pure_step4', 'runs', '明清四步高', 'Open Pure 4-Step', 60, 'auto'),
  r('an_pure_step4', 'runs', '暗清四步高', 'Closed Pure 4-Step', 120, 'auto'),
  r('ming_pure_step5', 'runs', '明清五步高', 'Open Pure 5-Step', 200, 'auto'),
  r('an_pure_step5', 'runs', '暗清五步高', 'Closed Pure 5-Step', 400, 'auto'),
  r('ming_chain', 'runs', '明連環套', 'Open +2 Chain (3)', 15, 'auto'),
  r('an_chain', 'runs', '暗連環套', 'Closed +2 Chain (3)', 30, 'auto'),
  r('ming_golden_bridge', 'runs', '明清金門橋', 'Open Golden Bridge', 50, 'auto'),
  r('an_golden_bridge', 'runs', '暗清金門橋', 'Closed Golden Bridge', 100, 'auto'),
  r('yi_ban_gao', 'runs', '一般高', '2 Identical Runs', 5, 'auto'),
  r('ming_pure_triple_run', 'runs', '明一色三同順', 'Open 3 Identical Runs', 30, 'auto'),
  r('an_pure_triple_run', 'runs', '暗一色三同順', 'Closed 3 Identical Runs', 60, 'auto'),
  r('ming_pure_quad_run', 'runs', '明一色四同順', 'Open 4 Identical Runs', 180, 'auto'),
  r('an_pure_quad_run', 'runs', '暗一色四同順', 'Closed 4 Identical Runs', 360, 'auto'),
  r('shuang_ban_gao', 'runs', '雙般高', '2×2 Identical Runs', 20, 'auto'),

  // Col 3: Pungs / Consecutive Pungs / Kong
  r('all_pungs', 'pungs', '對對糊', 'All Pungs', 40, 'auto'),
  r('kan_kan_hu', 'pungs', '坎坎糊', 'All Concealed Pungs', 240, 'auto'),
  r('an_ke_2', 'pungs', '二暗刻', '2 Concealed Pungs', 5, 'auto'),
  r('an_ke_3', 'pungs', '三暗刻', '3 Concealed Pungs', 20, 'auto'),
  r('an_ke_4', 'pungs', '四暗刻', '4 Concealed Pungs', 60, 'auto'),
  r('an_ke_5', 'pungs', '五暗刻', '5 Concealed Pungs', 180, 'auto'),
  r('same_pung_2', 'pungs', '二同刻', '2 Same-Rank Pungs', 5, 'auto'),
  r('small_same_pung_3', 'pungs', '小三同刻', 'Small 3 Same-Rank', 20, 'auto'),
  r('same_pung_3', 'pungs', '三同刻', '3 Same-Rank Pungs', 40, 'auto'),
  r('double_same_pung', 'pungs', '雙同刻', 'Double 2 Same-Rank', 20, 'auto'),
  r('small_3s_seq_3', 'pungs', '小三色連刻', 'Small 3-Suit Seq Pungs', 10, 'auto'),
  r('p3s_seq_3', 'pungs', '三色連刻', '3-Suit Seq Pungs', 20, 'auto'),
  r('small_3s_seq_4', 'pungs', '小三色四連刻', 'Small 3-Suit 4-Seq', 40, 'auto'),
  r('p3s_seq_4', 'pungs', '三色四連刻', '3-Suit 4-Seq Pungs', 60, 'auto'),
  r('small_3s_seq_5', 'pungs', '小三色五連刻', 'Small 3-Suit 5-Seq', 90, 'auto'),
  r('p3s_seq_5', 'pungs', '三色五連刻', '3-Suit 5-Seq Pungs', 180, 'auto'),
  r('small_3s_seq_6', 'pungs', '小三色六連刻', 'Small 3-Suit 6-Seq', 260, 'auto'),
  r('seq_pung_2', 'pungs', '二連刻', '2 Seq Pungs', 5, 'auto'),
  r('small_seq_pung_3', 'pungs', '小三連刻', 'Small 3 Seq Pungs', 15, 'auto'),
  r('seq_pung_3', 'pungs', '三連刻', '3 Seq Pungs', 30, 'auto'),
  r('small_seq_pung_4', 'pungs', '小四連刻', 'Small 4 Seq Pungs', 60, 'auto'),
  r('seq_pung_4', 'pungs', '四連刻', '4 Seq Pungs', 90, 'auto'),
  r('small_seq_pung_5', 'pungs', '小五連刻', 'Small 5 Seq Pungs', 150, 'auto'),
  r('seq_pung_5', 'pungs', '五連刻', '5 Seq Pungs', 240, 'auto'),
  r('small_seq_pung_6', 'pungs', '小六連刻', 'Small 6 Seq Pungs', 480, 'auto'),
  r('double_seq_pung_2', 'pungs', '雙連刻', 'Double 2 Seq Pungs', 20, 'auto'),
  r('old_young_pung', 'pungs', '老少刻', '111+999 (1 Suit)', 5, 'auto'),
  r('double_old_young_pung', 'pungs', '雙老少刻', 'Double 111+999', 30, 'auto'),
  r('kong', 'pungs', '槓', 'Kong', 2, 'auto', {
    enabled: false,
  }),

  // Col 4: Winds / Dragons / Suits / Terminals / Gates / Concealed 4s
  r('big_four_winds', 'suits', '大四喜', 'Big Four Winds', 180, 'auto'),
  r('small_four_winds', 'suits', '小四喜', 'Small Four Winds', 120, 'auto'),
  r('big_three_winds', 'suits', '大三風', 'Big Three Winds', 60, 'auto'),
  r('small_three_winds', 'suits', '小三風', 'Small Three Winds', 30, 'auto'),
  r('big_three_dragons', 'suits', '大三元', 'Big Three Dragons', 80, 'auto'),
  r('small_three_dragons', 'suits', '小三元', 'Small Three Dragons', 40, 'auto'),
  r('all_honors', 'suits', '字一色', 'All Honors', 240, 'auto'),
  r('all_simples', 'suits', '斷么', 'All Simples', 10, 'auto'),
  r('mixed_outside', 'suits', '混帶么', 'Mixed Terminals', 40, 'auto'),
  r('pure_outside', 'suits', '全帶么', 'Pure Terminals', 80, 'auto'),
  r('mixed_terminals', 'suits', '混么', 'Mixed Term/Honors', 80, 'auto'),
  r('pure_terminals', 'suits', '清么', 'All Terminals', 420, 'auto'),
  r('mixed_man_ting', 'suits', '混滿庭芳', 'Mixed Full Garden', 40, 'auto'),
  r('pure_man_ting', 'suits', '純滿庭芳', 'Pure Full Garden', 120, 'auto'),
  r('no_five', 'suits', '缺五', 'No 5s', 10, 'auto'),
  r('missing_suit', 'suits', '缺一門', 'Missing One Suit', 10, 'auto'),
  r('small_five_doors', 'suits', '小五門', 'Small 5 Doors', 10, 'auto'),
  r('small_seven_doors', 'suits', '小七門', 'Small 7 Doors', 15, 'auto'),
  r('big_five_doors', 'suits', '大五門', 'Big 5 Doors', 20, 'auto'),
  r('big_seven_doors', 'suits', '大七門', 'Big 7 Doors', 30, 'auto'),
  r('half_flush', 'suits', '混一色', 'Half Flush', 40, 'auto'),
  r('full_flush', 'suits', '清一色', 'Full Flush', 120, 'auto'),
  r('ming_four_in_2', 'suits', '明四歸二', 'Open 4-in-2', 5, 'auto'),
  r('an_four_in_2', 'suits', '暗四歸二', 'Closed 4-in-2', 10, 'auto'),
  r('ming_four_in_3', 'suits', '明四歸三', 'Open 4-in-3', 15, 'auto'),
  r('an_four_in_3', 'suits', '暗四歸三', 'Closed 4-in-3', 30, 'auto'),
  r('ming_four_in_4', 'suits', '明四歸四', 'Open 4-in-4', 60, 'auto'),
  r('an_four_in_4', 'suits', '暗四歸四', 'Closed 4-in-4', 120, 'auto'),
  r('eight_gui', 'suits', '八歸', 'Eight Combined', 20, 'auto'),
  r('twelve_gui', 'suits', '十二歸', 'Twelve Combined', 80, 'auto'),

  // Col 5: Special Hands / Opening / Dings / Flowers
  r('lik_ku', 'special', '嚦咕嚦咕', '8 Pairs (Lik Ku)', 40, 'auto'),
  r('eight_pair_lik_ku', 'special', '八對嚦咕', '8-Pair Lik Ku Bonus', 10, 'manual'),
  r('dragon_lik_ku', 'special', '三元嚦咕', 'Dragon Lik Ku', 20, 'auto'),
  r('wind_lik_ku', 'special', '四喜嚦咕', 'Wind Lik Ku', 40, 'auto'),
  r('three_color_pair', 'special', '三色同對', '3-Suit Same Pair', 10, 'auto'),
  r('seq_pair_3', 'special', '三連對', '3 Seq Pairs', 5, 'auto'),
  r('seq_pair_4', 'special', '四連對', '4 Seq Pairs', 15, 'auto'),
  r('seq_pair_5', 'special', '五連對', '5 Seq Pairs', 30, 'auto'),
  r('seq_pair_6', 'special', '六連對', '6 Seq Pairs', 60, 'auto'),
  r('seq_pair_7', 'special', '七連對', '7 Seq Pairs', 120, 'auto'),
  r('seq_pair_8', 'special', '八連對', '8 Seq Pairs', 420, 'auto'),
  r('sixteen_misc', 'special', '十六不搭', '16 Disconnected', 50, 'auto'),
  r('sixteen_fei', 'special', '十六扉不搭', '16-Fei Disconnected', 20, 'manual'),
  r('misc_three_suit', 'special', '不搭三相', 'Disconnected 3-Suit', 20, 'auto'),
  r('misc_dragon', 'special', '不搭雜龍', 'Disconnected Dragon', 30, 'auto'),
  r('thirteen_orphans', 'special', '十三么', '13 Orphans', 100, 'auto'),
  r('thirteen_fei', 'special', '十三扉十三么', '13-Fei Orphans', 20, 'manual'),
  r('tian_di_hu', 'special', '天/地糊', 'Heaven/Earth Win', 120, 'context'),
  r('ren_hu', 'special', '人糊', 'Human Win', 80, 'context'),
  r('si_zi', 'special', '四子', '4-Tile Special', 40, 'manual'),
  r('qi_zi', 'special', '七子', '7-Tile Special', 20, 'manual'),
  r('shi_zi', 'special', '十字', '10-Tile Special', 10, 'manual'),
  r('tian_ding', 'special', '天叮', 'Heaven Ready', 40, 'context'),
  r('di_ding', 'special', '地叮', 'Earth Ready', 30, 'context'),
  r('ren_ding', 'special', '人叮', 'Human Ready', 20, 'context'),
  r('da_ji', 'special', '大雞', 'Big Chicken', 40, 'manual'),
  r('da_ya', 'special', '大鴨', 'Big Duck', 20, 'manual'),
  r('quan_qiu_ren', 'special', '全求人', 'All Exposed (Discard)', 40, 'auto'),
  r('ban_qiu_ren', 'special', '半求人', 'All Exposed (Self-Draw)', 20, 'auto'),
  r('seven_grab_one', 'special', '七搶一', '7 Grab 1', 30, 'context'),
  r('eight_flowers', 'special', '八仙過海', '8 Flowers', 40, 'auto'),
];

export function cloneDefaultRules(): RuleItem[] {
  return DEFAULT_RULES.map((item) => ({ ...item }));
}

export function getDefaultState(): StoredAppState {
  return {
    lang: 'zh-HK',
    rules: cloneDefaultRules(),
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function getRuleSubtotal(rule: RuleItem, count: number): number {
  if (count <= 0) return 0;
  if (rule.formula === 'la_zhuang') {
    return Math.round(rule.faan * count * 100) / 100;
  }
  if (rule.formula === 'tail_streak') {
    return Math.round(rule.faan * Math.pow(2, count - 1) * 100) / 100;
  }
  return Math.round(rule.faan * count * 100) / 100;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

// localStorage sync helpers (hydration-safe)
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

export function subscribeAppState(callback: () => void) {
  listeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) callback();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

export function getAppSnapshot(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function parseStoredState(raw: string | null): StoredAppState {
  if (!raw) return getDefaultState();
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAppState>;
    const lang: Lang = parsed.lang === 'en' ? 'en' : 'zh-HK';
    const rules =
      Array.isArray(parsed.rules) && parsed.rules.length > 0
        ? parsed.rules
        : cloneDefaultRules();
    const settings: CalcSettings = {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings ?? {}),
    };
    return { lang, rules, settings };
  } catch {
    return getDefaultState();
  }
}

export function saveAppState(next: StoredAppState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore restricted storage errors
  }
  notify();
}