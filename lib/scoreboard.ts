import { round2 } from './rules';
import { WIND_ORDER, type Wind } from './tiles';

export type RoundKind =
  | 'discard'
  | 'self_draw'
  | 'multi_win'
  | 'bao'
  | 'draw'
  | 'bonus'
  | 'adjust';

export type DealerAction = 'pass' | 'keep_streak' | 'keep_same';

export type BonusPresetId =
  | 'closed_kong'
  | 'chase_hit'
  | 'chase_miss'
  | 'flower_set'
  | 'flower_1234';

export type BonusDirection = 'collect_3' | 'pay_3' | 'one_to_one';

export type BonusUnitMode = 'flat' | 'per_faan';

export interface BonusPresetConfig {
  amount: number;
  direction: BonusDirection;
}

export interface BonusConfig {
  unitMode: BonusUnitMode;
  presets: Record<BonusPresetId, BonusPresetConfig>;
}

export interface LaZhuangConfig {
  enabled: boolean;
  dealerFaan: number;
  faanPerStreak: number;
  applyWhenDealerLoses: boolean;
  drawIncrementsStreak: boolean;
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
  laZhuang: number;
  kind: RoundKind;
  loserIdx: number | null;
  winners: RoundWinnerEntry[];
  deltas: [number, number, number, number];
  note?: string;
  dealerAction: DealerAction;
  prevRoundWindIdx: number;
  prevDealerIdx: number;
  prevLaZhuang: number;
}

export interface ScoreboardState {
  players: [string, string, string, string];
  startingDealerIdx: number;
  roundWindIdx: number;
  dealerIdx: number;
  laZhuang: number;
  records: RoundRecord[];
  bonusConfig?: BonusConfig;
  laZhuangConfig?: LaZhuangConfig;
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

export const BONUS_PRESET_ORDER: BonusPresetId[] = [
  'closed_kong',
  'chase_hit',
  'chase_miss',
  'flower_set',
  'flower_1234',
];

export const DEFAULT_BONUS_CONFIG: BonusConfig = {
  unitMode: 'flat',
  presets: {
    closed_kong: { amount: 2, direction: 'collect_3' },
    chase_hit: { amount: 1, direction: 'collect_3' },
    chase_miss: { amount: 1, direction: 'collect_3' },
    flower_set: { amount: 5, direction: 'collect_3' },
    flower_1234: { amount: 2, direction: 'collect_3' },
  },
};

export const DEFAULT_LA_ZHUANG_CONFIG: LaZhuangConfig = {
  enabled: true,
  dealerFaan: 1,
  faanPerStreak: 2,
  applyWhenDealerLoses: true,
  drawIncrementsStreak: true,
};

export function cloneBonusConfig(cfg: BonusConfig): BonusConfig {
  return {
    unitMode: cfg.unitMode,
    presets: {
      closed_kong: { ...cfg.presets.closed_kong },
      chase_hit: { ...cfg.presets.chase_hit },
      chase_miss: { ...cfg.presets.chase_miss },
      flower_set: { ...cfg.presets.flower_set },
      flower_1234: { ...cfg.presets.flower_1234 },
    },
  };
}

export function cloneLaZhuangConfig(cfg: LaZhuangConfig): LaZhuangConfig {
  return {
    enabled: cfg.enabled,
    dealerFaan: cfg.dealerFaan,
    faanPerStreak: cfg.faanPerStreak,
    applyWhenDealerLoses: cfg.applyWhenDealerLoses,
    drawIncrementsStreak: cfg.drawIncrementsStreak,
  };
}

export function getDealerBonusFaan(
  laZhuang: number,
  cfg: LaZhuangConfig
): number {
  if (!cfg.enabled) return 0;
  const safeStreak = Math.max(0, Math.floor(Number(laZhuang) || 0));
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

function normalizeBonusConfig(input: unknown): BonusConfig {
  const base = cloneBonusConfig(DEFAULT_BONUS_CONFIG);
  if (!input || typeof input !== 'object') return base;
  const raw = input as {
    unitMode?: unknown;
    presets?: Partial<Record<BonusPresetId, Partial<BonusPresetConfig>>>;
  };
  const unitMode: BonusUnitMode =
    raw.unitMode === 'per_faan' ? 'per_faan' : 'flat';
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
      };
    }
  }
  return { unitMode, presets };
}

function normalizeLaZhuangConfig(input: unknown): LaZhuangConfig {
  const base = cloneLaZhuangConfig(DEFAULT_LA_ZHUANG_CONFIG);
  if (!input || typeof input !== 'object') return base;
  const raw = input as Partial<Record<keyof LaZhuangConfig, unknown>>;
  const dealerFaan = Number(raw.dealerFaan);
  const faanPerStreak = Number(raw.faanPerStreak);
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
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