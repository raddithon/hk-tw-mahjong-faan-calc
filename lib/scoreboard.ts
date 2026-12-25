import { round2 } from './rules';
import { WIND_ORDER, type Wind } from './tiles';

export type RoundKind =
  | 'discard'
  | 'self_draw'
  | 'multi_win'
  | 'bao'
  | 'draw'
  | 'bonus'
  | 'settle'
  | 'adjust';

export type DealerAction = 'pass' | 'keep_streak' | 'keep_same';

export type BonusPresetId =
  | 'dice_triple'
  | 'dice_123'
  | 'closed_kong'
  | 'fake_kong'
  | 'chased'
  | 'false_win'
  | 'flower_set'
  | 'flower_1234'
  | 'chase_hit'
  | 'chase_miss';

export type BonusDirection = 'collect_3' | 'pay_3' | 'one_to_one';

export type BonusUnitMode = 'flat' | 'per_faan';

export interface BonusPresetConfig {
  amount: number;
  direction: BonusDirection;
  unitMode: BonusUnitMode;
}

export interface BonusConfig {
  /** Legacy fallback retained only for migrating older localStorage payloads */
  unitMode?: BonusUnitMode;
  presets: Record<BonusPresetId, BonusPresetConfig>;
}

export type StreakFormulaMode = 'dealer_plus_2n' | 'streak_2n_minus_1';

/** Dealer Streak (連莊) config — keeps type name `LaZhuangConfig` for compatibility */
export interface LaZhuangConfig {
  enabled: boolean;
  mode: StreakFormulaMode;
  dealerFaan: number;
  faanPerStreak: number;
  applyWhenDealerLoses: boolean;
  drawIncrementsStreak: boolean;
}

export type LaZhuangRounding = 'exact' | 'nearest_int' | 'ceil_int';

/** Real 拉莊 / 踢半 pending-tab system config */
export interface LaZhuangTabConfig {
  enabled: boolean;
  multiplier: number;
  kickHalf: boolean;
  clearUnrelatedOnWin: boolean;
  /** 0 = 舖舖拉 (unlimited); e.g. 3 or 5 = 斬纜 (auto cash-out on that count) */
  maxPulls: number;
  rounding: LaZhuangRounding;
}

export interface PendingTab {
  amount: number;
  pulls: number;
}

/** 4x4 matrix where matrix[fromIdx][toIdx] = pending amount `fromIdx` owes `toIdx` */
export type PendingTabMatrix = [
  [PendingTab | null, PendingTab | null, PendingTab | null, PendingTab | null],
  [PendingTab | null, PendingTab | null, PendingTab | null, PendingTab | null],
  [PendingTab | null, PendingTab | null, PendingTab | null, PendingTab | null],
  [PendingTab | null, PendingTab | null, PendingTab | null, PendingTab | null]
];

export interface ActiveTabEntry {
  fromIdx: number;
  toIdx: number;
  amount: number;
  pulls: number;
}

export interface TabWinPair {
  payerIdx: number;
  winnerIdx: number;
  amount: number;
}

export interface TabEvent {
  type: 'open' | 'pull' | 'cut_line' | 'kick_half' | 'settle_full';
  fromIdx: number;
  toIdx: number;
  prevAmount?: number;
  newWinAmount?: number;
  resultAmount: number;
  pulls: number;
}

export interface LaZhuangRoundResult {
  cashDeltas: [number, number, number, number];
  nextTabs: PendingTabMatrix;
  events: TabEvent[];
}

export interface RoundWinnerEntry {
  playerIdx: number;
  faan: number;
  payout: number;
  summary?: string;
}

export interface RoundRecord {
  id: string;
  timestamp: number;
  roundLabel: string;
  roundWindIdx: number;
  dealerIdx: number;
  /** Dealer streak count (連莊數) — kept as `laZhuang` for localStorage compatibility */
  laZhuang: number;
  kind: RoundKind;
  loserIdx: number | null;
  winners: RoundWinnerEntry[];
  /** Realized cash paid/received on this entry (NOT unrealized pending tabs) */
  deltas: [number, number, number, number];
  note?: string;
  tabEvents?: TabEvent[];
  dealerAction: DealerAction;
  prevRoundWindIdx: number;
  prevDealerIdx: number;
  prevLaZhuang: number;
  prevPendingTabs?: PendingTabMatrix;
}

