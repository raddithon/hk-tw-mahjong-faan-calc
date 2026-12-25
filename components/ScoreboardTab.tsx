'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  advanceRoundState,
  BONUS_PRESET_ORDER,
  cloneBonusConfig,
  computeBonusDeltas,
  computeSettlement,
  computeTotals,
  DEFAULT_BONUS_CONFIG,
  getBonusUnitAmount,
  getRoundWind,
  getSeatWind,
  type BonusConfig,
  type BonusDirection,
  type BonusPresetId,
  type BonusUnitMode,
  type DealerAction,
  type PendingScoreDraft,
  type RoundKind,
  type RoundRecord,
  type RoundWinnerEntry,
  type ScoreboardState,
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
  bonus: { zh: '即收', en: 'Bonus' },
  adjust: { zh: '自由調整', en: 'Adjust' },
};

const BONUS_META: Record<
  BonusPresetId,
  { zh: string; en: string; descZh: string; descEn: string }
> = {
  closed_kong: {
    zh: '暗槓',
    en: 'C. Kong',
    descZh: '暗槓即時收付',
    descEn: 'Concealed kong instant payout',
  },
  chase_hit: {
    zh: '追打',
    en: 'Chase',
    descZh: '追打即時收付',
    descEn: 'Chase discard instant payout',
  },
  chase_miss: {
    zh: '追唔到',
    en: 'No Chase',
    descZh: '追唔到即時收付',
    descEn: 'Missed chase instant payout',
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
};

const DIRECTION_LABELS: Record<BonusDirection, { zh: string; en: string }> = {
  collect_3: { zh: '位位畀', en: 'All 3 pay' },
  pay_3: { zh: '賠3家', en: 'Pays 3' },
  one_to_one: { zh: '1對1', en: '1-to-1' },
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
  const [editingPlayer, setEditingPlayer] = useState<number | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [editingStakes, setEditingStakes] = useState(false);
  const [baseInput, setBaseInput] = useState('');
  const [perFaanInput, setPerFaanInput] = useState('');
  const [showPayoutInput, setShowPayoutInput] = useState(false);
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

  const totals = useMemo(() => computeTotals(state.records), [state.records]);
  const transfers = useMemo(
    () => computeSettlement(state.players, totals),
    [state.players, totals]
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
      setBaseInput(String(settings.baseMoney));
      setPerFaanInput(String(settings.perFaan));
      setShowPayoutInput(settings.showPayout);
      setEditingStakes(true);
    } else {
      setEditingStakes(false);
    }
  }

  function commitEditStakes() {
    const nextBase = Math.max(0, parseNum(baseInput));
    const nextPerFaan = Math.max(0, parseNum(perFaanInput));
    onUpdateSettings({
      ...settings,
      baseMoney: nextBase,
      perFaan: nextPerFaan,
      showPayout: showPayoutInput,
    });
    setEditingStakes(false);
  }

  function handleSaveRecord(record: RoundRecord, clearHand: boolean) {
    const nextClock = advanceRoundState(state, record.dealerAction);
    onUpdateState({
      ...state,
      ...nextClock,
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

  function handleUndoLast() {
    if (state.records.length === 0) return;
    const [latest, ...rest] = state.records;
    onUpdateState({
      ...state,
      roundWindIdx: latest.prevRoundWindIdx,
      dealerIdx: latest.prevDealerIdx,
      laZhuang: latest.prevLaZhuang,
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
      records: [],
    });
  }

  async function handleCopySummary() {
    const lines: string[] = [
      isZh
        ? `🀄 台灣麻雀戰績（共 ${state.records.length} 筆紀錄）`
        : `🀄 TW Mahjong Scoreboard (${state.records.length} entries)`,
      isZh
        ? `收費：底 $${settings.baseMoney} / 每番 $${settings.perFaan}`
        : `Stakes: Base $${settings.baseMoney} / $${settings.perFaan} per Faan`,
      '──────────',
    ];
    for (let i = 0; i < 4; i++) {
      lines.push(`${state.players[i]}：${fmtSigned(totals[i])}`);
    }
    if (transfers.length > 0) {
      lines.push('──────────');
      lines.push(isZh ? '最少轉帳結算：' : 'Settlement:');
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

  return (
    <div className="space-y-3.5 pb-10">
      {/* 1. Table Wind, Dealer & 4-Player Standings */}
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
                {isZh ? '拉莊' : 'Streak'}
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
          <div className="rounded-xl border border-amber-400/40 bg-emerald-950/90 p-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                  {isZh ? '底（$）' : 'Base ($)'}
                </span>
                <input
                  autoFocus
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={baseInput}
                  onChange={(e) => setBaseInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEditStakes();
                    if (e.key === 'Escape') setEditingStakes(false);
                  }}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold text-emerald-200">
                  {isZh ? '每番（$）' : 'Per Faan ($)'}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={perFaanInput}
                  onChange={(e) => setPerFaanInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEditStakes();
                    if (e.key === 'Escape') setEditingStakes(false);
                  }}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900 px-2.5 py-1.5 text-sm font-bold text-amber-300 tabular-nums outline-none focus:border-amber-400"
                />
              </label>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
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
            const total = totals[idx];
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
                    onClick={() =>
                      onUpdateState({ ...state, dealerIdx: idx })
                    }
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

                <p className="mt-0.5 text-[10px] text-emerald-300/70 tabular-nums">
                  {isZh
                    ? `糊 ${stats.wins[idx]} · 摸 ${stats.selfDraws[idx]} · 銃 ${stats.discards[idx]}`
                    : `W ${stats.wins[idx]} · SD ${stats.selfDraws[idx]} · L ${stats.discards[idx]}`}
                </p>
              </div>
            );
          })}
        </div>

        <p className="text-[10px] text-emerald-300/65">
          {isZh
            ? `目前：${WIND_LABELS[roundWind].zh}圈 · ${state.players[state.dealerIdx]}做莊${
                state.laZhuang > 0 ? `（連 ${state.laZhuang}）` : ''
              } · 點名字可改名`
            : `Now: ${WIND_LABELS[roundWind].en} Round · Dealer: ${state.players[state.dealerIdx]} · Tap a name to rename`}
        </p>
      </section>

      {/* 2. Quick Instant Payouts (暗槓 / 追打 / 追唔到 / 一台花 / 花齊1234) */}
      <InstantBonusPanel
        isZh={isZh}
        settings={settings}
        state={state}
        onSaveBonus={handleSaveBonusRecord}
        onUpdateBonusConfig={handleUpdateBonusConfig}
      />

      {/* 3. Round Entry Form (keyed by draft.id so calculator drafts pre-fill cleanly without useEffect) */}
      <ScoreEntryForm
        key={draft ? `draft-${draft.id}` : 'idle-entry'}
        isZh={isZh}
        settings={settings}
        state={state}
        draft={draft}
        onSave={handleSaveRecord}
        onDismissDraft={onDismissDraft}
      />

      {/* 4. Settlement & Share Card */}
      {state.records.length > 0 && (
        <section className="rounded-2xl border border-amber-400/40 bg-emerald-950 p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-amber-200">
              {isZh ? '最少轉帳結算' : 'Settlement Transfers'}
            </h2>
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

      {/* 5. Round History */}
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
              return (
                <li
                  key={rec.id}
                  className={`rounded-xl border p-2.5 ${
                    isBonus
                      ? 'border-sky-400/30 bg-sky-950/30'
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
                            {fmtSigned(d)}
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
  const [draftUnitMode, setDraftUnitMode] = useState<BonusUnitMode>('flat');
  const [draftAmounts, setDraftAmounts] = useState<Record<BonusPresetId, string>>(
    () => ({
      closed_kong: String(DEFAULT_BONUS_CONFIG.presets.closed_kong.amount),
      chase_hit: String(DEFAULT_BONUS_CONFIG.presets.chase_hit.amount),
      chase_miss: String(DEFAULT_BONUS_CONFIG.presets.chase_miss.amount),
      flower_set: String(DEFAULT_BONUS_CONFIG.presets.flower_set.amount),
      flower_1234: String(DEFAULT_BONUS_CONFIG.presets.flower_1234.amount),
    })
  );
  const [draftDirections, setDraftDirections] = useState<
    Record<BonusPresetId, BonusDirection>
  >(() => ({
    closed_kong: DEFAULT_BONUS_CONFIG.presets.closed_kong.direction,
    chase_hit: DEFAULT_BONUS_CONFIG.presets.chase_hit.direction,
    chase_miss: DEFAULT_BONUS_CONFIG.presets.chase_miss.direction,
    flower_set: DEFAULT_BONUS_CONFIG.presets.flower_set.direction,
    flower_1234: DEFAULT_BONUS_CONFIG.presets.flower_1234.direction,
  }));

  const savedTimer = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  function flashSaved(msg: string) {
    setSavedMsg(msg);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSavedMsg(null), 2000);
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
      setDraftUnitMode(bonusConfig.unitMode);
      setDraftAmounts({
        closed_kong: String(bonusConfig.presets.closed_kong.amount),
        chase_hit: String(bonusConfig.presets.chase_hit.amount),
        chase_miss: String(bonusConfig.presets.chase_miss.amount),
        flower_set: String(bonusConfig.presets.flower_set.amount),
        flower_1234: String(bonusConfig.presets.flower_1234.amount),
      });
      setDraftDirections({
        closed_kong: bonusConfig.presets.closed_kong.direction,
        chase_hit: bonusConfig.presets.chase_hit.direction,
        chase_miss: bonusConfig.presets.chase_miss.direction,
        flower_set: bonusConfig.presets.flower_set.direction,
        flower_1234: bonusConfig.presets.flower_1234.direction,
      });
      setEditingCfg(true);
    } else {
      setEditingCfg(false);
    }
  }

  function handleSaveConfig() {
    const next: BonusConfig = {
      unitMode: draftUnitMode,
      presets: {
        closed_kong: {
          amount: Math.max(0, parseNum(draftAmounts.closed_kong)),
          direction: draftDirections.closed_kong,
        },
        chase_hit: {
          amount: Math.max(0, parseNum(draftAmounts.chase_hit)),
          direction: draftDirections.chase_hit,
        },
        chase_miss: {
          amount: Math.max(0, parseNum(draftAmounts.chase_miss)),
          direction: draftDirections.chase_miss,
        },
        flower_set: {
          amount: Math.max(0, parseNum(draftAmounts.flower_set)),
          direction: draftDirections.flower_set,
        },
        flower_1234: {
          amount: Math.max(0, parseNum(draftAmounts.flower_1234)),
          direction: draftDirections.flower_1234,
        },
      },
    };
    onUpdateBonusConfig(next);
    setEditingCfg(false);
  }

  function handleResetConfigDefaults() {
    setDraftUnitMode(DEFAULT_BONUS_CONFIG.unitMode);
    setDraftAmounts({
      closed_kong: String(DEFAULT_BONUS_CONFIG.presets.closed_kong.amount),
      chase_hit: String(DEFAULT_BONUS_CONFIG.presets.chase_hit.amount),
      chase_miss: String(DEFAULT_BONUS_CONFIG.presets.chase_miss.amount),
      flower_set: String(DEFAULT_BONUS_CONFIG.presets.flower_set.amount),
      flower_1234: String(DEFAULT_BONUS_CONFIG.presets.flower_1234.amount),
    });
    setDraftDirections({
      closed_kong: DEFAULT_BONUS_CONFIG.presets.closed_kong.direction,
      chase_hit: DEFAULT_BONUS_CONFIG.presets.chase_hit.direction,
      chase_miss: DEFAULT_BONUS_CONFIG.presets.chase_miss.direction,
      flower_set: DEFAULT_BONUS_CONFIG.presets.flower_set.direction,
      flower_1234: DEFAULT_BONUS_CONFIG.presets.flower_1234.direction,
    });
  }

  function handlePickActor(idx: number) {
    setActorIdx(idx);
    if (counterpartyIdx === idx) {
      setCounterpartyIdx((idx + 1) % 4);
    }
  }

  const activePreset = selectedId ? bonusConfig.presets[selectedId] : null;
  const activeDirection: BonusDirection =
    directionOverride ?? activePreset?.direction ?? 'collect_3';
  const defaultUnitAmount = activePreset
    ? getBonusUnitAmount(
        activePreset.amount,
        bonusConfig.unitMode,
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
    };

    onSaveBonus(record);
    flashSaved(
      isZh ? `已記錄：${autoDetail}` : `Saved: ${autoDetail}`
    );
    setSelectedId(null);
    setCustomAmtStr('');
    setNote('');
    setDirectionOverride(null);
  }

  return (
    <section className="space-y-2.5 rounded-2xl border border-sky-400/35 bg-emerald-900/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold text-sky-200">
            {isZh
              ? '即時收付（唔轉莊／唔改拉莊）'
              : 'Instant Payouts (no dealer rotation)'}
          </h2>
          <p className="text-[10px] text-emerald-300/70">
            {isZh
              ? '點選暗槓、追打、追唔到或花牌即可即時計入'
              : 'Tap closed kong, chase, or flower bonuses to log mid-hand'}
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

      {/* 5 Quick Preset Buttons */}
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
        {BONUS_PRESET_ORDER.map((id) => {
          const meta = BONUS_META[id];
          const preset = bonusConfig.presets[id];
          const resolvedAmt = getBonusUnitAmount(
            preset.amount,
            bonusConfig.unitMode,
            settings.perFaan
          );
          const active = selectedId === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectPreset(id)}
              className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition active:scale-95 ${
                active
                  ? 'border-sky-300 bg-sky-400 text-emerald-950 shadow-sm'
                  : 'border-emerald-700 bg-emerald-950/70 text-emerald-100 hover:border-sky-400/50 hover:bg-emerald-800/80'
              }`}
            >
              <span className="text-[11px] font-bold">
                {isZh ? meta.zh : meta.en}
              </span>
              <span
                className={`mt-0.5 text-[10px] font-semibold tabular-nums ${
                  active ? 'text-emerald-950/80' : 'text-sky-300'
                }`}
              >
                {bonusConfig.unitMode === 'per_faan'
                  ? `${preset.amount}${isZh ? '番' : 'F'} ($${resolvedAmt})`
                  : `$${resolvedAmt}`}
              </span>
            </button>
          );
        })}
      </div>

      {savedMsg && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-950/90 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200">
          ✓ {savedMsg}
        </div>
      )}

      {/* Inline Settings Editor for All 5 Instant Bonuses */}
      {editingCfg && (
        <div className="space-y-2.5 rounded-xl border border-sky-400/40 bg-emerald-950/90 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-sky-200">
              {isZh ? '計算方式：' : 'Amount unit:'}
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-emerald-900 p-0.5">
              <button
                type="button"
                onClick={() => setDraftUnitMode('flat')}
                className={`rounded-md px-2 py-1 font-bold ${
                  draftUnitMode === 'flat'
                    ? 'bg-sky-400 text-emerald-950'
                    : 'text-emerald-200'
                }`}
              >
                {isZh ? '固定金額 ($)' : 'Fixed ($)'}
              </button>
              <button
                type="button"
                onClick={() => setDraftUnitMode('per_faan')}
                className={`rounded-md px-2 py-1 font-bold ${
                  draftUnitMode === 'per_faan'
                    ? 'bg-sky-400 text-emerald-950'
                    : 'text-emerald-200'
                }`}
              >
                {isZh ? '乘以每番 (×每番)' : '× Per Faan'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {BONUS_PRESET_ORDER.map((id) => {
              const meta = BONUS_META[id];
              return (
                <div
                  key={id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-900/50 px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white">
                      {isZh ? meta.zh : meta.en}
                    </p>
                    <p className="text-[10px] text-emerald-300/70">
                      {isZh ? meta.descZh : meta.descEn}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="flex rounded-md bg-emerald-950 p-0.5 text-[10px]">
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
                            className={`rounded px-1.5 py-1 font-bold ${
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
                      className="w-16 rounded-lg border border-emerald-700 bg-emerald-950 px-2 py-1 text-right text-xs font-bold text-sky-200 tabular-nums outline-none focus:border-sky-400"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[10px] text-emerald-300/70">
            {draftUnitMode === 'per_faan'
              ? isZh
                ? `目前每番 $${settings.perFaan}，例如輸入 5 即每位 $${round2(
                    5 * settings.perFaan
                  )}。`
                : `Current rate is $${settings.perFaan}/faan, so 5 = $${round2(
                    5 * settings.perFaan
                  )} each.`
              : isZh
              ? '輸入金額為每位付款人支付金額（預設：一台花 $5、花齊 1234 $2；暗槓／追打／追唔到可按牌局規矩改）。'
              : 'Per-payer fixed amount (defaults: Flw Set $5, Flw 1-4 $2; adjust Kong/Chase to match your table).'}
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
                  ? '付款者（賠 3 家）'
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
                      ? 'bg-sky-400 text-emerald-950'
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
                placeholder={isZh ? '例：春夏秋冬、東風' : 'e.g. Spring–Winter'}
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
                ? `記錄「${BONUS_META[selectedId].zh}」`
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
  draft,
  onSave,
  onDismissDraft,
}: {
  isZh: boolean;
  settings: CalcSettings;
  state: ScoreboardState;
  draft: PendingScoreDraft | null;
  onSave: (record: RoundRecord, clearHand: boolean) => void;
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
  const [clearHand, setClearHand] = useState<boolean>(Boolean(draft));

  function calcAutoAmount(faan: number): number {
    return round2(settings.baseMoney + faan * settings.perFaan);
  }

  const singleFaan = Math.max(0, parseNum(faanStr));
  const unitAmount =
    customAmtStr.trim() !== '' && Number.isFinite(Number(customAmtStr))
      ? Math.max(0, round2(Number(customAmtStr)))
      : calcAutoAmount(singleFaan);

  const computedDeltas = useMemo((): [number, number, number, number] => {
    const d: [number, number, number, number] = [0, 0, 0, 0];
    if (kind === 'discard') {
      d[winnerIdx] = unitAmount;
      d[loserIdx] = -unitAmount;
    } else if (kind === 'self_draw') {
      d[winnerIdx] = round2(unitAmount * 3);
      for (let i = 0; i < 4; i++) {
        if (i !== winnerIdx) d[i] = -unitAmount;
      }
    } else if (kind === 'bao') {
      const triple = round2(unitAmount * 3);
      d[winnerIdx] = triple;
      d[loserIdx] = -triple;
    } else if (kind === 'multi_win') {
      for (const w of multiWinners) {
        if (w === loserIdx) continue;
        const wf = Math.max(0, parseNum(multiFaan[w]));
        const pay = round2(settings.baseMoney + wf * settings.perFaan);
        d[w] = round2(d[w] + pay);
        d[loserIdx] = round2(d[loserIdx] - pay);
      }
    } else if (kind === 'adjust') {
      return [
        parseNum(adjustStrs[0]),
        parseNum(adjustStrs[1]),
        parseNum(adjustStrs[2]),
        parseNum(adjustStrs[3]),
      ];
    }
    return d;
  }, [
    kind,
    winnerIdx,
    loserIdx,
    unitAmount,
    multiWinners,
    multiFaan,
    adjustStrs,
    settings.baseMoney,
    settings.perFaan,
  ]);

  const effectiveDeltas: [number, number, number, number] =
    useOverride && kind !== 'draw' && kind !== 'adjust'
      ? [
          parseNum(overrideStrs[0]),
          parseNum(overrideStrs[1]),
          parseNum(overrideStrs[2]),
          parseNum(overrideStrs[3]),
        ]
      : computedDeltas;

  const deltaSum = round2(
    effectiveDeltas[0] +
      effectiveDeltas[1] +
      effectiveDeltas[2] +
      effectiveDeltas[3]
  );

  const defaultDealerAction: DealerAction =
    kind === 'draw'
      ? 'keep_streak'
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
        String(computedDeltas[0]),
        String(computedDeltas[1]),
        String(computedDeltas[2]),
        String(computedDeltas[3]),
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
      winners = [
        {
          playerIdx: winnerIdx,
          faan: singleFaan,
          payout: kind === 'bao' ? round2(unitAmount * 3) : unitAmount,
          summary: draft?.summary || undefined,
        },
      ];
    } else if (kind === 'self_draw') {
      winners = [
        {
          playerIdx: winnerIdx,
          faan: singleFaan,
          payout: unitAmount,
          summary: draft?.summary || undefined,
        },
      ];
    } else if (kind === 'multi_win') {
      savedLoser = loserIdx;
      winners = multiWinners
        .filter((w) => w !== loserIdx)
        .map((w) => {
          const wf = Math.max(0, parseNum(multiFaan[w]));
          return {
            playerIdx: w,
            faan: wf,
            payout: calcAutoAmount(wf),
          };
        });
    }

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
      deltas: effectiveDeltas,
      note: note.trim() || undefined,
      dealerAction,
      prevRoundWindIdx: state.roundWindIdx,
      prevDealerIdx: state.dealerIdx,
      prevLaZhuang: state.laZhuang,
    };

    onSave(record, clearHand);
    setNote('');
    setCustomAmtStr('');
    setUseOverride(false);
    setManualDealerAction(null);
    setAdjustStrs(['0', '0', '0', '0']);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold text-white">
          {isZh ? '記錄此局' : 'Record Round'}
        </h2>
        <span className="text-[10px] text-emerald-300/75">
          {isZh ? '先選結果，核對金額後保存' : 'Pick result & verify payouts'}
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
                {isZh ? '總番數' : 'Total Faan'}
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
                    ? '每家金額（留空自動算）'
                    : 'Per-payer $ (optional)'
                  : isZh
                  ? '自訂金額（留空自動算）'
                  : 'Override $ (optional)'}
              </span>
              <input
                type="number"
                inputMode="decimal"
                placeholder={String(calcAutoAmount(singleFaan))}
                value={customAmtStr}
                onChange={(e) => setCustomAmtStr(e.target.value)}
                className="w-full rounded-lg border border-emerald-700 bg-emerald-950 px-2.5 py-1.5 text-sm font-bold text-white tabular-nums placeholder:text-emerald-400/40 outline-none focus:border-amber-400"
              />
            </label>
          </div>
          {kind === 'self_draw' && (
            <p className="text-[10px] text-emerald-300/75">
              {isZh
                ? `每家支付 $${unitAmount}（共收 $${round2(
                    unitAmount * 3
                  )}）。如只有莊家需多付莊／拉莊，可按下方「微調各家金額」。`
                : `Each of the other 3 pays $${unitAmount} (total $${round2(
                    unitAmount * 3
                  )}).`}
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
                const wf = Math.max(0, parseNum(multiFaan[idx]));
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
                            ? `番 → +$${calcAutoAmount(wf)}`
                            : `F → +$${calcAutoAmount(wf)}`}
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
              ? '輸入各家金額（正＝收，負＝付）'
              : 'Enter net change per player (+ win, − pay)'}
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

      {/* Optional Override Toggle */}
      {kind !== 'draw' && kind !== 'adjust' && (
        <div>
          <button
            type="button"
            onClick={handleToggleOverride}
            className="text-[11px] font-semibold text-amber-300 hover:text-amber-200"
          >
            {useOverride
              ? isZh
                ? '▾ 恢復自動計算金額'
                : '▾ Restore auto-calculated payouts'
              : isZh
              ? '▸ 微調各家金額（例如只有莊家多付拉莊）'
              : '▸ Override individual player payouts'}
          </button>
          {useOverride && (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
          )}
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

      {/* Live Payout Preview */}
      <div className="rounded-xl border border-emerald-800 bg-emerald-950/80 p-2">
        <div className="grid grid-cols-4 gap-1">
          {state.players.map((p, idx) => {
            const d = effectiveDeltas[idx];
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
        {Math.abs(deltaSum) > 0.005 && (
          <p className="mt-1.5 text-center text-[10px] font-semibold text-amber-300">
            {isZh
              ? `提示：四家總和為 ${fmtSigned(deltaSum)}（不等於 $0）`
              : `Note: net sum is ${fmtSigned(deltaSum)} (not $0)`}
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