export type Suit = 'm' | 'p' | 's' | 'z' | 'f';
export type RegularSuit = 'm' | 'p' | 's' | 'z';
export type Wind = 'E' | 'S' | 'W' | 'N';
export type MeldKind = 'chi' | 'pon' | 'open_kong' | 'closed_kong';
export type TileId = string; // e.g. 'm1'..'m9', 'p1'..'p9', 's1'..'s9', 'z1'..'z7', 'f1'..'f8'

export interface TileMeta {
  id: TileId;
  suit: Suit;
  rank: number;
  labelZh: string;
  suitZh: string;
  shortEn: string;
  colorClass: string;
  maxCopies: number;
}

export interface HandMeld {
  id: string;
  kind: MeldKind;
  tiles: TileId[];
}

export type DingType = 'none' | 'ding' | 'tian_ding' | 'di_ding' | 'ren_ding';
export type OpeningHand = 'none' | 'tian_di' | 'ren';

export interface HandContext {
  roundWind: Wind;
  seatWind: Wind;
  winMethod: 'discard' | 'self_draw';
  winTile: TileId | null;
  dealer: boolean;
  laZhuang: number; // 拉莊 n (2n)
  tailStreak: number; // 尾牌連摸 n (5 * 2^(n-1))
  dingType: DingType;
  jikSik: boolean; // 即食 (叮即)
  seaBottom: boolean; // 海底
  robKong: boolean; // 搶槓
  flowerDraw: boolean; // 花摸
  kongDraw: boolean; // 槓摸
  doubleWin: boolean; // 雙響
  tripleWin: boolean; // 三響
  openingHand: OpeningHand; // 天/地糊, 人糊
  sevenGrabOne: boolean; // 七搶一
  manualItems: Record<string, number>; // 手動特殊項 + 自訂番種
}

export interface HandData {
  concealedTiles: TileId[];
  melds: HandMeld[];
  flowers: TileId[];
  context: HandContext;
}

export const WIND_ORDER: Wind[] = ['E', 'S', 'W', 'N'];
export const WIND_LABELS: Record<Wind, { zh: string; en: string }> = {
  E: { zh: '東', en: 'E' },
  S: { zh: '南', en: 'S' },
  W: { zh: '西', en: 'W' },
  N: { zh: '北', en: 'N' },
};

