import {
  getEffectiveTileCount,
  indexToTileId,
  isSeatFlower,
  parseTile,
  tileIndex,
  windToHonorIndex,
  type HandData,
  type MeldKind,
  type TileId,
} from './tiles';
import {
  getRuleSubtotal,
  round2,
  type CalcSettings,
  type RuleItem,
} from './rules';

export interface AnalyzedMeld {
  groupId: string; // matches HandMeld.id for user melds, or `c-${i}` for detected concealed melds
  kind: MeldKind;
  isConcealed: boolean;
  start: number; // tileIndex 0..33
  tiles: TileId[];
  source: 'exposed' | 'closed_kong' | 'concealed';
}

export interface BreakdownItem {
  rule: RuleItem;
  count: number;
  subtotal: number;
  highlightGroupIds: string[];
  detail?: string;
}

export interface AnalysisResult {
  status: 'incomplete' | 'invalid' | 'ok';
  shape: 'standard' | 'lik_ku' | 'sixteen_misc' | 'thirteen_orphans' | null;
  effectiveCount: number;
  remaining: number;
  totalFaan: number;
  items: BreakdownItem[];
  detectedEye: TileId[] | null;
  detectedMelds: AnalyzedMeld[];
  waitNote: string | null;
}

interface RawDecomp {
  eye: number;
  melds: { kind: 'chi' | 'pon'; start: number }[];
}

function suitOf(idx: number): 'm' | 'p' | 's' | 'z' {
  if (idx < 9) return 'm';
  if (idx < 18) return 'p';
  if (idx < 27) return 's';
  return 'z';
}

function rankOf(idx: number): number {
  if (idx < 27) return (idx % 9) + 1; // 1..9
  return idx - 27 + 1; // 1..7
}

function isTerminalIdx(idx: number): boolean {
  if (idx >= 27) return false;
  const r = idx % 9;
  return r === 0 || r === 8;
}

function isHonorIdx(idx: number): boolean {
  return idx >= 27;
}

function isYaoIdx(idx: number): boolean {
  return isTerminalIdx(idx) || isHonorIdx(idx);
}