export interface ScoreboardState {
  players: [string, string, string, string];
  startingDealerIdx: number;
  roundWindIdx: number;
  dealerIdx: number;
  /** Dealer streak count (連莊數) — kept as `laZhuang` for localStorage compatibility */
  laZhuang: number;
  records: RoundRecord[];
  bonusConfig?: BonusConfig;
  /** Dealer streak (連莊) scoring config */
  laZhuangConfig?: LaZhuangConfig;
  /** Real 拉莊 / 踢半 pending-tab matrix & config */
  pendingTabs?: PendingTabMatrix;
  laZhuangTabConfig?: LaZhuangTabConfig;
}

export interface PendingScoreDraft {
  id: number;
  faan: number;
  winMethod: 'discard' | 'self_draw';
  doubleWin: boolean;
  tripleWin: boolean;
  seatWind: Wind;
  summary: string;
  includesDealerBonus?: boolean;
}

export interface SettlementTransfer {
  fromIdx: number;
  toIdx: number;
  fromName: string;
  toName: string;
  amount: number;
}

export const SCORE_STORAGE_KEY = 'tw_mj_score_v1';

export const BONUS_RULE_PRESETS: BonusPresetId[] = [
  'dice_triple',
  'dice_123',
  'closed_kong',
  'fake_kong',
  'chased',
  'false_win',
];

export const BONUS_HOUSE_PRESETS: BonusPresetId[] = [
  'flower_set',
  'flower_1234',
  'chase_hit',
  'chase_miss',
];

export const BONUS_PRESET_ORDER: BonusPresetId[] = [
  ...BONUS_RULE_PRESETS,
  ...BONUS_HOUSE_PRESETS,
];

export const DEFAULT_BONUS_CONFIG: BonusConfig = {
  presets: {
    dice_triple: { amount: 1, direction: 'collect_3', unitMode: 'per_faan' },
    dice_123: { amount: 1, direction: 'pay_3', unitMode: 'per_faan' },
    closed_kong: { amount: 1, direction: 'collect_3', unitMode: 'per_faan' },
    fake_kong: { amount: 10, direction: 'pay_3', unitMode: 'per_faan' },
    chased: { amount: 1, direction: 'pay_3', unitMode: 'per_faan' },
    false_win: { amount: 30, direction: 'pay_3', unitMode: 'per_faan' },
    flower_set: { amount: 5, direction: 'collect_3', unitMode: 'flat' },
    flower_1234: { amount: 2, direction: 'collect_3', unitMode: 'flat' },
    chase_hit: { amount: 1, direction: 'collect_3', unitMode: 'flat' },
    chase_miss: { amount: 1, direction: 'collect_3', unitMode: 'flat' },
  },
};

export const DEFAULT_LA_ZHUANG_CONFIG: LaZhuangConfig = {
  enabled: true,
  mode: 'dealer_plus_2n',
  dealerFaan: 1,
  faanPerStreak: 2,
  applyWhenDealerLoses: true,
  drawIncrementsStreak: true,
};

export const DEFAULT_LA_ZHUANG_TAB_CONFIG: LaZhuangTabConfig = {
  enabled: true,
  multiplier: 1.5,
  kickHalf: true,
  clearUnrelatedOnWin: true,
  maxPulls: 0,
  rounding: 'exact',
};

export function createEmptyPendingTabs(): PendingTabMatrix {
  return [
    [null, null, null, null],
    [null, null, null, null],
    [null, null, null, null],
    [null, null, null, null],
  ];
}

