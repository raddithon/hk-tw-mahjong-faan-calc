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

  // Try picking one orphan as the pair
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

function findConsecutivePungRuns(ranks: number[]): number[] {
  const unique = Array.from(new Set(ranks)).sort((a, b) => a - b);
  const runs: number[] = [];
  let cur = 0;
  for (let i = 0; i < unique.length; i++) {
    if (i > 0 && unique[i] === unique[i - 1] + 1) {
      cur++;
    } else {
      if (cur > 0) runs.push(cur);
      cur = 1;
    }
  }
  if (cur > 0) runs.push(cur);
  return runs;
}

function findBestMixedStepChain(
  chis: AnalyzedMeld[],
  step: number
): { len: number; allConcealed: boolean; groupIds: string[]; pure: boolean } {
  let bestLen = 0;
  let bestConcealed = false;
  let bestGroups: string[] = [];
  let bestPure = false;

  const sorted = [...chis].sort((a, b) => rankOf(a.start) - rankOf(b.start));

  function dfs(
    idx: number,
    chain: AnalyzedMeld[]
  ) {
    if (chain.length > bestLen) {
      bestLen = chain.length;
      bestConcealed = chain.every((m) => m.isConcealed);
      bestGroups = chain.map((m) => m.groupId);
      bestPure = new Set(chain.map((m) => suitOf(m.start))).size === 1;
    } else if (chain.length === bestLen && chain.length > 0) {
      const cAll = chain.every((m) => m.isConcealed);
      const isPure = new Set(chain.map((m) => suitOf(m.start))).size === 1;
      if ((cAll && !bestConcealed) || (cAll === bestConcealed && isPure && !bestPure)) {
        bestConcealed = cAll;
        bestGroups = chain.map((m) => m.groupId);
        bestPure = isPure;
      }
    }

    const lastRank = chain.length > 0 ? rankOf(chain[chain.length - 1].start) : -99;
    for (let i = idx; i < sorted.length; i++) {
      const curRank = rankOf(sorted[i].start);
      if (chain.length === 0 || curRank === lastRank + step) {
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
    pure: bestPure,
  };
}

function findBestMixedSeqPungs(
  items: { suit: 'm' | 'p' | 's'; rank: number; groupId: string; isEye: boolean }[]
): { len: number; usesEye: boolean; groupIds: string[]; suitCount: number } {
  let best = { len: 0, usesEye: false, groupIds: [] as string[], suitCount: 0 };

  function dfs(
    used: Set<number>,
    chain: typeof items
  ) {
    if (chain.length >= 3) {
      const suits = new Set(chain.map((x) => x.suit));
      const usesEye = chain.some((x) => x.isEye);
      if (
        suits.size >= 2 &&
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

  // Candidate scorer list
  const candidates: AnalysisResult[] = [];

  // Special 1: 嚦咕嚦咕 (8 pairs + 1 matching, no melds)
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

    // Suit/Honor bonuses
    const hasHonor = concealedCounts.slice(27).some((c) => c > 0);
    const suits = [0, 1, 2].filter((s) =>
      concealedCounts.slice(s * 9, s * 9 + 9).some((c) => c > 0)
    );
    if (!hasHonor) {
      addById(items, 'no_honor');
      if (hand.flowers.length === 0) addById(items, 'no_honor_flower');
    }
    if (suits.length === 0 && hasHonor) addById(items, 'all_honors');
    else if (suits.length === 1 && !hasHonor) addById(items, 'full_flush');
    else if (suits.length === 1 && hasHonor) addById(items, 'half_flush');
    else if (suits.length === 2) addById(items, 'missing_suit');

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
  if (hand.melds.length <= 1 && isThirteenOrphansCounts(concealedCounts, hand.melds.length)) {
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
    // Build win-tile placement variants (eye or concealed meld)
    const variants: {
      winSlot: 'none' | 'eye' | number;
    }[] = [];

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
          isConc =
            m.kind === 'chi' ? settings.winRunCountsAsConcealed : false;
        }
        const tiles =
          m.kind === 'pon'
            ? [indexToTileId(m.start), indexToTileId(m.start), indexToTileId(m.start)]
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
      if (isSingleWait) {
        addById(items, 'du_du');
      } else if (
        waitTiles &&
        waitTiles.length === 2 &&
        typeof variant.winSlot === 'number' &&
        decomp.melds[variant.winSlot]?.kind === 'pon'
      ) {
        addById(items, 'dui_peng');
      }

      // 將眼 (2/5/8 pair)
      if (
        eyeSuit !== 'z' &&
        (eyeRank === 2 || eyeRank === 5 || eyeRank === 8)
      ) {
        addById(items, 'jiang_yan');
      }

      // Suit & honor inventory
      const allSetsTiles: { idxs: number[]; isConcealed: boolean; groupId: string }[] = [
        ...allMelds.map((m) => ({
          idxs: m.tiles.map(tileIndex),
          isConcealed: m.isConcealed,
          groupId: m.groupId,
        })),
        { idxs: [eyeIdx, eyeIdx], isConcealed: true, groupId: 'eye' },
      ];
      const allFlatIdxs = allSetsTiles.flatMap((s) => s.idxs);
      const hasHonor = allFlatIdxs.some(isHonorIdx);
      const suitsUsed = new Set(
        allFlatIdxs.filter((i) => !isHonorIdx(i)).map(suitOf)
      );

      if (!hasHonor) {
        addById(items, 'no_honor');
        if (hand.flowers.length === 0) addById(items, 'no_honor_flower');
      }

      // 平糊 / 大平
      const allChi = chiMelds.length === 5;
      if (allChi) {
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

      if (
        suitsUsed.size > 0 &&
        !allFlatIdxs.some((i) => !isHonorIdx(i) && rankOf(i) === 5)
      ) {
        addById(items, 'no_five');
      }

      // Terminals / Simples / Full Garden
      if (!allFlatIdxs.some(isYaoIdx)) {
        addById(items, 'all_simples');
      }
      if (allFlatIdxs.every(isYaoIdx)) {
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
      const isKanKan =
        pungMelds.length === 5 &&
        concealedPungs.length === 5 &&
        (ctx.winMethod === 'self_draw' || variant.winSlot === 'eye' || variant.winSlot === 'none');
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
        const maxPure = Math.max(0, ...pureRuns);
        const maxWithEye =
          eyeSuit === s
            ? Math.max(0, ...findConsecutivePungRuns([...pRanks, eyeRank]))
            : maxPure;

        if (maxWithEye >= 3 && maxWithEye > maxPure) {
          addById(
            items,
            `small_seq_pung_${Math.min(6, maxWithEye)}`,
            1,
            sP.map((m) => m.groupId)
          );
        } else if (maxPure >= 3) {
          addById(
            items,
            `seq_pung_${Math.min(5, maxPure)}`,
            1,
            sP.map((m) => m.groupId)
          );
        } else {
          doubleTwoSeq += pureRuns.filter((l) => l === 2).length;
        }
      }
      if (doubleTwoSeq >= 2) addById(items, 'double_seq_pung_2');
      else if (doubleTwoSeq === 1) addById(items, 'seq_pung_2');

      // 3-suit sequential pungs
      const mixedSeqInputs = suitedPungs.map((m) => ({
        suit: suitOf(m.start) as 'm' | 'p' | 's',
        rank: rankOf(m.start),
        groupId: m.groupId,
        isEye: false,
      }));
      if (eyeSuit !== 'z') {
        mixedSeqInputs.push({
          suit: eyeSuit,
          rank: eyeRank,
          groupId: 'eye',
          isEye: true,
        });
      }
      const mixedSeq = findBestMixedSeqPungs(mixedSeqInputs);
      if (mixedSeq.len >= 3) {
        const clamped = Math.min(6, mixedSeq.len);
        if (mixedSeq.usesEye) {
          addById(items, `small_3s_seq_${clamped}`, 1, mixedSeq.groupIds);
        } else if (clamped <= 5) {
          addById(items, `p3s_seq_${clamped}`, 1, mixedSeq.groupIds);
        }
      }

      // Runs (順子類)
      // 1. Identical runs (一般高 / 雙般高 / 一色三/四同順)
      let doubleRunPairs = 0;
      const runExact = new Map<string, AnalyzedMeld[]>();
      for (const m of chiMelds) {
        const key = `${suitOf(m.start)}${rankOf(m.start)}`;
        runExact.set(key, [...(runExact.get(key) ?? []), m]);
      }
      for (const grp of runExact.values()) {
        const allConc = grp.every((m) => m.isConcealed);
        if (grp.length === 4) {
          addById(
            items,
            allConc ? 'an_pure_quad_run' : 'ming_pure_quad_run',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (grp.length === 3) {
          addById(
            items,
            allConc ? 'an_pure_triple_run' : 'ming_pure_triple_run',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (grp.length === 2) {
          doubleRunPairs++;
        }
      }
      if (doubleRunPairs >= 2) addById(items, 'shuang_ban_gao');
      else if (doubleRunPairs === 1) addById(items, 'yi_ban_gao');

      // 2. Same-rank across suits (相逢 / 三相逢 / 四同順 / 五同順 / 雙同順)
      const runByRank = new Map<number, AnalyzedMeld[]>();
      for (const m of chiMelds) {
        const rk = rankOf(m.start);
        runByRank.set(rk, [...(runByRank.get(rk) ?? []), m]);
      }
      let twoSuitSameRankCount = 0;
      for (const grp of runByRank.values()) {
        const suits = new Set(grp.map((m) => suitOf(m.start)));
        const allConc = grp.every((m) => m.isConcealed);
        if (grp.length >= 5 && suits.size >= 2) {
          addById(
            items,
            'five_same_run',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (grp.length === 4 && suits.size >= 2) {
          addById(
            items,
            allConc ? 'an_four_same_run' : 'ming_four_same_run',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (suits.size === 3) {
          addById(
            items,
            allConc ? 'an_san_xiang_feng' : 'ming_san_xiang_feng',
            1,
            grp.map((m) => m.groupId)
          );
        } else if (suits.size === 2) {
          twoSuitSameRankCount++;
        }
      }
      if (twoSuitSameRankCount >= 2) addById(items, 'double_same_run');
      else if (twoSuitSameRankCount === 1) addById(items, 'xiang_feng');

      // 3. 老少順
      let oldYoungRunCount = 0;
      for (const s of ['m', 'p', 's'] as const) {
        const c1 = chiMelds.filter(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 1
        ).length;
        const c7 = chiMelds.filter(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 7
        ).length;
        oldYoungRunCount += Math.min(c1, c7);
      }
      if (oldYoungRunCount >= 2) addById(items, 'double_old_young_run');
      else if (oldYoungRunCount === 1) addById(items, 'old_young_run');

      // 4. 清龍 / 雜龍
      let foundPureDragon = false;
      for (const s of ['m', 'p', 's'] as const) {
        const c1 = chiMelds.find(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 1
        );
        const c4 = chiMelds.find(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 4
        );
        const c7 = chiMelds.find(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 7
        );
        if (c1 && c4 && c7) {
          foundPureDragon = true;
          const grp = [c1, c4, c7];
          const allConc = grp.every((m) => m.isConcealed);
          addById(
            items,
            allConc ? 'an_pure_dragon' : 'ming_pure_dragon',
            1,
            grp.map((m) => m.groupId)
          );
          break;
        }
      }
      if (!foundPureDragon) {
        const sOrders: ('m' | 'p' | 's')[][] = [
          ['m', 'p', 's'],
          ['m', 's', 'p'],
          ['p', 'm', 's'],
          ['p', 's', 'm'],
          ['s', 'm', 'p'],
          ['s', 'p', 'm'],
        ];
        for (const [s1, s2, s3] of sOrders) {
          const c1 = chiMelds.find(
            (m) => suitOf(m.start) === s1 && rankOf(m.start) === 1
          );
          const c4 = chiMelds.find(
            (m) => suitOf(m.start) === s2 && rankOf(m.start) === 4
          );
          const c7 = chiMelds.find(
            (m) => suitOf(m.start) === s3 && rankOf(m.start) === 7
          );
          if (c1 && c4 && c7) {
            const grp = [c1, c4, c7];
            const allConc = grp.every((m) => m.isConcealed);
            addById(
              items,
              allConc ? 'an_mixed_dragon' : 'ming_mixed_dragon',
              1,
              grp.map((m) => m.groupId)
            );
            break;
          }
        }
      }

      // 5. Step chains (三/四/五步高) & +2 chains (連環套 / 清金門橋)
      const stepChain = findBestMixedStepChain(chiMelds, 1);
      if (stepChain.len >= 3) {
        const clamped = Math.min(5, stepChain.len);
        const prefix = stepChain.allConcealed ? 'an' : 'ming';
        const kind = stepChain.pure ? 'pure' : 'mixed';
        addById(
          items,
          `${prefix}_${kind}_step${clamped}`,
          1,
          stepChain.groupIds
        );
      }

      let foundBridge = false;
      for (const s of ['m', 'p', 's'] as const) {
        const b1 = chiMelds.find(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 1
        );
        const b3 = chiMelds.find(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 3
        );
        const b5 = chiMelds.find(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 5
        );
        const b7 = chiMelds.find(
          (m) => suitOf(m.start) === s && rankOf(m.start) === 7
        );
        if (b1 && b3 && b5 && b7) {
          foundBridge = true;
          const grp = [b1, b3, b5, b7];
          const allConc = grp.every((m) => m.isConcealed);
          addById(
            items,
            allConc ? 'an_golden_bridge' : 'ming_golden_bridge',
            1,
            grp.map((m) => m.groupId)
          );
          break;
        }
      }
      if (!foundBridge) {
        const plus2 = findBestMixedStepChain(chiMelds, 2);
        if (plus2.len >= 3) {
          addById(
            items,
            plus2.allConcealed ? 'an_chain' : 'ming_chain',
            1,
            plus2.groupIds
          );
        }
      }

      // 6. 四歸二/三/四, 八歸, 十二歸 (exclude kongs)
      const nonKongSets = allSetsTiles.filter((_, idx) => {
        if (idx >= allMelds.length) return true; // eye
        const mk = allMelds[idx].kind;
        return mk === 'chi' || mk === 'pon';
      });
      let guiCount = 0;
      for (let t = 0; t < 34; t++) {
        let occ = 0;
        const holdingSets: { isConcealed: boolean; groupId: string }[] = [];
        for (const s of nonKongSets) {
          const hits = s.idxs.filter((i) => i === t).length;
          if (hits > 0) {
            occ += hits;
            holdingSets.push({ isConcealed: s.isConcealed, groupId: s.groupId });
          }
        }
        if (occ === 4 && holdingSets.length >= 2) {
          guiCount++;
          const clampedSets = Math.min(4, holdingSets.length);
          const allConc = holdingSets.every((s) => s.isConcealed);
          const id = `${allConc ? 'an' : 'ming'}_four_in_${clampedSets}`;
          addById(
            items,
            id,
            1,
            holdingSets.map((s) => s.groupId).filter((g) => g !== 'eye')
          );
        }
      }
      if (guiCount >= 3) addById(items, 'twelve_gui');
      else if (guiCount === 2) addById(items, 'eight_gui');

      const totalFaan = round2(items.reduce((s, x) => s + x.subtotal, 0));
      let waitNote: string | null = null;
      if (isSingleWait) waitNote = '獨獨';
      else if (waitTiles && waitTiles.length > 1) {
        waitNote = `${waitTiles.length} 飛聴`;
      }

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
    const partial: BreakdownItem[] = [];
    addContextAndFlowers(partial, true);
    return {
      status: 'invalid',
      shape: null,
      effectiveCount,
      remaining: 0,
      totalFaan: round2(partial.reduce((s, x) => s + x.subtotal, 0)),
      items: partial,
      detectedEye: null,
      detectedMelds: userAnalyzedMelds,
      waitNote: null,
    };
  }

  candidates.sort((a, b) => b.totalFaan - a.totalFaan);
  return candidates[0];
}