'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  advanceRoundState,
  applyLaZhuangRound,
  applyTabRounding,
  BONUS_HOUSE_PRESETS,
  BONUS_PRESET_ORDER,
  BONUS_RULE_PRESETS,
  cloneBonusConfig,
  cloneLaZhuangConfig,
  cloneLaZhuangTabConfig,
  clonePendingTabs,
  computeBonusDeltas,
  computePendingNet,
  computeSettlement,
  computeTotals,
  createEmptyPendingTabs,
  DEFAULT_BONUS_CONFIG,
  DEFAULT_LA_ZHUANG_CONFIG,
  DEFAULT_LA_ZHUANG_TAB_CONFIG,
  getActiveTabs,
  getBonusUnitAmount,
  getDealerBonusFaan,
  getRoundWind,
  getSeatWind,
  type BonusConfig,
  type BonusDirection,
  type BonusPresetId,
  type BonusUnitMode,
  type DealerAction,
  type LaZhuangConfig,
  type LaZhuangRounding,
  type LaZhuangTabConfig,
  type PendingScoreDraft,
  type PendingTabMatrix,
  type RoundKind,
  type RoundRecord,
  type RoundWinnerEntry,
  type ScoreboardState,
  type StreakFormulaMode,
  type TabEvent,
  type TabWinPair,
} from '@/lib/scoreboard';
import { round2, type CalcSettings, type Lang } from '@/lib/rules';
import { WIND_LABELS, WIND_ORDER } from '@/lib/tiles';

interface ScoreboardTabProps {
  lang: Lang;
  settings: CalcSettings;
  state: ScoreboardState;
  draft: PendingScoreDraft | null;
  onUpdateState: (next: ScoreboardState) => void;
  onUpdateSettings: (next: CalcSettings) => void;
  onDismissDraft: () => void;
  onClearHandAfterSave: () => void;
  onOpenSetup: () => void;
}

const KIND_LABELS: Record<RoundKind, { zh: string; en: string }> = {
  discard: { zh: '出銃', en: 'Discard' },
  self_draw: { zh: '自摸', en: 'Self-Draw' },
  multi_win: { zh: '雙/三響', en: 'Multi-Win' },
  bao: { zh: '包牌', en: 'Bao (3×)' },
  draw: { zh: '流局', en: 'Draw' },
  bonus: { zh: '即收付', en: 'Instant' },
  settle: { zh: '清數', en: 'Settle' },
  adjust: { zh: '自由調整', en: 'Adjust' },
};

const BONUS_META: Record<
  BonusPresetId,
  { zh: string; en: string; descZh: string; descEn: string }
> = {
  dice_triple: {
    zh: '圍骰',
    en: 'Triples',
    descZh: '三粒同點，即時收 1 番（不入拉莊）',
    descEn: '3-of-a-kind dice roll (+1F each)',
  },
  dice_123: {
    zh: '一二三',
    en: '1-2-3',
    descZh: '擲出 1、2、3，即時賠 1 番（不入拉莊）',
    descEn: '1-2-3 dice roll (pay 1F each)',
  },
  closed_kong: {
    zh: '暗槓',
    en: 'C. Kong',
    descZh: '暗槓即時收 1 番，完局須展示',
    descEn: 'Concealed kong (+1F each; reveal at end)',
  },
  fake_kong: {
    zh: '假暗槓',
    en: 'Bad Kong',
    descZh: '無展示或非真暗槓，賠每家 10 番',
    descEn: 'Unrevealed/invalid closed kong (pay 10F each)',
  },
  chased: {
    zh: '被追牌',
    en: 'Chased',
    descZh: '三家跟打同一隻，首位賠 1 番',
    descEn: '3 players follow same discard (pay 1F each)',
  },
  false_win: {
    zh: '詐胡',
    en: 'False Win',
    descZh: '賠每家 30 番，不入拉莊不影響枱面數',
    descEn: 'Pay 30F each; does not affect tabs or dealer',
  },
  flower_set: {
    zh: '一台花',
    en: 'Flw Set',
    descZh: '春夏秋冬／梅蘭竹菊',
    descEn: 'Full season or plant set',
  },
  flower_1234: {
    zh: '花齊1234',
    en: 'Flw 1-4',
    descZh: '唔係一台但齊 1234',
    descEn: 'Mixed 1-2-3-4 flower numbers',
  },
  chase_hit: {
    zh: '追打',
    en: 'Chase',
    descZh: '追打即時收付（自訂）',
    descEn: 'Chase discard bonus (custom)',
  },
  chase_miss: {
    zh: '追唔到',
    en: 'No Chase',
    descZh: '追唔到即時收付（自訂）',
    descEn: 'Missed chase bonus (custom)',
  },
};

const DIRECTION_LABELS: Record<BonusDirection, { zh: string; en: string }> = {
  collect_3: { zh: '位位畀', en: 'All 3 pay' },
  pay_3: { zh: '賠3家', en: 'Pays 3' },
  one_to_one: { zh: '1對1', en: '1-to-1' },
};

const ROUNDING_LABELS: Record<LaZhuangRounding, { zh: string; en: string }> = {
  exact: { zh: '保留小數', en: 'Exact' },
  nearest_int: { zh: '四捨五入$1', en: 'Round $1' },
  ceil_int: { zh: '進位$1', en: 'Ceil $1' },
};

function fmtSigned(v: number): string {
  const n = round2(v);
  if (Math.abs(n) < 0.005) return '$0';
  return n > 0 ? `+$${n}` : `-$${Math.abs(n)}`;
}

function parseNum(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) ? round2(n) : 0;
}

function formatTabEvent(
  ev: TabEvent,
  players: [string, string, string, string],
  isZh: boolean,
  multiplier: number
): string {
  const from = players[ev.fromIdx];
  const to = players[ev.toIdx];
  if (ev.type === 'open') {
    return isZh
      ? `記數 ${from}→${to} $${ev.resultAmount}`
      : `Tab ${from}→${to} $${ev.resultAmount}`;
  }
  if (ev.type === 'pull') {
    return isZh
      ? `拉莊(第${ev.pulls}次) ${from}→${to} $${ev.resultAmount}（$${ev.prevAmount}×${multiplier}+$${ev.newWinAmount}）`
      : `Pull #${ev.pulls} ${from}→${to} $${ev.resultAmount} ($${ev.prevAmount}×${multiplier}+$${ev.newWinAmount})`;
  }
  if (ev.type === 'cut_line') {
    return ev.prevAmount && ev.prevAmount > 0
      ? isZh
        ? `斬纜清數 ${from}→${to} 實付$${ev.resultAmount}（第${ev.pulls}次，原$${ev.prevAmount}×${multiplier}+$${ev.newWinAmount}）`
        : `Cut line ${from}→${to} paid $${ev.resultAmount} (#${ev.pulls})`
      : isZh
      ? `即時清數 ${from}→${to} 實付$${ev.resultAmount}`
      : `Cash settle ${from}→${to} $${ev.resultAmount}`;
  }
  if (ev.type === 'kick_half') {
    return isZh
      ? `踢半截數 ${from}→${to} 實付$${ev.resultAmount}（原$${ev.prevAmount}）`
      : `Kick half ${from}→${to} paid $${ev.resultAmount} (was $${ev.prevAmount})`;
  }
  return isZh
    ? `全數清數 ${from}→${to} 實付$${ev.resultAmount}`
    : `Full settle ${from}→${to} paid $${ev.resultAmount}`;
}