export function clonePendingTabs(matrix?: PendingTabMatrix | null): PendingTabMatrix {
  const out = createEmptyPendingTabs();
  if (!Array.isArray(matrix)) return out;
  for (let i = 0; i < 4; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    for (let j = 0; j < 4; j++) {
      if (i === j) continue;
      const cell = row[j];
      if (cell && Number.isFinite(cell.amount) && cell.amount > 0.005) {
        out[i][j] = {
          amount: round2(cell.amount),
          pulls: Math.max(1, Math.floor(Number(cell.pulls) || 1)),
        };
      }
    }
  }
  return out;
}

export function getActiveTabs(matrix?: PendingTabMatrix | null): ActiveTabEntry[] {
  const entries: ActiveTabEntry[] = [];
  if (!Array.isArray(matrix)) return entries;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === j) continue;
      const cell = matrix[i]?.[j];
      if (cell && cell.amount > 0.005) {
        entries.push({
          fromIdx: i,
          toIdx: j,
          amount: round2(cell.amount),
          pulls: Math.max(1, Math.floor(Number(cell.pulls) || 1)),
        });
      }
    }
  }
  return entries;
}

export function computePendingNet(
  matrix?: PendingTabMatrix | null
): [number, number, number, number] {
  const net: [number, number, number, number] = [0, 0, 0, 0];
  if (!Array.isArray(matrix)) return net;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === j) continue;
      const cell = matrix[i]?.[j];
      if (cell && cell.amount > 0.005) {
        const amt = round2(cell.amount);
        net[i] = round2(net[i] - amt);
        net[j] = round2(net[j] + amt);
      }
    }
  }
  return net;
}

export function applyTabRounding(value: number, mode: LaZhuangRounding): number {
  const safe = Math.max(0, Number.isFinite(value) ? value : 0);
  if (mode === 'nearest_int') return Math.round(safe);
  if (mode === 'ceil_int') return Math.ceil(safe - 1e-9);
  return round2(safe);
}

/**
 * Core real 拉莊 & 踢半 resolver for a winning round (`discard`, `self_draw`, `bao`, `multi_win`).
 * - `(x -> y)` pending and `x` loses to `y` again: 拉莊 (`old * multiplier + new`), or `斬纜` if `maxPulls` reached.
 * - `(x -> y)` pending and `y` loses to `x` (or `x` self-draws): `踢半` (50% cash if enabled, else 100%) & clear; new `y -> x` opens fresh.
 * - Any other `(x -> y)` pending: full settle (100% cash) if `clearUnrelatedOnWin` is enabled.
 */
