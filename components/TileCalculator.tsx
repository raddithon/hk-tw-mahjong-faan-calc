'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MahjongTile } from '@/components/MahjongTile';
import {
  ALL_TILES,
  FLOWER_TILES,
  indexToTileId,
  sortTiles,
  TILE_MAP,
  tileIndex,
  WIND_LABELS,
  WIND_ORDER,
  type DingType,
  type HandContext,
  type HandData,
  type HandMeld,
  type TileId,
} from '@/lib/tiles';
import { analyzeHand } from '@/lib/analyzer';
import {
  round2,
  type CalcSettings,
  type Lang,
  type RuleItem,
} from '@/lib/rules';
import type { PendingScoreDraft } from '@/lib/scoreboard';

type SimpleMode = 'concealed' | 'open';

interface TileCalculatorProps {
  lang: Lang;
  rules: RuleItem[];
  settings: CalcSettings;
  hand: HandData;
  onChangeHand: (next: HandData) => void;
  onClearHand: () => void;
  onOpenSetup: () => void;
  onSendToScore?: (draft: PendingScoreDraft) => void;
}

const SUIT_ROWS = [
  { key: 'm', zh: '萬', en: 'Wan', tiles: ALL_TILES.filter((t) => t.suit === 'm') },
  { key: 'p', zh: '筒', en: 'Dot', tiles: ALL_TILES.filter((t) => t.suit === 'p') },
  { key: 's', zh: '索', en: 'Bam', tiles: ALL_TILES.filter((t) => t.suit === 's') },
  { key: 'z', zh: '字', en: 'Hon', tiles: ALL_TILES.filter((t) => t.suit === 'z') },
  { key: 'f', zh: '花', en: 'Flw', tiles: FLOWER_TILES },
] as const;

function getTileVisualKey(id: TileId): string {
  const meta = TILE_MAP[id];
  if (!meta) return id;
  if (meta.suit === 'z' || meta.suit === 'f') return meta.labelZh;
  return id;
}

function tileDisplayName(id: TileId): string {
  const meta = TILE_MAP[id];
  return meta ? `${meta.labelZh}${meta.suitZh ?? ''}` : id;
}

/** Auto-group flat exposed tiles into valid chi / pon / open_kong melds. */
function decomposeExposedTiles(tiles: TileId[]): {
  melds: HandMeld[];
  leftover: TileId[];
} {
  if (tiles.length === 0) return { melds: [], leftover: [] };

  const counts = new Array<number>(34).fill(0);
  for (const id of tiles) {
    const idx = tileIndex(id);
    if (idx >= 0) counts[idx]++;
  }

  let nodes = 0;
  function findExact(
    arr: number[],
    acc: { kind: 'chi' | 'pon' | 'open_kong'; idxs: number[] }[]
  ): { kind: 'chi' | 'pon' | 'open_kong'; idxs: number[] }[] | null {
    if (++nodes > 600) return null;
    let first = -1;
    for (let i = 0; i < 34; i++) {
      if (arr[i] > 0) {
        first = i;
        break;
      }
    }
    if (first === -1) return acc.slice();

    if (arr[first] === 4) {
      arr[first] -= 4;
      acc.push({ kind: 'open_kong', idxs: [first, first, first, first] });
      const res = findExact(arr, acc);
      if (res) return res;
      acc.pop();
      arr[first] += 4;
    }

    if (arr[first] >= 3) {
      arr[first] -= 3;
      acc.push({ kind: 'pon', idxs: [first, first, first] });
      const res = findExact(arr, acc);
      if (res) return res;
      acc.pop();
      arr[first] += 3;
    }

    if (
      first < 27 &&
      first % 9 <= 6 &&
      arr[first + 1] > 0 &&
      arr[first + 2] > 0
    ) {
      arr[first] -= 1;
      arr[first + 1] -= 1;
      arr[first + 2] -= 1;
      acc.push({ kind: 'chi', idxs: [first, first + 1, first + 2] });
      const res = findExact(arr, acc);
      if (res) return res;
      acc.pop();
      arr[first] += 1;
      arr[first + 1] += 1;
      arr[first + 2] += 1;
    }

    return null;
  }

  const exact = findExact(counts.slice(), []);
  if (exact) {
    return {
      melds: exact.map((m, i) => ({
        id: `open-${m.kind}-${m.idxs.join('_')}-${i}`,
        kind: m.kind,
        tiles: m.idxs.map(indexToTileId),
      })),
      leftover: [],
    };
  }

  // Fallback greedy pass while the player is still tapping a partial meld
  const gCounts = counts.slice();
  const greedyMelds: HandMeld[] = [];
  const leftover: TileId[] = [];
  let gi = 0;

  for (let i = 0; i < 34; i++) {
    while (gCounts[i] === 4) {
      gCounts[i] -= 4;
      greedyMelds.push({
        id: `open-open_kong-${i}-${gi++}`,
        kind: 'open_kong',
        tiles: [i, i, i, i].map(indexToTileId),
      });
    }
    while (gCounts[i] >= 3) {
      gCounts[i] -= 3;
      greedyMelds.push({
        id: `open-pon-${i}-${gi++}`,
        kind: 'pon',
        tiles: [i, i, i].map(indexToTileId),
      });
    }
    while (
      i < 27 &&
      i % 9 <= 6 &&
      gCounts[i] > 0 &&
      gCounts[i + 1] > 0 &&
      gCounts[i + 2] > 0
    ) {
      gCounts[i]--;
      gCounts[i + 1]--;
      gCounts[i + 2]--;
      greedyMelds.push({
        id: `open-chi-${i}-${gi++}`,
        kind: 'chi',
        tiles: [i, i + 1, i + 2].map(indexToTileId),
      });
    }
  }

  for (let i = 0; i < 34; i++) {
    for (let k = 0; k < gCounts[i]; k++) {
      leftover.push(indexToTileId(i));
    }
  }

  return { melds: greedyMelds, leftover };
}