function decomposeRegular(counts: number[], meldsNeeded: number): RawDecomp[] {
  const results: RawDecomp[] = [];
  const seen = new Set<string>();

  function search(
    arr: number[],
    need: number,
    acc: { kind: 'chi' | 'pon'; start: number }[],
    eye: number
  ) {
    if (need === 0) {
      const key = `${eye}|${acc
        .map((m) => `${m.kind}${m.start}`)
        .sort()
        .join(',')}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ eye, melds: acc.slice() });
      }
      return;
    }

    let first = -1;
    for (let i = 0; i < 34; i++) {
      if (arr[i] > 0) {
        first = i;
        break;
      }
    }
    if (first === -1) return;

    if (arr[first] >= 3) {
      arr[first] -= 3;
      acc.push({ kind: 'pon', start: first });
      search(arr, need - 1, acc, eye);
      acc.pop();
      arr[first] += 3;
    }

    if (first < 27) {
      const r = first % 9;
      if (r <= 6 && arr[first + 1] > 0 && arr[first + 2] > 0) {
        arr[first] -= 1;
        arr[first + 1] -= 1;
        arr[first + 2] -= 1;
        acc.push({ kind: 'chi', start: first });
        search(arr, need - 1, acc, eye);
        acc.pop();
        arr[first] += 1;
        arr[first + 1] += 1;
        arr[first + 2] += 1;
      }
    }
  }

  for (let i = 0; i < 34; i++) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      search(counts, meldsNeeded, [], i);
      counts[i] += 2;
    }
  }
  return results;
}

function isLikKuCounts(counts: number[]): boolean {
  let pairs = 0;
  let total = 0;
  for (let i = 0; i < 34; i++) {
    if (counts[i] === 1) return false;
    pairs += Math.floor(counts[i] / 2);
    total += counts[i];
  }
  return total === 17 && pairs === 8;
}

function isSixteenMiscCounts(counts: number[]): boolean {
  let total = 0;
  let pairCount = 0;
  for (let i = 0; i < 34; i++) {
    total += counts[i];
    if (counts[i] > 2) return false;
    if (counts[i] === 2) pairCount++;
  }
  if (total !== 17 || pairCount !== 1) return false;

  for (let s = 0; s < 3; s++) {
    const ranks: number[] = [];
    for (let r = 0; r < 9; r++) {
      if (counts[s * 9 + r] > 0) ranks.push(r + 1);
    }
    for (let i = 1; i < ranks.length; i++) {
      if (ranks[i] - ranks[i - 1] < 3) return false;
    }
  }
  return true;
}

const ORPHAN_INDICES = [
  0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33,
];

function isThirteenOrphansCounts(
  counts: number[],
  existingMeldsCount: number
): boolean {
  if (existingMeldsCount > 1) return false;
  for (const idx of ORPHAN_INDICES) {
    if (counts[idx] < 1) return false;
  }
  const rem = counts.slice();
  for (const idx of ORPHAN_INDICES) rem[idx] -= 1;

  for (const eyeIdx of ORPHAN_INDICES) {
    if (rem[eyeIdx] < 1) continue;
    rem[eyeIdx] -= 1;
    const leftover = rem.reduce((a, b) => a + b, 0);
    if (existingMeldsCount === 1 && leftover === 0) return true;
    if (existingMeldsCount === 0 && leftover === 3) {
      for (let i = 0; i < 34; i++) {
        if (rem[i] === 3) return true;
      }
      for (let i = 0; i < 27; i++) {
        const r = i % 9;
        if (r <= 6 && rem[i] === 1 && rem[i + 1] === 1 && rem[i + 2] === 1) {
          return true;
        }
      }
    }
    rem[eyeIdx] += 1;
  }
  return false;
}

function isWinningCounts(counts: number[], existingMeldsCount: number): boolean {
  const meldsNeeded = 5 - existingMeldsCount;
  if (meldsNeeded < 0) return false;
  if (decomposeRegular(counts.slice(), meldsNeeded).length > 0) return true;
  if (existingMeldsCount === 0) {
    if (isLikKuCounts(counts)) return true;
    if (isSixteenMiscCounts(counts)) return true;
  }
  if (existingMeldsCount <= 1 && isThirteenOrphansCounts(counts, existingMeldsCount)) {
    return true;
  }
  return false;
}

function longestConsecutiveRanks(ranks: number[]): number {
  const unique = Array.from(new Set(ranks)).sort((a, b) => a - b);
  let best = 0;
  let cur = 0;
  for (let i = 0; i < unique.length; i++) {
    if (i > 0 && unique[i] === unique[i - 1] + 1) {
      cur++;
    } else {
      cur = 1;
    }
    if (cur > best) best = cur;
  }
  return best;
}

function findConsecutivePungRuns(ranks: number[]): { start: number; len: number }[] {
  const unique = Array.from(new Set(ranks)).sort((a, b) => a - b);
  const runs: { start: number; len: number }[] = [];
  let start = 0;
  let cur = 0;
  for (let i = 0; i < unique.length; i++) {
    if (i > 0 && unique[i] === unique[i - 1] + 1) {
      cur++;
    } else {
      if (cur > 0) runs.push({ start, len: cur });
      start = unique[i];
      cur = 1;
    }
  }
  if (cur > 0) runs.push({ start, len: cur });
  return runs;
}

function findBestDragon(
  chis: AnalyzedMeld[],
  pureOnly: boolean
): { found: boolean; allConcealed: boolean; groupIds: string[]; suit?: 'm' | 'p' | 's' } {
  const r1 = chis.filter((m) => rankOf(m.start) === 1);
  const r4 = chis.filter((m) => rankOf(m.start) === 4);
  const r7 = chis.filter((m) => rankOf(m.start) === 7);

  let best: { found: boolean; allConcealed: boolean; groupIds: string[]; suit?: 'm' | 'p' | 's' } = {
    found: false,
    allConcealed: false,
    groupIds: [],
  };

  for (const a of r1) {
    for (const b of r4) {
      if (b.groupId === a.groupId) continue;
      for (const c of r7) {
        if (c.groupId === a.groupId || c.groupId === b.groupId) continue;
        const sa = suitOf(a.start);
        const sb = suitOf(b.start);
        const sc = suitOf(c.start);
        const suits = new Set([sa, sb, sc]);
        if (pureOnly && suits.size !== 1) continue;
        if (!pureOnly && suits.size !== 3) continue; // 雜龍 requires 3 different suits
        const allConc = a.isConcealed && b.isConcealed && c.isConcealed;
        if (!best.found || (allConc && !best.allConcealed)) {
          best = {
            found: true,
            allConcealed: allConc,
            groupIds: [a.groupId, b.groupId, c.groupId],
            suit: pureOnly ? (sa as 'm' | 'p' | 's') : undefined,
          };
          if (allConc) return best;
        }
      }
    }
  }
  return best;
}

function findBestStepChain(
  chis: AnalyzedMeld[],
  step: number,
  mode: 'pure' | 'mixed'
): { len: number; allConcealed: boolean; groupIds: string[] } {
  let bestLen = 0;
  let bestConcealed = false;
  let bestGroups: string[] = [];

  const sorted = [...chis].sort((a, b) => rankOf(a.start) - rankOf(b.start));

  function dfs(idx: number, chain: AnalyzedMeld[]) {
    if (chain.length >= 3) {
      const suitCount = new Set(chain.map((m) => suitOf(m.start))).size;
      const matchesMode = mode === 'pure' ? suitCount === 1 : suitCount >= 2;
      if (matchesMode) {
        const cAll = chain.every((m) => m.isConcealed);
        if (
          chain.length > bestLen ||
          (chain.length === bestLen && cAll && !bestConcealed)
        ) {
          bestLen = chain.length;
          bestConcealed = cAll;
          bestGroups = chain.map((m) => m.groupId);
        }
      }
    }

    const lastRank = chain.length > 0 ? rankOf(chain[chain.length - 1].start) : -99;
    for (let i = idx; i < sorted.length; i++) {
      const curRank = rankOf(sorted[i].start);
      if (chain.length === 0 || curRank === lastRank + step) {
        if (
          mode === 'pure' &&
          chain.length > 0 &&
          suitOf(sorted[i].start) !== suitOf(chain[0].start)
        ) {
          continue;
        }
        chain.push(sorted[i]);
        dfs(i + 1, chain);
        chain.pop();
      }
    }
  }

  dfs(0, []);
  return {
    len: bestLen,
    allConcealed: bestConcealed,
    groupIds: bestGroups,
  };
}

function findBestThreeSuitSeqPungs(
  items: { suit: 'm' | 'p' | 's'; rank: number; groupId: string; isEye: boolean }[]
): { len: number; usesEye: boolean; groupIds: string[]; suitCount: number } {
  let best = { len: 0, usesEye: false, groupIds: [] as string[], suitCount: 0 };

  function dfs(used: Set<number>, chain: typeof items) {
    if (chain.length >= 3) {
      const suits = new Set(chain.map((x) => x.suit));
      const usesEye = chain.some((x) => x.isEye);
      if (
        suits.size === 3 &&
        (chain.length > best.len ||
          (chain.length === best.len && !usesEye && best.usesEye))
      ) {
        best = {
          len: chain.length,
          usesEye,
          groupIds: chain.filter((x) => !x.isEye).map((x) => x.groupId),
          suitCount: suits.size,
        };
      }
    }
    const last = chain[chain.length - 1];
    for (let i = 0; i < items.length; i++) {
      if (used.has(i)) continue;
      const cand = items[i];
      if (!last || (cand.rank === last.rank + 1 && cand.suit !== last.suit)) {
        used.add(i);
        chain.push(cand);
        dfs(used, chain);
        chain.pop();
        used.delete(i);
      }
    }
  }

  dfs(new Set(), []);
  return best;
}

export function analyzeHand(
  hand: HandData,
  rules: RuleItem[],
  settings: CalcSettings
): AnalysisResult {
  const ruleMap = new Map<string, RuleItem>();
  for (const rule of rules) {
    ruleMap.set(rule.id, rule);
  }

  const effectiveCount = getEffectiveTileCount(hand);
  const remaining = 17 - effectiveCount;
  const ctx = hand.context;
  const hasOpenMeld = hand.melds.some((m) => m.kind !== 'closed_kong');
  const isMenQing = !hasOpenMeld;

  function ruleFaanOf(id: string): number {
    const rule = ruleMap.get(id);
    return rule && rule.enabled ? rule.faan : 0;
  }

  function addById(
    target: BreakdownItem[],
    id: string,
    count = 1,
    highlightGroupIds: string[] = [],
    detail?: string
  ) {
    if (count <= 0) return;
    const rule = ruleMap.get(id);
    if (!rule || !rule.enabled) return;
    const subtotal = getRuleSubtotal(rule, count);
    if (subtotal === 0 && rule.faan === 0) return;
    target.push({ rule, count, subtotal, highlightGroupIds, detail });
  }

  function addContextAndFlowers(
    target: BreakdownItem[],
    suppressMenQingBonus: boolean
  ) {
    // Flowers
    const seatFlowers = hand.flowers.filter((f) =>
      isSeatFlower(f, ctx.seatWind)
    ).length;
    const hasSeasons = [1, 2, 3, 4].every((r) => hand.flowers.includes(`f${r}`));
    const hasPlants = [5, 6, 7, 8].every((r) => hand.flowers.includes(`f${r}`));
    const flowerSets = (hasSeasons ? 1 : 0) + (hasPlants ? 1 : 0);

    if (hand.flowers.length === 0) {
      addById(target, 'no_flower');
    } else if (hand.flowers.length === 8) {
      addById(target, 'eight_flowers');
    } else {
      if (flowerSets > 0) {
        addById(target, 'one_set_flower', flowerSets);
      }
      if (seatFlowers > 0) {
        addById(target, 'right_flower', seatFlowers);
      }
      const flowerTileCount = settings.stackFlowerWithSeat
        ? hand.flowers.length
        : hand.flowers.length - seatFlowers;
      if (flowerTileCount > 0) {
        addById(target, 'flower_tile', flowerTileCount);
      }
    }

    if (ctx.sevenGrabOne) addById(target, 'seven_grab_one');

    // Kongs
    const kongMelds = hand.melds.filter(
      (m) => m.kind === 'open_kong' || m.kind === 'closed_kong'
    );
    if (kongMelds.length > 0) {
      addById(
        target,
        'kong',
        kongMelds.length,
        kongMelds.map((m) => m.id)
      );
    }

    // Dealer
    if (ctx.dealer) addById(target, 'dealer');
    if (ctx.laZhuang > 0) {
      addById(target, 'la_zhuang', ctx.laZhuang, [], `2×${ctx.laZhuang}`);
    }

    // Opening hands
    if (ctx.openingHand === 'tian_di') addById(target, 'tian_di_hu');
    if (ctx.openingHand === 'ren') addById(target, 'ren_hu');

    // Ding / MenQing / Self-Draw combinations
    const wantDing = ctx.dingType === 'ding';
    const wantMenDing =
      !suppressMenQingBonus && isMenQing && wantDing && settings.mergeMenDing;
    const wantMenMo =
      !suppressMenQingBonus && isMenQing && ctx.winMethod === 'self_draw';

    if (wantMenDing) {
      addById(target, 'men_ding');
    } else {
      if (ctx.dingType === 'ding') addById(target, 'ding');
      if (ctx.dingType === 'tian_ding') addById(target, 'tian_ding');
      if (ctx.dingType === 'di_ding') addById(target, 'di_ding');
      if (ctx.dingType === 'ren_ding') addById(target, 'ren_ding');
    }

    if (wantMenMo && !settings.stackMenMo) {
      addById(target, 'men_mo');
    } else {
      if (!suppressMenQingBonus && isMenQing && !wantMenDing) {
        addById(target, 'men_qing');
      }
      if (ctx.winMethod === 'self_draw') {
        addById(target, 'self_draw');
      }
      if (wantMenMo && settings.stackMenMo) {
        addById(target, 'men_mo');
      }
    }

    if (ctx.jikSik) addById(target, 'jik_sik');
    if (ctx.seaBottom) addById(target, 'sea_bottom');
    if (ctx.robKong) addById(target, 'rob_kong');
    if (ctx.flowerDraw) addById(target, 'flower_draw');
    if (ctx.kongDraw) addById(target, 'kong_draw');
    if (ctx.tailStreak > 0) {
      addById(
        target,
        'tail_streak',
        ctx.tailStreak,
        [],
        `n=${ctx.tailStreak}`
      );
    }
    if (ctx.winMethod === 'discard') {
      if (ctx.doubleWin) addById(target, 'double_win');
      if (ctx.tripleWin) addById(target, 'triple_win');
    }

    // Manual & custom items
    for (const rule of rules) {
      if (!rule.enabled) continue;
      if (rule.source !== 'manual' && !rule.isCustom) continue;
      const cnt = ctx.manualItems[rule.id] ?? 0;
      if (cnt > 0) {
        addById(target, rule.id, cnt);
      }
    }
  }

  // Incomplete or overfull
  if (effectiveCount !== 17) {
    const partial: BreakdownItem[] = [];
    addContextAndFlowers(partial, true);
    const totalFaan = round2(partial.reduce((s, x) => s + x.subtotal, 0));
    return {
      status: 'incomplete',
      shape: null,
      effectiveCount,
      remaining,
      totalFaan,
      items: partial,
      detectedEye: null,
      detectedMelds: [],
      waitNote: null,
    };
  }

  const concealedCounts = new Array<number>(34).fill(0);
  for (const t of hand.concealedTiles) {
    const idx = tileIndex(t);
    if (idx >= 0) concealedCounts[idx]++;
  }

  const userAnalyzedMelds: AnalyzedMeld[] = hand.melds.map((m) => {
    const sortedIdxs = m.tiles.map(tileIndex).sort((a, b) => a - b);
    return {
      groupId: m.id,
      kind: m.kind,
      isConcealed: m.kind === 'closed_kong',
      start: sortedIdxs[0],
      tiles: m.tiles.slice(),
      source: m.kind === 'closed_kong' ? 'closed_kong' : 'exposed',
    };
  });

  // Compute total counts for wait validity
  const totalCounts = concealedCounts.slice();
  for (const m of hand.melds) {
    for (const t of m.tiles) {
      const idx = tileIndex(t);
      if (idx >= 0) totalCounts[idx]++;
    }
  }

  let waitTiles: number[] | null = null;
  const winIdx = ctx.winTile ? tileIndex(ctx.winTile) : -1;
  if (winIdx >= 0 && concealedCounts[winIdx] > 0) {
    waitTiles = [];
    const base = concealedCounts.slice();
    base[winIdx] -= 1;
    for (let t = 0; t < 34; t++) {
      if (t !== winIdx && totalCounts[t] >= 4) continue;
      base[t] += 1;
      if (isWinningCounts(base, hand.melds.length)) {
        waitTiles.push(t);
      }
      base[t] -= 1;
    }
  }
  const isSingleWait =
    waitTiles !== null && waitTiles.length === 1 && waitTiles[0] === winIdx;

  const candidates: AnalysisResult[] = [];

  // Special 1: 嚦咕嚦咕 (8 pairs + 1 matching triplet, no melds)
  if (hand.melds.length === 0 && isLikKuCounts(concealedCounts)) {
    const items: BreakdownItem[] = [];
    addContextAndFlowers(items, false);
    addById(items, 'lik_ku');
    if (isSingleWait) addById(items, 'du_du');

    const hasAllDragons =
      concealedCounts[31] >= 2 &&
      concealedCounts[32] >= 2 &&
      concealedCounts[33] >= 2;
    const hasAllWinds =
      concealedCounts[27] >= 2 &&
      concealedCounts[28] >= 2 &&
      concealedCounts[29] >= 2 &&
      concealedCounts[30] >= 2;
    if (hasAllDragons) addById(items, 'dragon_lik_ku');
    if (hasAllWinds) addById(items, 'wind_lik_ku');

    // 三色同對
    let samePairColors = 0;
    for (let r = 0; r < 9; r++) {
      if (
        concealedCounts[r] >= 2 &&
        concealedCounts[9 + r] >= 2 &&
        concealedCounts[18 + r] >= 2
      ) {
        samePairColors++;
      }
    }
    if (samePairColors > 0) addById(items, 'three_color_pair', samePairColors);

    // 三連對..八連對
    let maxSeqPairs = 0;
    for (let s = 0; s < 3; s++) {
      const ranks: number[] = [];
      for (let r = 0; r < 9; r++) {
        if (concealedCounts[s * 9 + r] >= 2) ranks.push(r + 1);
      }
      maxSeqPairs = Math.max(maxSeqPairs, longestConsecutiveRanks(ranks));
    }
    if (maxSeqPairs >= 3) {
      const clamped = Math.min(8, maxSeqPairs);
      addById(items, `seq_pair_${clamped}`);
    }

    const likKuIdxs: number[] = [];
    for (let i = 0; i < 34; i++) {
      for (let k = 0; k < concealedCounts[i]; k++) likKuIdxs.push(i);
    }
    const hasHonor = concealedCounts.slice(27).some((c) => c > 0);
    const suits = [0, 1, 2].filter((s) =>
      concealedCounts.slice(s * 9, s * 9 + 9).some((c) => c > 0)
    );
    const allYao = likKuIdxs.every(isYaoIdx);

    if (!hasHonor) {
      addById(items, 'no_honor');
      if (hand.flowers.length === 0) addById(items, 'no_honor_flower');
    }
    if (suits.length === 0 && hasHonor) addById(items, 'all_honors');
    else if (suits.length === 1 && !hasHonor) addById(items, 'full_flush');
    else if (suits.length === 1 && hasHonor) addById(items, 'half_flush');
    else if (suits.length === 2) addById(items, 'missing_suit');

    if (!likKuIdxs.some(isYaoIdx)) {
      addById(items, 'all_simples');
    }
    if (allYao) {
      if (hasHonor && likKuIdxs.some(isTerminalIdx)) {
        addById(items, 'mixed_terminals');
      } else if (!hasHonor) {
        addById(items, 'pure_terminals');
      }
    } else if (
      suits.length > 0 &&
      !likKuIdxs.some((i) => !isHonorIdx(i) && rankOf(i) === 5)
    ) {
      addById(items, 'no_five');
    }

    const totalFaan = round2(items.reduce((s, x) => s + x.subtotal, 0));
    candidates.push({
      status: 'ok',
      shape: 'lik_ku',
      effectiveCount,
      remaining: 0,
      totalFaan,
      items,
      detectedEye: null,
      detectedMelds: [],
      waitNote: isSingleWait ? '單吊／獨獨' : null,
    });
  }

  // Special 2: 十六不搭
  if (hand.melds.length === 0 && isSixteenMiscCounts(concealedCounts)) {
    const items: BreakdownItem[] = [];
    addContextAndFlowers(items, false);
    addById(items, 'sixteen_misc');

    const suitRanks = [0, 1, 2].map((s) => {
      const rs: number[] = [];
      for (let r = 0; r < 9; r++) {
        if (concealedCounts[s * 9 + r] > 0) rs.push(r + 1);
      }
      return rs;
    });
    if (
      suitRanks.every((rs) => rs.length === 3) &&
      suitRanks[0].join(',') === suitRanks[1].join(',') &&
      suitRanks[1].join(',') === suitRanks[2].join(',')
    ) {
      addById(items, 'misc_three_suit');
    } else if (
      new Set([...suitRanks[0], ...suitRanks[1], ...suitRanks[2]]).size === 9
    ) {
      addById(items, 'misc_dragon');
    }

    const totalFaan = round2(items.reduce((s, x) => s + x.subtotal, 0));
    candidates.push({
      status: 'ok',
      shape: 'sixteen_misc',
      effectiveCount,
      remaining: 0,
      totalFaan,
      items,
      detectedEye: null,
      detectedMelds: [],
      waitNote: null,
    });
  }

  // Special 3: 十三么
  if (
    hand.melds.length <= 1 &&
    isThirteenOrphansCounts(concealedCounts, hand.melds.length)
  ) {
    const items: BreakdownItem[] = [];
    addContextAndFlowers(items, false);
    addById(items, 'thirteen_orphans');
    const totalFaan = round2(items.reduce((s, x) => s + x.subtotal, 0));
    candidates.push({
      status: 'ok',
      shape: 'thirteen_orphans',
      effectiveCount,
      remaining: 0,
      totalFaan,
      items,
      detectedEye: null,
      detectedMelds: userAnalyzedMelds,
      waitNote: null,
    });
  }

  // Standard 5 melds + 1 eye decompositions
  const regularDecomps = decomposeRegular(
    concealedCounts.slice(),
    5 - hand.melds.length
  );

  for (const decomp of regularDecomps) {
    const variants: { winSlot: 'none' | 'eye' | number }[] = [];

    if (winIdx >= 0) {
      if (decomp.eye === winIdx) variants.push({ winSlot: 'eye' });
      decomp.melds.forEach((m, idx) => {
        if (m.kind === 'pon' && m.start === winIdx) {
          variants.push({ winSlot: idx });
        } else if (
          m.kind === 'chi' &&
          (winIdx === m.start || winIdx === m.start + 1 || winIdx === m.start + 2)
        ) {
          variants.push({ winSlot: idx });
        }
      });
    }
    if (variants.length === 0) variants.push({ winSlot: 'none' });

    for (const variant of variants) {
      const concealedAnalyzed: AnalyzedMeld[] = decomp.melds.map((m, idx) => {
        let isConc = true;
        if (ctx.winMethod === 'discard' && variant.winSlot === idx) {
          isConc = m.kind === 'chi' ? settings.winRunCountsAsConcealed : false;
        }
        const tiles =
          m.kind === 'pon'
            ? [
                indexToTileId(m.start),
                indexToTileId(m.start),
                indexToTileId(m.start),
              ]
            : [
                indexToTileId(m.start),
                indexToTileId(m.start + 1),
                indexToTileId(m.start + 2),
              ];
        return {
          groupId: `c-${idx}`,
          kind: m.kind,
          isConcealed: isConc,
          start: m.start,
          tiles,
          source: 'concealed',
        };
      });

      const allMelds = [...userAnalyzedMelds, ...concealedAnalyzed];
      const chiMelds = allMelds.filter((m) => m.kind === 'chi');
      const pungMelds = allMelds.filter((m) => m.kind !== 'chi');
      const eyeIdx = decomp.eye;
      const eyeSuit = suitOf(eyeIdx);
      const eyeRank = rankOf(eyeIdx);
      const items: BreakdownItem[] = [];

      addContextAndFlowers(items, false);

      // All exposed (全求人 / 半求人)
      if (
        userAnalyzedMelds.length === 5 &&
        userAnalyzedMelds.every((m) => m.kind !== 'closed_kong')
      ) {
        addById(
          items,
          ctx.winMethod === 'discard' ? 'quan_qiu_ren' : 'ban_qiu_ren'
        );
      }

      // Single / Dual-pair wait
      let waitNote: string | null = null;
      const isDuiPeng =
        !isSingleWait &&
        waitTiles !== null &&
        waitTiles.length === 2 &&
        waitTiles.includes(decomp.eye) &&
        typeof variant.winSlot === 'number' &&
        decomp.melds[variant.winSlot]?.kind === 'pon';

      if (isSingleWait) {
        addById(items, 'du_du');
        waitNote = '單吊／獨獨';
      } else if (isDuiPeng) {
        addById(items, 'dui_peng');
        waitNote = '對碰';
      }

      // 將眼 (2/5/8 pair)
      if (
        eyeSuit !== 'z' &&
        (eyeRank === 2 || eyeRank === 5 || eyeRank === 8)
      ) {
        addById(items, 'jiang_yan');
      }

      // Suit & honor inventory
      const allSetsTiles: {
        idxs: number[];
        isConcealed: boolean;
        groupId: string;
      }[] = [
        ...allMelds.map((m) => ({
          idxs: m.tiles.map(tileIndex),
          isConcealed: m.isConcealed,
          groupId: m.groupId,
        })),
        { idxs: [eyeIdx, eyeIdx], isConcealed: true, groupId: 'eye' },
      ];
      const allFlatIdxs = allSetsTiles.flatMap((s) => s.idxs);
      const hasHonor = allFlatIdxs.some(isHonorIdx);
      const allYao = allFlatIdxs.every(isYaoIdx);
      const suitsUsed = new Set(
        allFlatIdxs.filter((i) => !isHonorIdx(i)).map(suitOf)
      );

      if (!hasHonor) {
        addById(items, 'no_honor');
        if (hand.flowers.length === 0) addById(items, 'no_honor_flower');
      }

      // 平糊 / 大平
      if (chiMelds.length === 5) {
        const pingOk = settings.strictPingHu
          ? !hasHonor && ctx.winMethod === 'discard' && !isSingleWait
          : true;
        if (pingOk) {
          if (!hasHonor && hand.flowers.length === 0) {
            addById(items, 'da_ping');
          } else {
            addById(items, 'ping_hu');
          }
        }
      }

      // Dragons & Winds
      const dragonPungs = pungMelds.filter(
        (m) => m.start >= 31 && m.start <= 33
      );
      const windPungs = pungMelds.filter(
        (m) => m.start >= 27 && m.start <= 30
      );
      const eyeIsDragon = eyeIdx >= 31 && eyeIdx <= 33;
      const eyeIsWind = eyeIdx >= 27 && eyeIdx <= 30;

      let bigDragon = false;
      if (dragonPungs.length === 3) {
        bigDragon = true;
        addById(
          items,
          'big_three_dragons',
          1,
          dragonPungs.map((m) => m.groupId)
        );
      } else if (dragonPungs.length === 2 && eyeIsDragon) {
        bigDragon = true;
        addById(
          items,
          'small_three_dragons',
          1,
          dragonPungs.map((m) => m.groupId)
        );
      }
      if ((!bigDragon || settings.stackDragonWithBig) && dragonPungs.length > 0) {
        addById(
          items,
          'honor_dragon',
          dragonPungs.length,
          dragonPungs.map((m) => m.groupId)
        );
      }

      if (windPungs.length === 4) {
        addById(
          items,
          'big_four_winds',
          1,
          windPungs.map((m) => m.groupId)
        );
      } else if (windPungs.length === 3 && eyeIsWind) {
        addById(
          items,
          'small_four_winds',
          1,
          windPungs.map((m) => m.groupId)
        );
      } else if (windPungs.length === 3) {
        addById(
          items,
          'big_three_winds',
          1,
          windPungs.map((m) => m.groupId)
        );
      } else if (windPungs.length === 2 && eyeIsWind) {
        addById(
          items,
          'small_three_winds',
          1,
          windPungs.map((m) => m.groupId)
        );
      }

      // 正字 (seat wind + round wind)
      const seatIdx = windToHonorIndex(ctx.seatWind);
      const roundIdx = windToHonorIndex(ctx.roundWind);
      const seatMeld = windPungs.find((m) => m.start === seatIdx);
      const roundMeld = windPungs.find((m) => m.start === roundIdx);
      const rightWindCount = (seatMeld ? 1 : 0) + (roundMeld ? 1 : 0);
      if (rightWindCount > 0) {
        const gIds = Array.from(
          new Set(
            [seatMeld?.groupId, roundMeld?.groupId].filter(
              (v): v is string => Boolean(v)
            )
          )
        );
        addById(items, 'right_wind', rightWindCount, gIds);
      }

      // Flush & missing suit & no five
      if (suitsUsed.size === 0 && hasHonor) {
        addById(items, 'all_honors');
      } else if (suitsUsed.size === 1 && !hasHonor) {
        addById(items, 'full_flush');
      } else if (suitsUsed.size === 1 && hasHonor) {
        addById(items, 'half_flush');
      } else if (suitsUsed.size === 2) {
        addById(items, 'missing_suit');
      }

      // Exclude 缺五 on pure/mixed terminal hands (allYao already implies no 5s)
      if (
        suitsUsed.size > 0 &&
        !allYao &&
        !allFlatIdxs.some((i) => !isHonorIdx(i) && rankOf(i) === 5)
      ) {
        addById(items, 'no_five');
      }

      // Terminals / Simples / Full Garden
      if (!allFlatIdxs.some(isYaoIdx)) {
        addById(items, 'all_simples');
      }
      if (allYao) {
        if (hasHonor && allFlatIdxs.some(isTerminalIdx)) {
          addById(items, 'mixed_terminals');
        } else if (!hasHonor) {
          addById(items, 'pure_terminals');
        }
      } else if (allSetsTiles.every((s) => s.idxs.some(isYaoIdx))) {
        if (hasHonor) addById(items, 'mixed_outside');
        else addById(items, 'pure_outside');
      }

      for (let targetRank = 1; targetRank <= 9; targetRank++) {
        const pureMatch = allSetsTiles.every((s) =>
          s.idxs.some((i) => !isHonorIdx(i) && rankOf(i) === targetRank)
        );
        if (pureMatch && !hasHonor) {
          addById(items, 'pure_man_ting', 1, [], String(targetRank));
          break;
        }
        const mixedMatch = allSetsTiles.every((s) =>
          s.idxs.some(
            (i) => isHonorIdx(i) || (!isHonorIdx(i) && rankOf(i) === targetRank)
          )
        );
        if (mixedMatch && hasHonor) {
          addById(items, 'mixed_man_ting', 1, [], String(targetRank));
          break;
        }
      }

      // Five / Seven Doors
      const hasM = allMelds.some((m) => suitOf(m.start) === 'm');
      const hasP = allMelds.some((m) => suitOf(m.start) === 'p');
      const hasS = allMelds.some((m) => suitOf(m.start) === 's');
      const hasW = windPungs.length > 0;
      const hasD = dragonPungs.length > 0;
      const catInMelds = [hasM, hasP, hasS, hasW, hasD].filter(Boolean).length;
      const catWithEye = [
        hasM || eyeSuit === 'm',
        hasP || eyeSuit === 'p',
        hasS || eyeSuit === 's',
        hasW || eyeIsWind,
        hasD || eyeIsDragon,
      ].filter(Boolean).length;
      const hasBothFlowerGroups =
        hand.flowers.some((f) => parseTile(f).rank <= 4) &&
        hand.flowers.some((f) => parseTile(f).rank >= 5);

      if (catInMelds === 5) {
        addById(
          items,
          hasBothFlowerGroups ? 'big_seven_doors' : 'big_five_doors'
        );
      } else if (catWithEye === 5) {
        addById(
          items,
          hasBothFlowerGroups ? 'small_seven_doors' : 'small_five_doors'
        );
      }

      // Pungs: 對對糊 / 坎坎糊 / 暗刻
      const concealedPungs = pungMelds.filter((m) => m.isConcealed);
      // Avoid false 坎坎糊 when winning by discard without marking winTile
      const isKanKan =
        pungMelds.length === 5 &&
        concealedPungs.length === 5 &&
        (ctx.winMethod === 'self_draw' ||
          (winIdx >= 0 && variant.winSlot === 'eye'));
      if (isKanKan) {
        addById(
          items,
          'kan_kan_hu',
          1,
          pungMelds.map((m) => m.groupId)
        );
      } else if (pungMelds.length === 5) {
        addById(
          items,
          'all_pungs',
          1,
          pungMelds.map((m) => m.groupId)
        );
      }
      if (!isKanKan && concealedPungs.length >= 2) {
        const clamped = Math.min(5, concealedPungs.length);
        addById(
          items,
          `an_ke_${clamped}`,
          1,
          concealedPungs.map((m) => m.groupId)
        );
      }

      // Same-rank pungs & old/young pungs
      const suitedPungs = pungMelds.filter((m) => suitOf(m.start) !== 'z');
      const rankGroups = new Map<number, AnalyzedMeld[]>();
      for (const m of suitedPungs) {
        const r = rankOf(m.start);
        rankGroups.set(r, [...(rankGroups.get(r) ?? []), m]);
      }
      let twoSamePungGroups = 0;
      for (const [rk, grp] of rankGroups.entries()) {
        if (grp.length === 3) {
          addById(
            items,
            'same_pung_3',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (grp.length === 2) {
          const grpSuits = new Set(grp.map((m) => suitOf(m.start)));
          if (eyeSuit !== 'z' && eyeRank === rk && !grpSuits.has(eyeSuit)) {
            addById(
              items,
              'small_same_pung_3',
              1,
              grp.map((m) => m.groupId)
            );
          } else {
            twoSamePungGroups++;
          }
        }
      }
      if (twoSamePungGroups >= 2) {
        addById(items, 'double_same_pung');
      } else if (twoSamePungGroups === 1) {
        addById(items, 'same_pung_2');
      }

      // 老少刻
      let oldYoungPungCount = 0;
      for (const s of ['m', 'p', 's'] as const) {
        const sP = suitedPungs.filter((m) => suitOf(m.start) === s);
        const c1 = sP.filter((m) => rankOf(m.start) === 1).length;
        const c9 = sP.filter((m) => rankOf(m.start) === 9).length;
        oldYoungPungCount += Math.min(c1, c9);
      }
      if (oldYoungPungCount >= 2) addById(items, 'double_old_young_pung');
      else if (oldYoungPungCount === 1) addById(items, 'old_young_pung');

      // Same-suit sequential pungs
      let doubleTwoSeq = 0;
      for (const s of ['m', 'p', 's'] as const) {
        const sP = suitedPungs.filter((m) => suitOf(m.start) === s);
        if (sP.length === 0) continue;
        const pRanks = sP.map((m) => rankOf(m.start));
        const pureRuns = findConsecutivePungRuns(pRanks);
        const extRuns =
          eyeSuit === s
            ? findConsecutivePungRuns([...pRanks, eyeRank])
            : pureRuns;

        let usedEyeExtension = false;
        const matchedRuns: { start: number; len: number; isSmall: boolean }[] = [];

        if (eyeSuit === s) {
          const extContainingEye = extRuns.find(
            (run) => eyeRank >= run.start && eyeRank < run.start + run.len
          );
          if (extContainingEye && extContainingEye.len >= 3) {
            const overlapsLongerOrEqualPure = pureRuns.some(
              (pr) =>
                pr.start >= extContainingEye.start &&
                pr.start + pr.len <= extContainingEye.start + extContainingEye.len &&
                pr.len >= extContainingEye.len
            );
            if (!overlapsLongerOrEqualPure) {
              usedEyeExtension = true;
              matchedRuns.push({ ...extContainingEye, isSmall: true });
            }
          }
        }

        for (const pr of pureRuns) {
          if (
            usedEyeExtension &&
            matchedRuns.some(
              (mr) =>
                mr.isSmall && pr.start >= mr.start && pr.start + pr.len <= mr.start + mr.len
            )
          ) {
            continue;
          }
          if (pr.len >= 3) {
            matchedRuns.push({ ...pr, isSmall: false });
          } else if (pr.len === 2) {
            doubleTwoSeq++;
          }
        }

        for (const mr of matchedRuns) {
          const gIds = sP
            .filter(
              (m) =>
                rankOf(m.start) >= mr.start &&
                rankOf(m.start) < mr.start + mr.len
            )
            .map((m) => m.groupId);
          if (mr.isSmall) {
            addById(items, `small_seq_pung_${Math.min(6, mr.len)}`, 1, gIds);
          } else {
            addById(items, `seq_pung_${Math.min(5, mr.len)}`, 1, gIds);
          }
        }
      }
      if (doubleTwoSeq >= 2) {
        addById(items, 'double_seq_pung_2');
      } else if (doubleTwoSeq === 1) {
        addById(items, 'seq_pung_2');
      }

      // Three-suit sequential pungs (三色連刻)
      const seqPungItems: {
        suit: 'm' | 'p' | 's';
        rank: number;
        groupId: string;
        isEye: boolean;
      }[] = suitedPungs.map((m) => ({
        suit: suitOf(m.start) as 'm' | 'p' | 's',
        rank: rankOf(m.start),
        groupId: m.groupId,
        isEye: false,
      }));
      if (eyeSuit !== 'z') {
        seqPungItems.push({
          suit: eyeSuit,
          rank: eyeRank,
          groupId: 'eye',
          isEye: true,
        });
      }
      const best3s = findBestThreeSuitSeqPungs(seqPungItems);
      if (best3s.len >= 3 && best3s.suitCount === 3) {
        if (best3s.usesEye) {
          addById(
            items,
            `small_3s_seq_${Math.min(6, best3s.len)}`,
            1,
            best3s.groupIds
          );
        } else {
          addById(
            items,
            `p3s_seq_${Math.min(5, best3s.len)}`,
            1,
            best3s.groupIds
          );
        }
      }

      // Identical runs (一般高 / 一色三同順 / 一色四同順 / 雙般高)
      const exactRunGroups = new Map<number, AnalyzedMeld[]>();
      for (const m of chiMelds) {
        exactRunGroups.set(m.start, [...(exactRunGroups.get(m.start) ?? []), m]);
      }
      let twoIdenticalGroups = 0;
      const twoIdenticalIds: string[] = [];
      for (const grp of exactRunGroups.values()) {
        if (grp.length === 4) {
          const allConc = grp.every((m) => m.isConcealed);
          addById(
            items,
            allConc ? 'an_pure_quad_run' : 'ming_pure_quad_run',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (grp.length === 3) {
          const allConc = grp.every((m) => m.isConcealed);
          addById(
            items,
            allConc ? 'an_pure_triple_run' : 'ming_pure_triple_run',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (grp.length === 2) {
          twoIdenticalGroups++;
          twoIdenticalIds.push(...grp.map((m) => m.groupId));
        }
      }
      if (twoIdenticalGroups >= 2) {
        addById(items, 'shuang_ban_gao', 1, twoIdenticalIds);
      } else if (twoIdenticalGroups === 1) {
        addById(items, 'yi_ban_gao', 1, twoIdenticalIds);
      }

      // Same-rank runs across suits (相逢 / 三相逢 / 四同順 / 五同順 / 雙同順)
      const rankRunGroups = new Map<number, AnalyzedMeld[]>();
      for (const m of chiMelds) {
        const rk = rankOf(m.start);
        rankRunGroups.set(rk, [...(rankRunGroups.get(rk) ?? []), m]);
      }
      let twoSuitSameRunGroups = 0;
      const twoSuitSameRunIds: string[] = [];
      for (const grp of rankRunGroups.values()) {
        const bySuit = new Map<'m' | 'p' | 's', AnalyzedMeld[]>();
        for (const m of grp) {
          const s = suitOf(m.start) as 'm' | 'p' | 's';
          bySuit.set(s, [...(bySuit.get(s) ?? []), m]);
        }
        const suitCount = bySuit.size;
        if (suitCount < 2) continue;

        if (grp.length === 5) {
          addById(
            items,
            'five_same_run',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (grp.length === 4) {
          const allConc = grp.every((m) => m.isConcealed);
          addById(
            items,
            allConc ? 'an_four_same_run' : 'ming_four_same_run',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (suitCount === 3) {
          const ms = bySuit.get('m')!;
          const ps = bySuit.get('p')!;
          const ss = bySuit.get('s')!;
          let foundConc = false;
          let pickedIds: string[] = [ms[0].groupId, ps[0].groupId, ss[0].groupId];
          for (const a of ms) {
            for (const b of ps) {
              for (const c of ss) {
                if (a.isConcealed && b.isConcealed && c.isConcealed) {
                  foundConc = true;
                  pickedIds = [a.groupId, b.groupId, c.groupId];
                  break;
                }
              }
              if (foundConc) break;
            }
            if (foundConc) break;
          }
          addById(
            items,
            foundConc ? 'an_san_xiang_feng' : 'ming_san_xiang_feng',
            1,
            pickedIds
          );
        } else {
          twoSuitSameRunGroups++;
          twoSuitSameRunIds.push(...grp.map((m) => m.groupId));
        }
      }
      if (twoSuitSameRunGroups >= 2) {
        addById(items, 'double_same_run', 1, twoSuitSameRunIds);
      } else if (twoSuitSameRunGroups === 1) {
        addById(items, 'xiang_feng', 1, twoSuitSameRunIds);
      }

      // Dragons (清龍 / 雜龍)
      const pureDragon = findBestDragon(chiMelds, true);
      if (pureDragon.found) {
        addById(
          items,
          pureDragon.allConcealed ? 'an_pure_dragon' : 'ming_pure_dragon',
          1,
          pureDragon.groupIds
        );
      } else {
        const mixedDragon = findBestDragon(chiMelds, false);
        if (mixedDragon.found) {
          addById(
            items,
            mixedDragon.allConcealed ? 'an_mixed_dragon' : 'ming_mixed_dragon',
            1,
            mixedDragon.groupIds
          );
        }
      }

      // 老少順 (exclude 1 pair of 123+789 in the suit already used by 清龍)
      let oldYoungRunCount = 0;
      for (const s of ['m', 'p', 's'] as const) {
        const sChis = chiMelds.filter((m) => suitOf(m.start) === s);
        let c1 = sChis.filter((m) => rankOf(m.start) === 1).length;
        let c7 = sChis.filter((m) => rankOf(m.start) === 7).length;
        if (pureDragon.found && pureDragon.suit === s) {
          c1 = Math.max(0, c1 - 1);
          c7 = Math.max(0, c7 - 1);
        }
        oldYoungRunCount += Math.min(c1, c7);
      }
      if (oldYoungRunCount >= 2) addById(items, 'double_old_young_run');
      else if (oldYoungRunCount === 1) addById(items, 'old_young_run');

      // Step chains (步高: step = 1)
      const pureStep = findBestStepChain(chiMelds, 1, 'pure');
      const mixedStep = findBestStepChain(chiMelds, 1, 'mixed');
      const pureStepId =
        pureStep.len >= 3
          ? `${pureStep.allConcealed ? 'an' : 'ming'}_pure_step${Math.min(5, pureStep.len)}`
          : null;
      const mixedStepId =
        mixedStep.len >= 3
          ? `${mixedStep.allConcealed ? 'an' : 'ming'}_mixed_step${Math.min(5, mixedStep.len)}`
          : null;

      if (pureStepId && mixedStepId) {
        if (ruleFaanOf(pureStepId) >= ruleFaanOf(mixedStepId)) {
          addById(items, pureStepId, 1, pureStep.groupIds);
        } else {
          addById(items, mixedStepId, 1, mixedStep.groupIds);
        }
      } else if (pureStepId) {
        addById(items, pureStepId, 1, pureStep.groupIds);
      } else if (mixedStepId) {
        addById(items, mixedStepId, 1, mixedStep.groupIds);
      }

      // +2 Chains (連環套 / 清金門橋: step = 2)
      const pureChain = findBestStepChain(chiMelds, 2, 'pure');
      const mixedChain = findBestStepChain(chiMelds, 2, 'mixed');
      const pureChainId =
        pureChain.len >= 3
          ? pureChain.allConcealed
            ? 'an_golden_bridge'
            : 'ming_golden_bridge'
          : null;
      const mixedChainId =
        mixedChain.len >= 3
          ? mixedChain.allConcealed
            ? 'an_chain'
            : 'ming_chain'
          : null;

      if (pureChainId && mixedChainId) {
        if (ruleFaanOf(pureChainId) >= ruleFaanOf(mixedChainId)) {
          addById(items, pureChainId, 1, pureChain.groupIds);
        } else {
          addById(items, mixedChainId, 1, mixedChain.groupIds);
        }
      } else if (pureChainId) {
        addById(items, pureChainId, 1, pureChain.groupIds);
      } else if (mixedChainId) {
        addById(items, mixedChainId, 1, mixedChain.groupIds);
      }

      // 四歸二 / 四歸三 / 四歸四 / 八歸 / 十二歸 (non-kong sets only)
      const nonKongSets: {
        idxs: number[];
        isConcealed: boolean;
        groupId: string;
      }[] = [
        ...allMelds
          .filter((m) => m.kind !== 'open_kong' && m.kind !== 'closed_kong')
          .map((m) => ({
            idxs: m.tiles.map(tileIndex),
            isConcealed: m.isConcealed,
            groupId: m.groupId,
          })),
        { idxs: [eyeIdx, eyeIdx], isConcealed: true, groupId: 'eye' },
      ];

      const fourInfos: {
        setsCount: number;
        allConc: boolean;
        gIds: string[];
      }[] = [];
      for (let t = 0; t < 27; t++) {
        let totalInNonKong = 0;
        let setsCount = 0;
        let allConc = true;
        const gIds: string[] = [];
        for (const s of nonKongSets) {
          const hits = s.idxs.filter((x) => x === t).length;
          if (hits > 0) {
            totalInNonKong += hits;
            setsCount++;
            if (!s.isConcealed) allConc = false;
            if (s.groupId !== 'eye') gIds.push(s.groupId);
          }
        }
        if (totalInNonKong === 4 && setsCount >= 2 && setsCount <= 4) {
          fourInfos.push({ setsCount, allConc, gIds });
        }
      }

      if (fourInfos.length >= 3 && fourInfos.every((f) => f.setsCount === 2)) {
        addById(
          items,
          'twelve_gui',
          1,
          Array.from(new Set(fourInfos.flatMap((f) => f.gIds)))
        );
      } else if (
        fourInfos.length === 2 &&
        fourInfos.every((f) => f.setsCount === 2)
      ) {
        addById(
          items,
          'eight_gui',
          1,
          Array.from(new Set(fourInfos.flatMap((f) => f.gIds)))
        );
      } else {
        for (const f of fourInfos) {
          const prefix = f.allConc ? 'an' : 'ming';
          addById(items, `${prefix}_four_in_${f.setsCount}`, 1, f.gIds);
        }
      }

      const totalFaan = round2(items.reduce((s, x) => s + x.subtotal, 0));
      candidates.push({
        status: 'ok',
        shape: 'standard',
        effectiveCount,
        remaining: 0,
        totalFaan,
        items,
        detectedEye: [indexToTileId(eyeIdx), indexToTileId(eyeIdx)],
        detectedMelds: allMelds,
        waitNote,
      });
    }
  }

  if (candidates.length === 0) {
    return {
      status: 'invalid',
      shape: null,
      effectiveCount,
      remaining: 0,
      totalFaan: 0,
      items: [],
      detectedEye: null,
      detectedMelds: [],
      waitNote: null,
    };
  }

  // Pick the highest-scoring valid decomposition
  candidates.sort((a, b) => b.totalFaan - a.totalFaan);
  return candidates[0];
}