export function applyLaZhuangRound(
  prevTabs: PendingTabMatrix,
  wins: TabWinPair[],
  cfg: LaZhuangTabConfig
): LaZhuangRoundResult {
  const cashDeltas: [number, number, number, number] = [0, 0, 0, 0];
  const nextTabs = clonePendingTabs(prevTabs);
  const events: TabEvent[] = [];
  const winMap = new Map<string, number>();

  for (const w of wins) {
    if (w.payerIdx === w.winnerIdx || w.amount <= 0.005) continue;
    const key = `${w.payerIdx}-${w.winnerIdx}`;
    winMap.set(key, round2((winMap.get(key) ?? 0) + w.amount));
  }

  const consumedWinKeys = new Set<string>();
  const mult = Math.max(1, Number.isFinite(cfg.multiplier) ? cfg.multiplier : 1.5);
  const maxPulls = Math.max(0, Math.floor(Number(cfg.maxPulls) || 0));

  for (let x = 0; x < 4; x++) {
    for (let y = 0; y < 4; y++) {
      if (x === y) continue;
      const tab = prevTabs[x]?.[y];
      if (!tab || tab.amount <= 0.005) continue;

      const sameKey = `${x}-${y}`;
      const revKey = `${y}-${x}`;

      if (winMap.has(sameKey)) {
        const newAmt = winMap.get(sameKey)!;
        consumedWinKeys.add(sameKey);
        const compounded = applyTabRounding(tab.amount * mult + newAmt, cfg.rounding);
        const nextPulls = tab.pulls + 1;

        if (maxPulls > 0 && nextPulls >= maxPulls) {
          cashDeltas[x] = round2(cashDeltas[x] - compounded);
          cashDeltas[y] = round2(cashDeltas[y] + compounded);
          nextTabs[x][y] = null;
          events.push({
            type: 'cut_line',
            fromIdx: x,
            toIdx: y,
            prevAmount: round2(tab.amount),
            newWinAmount: round2(newAmt),
            resultAmount: compounded,
            pulls: nextPulls,
          });
        } else {
          nextTabs[x][y] = { amount: compounded, pulls: nextPulls };
          events.push({
            type: 'pull',
            fromIdx: x,
            toIdx: y,
            prevAmount: round2(tab.amount),
            newWinAmount: round2(newAmt),
            resultAmount: compounded,
            pulls: nextPulls,
          });
        }
      } else if (winMap.has(revKey)) {
        const settleAmt = cfg.kickHalf
          ? applyTabRounding(tab.amount * 0.5, cfg.rounding)
          : round2(tab.amount);
        cashDeltas[x] = round2(cashDeltas[x] - settleAmt);
        cashDeltas[y] = round2(cashDeltas[y] + settleAmt);
        nextTabs[x][y] = null;
        events.push({
          type: cfg.kickHalf ? 'kick_half' : 'settle_full',
          fromIdx: x,
          toIdx: y,
          prevAmount: round2(tab.amount),
          resultAmount: settleAmt,
          pulls: tab.pulls,
        });
      } else if (cfg.clearUnrelatedOnWin) {
        const settleAmt = round2(tab.amount);
        cashDeltas[x] = round2(cashDeltas[x] - settleAmt);
        cashDeltas[y] = round2(cashDeltas[y] + settleAmt);
        nextTabs[x][y] = null;
        events.push({
          type: 'settle_full',
          fromIdx: x,
          toIdx: y,
          prevAmount: round2(tab.amount),
          resultAmount: settleAmt,
          pulls: tab.pulls,
        });
      }
    }
  }

  for (const [key, amount] of winMap.entries()) {
    if (consumedWinKeys.has(key)) continue;
    const [pStr, wStr] = key.split('-');
    const payerIdx = Number(pStr);
    const winnerIdx = Number(wStr);
    const safeAmt = round2(amount);

    if (maxPulls === 1) {
      cashDeltas[payerIdx] = round2(cashDeltas[payerIdx] - safeAmt);
      cashDeltas[winnerIdx] = round2(cashDeltas[winnerIdx] + safeAmt);
      events.push({
        type: 'cut_line',
        fromIdx: payerIdx,
        toIdx: winnerIdx,
        prevAmount: 0,
        newWinAmount: safeAmt,
        resultAmount: safeAmt,
        pulls: 1,
      });
    } else {
      nextTabs[payerIdx][winnerIdx] = { amount: safeAmt, pulls: 1 };
      events.push({
        type: 'open',
        fromIdx: payerIdx,
        toIdx: winnerIdx,
        resultAmount: safeAmt,
        pulls: 1,
      });
    }
  }

  return { cashDeltas, nextTabs, events };
}

export function cloneBonusConfig(cfg: BonusConfig): BonusConfig {
  const presets = {} as Record<BonusPresetId, BonusPresetConfig>;
  for (const id of BONUS_PRESET_ORDER) {
    presets[id] = { ...cfg.presets[id] };
  }
  return { presets };
}

export function cloneLaZhuangConfig(cfg: LaZhuangConfig): LaZhuangConfig {
  return {
    enabled: cfg.enabled,
    mode: cfg.mode,
    dealerFaan: cfg.dealerFaan,
    faanPerStreak: cfg.faanPerStreak,
    applyWhenDealerLoses: cfg.applyWhenDealerLoses,
    drawIncrementsStreak: cfg.drawIncrementsStreak,
  };
}

export function cloneLaZhuangTabConfig(cfg: LaZhuangTabConfig): LaZhuangTabConfig {
  return {
    enabled: cfg.enabled,
    multiplier: cfg.multiplier,
    kickHalf: cfg.kickHalf,
    clearUnrelatedOnWin: cfg.clearUnrelatedOnWin,
    maxPulls: cfg.maxPulls,
    rounding: cfg.rounding,
  };
}

