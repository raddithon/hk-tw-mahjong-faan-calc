import { round2 } from './rules';
import { WIND_ORDER, type Wind } from './tiles';

export type RoundKind =
  | 'discard'
  | 'self_draw'
  | 'multi_win'
  | 'bao'
  | 'draw'
  | 'adjust';

export type DealerAction = 'pass' | 'keep_streak' | 'keep_same';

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
}

export interface PendingScoreDraft {
  id: number;
  faan: number;
  winMethod: 'discard' | 'self_draw';
  doubleWin: boolean;
  tripleWin: boolean;
  seatWind: Wind;
  summary: string;
}

export interface SettlementTransfer {
  fromIdx: number;
  toIdx: number;
  fromName: string;
  toName: string;
  amount: number;
}

export const SCORE_STORAGE_KEY = 'tw_mj_score_v1';

export function getDefaultScoreState(): ScoreboardState {
  return {
    players: ['玩家 1', '玩家 2', '玩家 3', '玩家 4'],
    startingDealerIdx: 0,
    roundWindIdx: 0,
    dealerIdx: 0,
    laZhuang: 0,
    records: [],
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