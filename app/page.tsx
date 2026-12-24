'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { RuleTableEditor } from '@/components/RuleTableEditor';
import { ScoreboardTab } from '@/components/ScoreboardTab';
import { TileCalculator } from '@/components/TileCalculator';
import {
  cloneDefaultRules,
  DEFAULT_SETTINGS,
  getAppSnapshot,
  parseStoredState,
  saveAppState,
  subscribeAppState,
  type CalcSettings,
  type RuleItem,
} from '@/lib/rules';
import {
  getScoreSnapshot,
  parseScoreState,
  saveScoreState,
  subscribeScoreState,
  type PendingScoreDraft,
  type ScoreboardState,
} from '@/lib/scoreboard';
import { createEmptyHand, type HandData } from '@/lib/tiles';

export default function HomePage() {
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const rawState = useSyncExternalStore(
    subscribeAppState,
    getAppSnapshot,
    () => null
  );

  const rawScore = useSyncExternalStore(
    subscribeScoreState,
    getScoreSnapshot,
    () => null
  );

  const state = useMemo(() => parseStoredState(rawState), [rawState]);
  const scoreState = useMemo(() => parseScoreState(rawScore), [rawScore]);

  const [tab, setTab] = useState<'calc' | 'score' | 'setup'>('calc');
  const [hand, setHand] = useState<HandData>(() => createEmptyHand());
  const [calcResetKey, setCalcResetKey] = useState(0);
  const [pendingDraft, setPendingDraft] = useState<PendingScoreDraft | null>(
    null
  );

  useEffect(() => {
    if (isHydrated) {
      document.documentElement.lang = state.lang;
    }
  }, [isHydrated, state.lang]);

  if (!isHydrated) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-emerald-200/80">Loading…</p>
      </main>
    );
  }

  const isZh = state.lang === 'zh-HK';

  function handleToggleLang() {
    saveAppState({
      ...state,
      lang: state.lang === 'zh-HK' ? 'en' : 'zh-HK',
    });
  }

  function handleUpdateRules(nextRules: RuleItem[]) {
    saveAppState({ ...state, rules: nextRules });
  }

  function handleUpdateSettings(nextSettings: CalcSettings) {
    saveAppState({ ...state, settings: nextSettings });
  }

  function handleResetDefaults() {
    saveAppState({
      ...state,
      rules: cloneDefaultRules(),
      settings: { ...DEFAULT_SETTINGS },
    });
  }

  function handleUpdateScore(next: ScoreboardState) {
    saveScoreState(next);
  }

  function handleSendToScore(draft: PendingScoreDraft) {
    setPendingDraft(draft);
    setTab('score');
  }

  function handleClearHand() {
    setHand(createEmptyHand());
    setCalcResetKey((k) => k + 1);
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 pt-5">
      <header className="flex items-center justify-between border-b border-emerald-800 pb-3.5">
        <div>
          <h1 className="text-xl font-bold text-white">
            {isZh ? '台灣麻雀番數計算器' : 'TW Mahjong Faan Calc'}
          </h1>
          <p className="mt-0.5 text-xs text-emerald-300/80">
            {isZh
              ? '點牌自動算番 · 四人記分結算 · 可自訂番數表'
              : 'Tap tiles to score · 4-player ledger · Custom rules'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleLang}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-700 bg-emerald-900/80 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-800 active:scale-95"
        >
          <span className={isZh ? 'text-amber-300' : 'text-emerald-300/60'}>
            中
          </span>
          <span className="opacity-40">/</span>
          <span className={!isZh ? 'text-amber-300' : 'text-emerald-300/60'}>
            EN
          </span>
        </button>
      </header>

      <nav className="my-3.5 grid grid-cols-3 gap-1.5 rounded-2xl border border-emerald-800 bg-emerald-900/50 p-1">
        <button
          type="button"
          onClick={() => setTab('calc')}
          className={`rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
            tab === 'calc'
              ? 'bg-amber-400 text-emerald-950 shadow-sm'
              : 'text-emerald-200 hover:bg-emerald-800/70'
          }`}
        >
          {isZh ? '點牌計番' : 'Tile Board'}
        </button>
        <button
          type="button"
          onClick={() => setTab('score')}
          className={`relative rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
            tab === 'score'
              ? 'bg-amber-400 text-emerald-950 shadow-sm'
              : 'text-emerald-200 hover:bg-emerald-800/70'
          }`}
        >
          {isZh ? '記分表' : 'Scoreboard'}
          {scoreState.records.length > 0 && tab !== 'score' && (
            <span className="ml-1 rounded-full bg-emerald-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 tabular-nums">
              {scoreState.records.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('setup')}
          className={`rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
            tab === 'setup'
              ? 'bg-amber-400 text-emerald-950 shadow-sm'
              : 'text-emerald-200 hover:bg-emerald-800/70'
          }`}
        >
          {isZh ? '番數設定' : 'Rules'}
        </button>
      </nav>

      {tab === 'calc' ? (
        <TileCalculator
          key={calcResetKey}
          lang={state.lang}
          rules={state.rules}
          settings={state.settings}
          hand={hand}
          onChangeHand={setHand}
          onClearHand={handleClearHand}
          onOpenSetup={() => setTab('setup')}
          onSendToScore={handleSendToScore}
        />
      ) : tab === 'score' ? (
        <ScoreboardTab
          lang={state.lang}
          settings={state.settings}
          state={scoreState}
          draft={pendingDraft}
          onUpdateState={handleUpdateScore}
          onUpdateSettings={handleUpdateSettings}
          onDismissDraft={() => setPendingDraft(null)}
          onClearHandAfterSave={handleClearHand}
          onOpenSetup={() => setTab('setup')}
        />
      ) : (
        <RuleTableEditor
          lang={state.lang}
          rules={state.rules}
          settings={state.settings}
          onUpdateRules={handleUpdateRules}
          onUpdateSettings={handleUpdateSettings}
          onResetDefaults={handleResetDefaults}
          onStartCalc={() => setTab('calc')}
        />
      )}
    </main>
  );
}