/** Dealer Streak (連莊) bonus faan */
export function getDealerBonusFaan(
  streakCount: number,
  cfg: LaZhuangConfig
): number {
  if (!cfg.enabled) return 0;
  const safeStreak = Math.max(0, Math.floor(Number(streakCount) || 0));
  if (cfg.mode === 'streak_2n_minus_1') {
    if (safeStreak <= 0) return 0;
    const step = Math.max(
      0,
      Number.isFinite(cfg.faanPerStreak) ? cfg.faanPerStreak : 2
    );
    return round2(Math.max(0, 1 + (safeStreak - 1) * step));
  }
  const dFaan = Math.max(0, Number.isFinite(cfg.dealerFaan) ? cfg.dealerFaan : 0);
  const sFaan = Math.max(
    0,
    Number.isFinite(cfg.faanPerStreak) ? cfg.faanPerStreak : 0
  );
  return round2(dFaan + safeStreak * sFaan);
}

function normalizeDirection(
  v: unknown,
  fallback: BonusDirection
): BonusDirection {
  if (v === 'collect_3' || v === 'pay_3' || v === 'one_to_one') return v;
  return fallback;
}

function normalizeUnitMode(v: unknown, fallback: BonusUnitMode): BonusUnitMode {
  if (v === 'flat' || v === 'per_faan') return v;
  return fallback;
}

function normalizeBonusConfig(input: unknown): BonusConfig {
  const base = cloneBonusConfig(DEFAULT_BONUS_CONFIG);
  if (!input || typeof input !== 'object') return base;
  const raw = input as {
    unitMode?: unknown;
    presets?: Partial<Record<BonusPresetId, Partial<BonusPresetConfig>>>;
  };
  const legacyUnitMode =
    raw.unitMode === 'flat' || raw.unitMode === 'per_faan'
      ? raw.unitMode
      : undefined;

  const presets = { ...base.presets };
  if (raw.presets && typeof raw.presets === 'object') {
    for (const id of BONUS_PRESET_ORDER) {
      const entry = raw.presets[id];
      if (!entry || typeof entry !== 'object') continue;
      const amt = Number(entry.amount);
      presets[id] = {
        amount:
          Number.isFinite(amt) && amt >= 0
            ? round2(amt)
            : base.presets[id].amount,
        direction: normalizeDirection(
          entry.direction,
          base.presets[id].direction
        ),
        unitMode: normalizeUnitMode(
          entry.unitMode,
          legacyUnitMode ?? base.presets[id].unitMode
        ),
      };
    }
  }
  return { presets };
}

function normalizeLaZhuangConfig(input: unknown): LaZhuangConfig {
  const base = cloneLaZhuangConfig(DEFAULT_LA_ZHUANG_CONFIG);
  if (!input || typeof input !== 'object') return base;
  const raw = input as Partial<Record<keyof LaZhuangConfig, unknown>>;
  const dealerFaan = Number(raw.dealerFaan);
  const faanPerStreak = Number(raw.faanPerStreak);
  const mode: StreakFormulaMode =
    raw.mode === 'streak_2n_minus_1' ? 'streak_2n_minus_1' : 'dealer_plus_2n';
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    mode,
    dealerFaan:
      Number.isFinite(dealerFaan) && dealerFaan >= 0
        ? round2(dealerFaan)
        : base.dealerFaan,
    faanPerStreak:
      Number.isFinite(faanPerStreak) && faanPerStreak >= 0
        ? round2(faanPerStreak)
        : base.faanPerStreak,
    applyWhenDealerLoses:
      typeof raw.applyWhenDealerLoses === 'boolean'
        ? raw.applyWhenDealerLoses
        : base.applyWhenDealerLoses,
    drawIncrementsStreak:
      typeof raw.drawIncrementsStreak === 'boolean'
        ? raw.drawIncrementsStreak
        : base.drawIncrementsStreak,
  };
}