export function TileCalculator({
  lang,
  rules,
  settings,
  hand,
  onChangeHand,
  onClearHand,
  onOpenSetup,
  onSendToScore,
}: TileCalculatorProps) {
  const isZh = lang === 'zh-HK';
  const [mode, setMode] = useState<SimpleMode>('concealed');
  const [markingWin, setMarkingWin] = useState(false);
  const [exposedTiles, setExposedTiles] = useState<TileId[]>(() =>
    sortTiles(
      hand.melds
        .filter((m) => m.kind !== 'closed_kong')
        .flatMap((m) => m.tiles)
    )
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [activeHighlightRule, setActiveHighlightRule] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const noticeTimer = useRef<number | null>(null);
  const copiedTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    };
  }, []);

  const closedKongs = useMemo(
    () => hand.melds.filter((m) => m.kind === 'closed_kong'),
    [hand.melds]
  );

  const { melds: openMelds, leftover: exposedLeftover } = useMemo(
    () => decomposeExposedTiles(exposedTiles),
    [exposedTiles]
  );

  const counts = useMemo(() => {
    const c: Record<TileId, number> = {};
    for (const t of hand.concealedTiles) c[t] = (c[t] ?? 0) + 1;
    for (const m of closedKongs) {
      for (const t of m.tiles) c[t] = (c[t] ?? 0) + 1;
    }
    for (const t of exposedTiles) c[t] = (c[t] ?? 0) + 1;
    for (const f of hand.flowers) c[f] = (c[f] ?? 0) + 1;
    return c;
  }, [hand.concealedTiles, hand.flowers, closedKongs, exposedTiles]);

  const effectiveCount =
    hand.concealedTiles.length +
    closedKongs.length * 3 +
    openMelds.length * 3 +
    exposedLeftover.length;
  const remaining = Math.max(0, 17 - effectiveCount);
  const hasLeftover = exposedLeftover.length > 0;

  const concealedQuads = useMemo(() => {
    const c: Record<TileId, number> = {};
    for (const id of hand.concealedTiles) c[id] = (c[id] ?? 0) + 1;
    return Object.keys(c).filter((id) => c[id] >= 4);
  }, [hand.concealedTiles]);

  const analysis = useMemo(
    () => analyzeHand(hand, rules, settings),
    [hand, rules, settings]
  );

  const manualRules = useMemo(
    () => rules.filter((r) => r.enabled && (r.source === 'manual' || r.isCustom)),
    [rules]
  );

  const activeHighlightGroups = useMemo(() => {
    if (!activeHighlightRule) return new Set<string>();
    const match = analysis.items.find((i) => i.rule.id === activeHighlightRule);
    return new Set(match?.highlightGroupIds ?? []);
  }, [activeHighlightRule, analysis.items]);

  function toast(msg: string) {
    setNotice(msg);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2200);
  }

  function updateContext(patch: Partial<HandContext>) {
    onChangeHand({
      ...hand,
      context: { ...hand.context, ...patch },
    });
  }

  function applyExposedTiles(nextRaw: TileId[]) {
    const nextSorted = sortTiles(nextRaw);
    const { melds: nextOpen } = decomposeExposedTiles(nextSorted);
    setExposedTiles(nextSorted);
    onChangeHand({
      ...hand,
      melds: [...closedKongs, ...nextOpen],
    });
  }

  function handleTileClick(tileId: TileId) {
    const meta = TILE_MAP[tileId];
    if (!meta) return;

    // Flowers always route straight to 花牌區
    if (meta.suit === 'f') {
      if (hand.flowers.includes(tileId)) {
        toast(isZh ? `已有「${meta.labelZh}」` : `${meta.labelZh} already added`);
        return;
      }
      onChangeHand({
        ...hand,
        flowers: sortTiles([...hand.flowers, tileId]),
      });
      return;
    }

    if ((counts[tileId] ?? 0) >= 4) {
      toast(isZh ? '同一張牌最多 4 張' : 'Max 4 copies per tile');
      return;
    }

    if (mode === 'concealed') {
      if (effectiveCount >= 17) {
        toast(isZh ? '手牌已滿 17 張' : 'Hand already has 17 tiles');
        return;
      }
      onChangeHand({
        ...hand,
        concealedTiles: sortTiles([...hand.concealedTiles, tileId]),
      });
      return;
    }

    // Open mode: check projected count so upgrading a 碰 (3) to 明槓 (4) is allowed at 17/17
    const nextExposed = sortTiles([...exposedTiles, tileId]);
    const { melds: nextOpen, leftover: nextLeftover } =
      decomposeExposedTiles(nextExposed);
    const nextEff =
      hand.concealedTiles.length +
      closedKongs.length * 3 +
      nextOpen.length * 3 +
      nextLeftover.length;

    if (nextEff > 17) {
      toast(isZh ? '手牌已滿 17 張' : 'Hand already has 17 tiles');
      return;
    }
    setExposedTiles(nextExposed);
    onChangeHand({
      ...hand,
      melds: [...closedKongs, ...nextOpen],
    });
  }

  function handleConcealedTileTap(idx: number) {
    const id = hand.concealedTiles[idx];
    if (markingWin) {
      updateContext({ winTile: hand.context.winTile === id ? null : id });
      setMarkingWin(false);
      return;
    }
    const next = hand.concealedTiles.slice();
    next.splice(idx, 1);
    const stillHasWinTile =
      hand.context.winTile && next.includes(hand.context.winTile);
    if (next.length === 0) setMarkingWin(false);
    onChangeHand({
      ...hand,
      concealedTiles: next,
      context: stillHasWinTile
        ? hand.context
        : { ...hand.context, winTile: null },
    });
  }

  function handleRemoveOneExposed(tileId: TileId) {
    const idx = exposedTiles.indexOf(tileId);
    if (idx === -1) return;
    const next = exposedTiles.slice();
    next.splice(idx, 1);
    applyExposedTiles(next);
  }

  function handlePromoteToClosedKong(tileId: TileId) {
    let removed = 0;
    const nextConcealed = hand.concealedTiles.filter((t) => {
      if (t === tileId && removed < 4) {
        removed++;
        return false;
      }
      return true;
    });
    if (removed < 4) return;
    const newKong: HandMeld = {
      id: `closed-kong-${tileId}-${Date.now()}`,
      kind: 'closed_kong',
      tiles: [tileId, tileId, tileId, tileId],
    };
    const stillHasWinTile =
      hand.context.winTile && nextConcealed.includes(hand.context.winTile);
    onChangeHand({
      ...hand,
      concealedTiles: nextConcealed,
      melds: [...closedKongs, newKong, ...openMelds],
      context: stillHasWinTile
        ? hand.context
        : { ...hand.context, winTile: null },
    });
  }

  function handleUndoClosedKong(meldId: string) {
    const target = closedKongs.find((m) => m.id === meldId);
    if (!target) return;
    const restClosed = closedKongs.filter((m) => m.id !== meldId);
    onChangeHand({
      ...hand,
      concealedTiles: sortTiles([...hand.concealedTiles, ...target.tiles]),
      melds: [...restClosed, ...openMelds],
    });
  }

  function handleRemoveFlower(id: TileId) {
    onChangeHand({
      ...hand,
      flowers: hand.flowers.filter((f) => f !== id),
    });
  }

  function handleClear() {
    setExposedTiles([]);
    setMarkingWin(false);
    setActiveHighlightRule(null);
    onClearHand();
  }

  function handleDingClick(next: DingType) {
    const isOff = hand.context.dingType === next;
    updateContext({
      dingType: isOff ? 'none' : next,
      openingHand: isOff ? hand.context.openingHand : 'none',
      jikSik: isOff && next !== 'none' ? false : hand.context.jikSik,
    });
  }

  function handleSendToScore() {
    if (!onSendToScore) return;
    const sep = isZh ? '、' : ', ';
    const summary =
      analysis.items
        .map((item) => {
          const label = isZh ? item.rule.nameZh : item.rule.nameEn;
          const mult =
            item.count > 1 && !item.rule.formula ? `×${item.count}` : '';
          return `${label}${mult}`;
        })
        .slice(0, 6)
        .join(sep) + (analysis.items.length > 6 ? '…' : '');
    onSendToScore({
      id: Date.now(),
      faan: analysis.totalFaan,
      winMethod: hand.context.winMethod,
      doubleWin: hand.context.doubleWin,
      tripleWin: hand.context.tripleWin,
      seatWind: hand.context.seatWind,
      summary,
      includesDealerBonus: hand.context.dealer || hand.context.laZhuang > 0,
    });
  }

  async function handleCopy() {
    const unit = isZh ? '番' : 'F';
    const lines = analysis.items.map((item) => {
      const label = isZh ? item.rule.nameZh : item.rule.nameEn;
      const mult = item.count > 1 && !item.rule.formula ? ` ×${item.count}` : '';
      const d = item.detail ? ` (${item.detail})` : '';
      return `• ${label}${mult}${d}: +${item.subtotal}${unit}`;
    });
    lines.push('──────────');
    lines.push(
      isZh
        ? `總番數：${analysis.totalFaan} 番`
        : `Total: ${analysis.totalFaan} Faan`
    );
    if (settings.showPayout) {
      const payout = round2(
        settings.baseMoney + analysis.totalFaan * settings.perFaan
      );
      lines.push(
        `💰 $${settings.baseMoney} + ${analysis.totalFaan}×$${settings.perFaan} = $${payout}`
      );
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(isZh ? '無法複製，請手動截圖' : 'Clipboard copy unavailable');
    }
  }

  const estimatedPayout = round2(
    settings.baseMoney + analysis.totalFaan * settings.perFaan
  );

  const winTileHighlightIdx = useMemo(() => {
    if (!hand.context.winTile) return -1;
    return hand.concealedTiles.indexOf(hand.context.winTile);
  }, [hand.concealedTiles, hand.context.winTile]);

  const effectiveStatus = hasLeftover ? 'incomplete' : analysis.status;

  return (
    <div className="space-y-3.5 pb-10">
      {/* 1. Simple 暗 / 明 Switch & Full Tile Board */}
      <section className="rounded-2xl border border-emerald-800 bg-emerald-900/60 p-3">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-2 gap-1.5 rounded-xl bg-emerald-950/80 p-1">
            <button
              type="button"
              onClick={() => setMode('concealed')}
              className={`rounded-lg py-1.5 text-sm font-bold transition active:scale-[0.98] ${
                mode === 'concealed'
                  ? 'bg-amber-400 text-emerald-950 shadow-sm'
                  : 'text-emerald-200 hover:bg-emerald-800/70'
              }`}
            >
              {isZh ? '暗牌' : 'Concealed'}
            </button>
            <button
              type="button"
              onClick={() => setMode('open')}
              className={`rounded-lg py-1.5 text-sm font-bold transition active:scale-[0.98] ${
                mode === 'open'
                  ? 'bg-amber-400 text-emerald-950 shadow-sm'
                  : 'text-emerald-200 hover:bg-emerald-800/70'
              }`}
            >
              {isZh ? '明牌' : 'Open'}
            </button>
          </div>
          <span className="shrink-0 rounded-full bg-emerald-950 px-2.5 py-1 text-xs font-bold text-amber-300 tabular-nums">
            {effectiveCount} / 17
          </span>
        </div>

        <p className="mb-2 text-[11px] text-emerald-200/80">
          {mode === 'concealed'
            ? isZh
              ? '點牌加入「暗牌區」；花牌會自動歸入花牌區。'
              : 'Tap tiles to add to your concealed hand. Flowers auto-route below.'
            : isZh
            ? '點牌加入「明牌區」，系統會自動組成 吃／碰／明槓。'
            : 'Tap tiles to add to open melds (auto-groups runs, pungs & kongs).'}
        </p>

        {notice && (
          <div className="mb-2 rounded-lg border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
            {notice}
          </div>
        )}

        {/* Full 42-Tile Board */}
        <div className="space-y-2.5 pb-1.5">
          {SUIT_ROWS.map((row) => (
            <div key={row.key} className="flex items-start gap-1.5">
              <span className="mt-3 w-6 shrink-0 text-center text-[10px] font-bold text-emerald-300/80 sm:mt-5">
                {isZh ? row.zh : row.en}
              </span>
              <div className="flex flex-1 flex-wrap gap-x-1 gap-y-2.5 sm:gap-x-1.5">
                {row.tiles.map((tile) => {
                  const used = counts[tile.id] ?? 0;
                  const maxed = used >= tile.maxCopies;
                  const fullLabel = `${tile.labelZh}${tile.suitZh ?? ''}`;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={maxed}
                      onClick={() => handleTileClick(tile.id)}
                      title={isZh ? fullLabel : tile.shortEn}
                      className={`group relative inline-flex focus:outline-none ${
                        maxed ? 'cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <MahjongTile
                        tile={getTileVisualKey(tile.id)}
                        label={fullLabel}
                        size="md"
                        dimmed={maxed}
                      />
                      {used > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 z-10 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-950 px-1 text-[9px] font-bold text-amber-300 ring-1 ring-amber-400/70">
                          {used}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Your Hand Rack (暗 / 明 / 花) */}
      <section className="space-y-3 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-white">
            {isZh ? '目前手牌（點牌即可移除）' : 'Your Hand (tap a tile to remove)'}
          </h2>
          <button
            type="button"
            onClick={handleClear}
            className="rounded-lg border border-emerald-700 bg-emerald-950/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-800"
          >
            {isZh ? '清空手牌' : 'Clear'}
          </button>
        </div>

        {/* 暗牌區 */}
        <div className="rounded-xl border border-emerald-700/80 bg-emerald-950/60 p-2.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-emerald-200">
              {isZh ? '暗牌' : 'Concealed'}
              <span className="ml-1.5 font-normal text-emerald-300/65">
                {hand.concealedTiles.length + closedKongs.length * 4}
              </span>
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              {concealedQuads.map((qid) => (
                <button
                  key={qid}
                  type="button"
                  onClick={() => handlePromoteToClosedKong(qid)}
                  className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/35"
                >
                  {isZh
                    ? `設「${tileDisplayName(qid)}」暗槓`
                    : `Closed Kong ${TILE_MAP[qid]?.shortEn}`}
                </button>
              ))}

              {hand.concealedTiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMarkingWin((p) => !p)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                    markingWin
                      ? 'bg-amber-400 text-emerald-950'
                      : 'bg-emerald-900 text-amber-200 hover:bg-emerald-800'
                  }`}
                >
                  {markingWin
                    ? isZh
                      ? '點選食糊張…'
                      : 'Tap win tile…'
                    : hand.context.winTile
                    ? isZh
                      ? `食糊張：${tileDisplayName(hand.context.winTile)}`
                      : `Win: ${TILE_MAP[hand.context.winTile]?.shortEn}`
                    : isZh
                    ? '標記食糊張'
                    : 'Mark win tile'}
                </button>
              )}
            </div>
          </div>

          {hand.concealedTiles.length === 0 && closedKongs.length === 0 ? (
            <p className="py-2 text-center text-[11px] text-emerald-300/45">
              {isZh ? '尚未加入暗牌' : 'No concealed tiles yet'}
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-x-1.5 gap-y-3 pb-2">
              {hand.concealedTiles.map((id, idx) => {
                const isWin = idx === winTileHighlightIdx;
                return (
                  <button
                    key={`${id}-${idx}`}
                    type="button"
                    onClick={() => handleConcealedTileTap(idx)}
                    title={
                      markingWin
                        ? isZh
                          ? '設為食糊張'
                          : 'Set winning tile'
                        : isZh
                        ? '點擊移除'
                        : 'Tap to remove'
                    }
                    className="group relative inline-flex cursor-pointer focus:outline-none"
                  >
                    <MahjongTile
                      tile={getTileVisualKey(id)}
                      label={tileDisplayName(id)}
                      size="sm"
                      highlight={isWin || markingWin}
                    />
                    {isWin && (
                      <span className="absolute -bottom-2 left-1/2 z-10 -translate-x-1/2 rounded bg-amber-400 px-1 text-[8px] font-black leading-tight text-emerald-950 shadow">
                        {isZh ? '糊' : 'W'}
                      </span>
                    )}
                  </button>
                );
              })}

              {closedKongs.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleUndoClosedKong(m.id)}
                  title={isZh ? '點擊拆回暗牌' : 'Tap to return to hand'}
                  className={`flex items-center gap-0.5 rounded-lg border px-1.5 py-1 transition ${
                    activeHighlightGroups.has(m.id)
                      ? 'border-amber-300 bg-amber-400/20 ring-1 ring-amber-300'
                      : 'border-sky-400/40 bg-sky-950/40 hover:border-sky-300'
                  }`}
                >
                  <span className="mr-0.5 text-[9px] font-bold text-sky-200">
                    {isZh ? '暗槓' : 'CK'}
                  </span>
                  {m.tiles.map((tid, idx) => (
                    <MahjongTile
                      key={`${m.id}-${idx}`}
                      tile={getTileVisualKey(tid)}
                      label={tileDisplayName(tid)}
                      size="xs"
                      faceDown={idx === 0 || idx === 3}
                    />
                  ))}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 明牌區 */}
        <div className="rounded-xl border border-amber-400/35 bg-amber-950/20 p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-200">
              {isZh ? '明牌' : 'Open'}
              <span className="ml-1.5 font-normal text-amber-200/65">
                {exposedTiles.length}
              </span>
            </span>
            {hasLeftover && (
              <span className="text-[10px] font-semibold text-amber-300">
                {isZh
                  ? `${exposedLeftover.length} 張未成組`
                  : `${exposedLeftover.length} ungrouped`}
              </span>
            )}
          </div>

          {exposedTiles.length === 0 ? (
            <p className="py-1.5 text-center text-[11px] text-amber-200/45">
              {isZh ? '切換上方「明牌」加入吃／碰／明槓' : 'Switch to Open above to add melds'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2 pb-1">
              {openMelds.map((m) => {
                const kindLabel =
                  m.kind === 'chi'
                    ? isZh
                      ? '吃'
                      : 'Run'
                    : m.kind === 'pon'
                    ? isZh
                      ? '碰'
                      : 'Pung'
                    : isZh
                    ? '明槓'
                    : 'Kong';
                return (
                  <div
                    key={m.id}
                    className={`rounded-lg border px-1.5 pt-1 pb-1.5 transition ${
                      activeHighlightGroups.has(m.id)
                        ? 'border-amber-300 bg-amber-400/20 ring-1 ring-amber-300'
                        : 'border-amber-400/35 bg-emerald-950/60'
                    }`}
                  >
                    <p className="mb-1 text-[9px] font-bold text-amber-200">
                      {kindLabel}
                    </p>
                    <div className="flex items-center gap-0.5">
                      {m.tiles.map((tid, idx) => (
                        <button
                          key={`${m.id}-${idx}`}
                          type="button"
                          onClick={() => handleRemoveOneExposed(tid)}
                          title={isZh ? '點擊移除此張' : 'Tap to remove tile'}
                          className="group inline-flex cursor-pointer focus:outline-none"
                        >
                          <MahjongTile
                            tile={getTileVisualKey(tid)}
                            label={tileDisplayName(tid)}
                            size="xs"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

              {hasLeftover && (
                <div className="rounded-lg border border-dashed border-amber-300/45 bg-emerald-950/40 px-1.5 pt-1 pb-1.5">
                  <p className="mb-1 text-[9px] font-bold text-amber-300/80">
                    {isZh ? '未成組' : 'Pending'}
                  </p>
                  <div className="flex items-center gap-0.5">
                    {exposedLeftover.map((tid, idx) => (
                      <button
                        key={`left-${tid}-${idx}`}
                        type="button"
                        onClick={() => handleRemoveOneExposed(tid)}
                        title={isZh ? '點擊移除此張' : 'Tap to remove tile'}
                        className="group inline-flex cursor-pointer focus:outline-none"
                      >
                        <MahjongTile
                          tile={getTileVisualKey(tid)}
                          label={tileDisplayName(tid)}
                          size="xs"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 花牌區 */}
        {hand.flowers.length > 0 && (
          <div className="rounded-xl border border-purple-400/30 bg-purple-950/20 p-2.5">
            <p className="mb-2 text-[11px] font-bold text-purple-200">
              {isZh ? '花牌' : 'Flowers'}
              <span className="ml-1.5 font-normal text-purple-200/70">
                {hand.flowers.length}
              </span>
            </p>
            <div className="flex flex-wrap gap-x-1.5 gap-y-2.5 pb-1.5">
              {hand.flowers.map((fid) => (
                <button
                  key={fid}
                  type="button"
                  onClick={() => handleRemoveFlower(fid)}
                  title={isZh ? '點擊移除花牌' : 'Tap to remove flower'}
                  className="group relative inline-flex cursor-pointer focus:outline-none"
                >
                  <MahjongTile
                    tile={getTileVisualKey(fid)}
                    label={tileDisplayName(fid)}
                    size="sm"
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Context Pills */}
        <div className="space-y-2.5 border-t border-emerald-800/80 pt-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-semibold text-emerald-200">
                {isZh ? '圈' : 'R'}:
              </span>
              {WIND_ORDER.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => updateContext({ roundWind: w })}
                  className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                    hand.context.roundWind === w
                      ? 'bg-amber-400 text-emerald-950'
                      : 'bg-emerald-950/70 text-emerald-200'
                  }`}
                >
                  {isZh ? WIND_LABELS[w].zh : WIND_LABELS[w].en}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[11px] font-semibold text-emerald-200">
                {isZh ? '門' : 'S'}:
              </span>
              {WIND_ORDER.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => updateContext({ seatWind: w })}
                  className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                    hand.context.seatWind === w
                      ? 'bg-amber-400 text-emerald-950'
                      : 'bg-emerald-950/70 text-emerald-200'
                  }`}
                >
                  {isZh ? WIND_LABELS[w].zh : WIND_LABELS[w].en}
                </button>
              ))}
            </div>

            <div className="ml-auto flex gap-1">
              {(
                [
                  ['discard', isZh ? '出銃' : 'Discard'],
                  ['self_draw', isZh ? '自摸' : 'Self-Draw'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() =>
                    updateContext({
                      winMethod: val,
                      doubleWin: val === 'self_draw' ? false : hand.context.doubleWin,
                      tripleWin: val === 'self_draw' ? false : hand.context.tripleWin,
                    })
                  }
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    hand.context.winMethod === val
                      ? 'bg-amber-400 text-emerald-950'
                      : 'border border-emerald-700 bg-emerald-950/70 text-emerald-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['ding', isZh ? '叮' : 'Ding'],
                ['tian_ding', isZh ? '天叮' : 'Tian Ding'],
                ['di_ding', isZh ? '地叮' : 'Di Ding'],
                ['ren_ding', isZh ? '人叮' : 'Ren Ding'],
              ] as const
            ).map(([val, label]) => (
              <Pill
                key={val}
                active={hand.context.dingType === val}
                label={label}
                onClick={() => handleDingClick(val)}
              />
            ))}
            <Pill
              active={hand.context.jikSik}
              label={isZh ? '即食 (叮即)' : 'Jik Sik'}
              onClick={() => {
                const next = !hand.context.jikSik;
                updateContext({
                  jikSik: next,
                  dingType:
                    next && hand.context.dingType === 'none'
                      ? 'ding'
                      : hand.context.dingType,
                });
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Pill
              active={hand.context.dealer}
              label={isZh ? '莊家' : 'Dealer'}
              onClick={() => updateContext({ dealer: !hand.context.dealer })}
            />
            <MiniCounter
              label={isZh ? '拉莊' : 'Streak'}
              value={hand.context.laZhuang}
              onChange={(v) => updateContext({ laZhuang: Math.max(0, v) })}
            />
            <Pill
              active={hand.context.seaBottom}
              label={isZh ? '海底' : 'Last Tile'}
              onClick={() =>
                updateContext({ seaBottom: !hand.context.seaBottom })
              }
            />
            <Pill
              active={hand.context.robKong}
              label={isZh ? '搶槓' : 'Rob Kong'}
              onClick={() => updateContext({ robKong: !hand.context.robKong })}
            />
            <Pill
              active={hand.context.flowerDraw}
              label={isZh ? '花摸' : 'Flw Draw'}
              onClick={() =>
                updateContext({ flowerDraw: !hand.context.flowerDraw })
              }
            />
            <Pill
              active={hand.context.kongDraw}
              label={isZh ? '槓摸' : 'Kong Draw'}
              onClick={() =>
                updateContext({ kongDraw: !hand.context.kongDraw })
              }
            />
            <MiniCounter
              label={isZh ? '尾牌連摸' : 'Tail'}
              value={hand.context.tailStreak}
              onChange={(v) => updateContext({ tailStreak: Math.max(0, v) })}
            />
            <Pill
              active={hand.context.openingHand === 'tian_di'}
              label={isZh ? '天/地糊' : 'Tian/Di'}
              onClick={() =>
                updateContext({
                  openingHand:
                    hand.context.openingHand === 'tian_di' ? 'none' : 'tian_di',
                  dingType: 'none',
                })
              }
            />
            <Pill
              active={hand.context.openingHand === 'ren'}
              label={isZh ? '人糊' : 'Ren Hu'}
              onClick={() =>
                updateContext({
                  openingHand:
                    hand.context.openingHand === 'ren' ? 'none' : 'ren',
                  dingType: 'none',
                })
              }
            />
            {hand.context.winMethod === 'discard' && (
              <>
                <Pill
                  active={hand.context.doubleWin}
                  label={isZh ? '雙響' : 'Double'}
                  onClick={() =>
                    updateContext({
                      doubleWin: !hand.context.doubleWin,
                      tripleWin: false,
                    })
                  }
                />
                <Pill
                  active={hand.context.tripleWin}
                  label={isZh ? '三響' : 'Triple'}
                  onClick={() =>
                    updateContext({
                      tripleWin: !hand.context.tripleWin,
                      doubleWin: false,
                    })
                  }
                />
              </>
            )}
            <Pill
              active={hand.context.sevenGrabOne}
              label={isZh ? '七搶一' : '7 Grab 1'}
              onClick={() =>
                updateContext({ sevenGrabOne: !hand.context.sevenGrabOne })
              }
            />
          </div>

          {manualRules.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowManual((p) => !p)}
                className="text-[11px] font-semibold text-amber-300 hover:text-amber-200"
              >
                {showManual
                  ? isZh
                    ? '▾ 收起特殊手動項／自訂番種'
                    : '▾ Hide Manual / Custom Items'
                  : isZh
                  ? `▸ 展開特殊手動項／自訂番種 (${manualRules.length})`
                  : `▸ Manual / Custom Items (${manualRules.length})`}
              </button>
              {showManual && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {manualRules.map((rule) => {
                    const active = (hand.context.manualItems[rule.id] ?? 0) > 0;
                    return (
                      <Pill
                        key={rule.id}
                        active={active}
                        label={`${isZh ? rule.nameZh : rule.nameEn} +${rule.faan}`}
                        onClick={() => {
                          const next = { ...hand.context.manualItems };
                          if (active) delete next[rule.id];
                          else next[rule.id] = 1;
                          updateContext({ manualItems: next });
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 3. Bottom Live Faan Breakdown List */}
      <section className="rounded-2xl border border-amber-400/50 bg-emerald-950 p-4 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-emerald-800/80 pb-3">
          <div>
            <p className="text-[11px] font-semibold text-emerald-300/80">
              {hasLeftover
                ? isZh
                  ? `明牌區有 ${exposedLeftover.length} 張未湊成吃／碰／槓`
                  : `${exposedLeftover.length} open tile(s) not yet grouped`
                : effectiveStatus === 'ok'
                ? isZh
                  ? `已成糊（${
                      analysis.shape === 'lik_ku'
                        ? '嚦咕嚦咕'
                        : analysis.shape === 'sixteen_misc'
                        ? '十六不搭'
                        : analysis.shape === 'thirteen_orphans'
                        ? '十三么'
                        : '五面子＋一眼'
                    }${analysis.waitNote ? ` · ${analysis.waitNote}` : ''}）`
                  : `Valid Hand (${analysis.shape})`
                : effectiveStatus === 'invalid'
                ? isZh
                  ? '尚未成糊（請檢查牌型）'
                  : 'Not a valid winning hand'
                : isZh
                ? `尚差 ${remaining} 張成糊（下方為已確定番數）`
                : `${remaining} tile(s) left`}
            </p>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-4xl font-extrabold text-amber-300 tabular-nums">
                {analysis.totalFaan}
              </span>
              <span className="text-base font-bold text-amber-200">
                {isZh ? '番' : 'Faan'}
              </span>
            </div>
            {settings.showPayout && (
              <p className="mt-1 text-xs font-semibold text-emerald-300 tabular-nums">
                ${settings.baseMoney} + {analysis.totalFaan}×${settings.perFaan} ={' '}
                <span className="font-extrabold text-amber-200">
                  ${estimatedPayout}
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            {onSendToScore && (
              <button
                type="button"
                onClick={handleSendToScore}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400 active:scale-95"
              >
                {isZh ? '帶入記分表' : 'Log Round'}
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950 transition hover:bg-amber-300 active:scale-95"
            >
              {copied
                ? isZh
                  ? '已複製 ✓'
                  : 'Copied ✓'
                : isZh
                ? '複製明細'
                : 'Copy'}
            </button>
            <button
              type="button"
              onClick={onOpenSetup}
              className="rounded-lg border border-emerald-700 bg-emerald-900/70 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-800"
            >
              {isZh ? '改番數表' : 'Edit Rules'}
            </button>
          </div>
        </div>

        {analysis.items.length === 0 ? (
          <p className="pt-3 text-center text-xs text-emerald-300/55">
            {isZh ? '暫未有計分項目' : 'No scoring items yet'}
          </p>
        ) : (
          <ul className="mt-3 space-y-1.5">
            {analysis.items.map((item) => {
              const isSelected = activeHighlightRule === item.rule.id;
              const hasHighlight = (item.highlightGroupIds?.length ?? 0) > 0;
              return (
                <li key={item.rule.id}>
                  <button
                    type="button"
                    onClick={() =>
                      hasHighlight
                        ? setActiveHighlightRule(isSelected ? null : item.rule.id)
                        : undefined
                    }
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition ${
                      hasHighlight
                        ? 'cursor-pointer hover:bg-emerald-900/70'
                        : 'cursor-default'
                    } ${
                      isSelected
                        ? 'bg-amber-400/20 ring-1 ring-amber-300/70'
                        : 'bg-emerald-900/40'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="font-bold text-white">
                        {isZh ? item.rule.nameZh : item.rule.nameEn}
                      </span>
                      {item.count > 1 && !item.rule.formula && (
                        <span className="ml-1.5 text-xs font-semibold text-emerald-300">
                          ×{item.count}
                        </span>
                      )}
                      {item.detail && (
                        <span className="ml-1.5 text-xs text-emerald-300/80">
                          ({item.detail})
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-extrabold text-amber-300 tabular-nums">
                      +{item.subtotal}
                      {isZh ? '番' : 'F'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Pill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition active:scale-95 ${
        active
          ? 'bg-amber-400 text-emerald-950 shadow-sm'
          : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-800'
      }`}
    >
      {label}
    </button>
  );
}

function MiniCounter({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-950/70 px-1.5 py-0.5 text-[11px]">
      <span className="font-semibold text-emerald-200">{label}</span>
      <button
        type="button"
        disabled={value <= 0}
        onClick={() => onChange(Math.max(0, value - 1))}
        className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-800 font-bold text-white disabled:opacity-40"
      >
        −
      </button>
      <span className="min-w-[14px] text-center font-bold text-amber-300 tabular-nums">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 font-bold text-emerald-950"
      >
        +
      </button>
    </div>
  );
}