const NUM_ZH = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR_ZH = ['', '東', '南', '西', '北', '中', '發', '白'];
const HONOR_EN = ['', 'E', 'S', 'W', 'N', 'C', 'F', 'B'];
const FLOWER_ZH = ['', '春', '夏', '秋', '冬', '梅', '蘭', '竹', '菊'];
const FLOWER_EN = ['', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'];

export const ALL_TILES: TileMeta[] = [
  ...Array.from({ length: 9 }, (_, i) => {
    const r = i + 1;
    return {
      id: `m${r}`,
      suit: 'm' as const,
      rank: r,
      labelZh: NUM_ZH[r],
      suitZh: '萬',
      shortEn: `${r}m`,
      colorClass: 'text-red-600',
      maxCopies: 4,
    };
  }),
  ...Array.from({ length: 9 }, (_, i) => {
    const r = i + 1;
    return {
      id: `p${r}`,
      suit: 'p' as const,
      rank: r,
      labelZh: String(r),
      suitZh: '筒',
      shortEn: `${r}p`,
      colorClass: 'text-blue-700',
      maxCopies: 4,
    };
  }),
  ...Array.from({ length: 9 }, (_, i) => {
    const r = i + 1;
    return {
      id: `s${r}`,
      suit: 's' as const,
      rank: r,
      labelZh: String(r),
      suitZh: '索',
      shortEn: `${r}s`,
      colorClass: 'text-emerald-700',
      maxCopies: 4,
    };
  }),
  ...Array.from({ length: 7 }, (_, i) => {
    const r = i + 1;
    const color =
      r === 5
        ? 'text-red-600'
        : r === 6
        ? 'text-emerald-700'
        : r === 7
        ? 'text-sky-700'
        : 'text-zinc-900';
    return {
      id: `z${r}`,
      suit: 'z' as const,
      rank: r,
      labelZh: HONOR_ZH[r],
      suitZh: '',
      shortEn: HONOR_EN[r],
      colorClass: color,
      maxCopies: 4,
    };
  }),
  ...Array.from({ length: 8 }, (_, i) => {
    const r = i + 1;
    return {
      id: `f${r}`,
      suit: 'f' as const,
      rank: r,
      labelZh: FLOWER_ZH[r],
      suitZh: r <= 4 ? String(r) : String(r - 4),
      shortEn: FLOWER_EN[r],
      colorClass: r <= 4 ? 'text-amber-700' : 'text-purple-700',
      maxCopies: 1,
    };
  }),
];

export const TILE_MAP: Record<TileId, TileMeta> = Object.fromEntries(
  ALL_TILES.map((t) => [t.id, t])
);

export const REGULAR_TILES: TileMeta[] = ALL_TILES.filter((t) => t.suit !== 'f');
export const FLOWER_TILES: TileMeta[] = ALL_TILES.filter((t) => t.suit === 'f');

const SUIT_RANK: Record<Suit, number> = { m: 0, p: 1, s: 2, z: 3, f: 4 };

export function parseTile(id: TileId): { suit: Suit; rank: number } {
  return { suit: id[0] as Suit, rank: Number(id.slice(1)) };
}

export function tileIndex(id: TileId): number {
  const { suit, rank } = parseTile(id);
  if (suit === 'm') return rank - 1;
  if (suit === 'p') return 9 + (rank - 1);
  if (suit === 's') return 18 + (rank - 1);
  if (suit === 'z') return 27 + (rank - 1);
  return -1;
}

export function indexToTileId(idx: number): TileId {
  if (idx < 9) return `m${idx + 1}`;
  if (idx < 18) return `p${idx - 9 + 1}`;
  if (idx < 27) return `s${idx - 18 + 1}`;
  return `z${idx - 27 + 1}`;
}

export function sortTiles(tiles: TileId[]): TileId[] {
  return [...tiles].sort((a, b) => {
    const ta = parseTile(a);
    const tb = parseTile(b);
    if (ta.suit !== tb.suit) return SUIT_RANK[ta.suit] - SUIT_RANK[tb.suit];
    return ta.rank - tb.rank;
  });
}

export function isSeatFlower(flowerId: TileId, seatWind: Wind): boolean {
  const { suit, rank } = parseTile(flowerId);
  if (suit !== 'f') return false;
  const seatNum = WIND_ORDER.indexOf(seatWind) + 1; // E=1, S=2, W=3, N=4
  return rank === seatNum || rank === seatNum + 4;
}

export function windToHonorIndex(wind: Wind): number {
  return 27 + WIND_ORDER.indexOf(wind); // z1=27..z4=30
}

export function getHandTileCounts(hand: HandData): Record<TileId, number> {
  const counts: Record<TileId, number> = {};
  for (const t of hand.concealedTiles) counts[t] = (counts[t] ?? 0) + 1;
  for (const m of hand.melds) {
    for (const t of m.tiles) counts[t] = (counts[t] ?? 0) + 1;
  }
  for (const f of hand.flowers) counts[f] = (counts[f] ?? 0) + 1;
  return counts;
}

export function getEffectiveTileCount(hand: HandData): number {
  return hand.concealedTiles.length + hand.melds.length * 3;
}

export function createEmptyContext(): HandContext {
  return {
    roundWind: 'E',
    seatWind: 'E',
    winMethod: 'discard',
    winTile: null,
    dealer: false,
    laZhuang: 0,
    tailStreak: 0,
    dingType: 'none',
    jikSik: false,
    seaBottom: false,
    robKong: false,
    flowerDraw: false,
    kongDraw: false,
    doubleWin: false,
    tripleWin: false,
    openingHand: 'none',
    sevenGrabOne: false,
    manualItems: {},
  };
}

export function createEmptyHand(): HandData {
  return {
    concealedTiles: [],
    melds: [],
    flowers: [],
    context: createEmptyContext(),
  };
}