function normalizeLaZhuangTabConfig(input: unknown): LaZhuangTabConfig {
  const base = cloneLaZhuangTabConfig(DEFAULT_LA_ZHUANG_TAB_CONFIG);
  if (!input || typeof input !== 'object') return base;
  const raw = input as Partial<Record<keyof LaZhuangTabConfig, unknown>>;
  const multiplier = Number(raw.multiplier);
  const maxPulls = Number(raw.maxPulls);
  const rounding: LaZhuangRounding =
    raw.rounding === 'nearest_int' || raw.rounding === 'ceil_int'
      ? raw.rounding
      : 'exact';
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    multiplier:
      Number.isFinite(multiplier) && multiplier >= 1
        ? round2(multiplier)
        : base.multiplier,
    kickHalf: typeof raw.kickHalf === 'boolean' ? raw.kickHalf : base.kickHalf,
    clearUnrelatedOnWin:
      typeof raw.clearUnrelatedOnWin === 'boolean'
        ? raw.clearUnrelatedOnWin
        : base.clearUnrelatedOnWin,
    maxPulls:
      Number.isFinite(maxPulls) && maxPulls >= 0
        ? Math.floor(maxPulls)
        : base.maxPulls,
    rounding,
  };
}

export function getBonusUnitAmount(
  amount: number,
  unitMode: BonusUnitMode,
  perFaan: number
): number {
  const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
  return unitMode === 'per_faan' ? round2(safe * perFaan) : round2(safe);
}

export function computeBonusDeltas(
  direction: BonusDirection,
  unitAmount: number,
  actorIdx: number,
  counterpartyIdx: number
): [number, number, number, number] {
  const u = round2(Math.max(0, unitAmount));
  const neg = u === 0 ? 0 : -u;
  const d: [number, number, number, number] = [0, 0, 0, 0];

  if (direction === 'collect_3') {
    const gain = round2(u * 3);
    for (let i = 0; i < 4; i++) {
      d[i] = i === actorIdx ? gain : neg;
    }
  } else if (direction === 'pay_3') {
    const loss = u === 0 ? 0 : -round2(u * 3);
    for (let i = 0; i < 4; i++) {
      d[i] = i === actorIdx ? loss : u;
    }
  } else {
    if (actorIdx !== counterpartyIdx) {
      d[actorIdx] = u;
      d[counterpartyIdx] = neg;
    }
  }
  return d;
}

export function getDefaultScoreState(): ScoreboardState {
  return {
    players: ['玩家 1', '玩家 2', '玩家 3', '玩家 4'],
    startingDealerIdx: 0,
    roundWindIdx: 0,
    dealerIdx: 0,
    laZhuang: 0,
    records: [],
    bonusConfig: cloneBonusConfig(DEFAULT_BONUS_CONFIG),
    laZhuangConfig: cloneLaZhuangConfig(DEFAULT_LA_ZHUANG_CONFIG),
    pendingTabs: createEmptyPendingTabs(),
    laZhuangTabConfig: cloneLaZhuangTabConfig(DEFAULT_LA_ZHUANG_TAB_CONFIG),
  };
}

export function getRoundWind(roundWindIdx: number): Wind {
  return WIND_ORDER[((roundWindIdx % 4) + 4) % 4];
}

export function getSeatWind(playerIdx: number, dealerIdx: number): Wind {
  return WIND_ORDER[(playerIdx - dealerIdx + 4) % 4];
}

export function computeTotals(
  records: RoundRecord[]
): [number, number, number, number] {
  const totals: [number, number, number, number] = [0, 0, 0, 0];
  for (const rec of records) {
    totals[0] = round2(totals[0] + (rec.deltas[0] ?? 0));
    totals[1] = round2(totals[1] + (rec.deltas[1] ?? 0));
    totals[2] = round2(totals[2] + (rec.deltas[2] ?? 0));
    totals[3] = round2(totals[3] + (rec.deltas[3] ?? 0));
  }
  return totals;
}