export function ScoreboardTab({
  lang,
  settings,
  state,
  draft,
  onUpdateState,
  onUpdateSettings,
  onDismissDraft,
  onClearHandAfterSave,
  onOpenSetup,
}: ScoreboardTabProps) {
  const isZh = lang === 'zh-HK';
  const streakConfig = state.laZhuangConfig ?? DEFAULT_LA_ZHUANG_CONFIG;
  const tabConfig = state.laZhuangTabConfig ?? DEFAULT_LA_ZHUANG_TAB_CONFIG;
  const pendingTabs = state.pendingTabs ?? createEmptyPendingTabs();

  const [editingPlayer, setEditingPlayer] = useState<number | null>(null);
  const [nameInput, setNameInput] = useState('');

  const [editingStakes, setEditingStakes] = useState(false);
  const [baseInput, setBaseInput] = useState('');
  const [perFaanInput, setPerFaanInput] = useState('');
  const [autoBase5x, setAutoBase5x] = useState(false);
  const [showPayoutInput, setShowPayoutInput] = useState(false);

  const [editingStreak, setEditingStreak] = useState(false);
  const [stEnabledDraft, setStEnabledDraft] = useState(true);
  const [stModeDraft, setStModeDraft] =
    useState<StreakFormulaMode>('dealer_plus_2n');
  const [stDealerFaanDraft, setStDealerFaanDraft] = useState('1');
  const [stPerStreakDraft, setStPerStreakDraft] = useState('2');
  const [stDealerLosesDraft, setStDealerLosesDraft] = useState(true);
  const [stDrawStreakDraft, setStDrawStreakDraft] = useState(true);

  const [editingTabCfg, setEditingTabCfg] = useState(false);
  const [tbEnabledDraft, setTbEnabledDraft] = useState(true);
  const [tbMultDraft, setTbMultDraft] = useState('1.5');
  const [tbKickHalfDraft, setTbKickHalfDraft] = useState(true);
  const [tbClearUnrelatedDraft, setTbClearUnrelatedDraft] = useState(true);
  const [tbMaxPullsDraft, setTbMaxPullsDraft] = useState('0');
  const [tbRoundingDraft, setTbRoundingDraft] =
    useState<LaZhuangRounding>('exact');

  const [showRulesRef, setShowRulesRef] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const copiedTimer = useRef<number | null>(null);
  const resetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      if (resetTimer.current) window.clearTimeout(resetTimer.current);
    };
  }, []);

  const cashTotals = useMemo(() => computeTotals(state.records), [state.records]);
  const pendingNet = useMemo(() => computePendingNet(pendingTabs), [pendingTabs]);
  const activeTabs = useMemo(() => getActiveTabs(pendingTabs), [pendingTabs]);
  const netTotals = useMemo(
    (): [number, number, number, number] => [
      round2(cashTotals[0] + pendingNet[0]),
      round2(cashTotals[1] + pendingNet[1]),
      round2(cashTotals[2] + pendingNet[2]),
      round2(cashTotals[3] + pendingNet[3]),
    ],
    [cashTotals, pendingNet]
  );

  const transfers = useMemo(
    () => computeSettlement(state.players, netTotals),
    [state.players, netTotals]
  );

  const stats = useMemo(() => {
    const wins = [0, 0, 0, 0];
    const selfDraws = [0, 0, 0, 0];
    const discards = [0, 0, 0, 0];
    for (const rec of state.records) {
      if (rec.kind === 'discard' || rec.kind === 'multi_win') {
        if (rec.loserIdx !== null) discards[rec.loserIdx]++;
        for (const w of rec.winners) wins[w.playerIdx]++;
      } else if (rec.kind === 'self_draw') {
        for (const w of rec.winners) {
          wins[w.playerIdx]++;
          selfDraws[w.playerIdx]++;
        }
      } else if (rec.kind === 'bao') {
        for (const w of rec.winners) wins[w.playerIdx]++;
      }
    }
    return { wins, selfDraws, discards };
  }, [state.records]);

  const roundWind = getRoundWind(state.roundWindIdx);
  const currentBonusFaan = getDealerBonusFaan(state.laZhuang, streakConfig);

  function startEditName(idx: number) {
    setEditingPlayer(idx);
    setNameInput(state.players[idx]);
  }

  function commitEditName(idx: number) {
    const trimmed = nameInput.trim();
    if (trimmed) {
      const nextPlayers: [string, string, string, string] = [...state.players];
      nextPlayers[idx] = trimmed;
      onUpdateState({ ...state, players: nextPlayers });
    }
    setEditingPlayer(null);
  }

  function toggleEditStakes() {
    if (!editingStakes) {
      setEditingStreak(false);
      setBaseInput(String(settings.baseMoney));
      setPerFaanInput(String(settings.perFaan));
      setAutoBase5x(
        settings.perFaan > 0 &&
          Math.abs(settings.baseMoney - round2(settings.perFaan * 5)) < 0.005
      );
      setShowPayoutInput(settings.showPayout);
      setEditingStakes(true);
    } else {
      setEditingStakes(false);
    }
  }

  function handlePerFaanChange(val: string) {
    setPerFaanInput(val);
    if (autoBase5x && val.trim() !== '' && Number.isFinite(Number(val))) {
      setBaseInput(String(round2(Math.max(0, Number(val)) * 5)));
    }
  }

  function commitEditStakes() {
    const nextPerFaan = Math.max(0, parseNum(perFaanInput));
    const nextBase = autoBase5x
      ? round2(nextPerFaan * 5)
      : Math.max(0, parseNum(baseInput));
    onUpdateSettings({
      ...settings,
      baseMoney: nextBase,
      perFaan: nextPerFaan,
      showPayout: showPayoutInput,
    });
    setEditingStakes(false);
  }

  function toggleEditStreak() {
    if (!editingStreak) {
      setEditingStakes(false);
      setStEnabledDraft(streakConfig.enabled);
      setStModeDraft(streakConfig.mode);
      setStDealerFaanDraft(String(streakConfig.dealerFaan));
      setStPerStreakDraft(String(streakConfig.faanPerStreak));
      setStDealerLosesDraft(streakConfig.applyWhenDealerLoses);
      setStDrawStreakDraft(streakConfig.drawIncrementsStreak);
      setEditingStreak(true);
    } else {
      setEditingStreak(false);
    }
  }

  function commitEditStreak() {
    const next: LaZhuangConfig = {
      enabled: stEnabledDraft,
      mode: stModeDraft,
      dealerFaan: Math.max(0, parseNum(stDealerFaanDraft)),
      faanPerStreak: Math.max(0, parseNum(stPerStreakDraft)),
      applyWhenDealerLoses: stDealerLosesDraft,
      drawIncrementsStreak: stDrawStreakDraft,
    };
    onUpdateState({
      ...state,
      laZhuangConfig: cloneLaZhuangConfig(next),
    });
    setEditingStreak(false);
  }

  function resetStreakDraft(mode: StreakFormulaMode) {
    setStEnabledDraft(true);
    setStModeDraft(mode);
    setStDealerFaanDraft(mode === 'dealer_plus_2n' ? '1' : '0');
    setStPerStreakDraft('2');
    setStDealerLosesDraft(true);
    setStDrawStreakDraft(true);
  }

  function toggleEditTabCfg() {
    if (!editingTabCfg) {
      setTbEnabledDraft(tabConfig.enabled);
      setTbMultDraft(String(tabConfig.multiplier));
      setTbKickHalfDraft(tabConfig.kickHalf);
      setTbClearUnrelatedDraft(tabConfig.clearUnrelatedOnWin);
      setTbMaxPullsDraft(String(tabConfig.maxPulls));
      setTbRoundingDraft(tabConfig.rounding);
      setEditingTabCfg(true);
    } else {
      setEditingTabCfg(false);
    }
  }

  function commitEditTabCfg() {
    const mult = Math.max(1, parseNum(tbMultDraft) || 1.5);
    const maxPulls = Math.max(0, Math.floor(Number(tbMaxPullsDraft) || 0));
    const next: LaZhuangTabConfig = {
      enabled: tbEnabledDraft,
      multiplier: mult,
      kickHalf: tbKickHalfDraft,
      clearUnrelatedOnWin: tbClearUnrelatedDraft,
      maxPulls,
      rounding: tbRoundingDraft,
    };
    onUpdateState({
      ...state,
      laZhuangTabConfig: cloneLaZhuangTabConfig(next),
    });
    setEditingTabCfg(false);
  }

  function handleSaveRecord(
    record: RoundRecord,
    nextPendingTabs: PendingTabMatrix,
    clearHand: boolean
  ) {
    const nextClock = advanceRoundState(state, record.dealerAction);
    onUpdateState({
      ...state,
      ...nextClock,
      pendingTabs: clonePendingTabs(nextPendingTabs),
      records: [record, ...state.records],
    });
    if (draft) onDismissDraft();
    if (clearHand) onClearHandAfterSave();
  }

  function handleSaveBonusRecord(record: RoundRecord) {
    onUpdateState({
      ...state,
      records: [record, ...state.records],
    });
  }

  function handleUpdateBonusConfig(nextConfig: BonusConfig) {
    onUpdateState({
      ...state,
      bonusConfig: cloneBonusConfig(nextConfig),
    });
  }

  function handleSettleSingleTab(fromIdx: number, toIdx: number, half: boolean) {
    const tab = pendingTabs[fromIdx]?.[toIdx];
    if (!tab || tab.amount <= 0.005) return;
    const prevSnapshot = clonePendingTabs(pendingTabs);
    const nextTabs = clonePendingTabs(pendingTabs);
    nextTabs[fromIdx][toIdx] = null;
    const payAmt = half
      ? applyTabRounding(tab.amount * 0.5, tabConfig.rounding)
      : round2(tab.amount);

    const deltas: [number, number, number, number] = [0, 0, 0, 0];
    deltas[fromIdx] = -payAmt;
    deltas[toIdx] = payAmt;

    const event: TabEvent = {
      type: half ? 'kick_half' : 'settle_full',
      fromIdx,
      toIdx,
      prevAmount: round2(tab.amount),
      resultAmount: payAmt,
      pulls: tab.pulls,
    };

    const roundWindNow = getRoundWind(state.roundWindIdx);
    const roundLabel = isZh
      ? `${WIND_LABELS[roundWindNow].zh}圈 · ${state.players[state.dealerIdx]}莊${
          state.laZhuang > 0 ? ` 連${state.laZhuang}` : ''
        }`
      : `${WIND_LABELS[roundWindNow].en} · ${state.players[state.dealerIdx]} (D${
          state.laZhuang > 0 ? `+${state.laZhuang}` : ''
        })`;

    const rec: RoundRecord = {
      id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      roundLabel,
      roundWindIdx: state.roundWindIdx,
      dealerIdx: state.dealerIdx,
      laZhuang: state.laZhuang,
      kind: 'settle',
      loserIdx: fromIdx,
      winners: [],
      deltas,
      tabEvents: [event],
      note: formatTabEvent(event, state.players, isZh, tabConfig.multiplier),
      dealerAction: 'keep_same',
      prevRoundWindIdx: state.roundWindIdx,
      prevDealerIdx: state.dealerIdx,
      prevLaZhuang: state.laZhuang,
      prevPendingTabs: prevSnapshot,
    };

    onUpdateState({
      ...state,
      pendingTabs: nextTabs,
      records: [rec, ...state.records],
    });
  }

  function handleSettleAllTabs() {
    if (activeTabs.length === 0) return;
    const prevSnapshot = clonePendingTabs(pendingTabs);
    const deltas: [number, number, number, number] = [0, 0, 0, 0];
    const events: TabEvent[] = [];

    for (const t of activeTabs) {
      deltas[t.fromIdx] = round2(deltas[t.fromIdx] - t.amount);
      deltas[t.toIdx] = round2(deltas[t.toIdx] + t.amount);
      events.push({
        type: 'settle_full',
        fromIdx: t.fromIdx,
        toIdx: t.toIdx,
        prevAmount: t.amount,
        resultAmount: t.amount,
        pulls: t.pulls,
      });
    }

    const roundWindNow = getRoundWind(state.roundWindIdx);
    const roundLabel = isZh
      ? `${WIND_LABELS[roundWindNow].zh}圈 · ${state.players[state.dealerIdx]}莊${
          state.laZhuang > 0 ? ` 連${state.laZhuang}` : ''
        }`
      : `${WIND_LABELS[roundWindNow].en} · ${state.players[state.dealerIdx]} (D${
          state.laZhuang > 0 ? `+${state.laZhuang}` : ''
        })`;

    const rec: RoundRecord = {
      id: `sa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      roundLabel,
      roundWindIdx: state.roundWindIdx,
      dealerIdx: state.dealerIdx,
      laZhuang: state.laZhuang,
      kind: 'settle',
      loserIdx: null,
      winners: [],
      deltas,
      tabEvents: events,
      note: isZh ? '清枱結算全部拉莊記數' : 'Cleared all pending 拉莊 tabs',
      dealerAction: 'keep_same',
      prevRoundWindIdx: state.roundWindIdx,
      prevDealerIdx: state.dealerIdx,
      prevLaZhuang: state.laZhuang,
      prevPendingTabs: prevSnapshot,
    };

    onUpdateState({
      ...state,
      pendingTabs: createEmptyPendingTabs(),
      records: [rec, ...state.records],
    });
  }

  function handleUndoLast() {
    if (state.records.length === 0) return;
    const [latest, ...rest] = state.records;
    onUpdateState({
      ...state,
      roundWindIdx: latest.prevRoundWindIdx,
      dealerIdx: latest.prevDealerIdx,
      laZhuang: latest.prevLaZhuang,
      pendingTabs: latest.prevPendingTabs
        ? clonePendingTabs(latest.prevPendingTabs)
        : clonePendingTabs(pendingTabs),
      records: rest,
    });
  }

  function handleResetSession() {
    if (!confirmReset) {
      setConfirmReset(true);
      if (resetTimer.current) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => setConfirmReset(false), 3000);
      return;
    }
    setConfirmReset(false);
    onUpdateState({
      ...state,
      roundWindIdx: 0,
      dealerIdx: state.startingDealerIdx,
      laZhuang: 0,
      pendingTabs: createEmptyPendingTabs(),
      records: [],
    });
  }

  async function handleCopySummary() {
    const lines: string[] = [
      isZh
        ? `🀄 港式台灣麻雀戰績（共 ${state.records.length} 筆紀錄）`
        : `🀄 HK-TW Mahjong Scoreboard (${state.records.length} entries)`,
      isZh
        ? `收費：底 $${settings.baseMoney} / 每番 $${settings.perFaan} · 拉莊×${tabConfig.multiplier}${
            tabConfig.maxPulls > 0 ? `（拉${tabConfig.maxPulls}斬纜）` : '（舖舖拉）'
          }`
        : `Stakes: Base $${settings.baseMoney} / $${settings.perFaan} per Faan · Tab ×${tabConfig.multiplier}`,
      '──────────',
    ];
    for (let i = 0; i < 4; i++) {
      const cash = cashTotals[i];
      const pend = pendingNet[i];
      lines.push(
        Math.abs(pend) > 0.005
          ? `${state.players[i]}：${fmtSigned(netTotals[i])}（現金 ${fmtSigned(
              cash
            )} / 枱面 ${fmtSigned(pend)}）`
          : `${state.players[i]}：${fmtSigned(netTotals[i])}`
      );
    }
    if (activeTabs.length > 0) {
      lines.push('──────────');
      lines.push(isZh ? '枱面未清拉莊數：' : 'Pending 拉莊 Tabs:');
      for (const t of activeTabs) {
        lines.push(
          `• ${state.players[t.fromIdx]} → ${state.players[t.toIdx]}：$${t.amount}（第${t.pulls}次）`
        );
      }
    }
    if (transfers.length > 0) {
      lines.push('──────────');
      lines.push(
        isZh
          ? activeTabs.length > 0
            ? '連枱面總結算（最少轉帳）：'
            : '最少轉帳結算：'
          : 'Settlement:'
      );
      for (const t of transfers) {
        lines.push(`• ${t.fromName} → ${t.toName}：$${t.amount}`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  const draftPreviewStreakFaan = stEnabledDraft
    ? getDealerBonusFaan(state.laZhuang, {
        enabled: true,
        mode: stModeDraft,
        dealerFaan: Math.max(0, parseNum(stDealerFaanDraft)),
        faanPerStreak: Math.max(0, parseNum(stPerStreakDraft)),
        applyWhenDealerLoses: stDealerLosesDraft,
        drawIncrementsStreak: stDrawStreakDraft,
      })
    : 0;

  return (
    <div className="space-y-3.5 pb-10">
      {/* 1. Table Wind, Dealer Streak (連莊) & 4-Player Standings */}
      <section className="space-y-3 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-emerald-200">
              {isZh ? '圈' : 'R'}:
            </span>
            {WIND_ORDER.map((w, idx) => (
              <button
                key={w}
                type="button"
                onClick={() => onUpdateState({ ...state, roundWindIdx: idx })}
                className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                  state.roundWindIdx === idx
                    ? 'bg-amber-400 text-emerald-950'
                    : 'bg-emerald-950/70 text-emerald-200'
                }`}
              >
                {isZh ? `${WIND_LABELS[w].zh}圈` : WIND_LABELS[w].en}
              </button>
            ))}

            <div className="ml-1 inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-950/70 px-1.5 py-0.5 text-[11px]">
              <span className="font-semibold text-emerald-200">
                {isZh ? '連莊' : 'Streak'}
              </span>
              <button
                type="button"
                disabled={state.laZhuang <= 0}
                onClick={() =>
                  onUpdateState({
                    ...state,
                    laZhuang: Math.max(0, state.laZhuang - 1),
                  })
                }
                className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-800 font-bold text-white disabled:opacity-40"
              >
                −
              </button>
              <span className="min-w-[14px] text-center font-bold text-amber-300 tabular-nums">
                {state.laZhuang}
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateState({ ...state, laZhuang: state.laZhuang + 1 })
                }
                className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 font-bold text-emerald-950"
              >
                +
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleEditStakes}
            title={
              isZh
                ? '點擊修改底／每番金額'
                : 'Tap to edit base & per-faan stakes'
            }
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition active:scale-95 ${
              editingStakes
                ? 'border-amber-400 bg-amber-400 text-emerald-950'
                : 'border-amber-400/40 bg-emerald-950/70 text-amber-300 hover:border-amber-400 hover:bg-emerald-900'
            }`}
          >
            <span>
              {isZh
                ? `底 $${settings.baseMoney} · 每番 $${settings.perFaan}`
                : `$${settings.baseMoney} + $${settings.perFaan}/F`}
            </span>
            <span className="text-[10px] opacity-80">
              {editingStakes ? '×' : '✎'}
            </span>
          </button>
        </div>

        {editingStakes && (
          <div className="space-y-2.5 rounded-xl border border-amber-400/40 bg-emerald-950/90 p-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                  {isZh ? '每番（$）' : 'Per Faan ($)'}
                </span>
                <input
                  autoFocus
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={perFaanInput}
                  onChange={(e) => handlePerFaanChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEditStakes();
                    if (e.key === 'Escape') setEditingStakes(false);
                  }}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                  {isZh ? '底（$）' : 'Base ($)'}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  disabled={autoBase5x}
                  value={baseInput}
                  onChange={(e) => setBaseInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEditStakes();
                    if (e.key === 'Escape') setEditingStakes(false);
                  }}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400 disabled:opacity-65"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-amber-200">
                <input
                  type="checkbox"
                  checked={autoBase5x}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoBase5x(checked);
                    if (checked) {
                      setBaseInput(
                        String(round2(Math.max(0, parseNum(perFaanInput)) * 5))
                      );
                    }
                  }}
                  className="accent-amber-400"
                />
                {isZh ? '底數自動 = 每番 × 5' : 'Auto Base = 5 × Per Faan'}
              </label>

              {!autoBase5x && (
                <button
                  type="button"
                  onClick={() =>
                    setBaseInput(
                      String(round2(Math.max(0, parseNum(perFaanInput)) * 5))
                    )
                  }
                  className="rounded-md border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-400/25"
                >
                  {isZh
                    ? `套用每番×5 ($${round2(Math.max(0, parseNum(perFaanInput)) * 5)})`
                    : `Set 5× ($${round2(Math.max(0, parseNum(perFaanInput)) * 5)})`}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-emerald-200">
                <input
                  type="checkbox"
                  checked={showPayoutInput}
                  onChange={(e) => setShowPayoutInput(e.target.checked)}
                  className="accent-amber-400"
                />
                {isZh ? '於計番頁顯示金額' : 'Show $ in Tile Board'}
              </label>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenSetup}
                  className="rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-900 hover:text-amber-200"
                >
                  {isZh ? '番數設定' : 'Rules'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingStakes(false)}
                  className="rounded-lg border border-emerald-700 bg-emerald-900/70 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-800"
                >
                  {isZh ? '取消' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={commitEditStakes}
                  className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-bold text-emerald-950 hover:bg-amber-300 active:scale-95"
                >
                  {isZh ? '儲存' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {state.players.map((name, idx) => {
            const seatW = getSeatWind(idx, state.dealerIdx);
            const isDealer = idx === state.dealerIdx;
            const total = netTotals[idx];
            const cash = cashTotals[idx];
            const pend = pendingNet[idx];
            return (
              <div
                key={idx}
                className={`rounded-xl border p-2.5 transition ${
                  isDealer
                    ? 'border-amber-400/70 bg-emerald-950/90 ring-1 ring-amber-400/30'
                    : 'border-emerald-700/80 bg-emerald-950/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="rounded bg-emerald-800 px-1.5 py-0.5 text-[10px] font-bold text-emerald-100">
                    {isZh ? WIND_LABELS[seatW].zh : WIND_LABELS[seatW].en}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateState({ ...state, dealerIdx: idx })}
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold transition ${
                      isDealer
                        ? 'bg-amber-400 text-emerald-950'
                        : 'bg-emerald-900 text-emerald-300/70 hover:bg-emerald-800'
                    }`}
                  >
                    {isDealer
                      ? state.laZhuang > 0
                        ? isZh
                          ? `莊連${state.laZhuang}`
                          : `D+${state.laZhuang}`
                        : isZh
                        ? '莊家'
                        : 'Dealer'
                      : isZh
                      ? '設莊'
                      : 'Set D'}
                  </button>
                </div>

                <div className="mt-1.5">
                  {editingPlayer === idx ? (
                    <input
                      autoFocus
                      type="text"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      onBlur={() => commitEditName(idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitEditName(idx);
                        if (e.key === 'Escape') setEditingPlayer(null);
                      }}
                      className="w-full rounded border border-amber-400 bg-emerald-900 px-1.5 py-0.5 text-xs font-bold text-white outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEditName(idx)}
                      title={isZh ? '點擊修改名字' : 'Tap to rename'}
                      className="max-w-full truncate text-left text-xs font-bold text-white hover:text-amber-200"
                    >
                      {name}
                    </button>
                  )}
                </div>

                <p
                  className={`mt-1 text-xl font-extrabold tabular-nums ${
                    total > 0.005
                      ? 'text-amber-300'
                      : total < -0.005
                      ? 'text-rose-300'
                      : 'text-emerald-200/50'
                  }`}
                >
                  {fmtSigned(total)}
                </p>

                {Math.abs(pend) > 0.005 && (
                  <p className="text-[9px] text-orange-200/90 tabular-nums">
                    {isZh
                      ? `現金 ${fmtSigned(cash)} · 枱面 ${fmtSigned(pend)}`
                      : `Cash ${fmtSigned(cash)} · Tab ${fmtSigned(pend)}`}
                  </p>
                )}

                <p className="mt-0.5 text-[10px] text-emerald-300/70 tabular-nums">
                  {isZh
                    ? `糊 ${stats.wins[idx]} · 摸 ${stats.selfDraws[idx]} · 銃 ${stats.discards[idx]}`
                    : `W ${stats.wins[idx]} · SD ${stats.selfDraws[idx]} · L ${stats.discards[idx]}`}
                </p>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-emerald-300/65">
          <span>
            {isZh
              ? `目前：${WIND_LABELS[roundWind].zh}圈 · ${state.players[state.dealerIdx]}做莊${
                  state.laZhuang > 0 ? `（連 ${state.laZhuang}，記緊擺骰示意）` : ''
                } · 點名字可改名`
              : `Now: ${WIND_LABELS[roundWind].en} Round · Dealer: ${state.players[state.dealerIdx]} · Tap a name to rename`}
          </span>

          <button
            type="button"
            onClick={toggleEditStreak}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition active:scale-95 ${
              editingStreak
                ? 'border-amber-400 bg-amber-400 text-emerald-950'
                : 'border-amber-400/35 bg-emerald-950/70 text-amber-200 hover:border-amber-400'
            }`}
          >
            <span>
              {streakConfig.enabled
                ? isZh
                  ? `連莊 +${currentBonusFaan}番`
                  : `Streak +${currentBonusFaan}F`
                : isZh
                ? '連莊 關閉'
                : 'Streak Off'}
            </span>
            <span>{editingStreak ? '×' : '✎'}</span>
          </button>
        </div>

        {editingStreak && (
          <div className="space-y-2.5 rounded-xl border border-amber-400/40 bg-emerald-950/90 p-2.5 text-[11px]">
            <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-amber-200">
              <input
                type="checkbox"
                checked={stEnabledDraft}
                onChange={(e) => setStEnabledDraft(e.target.checked)}
                className="accent-amber-400"
              />
              {isZh
                ? '記錄此局時自動加計「連莊／莊家」番數'
                : 'Auto-add Dealer Streak (連莊) faan'}
            </label>

            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-emerald-900 p-1">
              <button
                type="button"
                onClick={() => resetStreakDraft('dealer_plus_2n')}
                className={`rounded-md py-1 text-[10px] font-bold ${
                  stModeDraft === 'dealer_plus_2n'
                    ? 'bg-amber-400 text-emerald-950'
                    : 'text-emerald-200'
                }`}
              >
                {isZh ? '莊1 / 連1=3 / 5 / 7 / 9' : '1+2n (D=1, +2 each)'}
              </button>
              <button
                type="button"
                onClick={() => resetStreakDraft('streak_2n_minus_1')}
                className={`rounded-md py-1 text-[10px] font-bold ${
                  stModeDraft === 'streak_2n_minus_1'
                    ? 'bg-amber-400 text-emerald-950'
                    : 'text-emerald-200'
                }`}
              >
                {isZh ? '連1起：1 / 3 / 5 / 7 / 9' : '2n-1 (S1=1, 3, 5, 7, 9)'}
              </button>
            </div>

            {stModeDraft === 'dealer_plus_2n' ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                    {isZh ? '莊家基本（番）' : 'Dealer base (Faan)'}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={stDealerFaanDraft}
                    onChange={(e) => setStDealerFaanDraft(e.target.value)}
                    className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                    {isZh ? '每連莊一次（番）' : 'Per streak (Faan)'}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={stPerStreakDraft}
                    onChange={(e) => setStPerStreakDraft(e.target.value)}
                    className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400"
                  />
                </label>
              </div>
            ) : (
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                  {isZh ? '連1後每次遞增（番，預設 2）' : 'Step after S1 (default 2)'}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={stPerStreakDraft}
                  onChange={(e) => setStPerStreakDraft(e.target.value)}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400"
                />
              </label>
            )}

            <div className="flex flex-col gap-1.5 text-emerald-200">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={stDealerLosesDraft}
                  onChange={(e) => setStDealerLosesDraft(e.target.checked)}
                  className="accent-amber-400"
                />
                {isZh
                  ? '閒家食莊家／自摸時，莊家亦需多付連莊番'
                  : 'Dealer also pays streak bonus when losing'}
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={stDrawStreakDraft}
                  onChange={(e) => setStDrawStreakDraft(e.target.checked)}
                  className="accent-amber-400"
                />
                {isZh
                  ? '流局時下局預設「連莊 (+1)」'
                  : 'Increment streak (+1) by default on a Draw'}
              </label>
            </div>

            <p className="text-[10px] text-emerald-300/75 tabular-nums">
              {stEnabledDraft
                ? isZh
                  ? `以目前連 ${state.laZhuang} 計：+${draftPreviewStreakFaan} 番（×$${settings.perFaan} = +$${round2(
                      draftPreviewStreakFaan * settings.perFaan
                    )}）。`
                  : `At streak ${state.laZhuang}: +${draftPreviewStreakFaan} Faan (+$${round2(
                      draftPreviewStreakFaan * settings.perFaan
                    )}).`
                : isZh
                ? '已關閉自動連莊加番。'
                : 'Auto streak bonus disabled.'}
            </p>

            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditingStreak(false)}
                className="rounded-lg border border-emerald-700 bg-emerald-900/70 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-800"
              >
                {isZh ? '取消' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={commitEditStreak}
                className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-bold text-emerald-950 hover:bg-amber-300 active:scale-95"
              >
                {isZh ? '儲存' : 'Save'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Real 拉莊 & 踢半 On-Table Pending Tabs Panel */}
      <section className="space-y-2.5 rounded-2xl border border-orange-400/40 bg-emerald-900/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-orange-200">
              {isZh
                ? `枱面拉莊記數（${tabConfig.enabled ? `×${tabConfig.multiplier}` : '已關閉'}）`
                : `拉莊 Pending Tabs (${tabConfig.enabled ? `×${tabConfig.multiplier}` : 'Off'})`}
            </h2>
            <p className="text-[10px] text-emerald-300/75">
              {tabConfig.enabled
                ? isZh
                  ? `${tabConfig.maxPulls > 0 ? `拉 ${tabConfig.maxPulls} 局斬纜` : '舖舖拉'} · ${
                      tabConfig.kickHalf ? '反贏／自摸踢半截數' : '反贏全數清'
                    }`
                  : `${tabConfig.maxPulls > 0 ? `Cut at ${tabConfig.maxPulls}` : 'Unlimited pull'} · ${
                      tabConfig.kickHalf ? 'Kick-half ON' : 'Full settle'
                    }`
                : isZh
                ? '目前改為每局即時現金結算'
                : 'Recording rounds as immediate cash'}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {activeTabs.length > 0 && (
              <button
                type="button"
                onClick={handleSettleAllTabs}
                className="rounded-lg bg-orange-400 px-2 py-1 text-[11px] font-bold text-emerald-950 hover:bg-orange-300 active:scale-95"
              >
                {isZh ? '清枱結算' : 'Settle All'}
              </button>
            )}
            <button
              type="button"
              onClick={toggleEditTabCfg}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition active:scale-95 ${
                editingTabCfg
                  ? 'border-orange-300 bg-orange-400 text-emerald-950'
                  : 'border-orange-400/40 bg-emerald-950/70 text-orange-200 hover:bg-emerald-900'
              }`}
            >
              {editingTabCfg
                ? isZh
                  ? '收起 ×'
                  : 'Close ×'
                : isZh
                ? '拉莊設定 ✎'
                : 'Tab Rules ✎'}
            </button>
          </div>
        </div>

        {editingTabCfg && (
          <div className="space-y-2.5 rounded-xl border border-orange-400/40 bg-emerald-950/90 p-2.5 text-[11px]">
            <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-orange-200">
              <input
                type="checkbox"
                checked={tbEnabledDraft}
                onChange={(e) => setTbEnabledDraft(e.target.checked)}
                className="accent-orange-400"
              />
              {isZh
                ? '啟用真正「拉莊」記數系統（贏家暫記數，不即付）'
                : 'Enable real 拉莊 pending-tab system'}
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                  {isZh ? '拉莊倍數（預設 1.5）' : 'Multiplier (default 1.5)'}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="any"
                  value={tbMultDraft}
                  onChange={(e) => setTbMultDraft(e.target.value)}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-orange-200 tabular-nums outline-none focus:border-orange-400"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                  {isZh
                    ? '斬纜上限（0＝舖舖拉）'
                    : 'Cut-line limit (0 = unlimited)'}
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={tbMaxPullsDraft}
                  onChange={(e) => setTbMaxPullsDraft(e.target.value)}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-orange-200 tabular-nums outline-none focus:border-orange-400"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-semibold text-emerald-200">
                {isZh ? '常用斬纜：' : 'Quick cap:'}
              </span>
              {[
                { v: '0', label: isZh ? '舖舖拉' : 'None' },
                { v: '3', label: isZh ? '拉3局斬' : '3 hands' },
                { v: '5', label: isZh ? '拉5局斬' : '5 hands' },
              ].map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setTbMaxPullsDraft(opt.v)}
                  className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                    tbMaxPullsDraft === opt.v
                      ? 'bg-orange-400 text-emerald-950'
                      : 'bg-emerald-900 text-emerald-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-semibold text-emerald-200">
                {isZh ? '小數處理：' : 'Rounding:'}
              </span>
              {(['exact', 'nearest_int', 'ceil_int'] as const).map((rm) => (
                <button
                  key={rm}
                  type="button"
                  onClick={() => setTbRoundingDraft(rm)}
                  className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                    tbRoundingDraft === rm
                      ? 'bg-orange-400 text-emerald-950'
                      : 'bg-emerald-900 text-emerald-200'
                  }`}
                >
                  {isZh ? ROUNDING_LABELS[rm].zh : ROUNDING_LABELS[rm].en}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1.5 text-emerald-200">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={tbKickHalfDraft}
                  onChange={(e) => setTbKickHalfDraft(e.target.checked)}
                  className="accent-orange-400"
                />
                {isZh
                  ? '啟用「踢半」：被拉者反贏拉莊者／自摸，舊數付一半截數'
                  : 'Kick half (50%) when debtor beats creditor or self-draws'}
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={tbClearUnrelatedDraft}
                  onChange={(e) => setTbClearUnrelatedDraft(e.target.checked)}
                  className="accent-orange-400"
                />
                {isZh
                  ? '其他玩家食胡／出銃時，未牽涉嘅枱面數全數清數'
                  : 'Settle unrelated tabs in full (100%) on any other win'}
              </label>
            </div>

            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditingTabCfg(false)}
                className="rounded-lg border border-emerald-700 bg-emerald-900/70 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-800"
              >
                {isZh ? '取消' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={commitEditTabCfg}
                className="rounded-lg bg-orange-400 px-3 py-1 text-[11px] font-bold text-emerald-950 hover:bg-orange-300 active:scale-95"
              >
                {isZh ? '儲存' : 'Save'}
              </button>
            </div>
          </div>
        )}

        {activeTabs.length === 0 ? (
          <p className="rounded-xl bg-emerald-950/50 px-3 py-2 text-[11px] text-emerald-300/60">
            {isZh
              ? '枱面暫無拉莊記數。開出一局後，應付籌碼會自動掛喺呢度。'
              : 'No pending tabs on the table yet.'}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {activeTabs.map((t) => (
              <li
                key={`${t.fromIdx}-${t.toIdx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-400/30 bg-emerald-950/80 px-2.5 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-white">
                    {state.players[t.fromIdx]}
                  </span>
                  <span className="mx-1.5 text-orange-300">→</span>
                  <span className="font-bold text-white">
                    {state.players[t.toIdx]}
                  </span>
                  <span className="ml-2 font-extrabold text-orange-300 tabular-nums">
                    ${t.amount}
                  </span>
                  <span className="ml-1.5 rounded bg-orange-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-orange-200">
                    {isZh
                      ? t.pulls === 1
                        ? '記數 1'
                        : `拉莊 ${t.pulls}`
                      : `#${t.pulls}`}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleSettleSingleTab(t.fromIdx, t.toIdx, true)}
                    className="rounded-md border border-orange-400/40 bg-orange-950/60 px-2 py-1 text-[10px] font-bold text-orange-200 hover:bg-orange-900/60"
                  >
                    {isZh ? '踢半' : 'Half'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleSettleSingleTab(t.fromIdx, t.toIdx, false)
                    }
                    className="rounded-md bg-orange-400 px-2 py-1 text-[10px] font-bold text-emerald-950 hover:bg-orange-300"
                  >
                    {isZh ? '全清' : 'Clear'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 3. Quick Instant Payouts (Dice / Kong / Chase / False Win / Flowers) */}
      <InstantBonusPanel
        isZh={isZh}
        settings={settings}
        state={state}
        onSaveBonus={handleSaveBonusRecord}
        onUpdateBonusConfig={handleUpdateBonusConfig}
      />

      {/* 4. Round Entry Form */}
      <ScoreEntryForm
        key={draft ? `draft-${draft.id}` : 'idle-entry'}
        isZh={isZh}
        settings={settings}
        state={state}
        pendingTabs={pendingTabs}
        tabConfig={tabConfig}
        streakConfig={streakConfig}
        draft={draft}
        onSave={handleSaveRecord}
        onDismissDraft={onDismissDraft}
      />

      {/* 5. Settlement & Share Card */}
      {(state.records.length > 0 || activeTabs.length > 0) && (
        <section className="rounded-2xl border border-amber-400/40 bg-emerald-950 p-3.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-amber-200">
                {isZh
                  ? activeTabs.length > 0
                    ? '最少轉帳結算（含枱面未清數）'
                    : '最少轉帳結算'
                  : activeTabs.length > 0
                  ? 'Settlement Transfers (incl. Tabs)'
                  : 'Settlement Transfers'}
              </h2>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleCopySummary}
                className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-emerald-950 hover:bg-amber-300 active:scale-95"
              >
                {copied
                  ? isZh
                    ? '已複製 ✓'
                    : 'Copied ✓'
                  : isZh
                  ? '複製戰績'
                  : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleResetSession}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  confirmReset
                    ? 'bg-rose-500 text-white'
                    : 'border border-emerald-700 bg-emerald-900/70 text-emerald-200 hover:bg-emerald-800'
                }`}
              >
                {confirmReset
                  ? isZh
                    ? '再按確認清空'
                    : 'Confirm Reset'
                  : isZh
                  ? '重置戰績'
                  : 'Reset'}
              </button>
            </div>
          </div>

          {transfers.length === 0 ? (
            <p className="text-xs text-emerald-300/65">
              {isZh
                ? '四家已打和，無須轉帳。'
                : 'All settled — no transfers needed.'}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {transfers.map((t, i) => (
                <li
                  key={`${t.fromIdx}-${t.toIdx}-${i}`}
                  className="flex items-center justify-between rounded-xl bg-emerald-900/50 px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-white">
                    {t.fromName}
                    <span className="mx-2 text-amber-300">→</span>
                    {t.toName}
                  </span>
                  <span className="font-extrabold text-amber-300 tabular-nums">
                    ${t.amount}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 6. Round History */}
      <section className="rounded-2xl border border-emerald-800 bg-emerald-900/60 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-white">
            {isZh
              ? `對局紀錄 (${state.records.length})`
              : `Round History (${state.records.length})`}
          </h2>
          {state.records.length > 0 && (
            <button
              type="button"
              onClick={handleUndoLast}
              className="rounded-lg border border-rose-400/40 bg-rose-950/40 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-900/50"
            >
              {isZh ? '撤銷上一筆' : 'Undo Last'}
            </button>
          )}
        </div>

        {state.records.length === 0 ? (
          <p className="py-4 text-center text-xs text-emerald-300/50">
            {isZh
              ? '暫未有紀錄，可從上方新增或由「點牌計番」帶入。'
              : 'No rounds yet. Add one above or send from Tile Board.'}
          </p>
        ) : (
          <ul className="space-y-2">
            {state.records.map((rec, i) => {
              const num = state.records.length - i;
              const isBonus = rec.kind === 'bonus';
              const isSettle = rec.kind === 'settle';
              const hasCash = rec.deltas.some((d) => Math.abs(d) > 0.005);
              return (
                <li
                  key={rec.id}
                  className={`rounded-xl border p-2.5 ${
                    isBonus
                      ? 'border-sky-400/30 bg-sky-950/30'
                      : isSettle
                      ? 'border-orange-400/35 bg-orange-950/25'
                      : 'border-emerald-800 bg-emerald-950/70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-emerald-300/70 tabular-nums">
                        #{num}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-bold ${
                          isBonus
                            ? 'bg-sky-400/20 text-sky-200'
                            : isSettle
                            ? 'bg-orange-400/20 text-orange-200'
                            : 'bg-amber-400/20 text-amber-200'
                        }`}
                      >
                        {isZh
                          ? KIND_LABELS[rec.kind].zh
                          : KIND_LABELS[rec.kind].en}
                      </span>
                      <span className="text-emerald-200/80">
                        {rec.roundLabel}
                      </span>
                    </div>
                    {rec.winners.length > 0 && (
                      <span className="font-semibold text-emerald-300 tabular-nums">
                        {rec.winners
                          .map(
                            (w) =>
                              `${state.players[w.playerIdx]} ${w.faan}${
                                isZh ? '番' : 'F'
                              }`
                          )
                          .join(' · ')}
                      </span>
                    )}
                  </div>

                  {rec.note && (
                    <p className="mt-1 text-[11px] text-emerald-200/80">
                      {rec.note}
                    </p>
                  )}

                  {rec.tabEvents && rec.tabEvents.length > 0 && (
                    <div className="mt-1.5 space-y-1">
                      {rec.tabEvents.map((ev, eIdx) => (
                        <p
                          key={eIdx}
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                            ev.type === 'pull' || ev.type === 'open'
                              ? 'bg-orange-400/15 text-orange-200'
                              : ev.type === 'kick_half'
                              ? 'bg-emerald-400/15 text-emerald-200'
                              : 'bg-amber-400/15 text-amber-200'
                          }`}
                        >
                          {formatTabEvent(
                            ev,
                            state.players,
                            isZh,
                            tabConfig.multiplier
                          )}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="mt-2 grid grid-cols-4 gap-1">
                    {state.players.map((pName, pIdx) => {
                      const d = rec.deltas[pIdx] ?? 0;
                      return (
                        <div
                          key={pIdx}
                          className="rounded-lg bg-emerald-900/50 px-1.5 py-1 text-center"
                        >
                          <p className="truncate text-[9px] text-emerald-200/70">
                            {pName}
                          </p>
                          <p
                            className={`text-[11px] font-bold tabular-nums ${
                              d > 0.005
                                ? 'text-amber-300'
                                : d < -0.005
                                ? 'text-rose-300'
                                : 'text-emerald-300/40'
                            }`}
                          >
                            {hasCash ? fmtSigned(d) : isZh ? '記數' : 'Tab'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 7. Collapsible Table Rules Quick Reference */}
      <section className="rounded-2xl border border-emerald-800/80 bg-emerald-950/60 p-3">
        <button
          type="button"
          onClick={() => setShowRulesRef((prev) => !prev)}
          className="flex w-full items-center justify-between text-left text-xs font-bold text-emerald-200 hover:text-amber-200"
        >
          <span>
            {isZh ? '牌桌規矩備忘（取牌／補花／上牌／罰則）' : 'Table Etiquette & Rules Notes'}
          </span>
          <span>{showRulesRef ? '▴' : '▾'}</span>
        </button>

        {showRulesRef && (
          <ul className="mt-2.5 space-y-1.5 border-t border-emerald-800/80 pt-2.5 text-[11px] leading-relaxed text-emerald-100/85">
            <li>
              <strong className="text-amber-200">取牌：</strong>
              打骰後逆時針每次取 4 隻，閒家 16 隻、莊家多取 1 隻尾牌共 17 隻。
            </li>
            <li>
              <strong className="text-amber-200">補花：</strong>
              莊家先換完手上所有花牌（新摸入花牌亦要再換），講一聲「請」才輪到下家補花；四家補完才開打。
            </li>
            <li>
              <strong className="text-amber-200">連莊擺骰：</strong>
              須於牌前放骰子以點數示意連莊數，未擺放其他玩家有權唔計連莊加番。
            </li>
            <li>
              <strong className="text-amber-200">暗槓展示：</strong>
              暗槓不揭開，但完局後必須展示；無展示或非真暗槓，賠每家 10 番。
            </li>
            <li>
              <strong className="text-amber-200">上牌／食胡：</strong>
              上牌將上家打出嘅牌放中間（例：手有四五萬上三萬 → 排「四 三 五萬」）；自摸須先開摸入嘅牌再開其餘手牌。
            </li>
            <li>
              <strong className="text-amber-200">詐胡：</strong>
              即時賠每家 30 番，不入拉莊，亦不影響枱面原有記數。
            </li>
          </ul>
        )}
      </section>
    </div>
  );
}

/* ---------- Instant Mid-Hand Bonus Panel ---------- */

function InstantBonusPanel({
  isZh,
  settings,
  state,
  onSaveBonus,
  onUpdateBonusConfig,
}: {
  isZh: boolean;
  settings: CalcSettings;
  state: ScoreboardState;
  onSaveBonus: (record: RoundRecord) => void;
  onUpdateBonusConfig: (next: BonusConfig) => void;
}) {
  const bonusConfig = state.bonusConfig ?? DEFAULT_BONUS_CONFIG;

  const [selectedId, setSelectedId] = useState<BonusPresetId | null>(null);
  const [actorIdx, setActorIdx] = useState<number>(state.dealerIdx);
  const [counterpartyIdx, setCounterpartyIdx] = useState<number>(
    (state.dealerIdx + 1) % 4
  );
  const [directionOverride, setDirectionOverride] =
    useState<BonusDirection | null>(null);
  const [customAmtStr, setCustomAmtStr] = useState('');
  const [note, setNote] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [editingCfg, setEditingCfg] = useState(false);
  const [draftAmounts, setDraftAmounts] = useState<Record<BonusPresetId, string>>(
    () =>
      Object.fromEntries(
        BONUS_PRESET_ORDER.map((id) => [
          id,
          String(DEFAULT_BONUS_CONFIG.presets[id].amount),
        ])
      ) as Record<BonusPresetId, string>
  );
  const [draftDirections, setDraftDirections] = useState<
    Record<BonusPresetId, BonusDirection>
  >(
    () =>
      Object.fromEntries(
        BONUS_PRESET_ORDER.map((id) => [
          id,
          DEFAULT_BONUS_CONFIG.presets[id].direction,
        ])
      ) as Record<BonusPresetId, BonusDirection>
  );
  const [draftUnitModes, setDraftUnitModes] = useState<
    Record<BonusPresetId, BonusUnitMode>
  >(
    () =>
      Object.fromEntries(
        BONUS_PRESET_ORDER.map((id) => [
          id,
          DEFAULT_BONUS_CONFIG.presets[id].unitMode,
        ])
      ) as Record<BonusPresetId, BonusUnitMode>
  );

  const savedTimer = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  function flashSaved(msg: string) {
    setSavedMsg(msg);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSavedMsg(null), 2200);
  }

  function handleSelectPreset(id: BonusPresetId) {
    if (selectedId === id) {
      setSelectedId(null);
      return;
    }
    setEditingCfg(false);
    setSelectedId(id);
    setDirectionOverride(null);
    setCustomAmtStr('');
    setNote('');
    if (actorIdx === counterpartyIdx) {
      setCounterpartyIdx((actorIdx + 1) % 4);
    }
  }

  function handleToggleEditCfg() {
    if (!editingCfg) {
      setSelectedId(null);
      const amounts = {} as Record<BonusPresetId, string>;
      const directions = {} as Record<BonusPresetId, BonusDirection>;
      const unitModes = {} as Record<BonusPresetId, BonusUnitMode>;
      for (const id of BONUS_PRESET_ORDER) {
        const p = bonusConfig.presets[id] ?? DEFAULT_BONUS_CONFIG.presets[id];
        amounts[id] = String(p.amount);
        directions[id] = p.direction;
        unitModes[id] = p.unitMode;
      }
      setDraftAmounts(amounts);
      setDraftDirections(directions);
      setDraftUnitModes(unitModes);
      setEditingCfg(true);
    } else {
      setEditingCfg(false);
    }
  }

  function handleSaveConfig() {
    const presets = {} as BonusConfig['presets'];
    for (const id of BONUS_PRESET_ORDER) {
      presets[id] = {
        amount: Math.max(0, parseNum(draftAmounts[id])),
        direction: draftDirections[id],
        unitMode: draftUnitModes[id],
      };
    }
    onUpdateBonusConfig({ presets });
    setEditingCfg(false);
  }

  function handleResetConfigDefaults() {
    const amounts = {} as Record<BonusPresetId, string>;
    const directions = {} as Record<BonusPresetId, BonusDirection>;
    const unitModes = {} as Record<BonusPresetId, BonusUnitMode>;
    for (const id of BONUS_PRESET_ORDER) {
      const p = DEFAULT_BONUS_CONFIG.presets[id];
      amounts[id] = String(p.amount);
      directions[id] = p.direction;
      unitModes[id] = p.unitMode;
    }
    setDraftAmounts(amounts);
    setDraftDirections(directions);
    setDraftUnitModes(unitModes);
  }

  function handlePickActor(idx: number) {
    setActorIdx(idx);
    if (counterpartyIdx === idx) {
      setCounterpartyIdx((idx + 1) % 4);
    }
  }

  const activePreset = selectedId
    ? bonusConfig.presets[selectedId] ?? DEFAULT_BONUS_CONFIG.presets[selectedId]
    : null;
  const activeDirection: BonusDirection =
    directionOverride ?? activePreset?.direction ?? 'collect_3';
  const defaultUnitAmount = activePreset
    ? getBonusUnitAmount(
        activePreset.amount,
        activePreset.unitMode,
        settings.perFaan
      )
    : 0;
  const unitAmount =
    customAmtStr.trim() !== '' && Number.isFinite(Number(customAmtStr))
      ? Math.max(0, round2(Number(customAmtStr)))
      : defaultUnitAmount;

  const previewDeltas = useMemo((): [number, number, number, number] => {
    if (!selectedId) return [0, 0, 0, 0];
    return computeBonusDeltas(
      activeDirection,
      unitAmount,
      actorIdx,
      counterpartyIdx
    );
  }, [selectedId, activeDirection, unitAmount, actorIdx, counterpartyIdx]);

  function handleCommitBonus() {
    if (!selectedId) return;
    const meta = BONUS_META[selectedId];
    const roundWind = getRoundWind(state.roundWindIdx);
    const roundLabel = isZh
      ? `${WIND_LABELS[roundWind].zh}圈 · ${state.players[state.dealerIdx]}莊${
          state.laZhuang > 0 ? ` 連${state.laZhuang}` : ''
        }`
      : `${WIND_LABELS[roundWind].en} · ${state.players[state.dealerIdx]} (D${
          state.laZhuang > 0 ? `+${state.laZhuang}` : ''
        })`;

    const title = isZh ? meta.zh : meta.en;
    const autoDetail =
      activeDirection === 'collect_3'
        ? isZh
          ? `${title} · ${state.players[actorIdx]} 收（位位畀 $${unitAmount}）`
          : `${title} · ${state.players[actorIdx]} collects $${unitAmount} each`
        : activeDirection === 'pay_3'
        ? isZh
          ? `${title} · ${state.players[actorIdx]} 賠 3 家（各 $${unitAmount}）`
          : `${title} · ${state.players[actorIdx]} pays $${unitAmount} each`
        : isZh
        ? `${title} · ${state.players[counterpartyIdx]} → ${state.players[actorIdx]} $${unitAmount}`
        : `${title} · ${state.players[counterpartyIdx]} → ${state.players[actorIdx]} $${unitAmount}`;

    const fullNote = note.trim() ? `${autoDetail}（${note.trim()}）` : autoDetail;

    const record: RoundRecord = {
      id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      roundLabel,
      roundWindIdx: state.roundWindIdx,
      dealerIdx: state.dealerIdx,
      laZhuang: state.laZhuang,
      kind: 'bonus',
      loserIdx:
        activeDirection === 'pay_3'
          ? actorIdx
          : activeDirection === 'one_to_one'
          ? counterpartyIdx
          : null,
      winners: [],
      deltas: previewDeltas,
      note: fullNote,
      dealerAction: 'keep_same',
      prevRoundWindIdx: state.roundWindIdx,
      prevDealerIdx: state.dealerIdx,
      prevLaZhuang: state.laZhuang,
      prevPendingTabs: clonePendingTabs(state.pendingTabs),
    };

    onSaveBonus(record);
    flashSaved(isZh ? `已即時記錄：${autoDetail}` : `Logged: ${autoDetail}`);
    setSelectedId(null);
    setCustomAmtStr('');
    setNote('');
    setDirectionOverride(null);
  }

  function renderPresetButton(id: BonusPresetId) {
    const meta = BONUS_META[id];
    const preset = bonusConfig.presets[id] ?? DEFAULT_BONUS_CONFIG.presets[id];
    const resolvedAmt = getBonusUnitAmount(
      preset.amount,
      preset.unitMode,
      settings.perFaan
    );
    const active = selectedId === id;
    const isPenalty = preset.direction === 'pay_3';
    return (
      <button
        key={id}
        type="button"
        onClick={() => handleSelectPreset(id)}
        className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition active:scale-95 ${
          active
            ? isPenalty
              ? 'border-rose-300 bg-rose-400 text-emerald-950 shadow-sm'
              : 'border-sky-300 bg-sky-400 text-emerald-950 shadow-sm'
            : isPenalty
            ? 'border-rose-400/35 bg-rose-950/35 text-rose-100 hover:border-rose-300/60'
            : 'border-emerald-700 bg-emerald-950/70 text-emerald-100 hover:border-sky-400/50 hover:bg-emerald-800/80'
        }`}
      >
        <span className="text-[11px] font-bold">
          {isZh ? meta.zh : meta.en}
        </span>
        <span
          className={`mt-0.5 text-[10px] font-semibold tabular-nums ${
            active
              ? 'text-emerald-950/85'
              : isPenalty
              ? 'text-rose-300'
              : 'text-sky-300'
          }`}
        >
          {preset.unitMode === 'per_faan'
            ? `${preset.direction === 'pay_3' ? '−' : '+'}${preset.amount}${
                isZh ? '番' : 'F'
              } ($${resolvedAmt})`
            : `${preset.direction === 'pay_3' ? '−' : '+'}$${resolvedAmt}`}
        </span>
      </button>
    );
  }

  return (
    <section className="space-y-2.5 rounded-2xl border border-sky-400/35 bg-emerald-900/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold text-sky-200">
            {isZh
              ? '即時收付（不轉莊／不影響拉莊）'
              : 'Instant Payouts (no dealer or tab change)'}
          </h2>
          <p className="text-[10px] text-emerald-300/70">
            {isZh
              ? '含圍骰、一二三、暗槓、假暗槓、被追牌、詐胡、花牌'
              : 'Dice, kongs, chased, false win, and flowers'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleEditCfg}
          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition active:scale-95 ${
            editingCfg
              ? 'border-sky-300 bg-sky-400 text-emerald-950'
              : 'border-sky-400/40 bg-emerald-950/70 text-sky-200 hover:bg-emerald-900'
          }`}
        >
          {editingCfg
            ? isZh
              ? '收起設定 ×'
              : 'Close ×'
            : isZh
            ? '設定金額 ✎'
            : 'Edit Amounts ✎'}
        </button>
      </div>

      {/* Group 1: Official Rule Dice / Kong / Penalty Presets */}
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
        {BONUS_RULE_PRESETS.map(renderPresetButton)}
      </div>

      {/* Group 2: House Flower & Chase Presets */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {BONUS_HOUSE_PRESETS.map(renderPresetButton)}
      </div>

      {savedMsg && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-950/90 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200">
          ✓ {savedMsg}
        </div>
      )}

      {/* Per-Item Settings Editor */}
      {editingCfg && (
        <div className="space-y-2 rounded-xl border border-sky-400/40 bg-emerald-950/90 p-2.5">
          <div className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
            {BONUS_PRESET_ORDER.map((id) => {
              const meta = BONUS_META[id];
              return (
                <div
                  key={id}
                  className="space-y-1.5 rounded-lg bg-emerald-900/50 px-2.5 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">
                        {isZh ? meta.zh : meta.en}
                      </p>
                      <p className="text-[10px] text-emerald-300/70">
                        {isZh ? meta.descZh : meta.descEn}
                      </p>
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={draftAmounts[id]}
                      onChange={(e) =>
                        setDraftAmounts((prev) => ({
                          ...prev,
                          [id]: e.target.value,
                        }))
                      }
                      className="w-16 shrink-0 rounded-lg border border-emerald-700 bg-emerald-950 px-2 py-1 text-right text-xs font-bold text-sky-200 tabular-nums outline-none focus:border-sky-400"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                    <div className="flex rounded-md bg-emerald-950 p-0.5">
                      {(['collect_3', 'pay_3', 'one_to_one'] as const).map(
                        (dir) => (
                          <button
                            key={dir}
                            type="button"
                            onClick={() =>
                              setDraftDirections((prev) => ({
                                ...prev,
                                [id]: dir,
                              }))
                            }
                            className={`rounded px-1.5 py-0.5 font-bold ${
                              draftDirections[id] === dir
                                ? 'bg-sky-400 text-emerald-950'
                                : 'text-emerald-300/75'
                            }`}
                          >
                            {isZh
                              ? DIRECTION_LABELS[dir].zh
                              : DIRECTION_LABELS[dir].en}
                          </button>
                        )
                      )}
                    </div>

                    <div className="flex rounded-md bg-emerald-950 p-0.5">
                      {(['per_faan', 'flat'] as const).map((um) => (
                        <button
                          key={um}
                          type="button"
                          onClick={() =>
                            setDraftUnitModes((prev) => ({
                              ...prev,
                              [id]: um,
                            }))
                          }
                          className={`rounded px-1.5 py-0.5 font-bold ${
                            draftUnitModes[id] === um
                              ? 'bg-amber-400 text-emerald-950'
                              : 'text-emerald-300/75'
                          }`}
                        >
                          {um === 'per_faan'
                            ? isZh
                              ? '×番'
                              : '×Faan'
                            : isZh
                            ? '固定$'
                            : 'Flat $'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[10px] text-emerald-300/70">
            {isZh
              ? `目前每番 $${settings.perFaan}；每項預設可獨立設為「×番」或「固定$」。`
              : `Current rate $${settings.perFaan}/faan; each preset supports ×Faan or Flat $.`}
          </p>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleResetConfigDefaults}
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-900"
            >
              {isZh ? '恢復預設' : 'Reset Defaults'}
            </button>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setEditingCfg(false)}
                className="rounded-lg border border-emerald-700 bg-emerald-900/70 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-800"
              >
                {isZh ? '取消' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSaveConfig}
                className="rounded-lg bg-sky-400 px-3 py-1 text-[11px] font-bold text-emerald-950 hover:bg-sky-300 active:scale-95"
              >
                {isZh ? '儲存' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Selected Preset Recording Drawer */}
      {selectedId && (
        <div className="space-y-2.5 rounded-xl border border-sky-400/45 bg-emerald-950/90 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-sky-200">
                {isZh ? BONUS_META[selectedId].zh : BONUS_META[selectedId].en}
                <span className="ml-1.5 text-[10px] font-normal text-emerald-300/75">
                  {isZh
                    ? BONUS_META[selectedId].descZh
                    : BONUS_META[selectedId].descEn}
                </span>
              </p>
            </div>
            <div className="flex rounded-md bg-emerald-900 p-0.5 text-[10px]">
              {(['collect_3', 'pay_3', 'one_to_one'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setDirectionOverride(dir)}
                  className={`rounded px-2 py-1 font-bold ${
                    activeDirection === dir
                      ? 'bg-sky-400 text-emerald-950'
                      : 'text-emerald-200/80'
                  }`}
                >
                  {isZh
                    ? DIRECTION_LABELS[dir].zh
                    : DIRECTION_LABELS[dir].en}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1 text-[11px] font-semibold text-emerald-200">
              {activeDirection === 'pay_3'
                ? isZh
                  ? '付款者（即時賠 3 家）'
                  : 'Payer (pays all 3)'
                : isZh
                ? '收錢者'
                : 'Collector'}
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {state.players.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handlePickActor(idx)}
                  className={`truncate rounded-lg px-2 py-1.5 text-xs font-bold transition ${
                    actorIdx === idx
                      ? activeDirection === 'pay_3'
                        ? 'bg-rose-500 text-white'
                        : 'bg-sky-400 text-emerald-950'
                      : 'border border-emerald-700 bg-emerald-900/70 text-emerald-100'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {activeDirection === 'one_to_one' && (
            <div>
              <p className="mb-1 text-[11px] font-semibold text-emerald-200">
                {isZh ? '付款者（1 對 1）' : 'Payer (1-to-1)'}
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {state.players.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={idx === actorIdx}
                    onClick={() => setCounterpartyIdx(idx)}
                    className={`truncate rounded-lg px-2 py-1.5 text-xs font-bold transition disabled:opacity-30 ${
                      counterpartyIdx === idx
                        ? 'bg-rose-500 text-white'
                        : 'border border-emerald-700 bg-emerald-900/70 text-emerald-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                {isZh
                  ? '每位金額（留空用預設）'
                  : 'Amount each (optional)'}
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                placeholder={String(defaultUnitAmount)}
                value={customAmtStr}
                onChange={(e) => setCustomAmtStr(e.target.value)}
                className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-sky-200 tabular-nums placeholder:text-emerald-400/45 outline-none focus:border-sky-400"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                {isZh ? '備註（選填）' : 'Note (optional)'}
              </span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isZh ? '例：圍骰六、春夏秋冬' : 'e.g. triple 6s'}
                className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-xs text-white placeholder:text-emerald-400/40 outline-none focus:border-sky-400"
              />
            </label>
          </div>

          <div className="grid grid-cols-4 gap-1 rounded-lg bg-emerald-900/60 p-1.5">
            {state.players.map((p, idx) => {
              const d = previewDeltas[idx];
              return (
                <div key={idx} className="text-center">
                  <p className="truncate text-[9px] text-emerald-200/70">{p}</p>
                  <p
                    className={`text-xs font-extrabold tabular-nums ${
                      d > 0.005
                        ? 'text-amber-300'
                        : d < -0.005
                        ? 'text-rose-300'
                        : 'text-emerald-300/45'
                    }`}
                  >
                    {fmtSigned(d)}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="rounded-xl border border-emerald-700 bg-emerald-900/70 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-800"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleCommitBonus}
              className="flex-1 rounded-xl bg-sky-400 py-2 text-xs font-extrabold text-emerald-950 transition hover:bg-sky-300 active:scale-[0.99]"
            >
              {isZh
                ? `即時記錄「${BONUS_META[selectedId].zh}」`
                : `Log ${BONUS_META[selectedId].en}`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------- Round Entry Form ---------- */

function ScoreEntryForm({
  isZh,
  settings,
  state,
  pendingTabs,
  tabConfig,
  streakConfig,
  draft,
  onSave,
  onDismissDraft,
}: {
  isZh: boolean;
  settings: CalcSettings;
  state: ScoreboardState;
  pendingTabs: PendingTabMatrix;
  tabConfig: LaZhuangTabConfig;
  streakConfig: LaZhuangConfig;
  draft: PendingScoreDraft | null;
  onSave: (
    record: RoundRecord,
    nextPendingTabs: PendingTabMatrix,
    clearHand: boolean
  ) => void;
  onDismissDraft: () => void;
}) {
  const matchedSeatIdx = draft
    ? Math.max(
        0,
        [0, 1, 2, 3].findIndex(
          (i) => getSeatWind(i, state.dealerIdx) === draft.seatWind
        )
      )
    : state.dealerIdx;

  const initialKind: RoundKind = draft
    ? draft.winMethod === 'self_draw'
      ? 'self_draw'
      : draft.doubleWin || draft.tripleWin
      ? 'multi_win'
      : 'discard'
    : 'discard';

  const initialLoser = (matchedSeatIdx + 1) % 4;
  const initialMultiWinners: number[] =
    draft && draft.tripleWin
      ? [0, 1, 2, 3].filter((i) => i !== initialLoser)
      : draft && draft.doubleWin
      ? [
          matchedSeatIdx,
          [0, 1, 2, 3].find((i) => i !== initialLoser && i !== matchedSeatIdx)!,
        ]
      : [
          matchedSeatIdx,
          (initialLoser + 1) % 4 === matchedSeatIdx
            ? (initialLoser + 2) % 4
            : (initialLoser + 1) % 4,
        ];

  const [kind, setKind] = useState<RoundKind>(initialKind);
  const [winnerIdx, setWinnerIdx] = useState<number>(matchedSeatIdx);
  const [loserIdx, setLoserIdx] = useState<number>(initialLoser);
  const [faanStr, setFaanStr] = useState<string>(draft ? String(draft.faan) : '10');
  const [customAmtStr, setCustomAmtStr] = useState<string>('');
  const [multiWinners, setMultiWinners] = useState<number[]>(initialMultiWinners);
  const [multiFaan, setMultiFaan] = useState<string[]>(() =>
    [0, 1, 2, 3].map((i) =>
      draft && i === matchedSeatIdx ? String(draft.faan) : '10'
    )
  );
  const [adjustStrs, setAdjustStrs] = useState<[string, string, string, string]>([
    '0',
    '0',
    '0',
    '0',
  ]);
  const [useOverride, setUseOverride] = useState(false);
  const [overrideStrs, setOverrideStrs] = useState<
    [string, string, string, string]
  >(['0', '0', '0', '0']);
  const [note, setNote] = useState<string>(draft ? draft.summary : '');
  const [manualDealerAction, setManualDealerAction] =
    useState<DealerAction | null>(null);
  const [applyStreakBonusManual, setApplyStreakBonusManual] = useState<
    boolean | null
  >(() => (draft?.includesDealerBonus ? false : null));
  const [useTabsManual, setUseTabsManual] = useState<boolean | null>(null);
  const [clearHand, setClearHand] = useState<boolean>(Boolean(draft));

  const dealerBonusFaan = getDealerBonusFaan(state.laZhuang, streakConfig);
  const dealerBonusMoney = round2(dealerBonusFaan * settings.perFaan);
  const applyStreakBonus = applyStreakBonusManual ?? streakConfig.enabled;
  const extraDealerMoney = applyStreakBonus ? dealerBonusMoney : 0;

  const isWinKind =
    kind === 'discard' ||
    kind === 'self_draw' ||
    kind === 'bao' ||
    kind === 'multi_win';

  const useTabs = isWinKind && !useOverride && (useTabsManual ?? tabConfig.enabled);

  const singleFaan = Math.max(0, parseNum(faanStr));
  const baseHandAmount = round2(settings.baseMoney + singleFaan * settings.perFaan);
  const unitAmount =
    customAmtStr.trim() !== '' && Number.isFinite(Number(customAmtStr))
      ? Math.max(0, round2(Number(customAmtStr)))
      : baseHandAmount;

  const winPairs = useMemo((): TabWinPair[] => {
    const dealerIdx = state.dealerIdx;
    const dealerLoseOk = streakConfig.applyWhenDealerLoses;

    if (kind === 'discard') {
      const bonusApplies =
        winnerIdx === dealerIdx || (loserIdx === dealerIdx && dealerLoseOk);
      return [
        {
          payerIdx: loserIdx,
          winnerIdx,
          amount: round2(unitAmount + (bonusApplies ? extraDealerMoney : 0)),
        },
      ];
    }
    if (kind === 'self_draw') {
      const pairs: TabWinPair[] = [];
      for (let i = 0; i < 4; i++) {
        if (i === winnerIdx) continue;
        const pay =
          winnerIdx === dealerIdx
            ? round2(unitAmount + extraDealerMoney)
            : i === dealerIdx && dealerLoseOk
            ? round2(unitAmount + extraDealerMoney)
            : unitAmount;
        pairs.push({ payerIdx: i, winnerIdx, amount: pay });
      }
      return pairs;
    }
    if (kind === 'bao') {
      const total =
        winnerIdx === dealerIdx
          ? round2((unitAmount + extraDealerMoney) * 3)
          : round2(unitAmount * 3 + (dealerLoseOk ? extraDealerMoney : 0));
      return [{ payerIdx: loserIdx, winnerIdx, amount: total }];
    }
    if (kind === 'multi_win') {
      return multiWinners
        .filter((w) => w !== loserIdx)
        .map((w) => {
          const wf = Math.max(0, parseNum(multiFaan[w]));
          const wBase = round2(settings.baseMoney + wf * settings.perFaan);
          const bonusApplies =
            w === dealerIdx || (loserIdx === dealerIdx && dealerLoseOk);
          return {
            payerIdx: loserIdx,
            winnerIdx: w,
            amount: round2(wBase + (bonusApplies ? extraDealerMoney : 0)),
          };
        });
    }
    return [];
  }, [
    kind,
    winnerIdx,
    loserIdx,
    unitAmount,
    multiWinners,
    multiFaan,
    settings.baseMoney,
    settings.perFaan,
    state.dealerIdx,
    streakConfig.applyWhenDealerLoses,
    extraDealerMoney,
  ]);

  const tabResult = useMemo(() => {
    if (!useTabs) {
      return {
        cashDeltas: [0, 0, 0, 0] as [number, number, number, number],
        nextTabs: clonePendingTabs(pendingTabs),
        events: [] as TabEvent[],
      };
    }
    return applyLaZhuangRound(pendingTabs, winPairs, tabConfig);
  }, [useTabs, pendingTabs, winPairs, tabConfig]);

  const directDeltas = useMemo((): [number, number, number, number] => {
    if (kind === 'adjust') {
      return [
        parseNum(adjustStrs[0]),
        parseNum(adjustStrs[1]),
        parseNum(adjustStrs[2]),
        parseNum(adjustStrs[3]),
      ];
    }
    if (kind === 'draw') return [0, 0, 0, 0];
    const d: [number, number, number, number] = [0, 0, 0, 0];
    for (const wp of winPairs) {
      d[wp.payerIdx] = round2(d[wp.payerIdx] - wp.amount);
      d[wp.winnerIdx] = round2(d[wp.winnerIdx] + wp.amount);
    }
    return d;
  }, [kind, adjustStrs, winPairs]);

  const effectiveCashDeltas: [number, number, number, number] =
    useOverride && isWinKind
      ? [
          parseNum(overrideStrs[0]),
          parseNum(overrideStrs[1]),
          parseNum(overrideStrs[2]),
          parseNum(overrideStrs[3]),
        ]
      : useTabs
      ? tabResult.cashDeltas
      : directDeltas;

  const deltaSum = round2(
    effectiveCashDeltas[0] +
      effectiveCashDeltas[1] +
      effectiveCashDeltas[2] +
      effectiveCashDeltas[3]
  );

  const defaultDealerAction: DealerAction =
    kind === 'draw'
      ? streakConfig.drawIncrementsStreak
        ? 'keep_streak'
        : 'keep_same'
      : kind === 'adjust'
      ? 'keep_same'
      : kind === 'multi_win'
      ? multiWinners.includes(state.dealerIdx)
        ? 'keep_streak'
        : 'pass'
      : winnerIdx === state.dealerIdx
      ? 'keep_streak'
      : 'pass';

  const dealerAction = manualDealerAction ?? defaultDealerAction;

  const streakTag =
    dealerBonusFaan > 0
      ? state.laZhuang > 0
        ? isZh
          ? `連莊${state.laZhuang} +${dealerBonusFaan}番`
          : `Streak+${state.laZhuang} (+${dealerBonusFaan}F)`
        : isZh
        ? `莊家 +${dealerBonusFaan}番`
        : `Dealer (+${dealerBonusFaan}F)`
      : '';

  const streakBonusAppliedToRound =
    applyStreakBonus &&
    dealerBonusFaan > 0 &&
    ((kind === 'discard' &&
      (winnerIdx === state.dealerIdx ||
        (loserIdx === state.dealerIdx && streakConfig.applyWhenDealerLoses))) ||
      ((kind === 'self_draw' || kind === 'bao') &&
        (winnerIdx === state.dealerIdx || streakConfig.applyWhenDealerLoses)) ||
      (kind === 'multi_win' &&
        multiWinners.some(
          (w) =>
            w !== loserIdx &&
            (w === state.dealerIdx ||
              (loserIdx === state.dealerIdx &&
                streakConfig.applyWhenDealerLoses))
        )));

  const selfDrawSummary =
    kind === 'self_draw'
      ? winnerIdx === state.dealerIdx && applyStreakBonus && dealerBonusMoney > 0
        ? isZh
          ? `莊家自摸：每家 $${round2(
              unitAmount + dealerBonusMoney
            )}（含連莊 $${dealerBonusMoney}，共 $${round2(
              (unitAmount + dealerBonusMoney) * 3
            )}）`
          : `Dealer self-draw: each $${round2(
              unitAmount + dealerBonusMoney
            )} (total $${round2((unitAmount + dealerBonusMoney) * 3)})`
        : winnerIdx !== state.dealerIdx &&
          applyStreakBonus &&
          streakConfig.applyWhenDealerLoses &&
          dealerBonusMoney > 0
        ? isZh
          ? `閒家各 $${unitAmount} · 莊家（${state.players[state.dealerIdx]}）多付 $${dealerBonusMoney} 共 $${round2(
              unitAmount + dealerBonusMoney
            )}`
          : `Others $${unitAmount} · Dealer (${state.players[state.dealerIdx]}) $${round2(
              unitAmount + dealerBonusMoney
            )}`
        : isZh
        ? `每家 $${unitAmount}（共 $${round2(unitAmount * 3)}）`
        : `Each $${unitAmount} (total $${round2(unitAmount * 3)})`
      : null;

  function handleKindChange(next: RoundKind) {
    setKind(next);
    setUseOverride(false);
    setManualDealerAction(null);
  }

  function handlePickWinner(idx: number) {
    setWinnerIdx(idx);
    if (loserIdx === idx) setLoserIdx((idx + 1) % 4);
  }

  function handlePickLoser(idx: number) {
    setLoserIdx(idx);
    if (kind === 'multi_win') {
      setMultiWinners((prev) => prev.filter((w) => w !== idx));
    } else if (winnerIdx === idx) {
      setWinnerIdx((idx + 1) % 4);
    }
  }

  function toggleMultiWinner(idx: number) {
    if (idx === loserIdx) return;
    setMultiWinners((prev) => {
      if (prev.includes(idx)) return prev.filter((w) => w !== idx);
      return [...prev, idx].slice(0, 3);
    });
  }

  function handleToggleOverride() {
    if (!useOverride) {
      setOverrideStrs([
        String(directDeltas[0]),
        String(directDeltas[1]),
        String(directDeltas[2]),
        String(directDeltas[3]),
      ]);
      setUseOverride(true);
    } else {
      setUseOverride(false);
    }
  }

  const canSave =
    kind !== 'multi_win' ||
    multiWinners.filter((w) => w !== loserIdx).length >= 2;

  function handleSubmit() {
    if (!canSave) return;
    const roundWind = getRoundWind(state.roundWindIdx);
    const roundLabel = isZh
      ? `${WIND_LABELS[roundWind].zh}圈 · ${state.players[state.dealerIdx]}莊${
          state.laZhuang > 0 ? ` 連${state.laZhuang}` : ''
        }`
      : `${WIND_LABELS[roundWind].en} · ${state.players[state.dealerIdx]} (D${
          state.laZhuang > 0 ? `+${state.laZhuang}` : ''
        })`;

    let winners: RoundWinnerEntry[] = [];
    let savedLoser: number | null = null;

    if (kind === 'discard' || kind === 'bao') {
      savedLoser = loserIdx;
      const wp = winPairs[0];
      winners = [
        {
          playerIdx: winnerIdx,
          faan: singleFaan,
          payout: wp ? wp.amount : 0,
          summary: draft?.summary || undefined,
        },
      ];
    } else if (kind === 'self_draw') {
      winners = [
        {
          playerIdx: winnerIdx,
          faan: singleFaan,
          payout:
            winnerIdx === state.dealerIdx
              ? round2(unitAmount + extraDealerMoney)
              : unitAmount,
          summary: draft?.summary || undefined,
        },
      ];
    } else if (kind === 'multi_win') {
      savedLoser = loserIdx;
      winners = winPairs.map((wp) => ({
        playerIdx: wp.winnerIdx,
        faan: Math.max(0, parseNum(multiFaan[wp.winnerIdx])),
        payout: wp.amount,
      }));
    }

    const rawNote = note.trim();
    const finalNote =
      streakBonusAppliedToRound && streakTag
        ? rawNote
          ? `${rawNote} · ${streakTag}`
          : streakTag
        : rawNote || undefined;

    const record: RoundRecord = {
      id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      roundLabel,
      roundWindIdx: state.roundWindIdx,
      dealerIdx: state.dealerIdx,
      laZhuang: state.laZhuang,
      kind,
      loserIdx: savedLoser,
      winners,
      deltas: effectiveCashDeltas,
      note: finalNote,
      tabEvents: useTabs ? tabResult.events : undefined,
      dealerAction,
      prevRoundWindIdx: state.roundWindIdx,
      prevDealerIdx: state.dealerIdx,
      prevLaZhuang: state.laZhuang,
      prevPendingTabs: clonePendingTabs(pendingTabs),
    };

    const nextTabs = useTabs ? tabResult.nextTabs : clonePendingTabs(pendingTabs);
    onSave(record, nextTabs, clearHand);
    setNote('');
    setCustomAmtStr('');
    setUseOverride(false);
    setManualDealerAction(null);
    setApplyStreakBonusManual(null);
    setUseTabsManual(null);
    setAdjustStrs(['0', '0', '0', '0']);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold text-white">
          {isZh ? '記錄此局' : 'Record Round'}
        </h2>
        <span className="text-[10px] text-emerald-300/75">
          {useTabs
            ? isZh
              ? '已啟用拉莊記數，將自動計算×1.5及踢半'
              : '拉莊 tabs ON — auto ×1.5 & kick-half'
            : isZh
            ? '先選結果，核對金額後保存'
            : 'Pick result & verify payouts'}
        </span>
      </div>

      {draft && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-2 text-[11px] text-amber-100">
          <div>
            <p className="font-bold text-amber-300">
              {isZh
                ? `已從點牌計番帶入：${draft.faan} 番（${
                    draft.winMethod === 'self_draw'
                      ? '自摸'
                      : draft.tripleWin
                      ? '三響'
                      : draft.doubleWin
                      ? '雙響'
                      : '出銃'
                  }）`
                : `Imported from calculator: ${draft.faan} Faan (${draft.winMethod})`}
            </p>
            {draft.summary && (
              <p className="mt-0.5 text-amber-100/85">{draft.summary}</p>
            )}
            {draft.includesDealerBonus && (
              <p className="mt-0.5 text-[10px] font-semibold text-amber-200">
                {isZh
                  ? '手牌已計莊家／連莊，已自動關閉此處重複加番。'
                  : 'Dealer/streak already counted in Tile Board — auto bonus turned off here.'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onDismissDraft}
            className="shrink-0 rounded px-1.5 py-0.5 font-bold text-amber-200 hover:bg-amber-400/20"
          >
            ×
          </button>
        </div>
      )}

      {/* Round Kind Selector */}
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
        {(
          [
            'discard',
            'self_draw',
            'multi_win',
            'bao',
            'draw',
            'adjust',
          ] as RoundKind[]
        ).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => handleKindChange(k)}
            className={`rounded-lg py-1.5 text-[11px] font-bold transition active:scale-95 ${
              kind === k
                ? 'bg-amber-400 text-emerald-950 shadow-sm'
                : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-800'
            }`}
          >
            {isZh ? KIND_LABELS[k].zh : KIND_LABELS[k].en}
          </button>
        ))}
      </div>

      {/* Winner & Loser Pickers */}
      {(kind === 'discard' || kind === 'self_draw' || kind === 'bao') && (
        <div className="space-y-2.5">
          <div>
            <p className="mb-1 text-[11px] font-semibold text-emerald-200">
              {isZh ? '食糊家（贏家）' : 'Winner'}
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {state.players.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handlePickWinner(idx)}
                  className={`truncate rounded-lg px-2 py-1.5 text-xs font-bold transition ${
                    winnerIdx === idx
                      ? 'bg-amber-400 text-emerald-950'
                      : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {(kind === 'discard' || kind === 'bao') && (
            <div>
              <p className="mb-1 text-[11px] font-semibold text-emerald-200">
                {kind === 'bao'
                  ? isZh
                    ? '包牌者（代付 3 倍）'
                    : 'Payer (Bao 3×)'
                  : isZh
                  ? '出銃家（輸家）'
                  : 'Discarder'}
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {state.players.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={idx === winnerIdx}
                    onClick={() => handlePickLoser(idx)}
                    className={`truncate rounded-lg px-2 py-1.5 text-xs font-bold transition disabled:opacity-30 ${
                      loserIdx === idx
                        ? 'bg-rose-500 text-white'
                        : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-emerald-200">
                {isZh ? '手牌番數' : 'Hand Faan'}
              </span>
              <input
                type="number"
                inputMode="decimal"
                value={faanStr}
                onChange={(e) => setFaanStr(e.target.value)}
                className="w-full rounded-lg border border-emerald-700 bg-emerald-950 px-2.5 py-1.5 text-sm font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-emerald-200">
                {kind === 'self_draw' || kind === 'bao'
                  ? isZh
                    ? '手牌每家金額（留空自動算）'
                    : 'Base per payer $ (optional)'
                  : isZh
                  ? '手牌金額（留空自動算）'
                  : 'Base override $ (optional)'}
              </span>
              <input
                type="number"
                inputMode="decimal"
                placeholder={String(baseHandAmount)}
                value={customAmtStr}
                onChange={(e) => setCustomAmtStr(e.target.value)}
                className="w-full rounded-lg border border-emerald-700 bg-emerald-950 px-2.5 py-1.5 text-sm font-bold text-white tabular-nums placeholder:text-emerald-400/40 outline-none focus:border-amber-400"
              />
            </label>
          </div>
          {selfDrawSummary && (
            <p className="text-[10px] text-emerald-300/80 tabular-nums">
              {selfDrawSummary}
            </p>
          )}
        </div>
      )}

      {kind === 'multi_win' && (
        <div className="space-y-2.5">
          <div>
            <p className="mb-1 text-[11px] font-semibold text-emerald-200">
              {isZh ? '出銃家（一砲多響）' : 'Discarder'}
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {state.players.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handlePickLoser(idx)}
                  className={`truncate rounded-lg px-2 py-1.5 text-xs font-bold ${
                    loserIdx === idx
                      ? 'bg-rose-500 text-white'
                      : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1 text-[11px] font-semibold text-emerald-200">
              {isZh
                ? '點選 2–3 位贏家及各自番數'
                : 'Pick 2–3 winners & their faan'}
            </p>
            <div className="space-y-1.5">
              {state.players.map((p, idx) => {
                if (idx === loserIdx) return null;
                const picked = multiWinners.includes(idx);
                const wp = winPairs.find((x) => x.winnerIdx === idx);
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleMultiWinner(idx)}
                      className={`w-24 shrink-0 truncate rounded-lg px-2 py-1.5 text-xs font-bold ${
                        picked
                          ? 'bg-amber-400 text-emerald-950'
                          : 'border border-emerald-700 bg-emerald-950/70 text-emerald-200'
                      }`}
                    >
                      {p}
                    </button>
                    {picked && (
                      <>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={multiFaan[idx]}
                          onChange={(e) => {
                            const next = multiFaan.slice();
                            next[idx] = e.target.value;
                            setMultiFaan(next);
                          }}
                          className="w-20 rounded-lg border border-emerald-700 bg-emerald-950 px-2 py-1 text-xs font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400"
                        />
                        <span className="text-[11px] text-emerald-200/80 tabular-nums">
                          {isZh
                            ? `番 → $${wp?.amount ?? 0}`
                            : `F → $${wp?.amount ?? 0}`}
                        </span>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            {!canSave && (
              <p className="mt-1 text-[10px] font-semibold text-rose-300">
                {isZh ? '請至少選擇 2 位贏家' : 'Select at least 2 winners'}
              </p>
            )}
          </div>
        </div>
      )}

      {kind === 'adjust' && (
        <div>
          <p className="mb-1.5 text-[11px] font-semibold text-emerald-200">
            {isZh
              ? '輸入各家即時現金調整（正＝收，負＝付；不影響拉莊）'
              : 'Immediate cash adjustment (+ win, − pay; tabs unchanged)'}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {state.players.map((p, idx) => (
              <label key={idx} className="block">
                <span className="mb-0.5 block truncate text-[10px] font-semibold text-emerald-200">
                  {p}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={adjustStrs[idx]}
                  onChange={(e) => {
                    const next: [string, string, string, string] = [
                      ...adjustStrs,
                    ];
                    next[idx] = e.target.value;
                    setAdjustStrs(next);
                  }}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-950 px-2 py-1 text-xs font-bold text-white tabular-nums outline-none focus:border-amber-400"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Streak Bonus + 拉莊 Tab Toggle + Override */}
      {isWinKind && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-3">
            {dealerBonusFaan > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-amber-200">
                <input
                  type="checkbox"
                  checked={applyStreakBonus}
                  onChange={(e) => setApplyStreakBonusManual(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>
                  {isZh
                    ? `${streakTag}（+$${dealerBonusMoney}）`
                    : `${streakTag} (+$${dealerBonusMoney})`}
                </span>
              </label>
            )}

            {!useOverride && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-orange-200">
                <input
                  type="checkbox"
                  checked={useTabsManual ?? tabConfig.enabled}
                  onChange={(e) => setUseTabsManual(e.target.checked)}
                  className="accent-orange-400"
                />
                <span>{isZh ? '入拉莊記數' : 'Use 拉莊 Tabs'}</span>
              </label>
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleOverride}
            className="font-semibold text-amber-300 hover:text-amber-200"
          >
            {useOverride
              ? isZh
                ? '▾ 恢復自動計算'
                : '▾ Restore auto'
              : isZh
              ? '▸ 手動改即付金額'
              : '▸ Override cash'}
          </button>
        </div>
      )}

      {useOverride && isWinKind && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {state.players.map((p, idx) => (
              <label key={idx} className="block">
                <span className="mb-0.5 block truncate text-[10px] text-emerald-200">
                  {p}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={overrideStrs[idx]}
                  onChange={(e) => {
                    const next: [string, string, string, string] = [
                      ...overrideStrs,
                    ];
                    next[idx] = e.target.value;
                    setOverrideStrs(next);
                  }}
                  className="w-full rounded-lg border border-amber-400/50 bg-emerald-950 px-2 py-1 text-xs font-bold text-amber-200 tabular-nums outline-none"
                />
              </label>
            ))}
          </div>
          <p className="text-[10px] text-amber-200/80">
            {isZh
              ? '手動覆寫將以即時現金記錄，不變動枱面拉莊記數。'
              : 'Manual overrides log as immediate cash without altering pending tabs.'}
          </p>
        </div>
      )}

      {/* Note + Dealer Transition */}
      <div className="space-y-2 border-t border-emerald-800/80 pt-2.5">
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={
            isZh
              ? '備註／牌型（選填，例：門叮、清一色）'
              : 'Note / hand summary (optional)'
          }
          className="w-full rounded-lg border border-emerald-700 bg-emerald-950/80 px-2.5 py-1.5 text-xs text-white placeholder:text-emerald-300/45 outline-none focus:border-amber-400"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            <span className="font-semibold text-emerald-200">
              {isZh ? '下局：' : 'Next:'}
            </span>
            {(
              [
                ['pass', isZh ? '過莊' : 'Pass'],
                ['keep_streak', isZh ? '連莊 (+1)' : 'Keep +1'],
                ['keep_same', isZh ? '維持' : 'Hold'],
              ] as const
            ).map(([act, label]) => (
              <button
                key={act}
                type="button"
                onClick={() => setManualDealerAction(act)}
                className={`rounded-md px-2 py-1 font-bold ${
                  dealerAction === act
                    ? 'bg-amber-400 text-emerald-950'
                    : 'bg-emerald-950/70 text-emerald-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {draft && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-emerald-200">
              <input
                type="checkbox"
                checked={clearHand}
                onChange={(e) => setClearHand(e.target.checked)}
                className="accent-amber-400"
              />
              {isZh ? '儲存後清空手牌' : 'Clear hand on save'}
            </label>
          )}
        </div>
      </div>

      {/* Live Preview: 拉莊 Tab Changes + Immediate Cash */}
      <div className="space-y-2 rounded-xl border border-emerald-800 bg-emerald-950/80 p-2.5">
        {useTabs && tabResult.events.length > 0 && (
          <div className="space-y-1">
            <p className="text-[10px] font-bold text-orange-200">
              {isZh ? '枱面拉莊／踢半異動：' : 'Tab Updates:'}
            </p>
            {tabResult.events.map((ev, i) => (
              <p
                key={i}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                  ev.type === 'pull' || ev.type === 'open'
                    ? 'bg-orange-400/15 text-orange-200'
                    : ev.type === 'kick_half'
                    ? 'bg-emerald-400/15 text-emerald-200'
                    : 'bg-amber-400/15 text-amber-200'
                }`}
              >
                {formatTabEvent(ev, state.players, isZh, tabConfig.multiplier)}
              </p>
            ))}
          </div>
        )}

        <div>
          <p className="mb-1 text-[10px] font-semibold text-emerald-300/75">
            {isZh ? '本局即時現金收付：' : 'Immediate Cash This Round:'}
          </p>
          <div className="grid grid-cols-4 gap-1">
            {state.players.map((p, idx) => {
              const d = effectiveCashDeltas[idx];
              return (
                <div key={idx} className="text-center">
                  <p className="truncate text-[9px] text-emerald-200/70">{p}</p>
                  <p
                    className={`text-xs font-extrabold tabular-nums ${
                      d > 0.005
                        ? 'text-amber-300'
                        : d < -0.005
                        ? 'text-rose-300'
                        : 'text-emerald-300/45'
                    }`}
                  >
                    {fmtSigned(d)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {Math.abs(deltaSum) > 0.005 && (
          <p className="text-center text-[10px] font-semibold text-amber-300">
            {isZh
              ? `提示：現金總和為 ${fmtSigned(deltaSum)}（不等於 $0）`
              : `Note: cash net sum is ${fmtSigned(deltaSum)} (not $0)`}
          </p>
        )}
      </div>

      <button
        type="button"
        disabled={!canSave}
        onClick={handleSubmit}
        className="w-full rounded-xl bg-amber-400 py-2.5 text-sm font-extrabold text-emerald-950 shadow-sm transition hover:bg-amber-300 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
      >
        {isZh ? '記錄此局' : 'Save Round'}
      </button>
    </section>
  );
}