export function computeSettlement(
  names: [string, string, string, string],
  totals: [number, number, number, number]
): SettlementTransfer[] {
  const debtors: { idx: number; amt: number }[] = [];
  const creditors: { idx: number; amt: number }[] = [];

  for (let i = 0; i < 4; i++) {
    const t = round2(totals[i]);
    if (t < -0.005) debtors.push({ idx: i, amt: -t });
    else if (t > 0.005) creditors.push({ idx: i, amt: t });
  }

  debtors.sort((a, b) => b.amt - a.amt);
  creditors.sort((a, b) => b.amt - a.amt);

  const transfers: SettlementTransfer[] = [];
  let di = 0;
  let ci = 0;

  while (di < debtors.length && ci < creditors.length) {
    const d = debtors[di];
    const c = creditors[ci];
    const pay = round2(Math.min(d.amt, c.amt));
    if (pay > 0.005) {
      transfers.push({
        fromIdx: d.idx,
        toIdx: c.idx,
        fromName: names[d.idx],
        toName: names[c.idx],
        amount: pay,
      });
    }
    d.amt = round2(d.amt - pay);
    c.amt = round2(c.amt - pay);
    if (d.amt <= 0.005) di++;
    if (c.amt <= 0.005) ci++;
  }

  return transfers;
}

export function advanceRoundState(
  state: Pick<
    ScoreboardState,
    'roundWindIdx' | 'dealerIdx' | 'laZhuang' | 'startingDealerIdx'
  >,
  action: DealerAction
): Pick<ScoreboardState, 'roundWindIdx' | 'dealerIdx' | 'laZhuang'> {
  if (action === 'keep_same') {
    return {
      roundWindIdx: state.roundWindIdx,
      dealerIdx: state.dealerIdx,
      laZhuang: state.laZhuang,
    };
  }
  if (action === 'keep_streak') {
    return {
      roundWindIdx: state.roundWindIdx,
      dealerIdx: state.dealerIdx,
      laZhuang: state.laZhuang + 1,
    };
  }
  const nextDealer = (state.dealerIdx + 1) % 4;
  const wrapped = nextDealer === state.startingDealerIdx;
  return {
    roundWindIdx: wrapped ? (state.roundWindIdx + 1) % 4 : state.roundWindIdx,
    dealerIdx: nextDealer,
    laZhuang: 0,
  };
}

// localStorage sync helpers (hydration-safe, matches lib/rules.ts)
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

export function subscribeScoreState(callback: () => void) {
  listeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SCORE_STORAGE_KEY || event.key === null) callback();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

export function getScoreSnapshot(): string | null {
  try {
    return window.localStorage.getItem(SCORE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function clampIdx(v: unknown, fallback = 0): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 3) return fallback;
  return n;
}

export function parseScoreState(raw: string | null): ScoreboardState {
  if (!raw) return getDefaultScoreState();
  try {
    const parsed = JSON.parse(raw) as Partial<ScoreboardState>;
    const defaults = getDefaultScoreState();
    const players: [string, string, string, string] =
      Array.isArray(parsed.players) && parsed.players.length === 4
        ? [
            String(parsed.players[0] || defaults.players[0]),
            String(parsed.players[1] || defaults.players[1]),
            String(parsed.players[2] || defaults.players[2]),
            String(parsed.players[3] || defaults.players[3]),
          ]
        : defaults.players;
    return {
      players,
      startingDealerIdx: clampIdx(parsed.startingDealerIdx, 0),
      roundWindIdx: clampIdx(parsed.roundWindIdx, 0),
      dealerIdx: clampIdx(parsed.dealerIdx, 0),
      laZhuang: Math.max(0, Math.floor(Number(parsed.laZhuang) || 0)),
      records: Array.isArray(parsed.records) ? parsed.records : [],
      bonusConfig: normalizeBonusConfig(parsed.bonusConfig),
      laZhuangConfig: normalizeLaZhuangConfig(parsed.laZhuangConfig),
      pendingTabs: clonePendingTabs(parsed.pendingTabs),
      laZhuangTabConfig: normalizeLaZhuangTabConfig(parsed.laZhuangTabConfig),
    };
  } catch {
    return getDefaultScoreState();
  }
}

export function saveScoreState(next: ScoreboardState) {
  try {
    window.localStorage.setItem(SCORE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore restricted storage errors
  }
  notify();
}