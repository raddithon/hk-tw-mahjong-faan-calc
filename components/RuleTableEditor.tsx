'use client';

import { useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type CalcSettings,
  type Lang,
  type RuleCategory,
  type RuleItem,
} from '@/lib/rules';

interface RuleTableEditorProps {
  lang: Lang;
  rules: RuleItem[];
  settings: CalcSettings;
  onUpdateRules: (next: RuleItem[]) => void;
  onUpdateSettings: (next: CalcSettings) => void;
  onResetDefaults: () => void;
  onStartCalc: () => void;
}

export function RuleTableEditor({
  lang,
  rules,
  settings,
  onUpdateRules,
  onUpdateSettings,
  onResetDefaults,
  onStartCalc,
}: RuleTableEditorProps) {
  const isZh = lang === 'zh-HK';
  const [filterCat, setFilterCat] = useState<'all' | RuleCategory>('all');
  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newFaan, setNewFaan] = useState('5');

  const enabledCount = useMemo(
    () => rules.filter((r) => r.enabled).length,
    [rules]
  );

  const visibleRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rules.filter((r) => {
      if (filterCat !== 'all' && r.category !== filterCat) return false;
      if (!q) return true;
      return (
        r.nameZh.toLowerCase().includes(q) || r.nameEn.toLowerCase().includes(q)
      );
    });
  }, [rules, filterCat, search]);

  function patchRule(id: string, patch: Partial<RuleItem>) {
    onUpdateRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function deleteRule(id: string) {
    onUpdateRules(rules.filter((r) => r.id !== id));
  }

  function handleAddCustom() {
    const trimmed = newName.trim();
    const val = Number(newFaan);
    if (!trimmed || !Number.isFinite(val) || val < 0) return;

    onUpdateRules([
      ...rules,
      {
        id: `custom-${Date.now()}`,
        category: 'custom',
        nameZh: trimmed,
        nameEn: trimmed,
        faan: val,
        enabled: true,
        source: 'manual',
        isCustom: true,
      },
    ]);
    setNewName('');
    setNewFaan('5');
  }

  function handleReset() {
    const msg = isZh
      ? '重設會還原成《港式十六張新章麻雀規則（通用版）》預設數值並清除自訂項目，確定繼續？'
      : 'Reset all rules back to the HK-TW 16-tile defaults and remove custom items?';
    if (window.confirm(msg)) onResetDefaults();
  }

  return (
    <div className="space-y-4 pb-28">
      {/* Options & House Rules */}
      <section className="space-y-3 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">
              {isZh ? '牌例與計算設定' : 'House Rules & Options'}
            </h2>
            <p className="text-[11px] text-emerald-300/75">
              {isZh
                ? '預設載入《港式十六張新章》表，更改自動儲存'
                : 'Preloaded with HK-TW 16-tile table; auto-saves edits'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="shrink-0 rounded-lg border border-emerald-700 bg-emerald-950/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-800"
          >
            {isZh ? '還原預設' : 'Reset'}
          </button>
        </div>

        <div className="grid gap-2">
          <ToggleRow
            label={
              isZh
                ? '出銃胡順子仍計為「暗」順'
                : 'Discard-won run still counts as concealed'
            }
            hint={
              isZh
                ? '開啟：如門清出銃完成清龍，仍計暗清龍'
                : 'On: Concealed run completed on discard stays 暗'
            }
            checked={settings.winRunCountsAsConcealed}
            onChange={(v) =>
              onUpdateSettings({ ...settings, winRunCountsAsConcealed: v })
            }
          />
          <ToggleRow
            label={
              isZh
                ? '門清＋叮 自動合併為「門叮」'
                : 'Merge Concealed + Ding into 門叮'
            }
            hint={
              isZh
                ? '關閉則分開各自累加（門清＋叮）'
                : 'Off: stacks 門清 and 叮 separately'
            }
            checked={settings.mergeMenDing}
            onChange={(v) =>
              onUpdateSettings({ ...settings, mergeMenDing: v })
            }
          />
          <ToggleRow
            label={
              isZh
                ? '門清＋自摸 額外疊加「門摸」'
                : 'Stack 門摸 on top of 門清 + 自摸'
            }
            hint={
              isZh
                ? '關閉：僅計「門摸」取代門清＋自摸'
                : 'Off: 門摸 replaces 門清 + 自摸'
            }
            checked={settings.stackMenMo}
            onChange={(v) => onUpdateSettings({ ...settings, stackMenMo: v })}
          />
          <ToggleRow
            label={
              isZh
                ? '平糊須無字、出銃且非獨聽'
                : 'Strict Ping Hu (no honors, discard, multi-wait)'
            }
            checked={settings.strictPingHu}
            onChange={(v) =>
              onUpdateSettings({ ...settings, strictPingHu: v })
            }
          />
          <ToggleRow
            label={
              isZh
                ? '大／小三元仍疊加「字牌」單刻'
                : 'Stack dragon pung bonus with 3 Dragons'
            }
            checked={settings.stackDragonWithBig}
            onChange={(v) =>
              onUpdateSettings({ ...settings, stackDragonWithBig: v })
            }
          />
          <ToggleRow
            label={
              isZh
                ? '正花同時重複計入「花牌」張數'
                : 'Count seat flowers under 花牌 too'
            }
            checked={settings.stackFlowerWithSeat}
            onChange={(v) =>
              onUpdateSettings({ ...settings, stackFlowerWithSeat: v })
            }
          />
          <ToggleRow
            label={
              isZh ? '顯示銀碼估算（底＋番）' : 'Show payout estimate (Base + Faan)'
            }
            checked={settings.showPayout}
            onChange={(v) => onUpdateSettings({ ...settings, showPayout: v })}
          />

          {settings.showPayout && (
            <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-emerald-950/70 p-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-emerald-200">
                  {isZh ? '底 ($)' : 'Base ($)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={settings.baseMoney}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      baseMoney:
                        e.target.value === ''
                          ? 0
                          : Math.max(0, Number(e.target.value)),
                    })
                  }
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900/70 px-3 py-1.5 text-sm font-semibold text-white tabular-nums focus:border-amber-300 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-emerald-200">
                  {isZh ? '每番 ($)' : 'Per Faan ($)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={settings.perFaan}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      perFaan:
                        e.target.value === ''
                          ? 0
                          : Math.max(0, Number(e.target.value)),
                    })
                  }
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900/70 px-3 py-1.5 text-sm font-semibold text-white tabular-nums focus:border-amber-300 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Add Custom Rule */}
      <section className="rounded-2xl border border-emerald-800 bg-emerald-900/60 p-4">
        <h2 className="mb-2 text-sm font-bold text-white">
          {isZh ? '+ 新增自訂番種' : '+ Add Custom Item'}
        </h2>
        <div className="grid grid-cols-4 gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={isZh ? '名稱（例：特殊獎）' : 'Name'}
            maxLength={24}
            className="col-span-2 rounded-lg border border-emerald-700 bg-emerald-950/70 px-3 py-2 text-sm text-white placeholder:text-emerald-300/35 focus:border-amber-300 focus:outline-none"
          />
          <input
            type="number"
            min={0}
            step="any"
            value={newFaan}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setNewFaan(e.target.value)}
            className="rounded-lg border border-emerald-700 bg-emerald-950/70 px-2.5 py-2 text-right text-sm font-semibold text-white tabular-nums focus:border-amber-300 focus:outline-none"
          />
          <button
            type="button"
            disabled={!newName.trim()}
            onClick={handleAddCustom}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              newName.trim()
                ? 'bg-amber-400 text-emerald-950 hover:bg-amber-300 active:scale-95'
                : 'cursor-not-allowed bg-emerald-900 text-emerald-600'
            }`}
          >
            {isZh ? '加入' : 'Add'}
          </button>
        </div>
      </section>

      {/* Search & Edit Table */}
      <section className="rounded-2xl border border-emerald-800 bg-emerald-900/60 p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">
            {isZh ? '番數表編輯' : 'Edit Faan Table'}
          </h2>
          <span className="text-xs text-emerald-300/80 tabular-nums">
            {enabledCount} / {rules.length}
          </span>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isZh ? '搜尋番種名稱…' : 'Search rules…'}
          className="mb-2.5 w-full rounded-xl border border-emerald-800 bg-emerald-950/70 px-3 py-2 text-sm text-white placeholder:text-emerald-300/40 focus:border-amber-300 focus:outline-none"
        />

        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterCat('all')}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
              filterCat === 'all'
                ? 'bg-amber-400 text-emerald-950'
                : 'border border-emerald-700 bg-emerald-950/60 text-emerald-200'
            }`}
          >
            {isZh ? '全部' : 'All'}
          </button>
          {CATEGORY_ORDER.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(cat)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                filterCat === cat
                  ? 'bg-amber-400 text-emerald-950'
                  : 'border border-emerald-700 bg-emerald-950/60 text-emerald-200'
              }`}
            >
              {isZh ? CATEGORY_LABELS[cat].zh : CATEGORY_LABELS[cat].en}
            </button>
          ))}
        </div>

        <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
          {visibleRules.map((rule) => (
            <div
              key={rule.id}
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${
                rule.enabled
                  ? 'border-emerald-700/70 bg-emerald-950/70'
                  : 'border-emerald-900 bg-emerald-950/30 opacity-55'
              }`}
            >
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={(e) =>
                  patchRule(rule.id, { enabled: e.target.checked })
                }
                className="h-4 w-4 shrink-0 accent-amber-400"
              />
              <div className="min-w-0 flex-1">
                <input
                  type="text"
                  value={isZh ? rule.nameZh : rule.nameEn}
                  onChange={(e) =>
                    patchRule(
                      rule.id,
                      isZh
                        ? { nameZh: e.target.value }
                        : { nameEn: e.target.value }
                    )
                  }
                  className="w-full rounded bg-transparent px-1 py-0.5 text-sm font-semibold text-white focus:bg-emerald-900 focus:outline-none"
                />
                {(isZh ? rule.noteZh : rule.noteEn) && (
                  <p className="px-1 text-[10px] text-emerald-300/65">
                    {isZh ? rule.noteZh : rule.noteEn}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={rule.faan}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    patchRule(rule.id, {
                      faan:
                        e.target.value === ''
                          ? 0
                          : Math.max(0, Number(e.target.value)),
                    })
                  }
                  className="w-16 rounded-lg border border-emerald-700 bg-emerald-900/80 px-2 py-1 text-right text-sm font-bold text-amber-300 tabular-nums focus:border-amber-300 focus:outline-none"
                />
                <span className="text-[11px] text-emerald-300/75">
                  {rule.formula === 'la_zhuang'
                    ? '×n'
                    : rule.formula === 'tail_streak'
                    ? '×2ⁿ⁻¹'
                    : isZh
                    ? '番'
                    : 'F'}
                </span>
                {rule.isCustom && (
                  <button
                    type="button"
                    onClick={() => deleteRule(rule.id)}
                    className="ml-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom CTA */}
      <div className="fixed inset-x-0 bottom-0 border-t border-emerald-800/80 bg-emerald-950/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-2xl">
          <button
            type="button"
            onClick={onStartCalc}
            className="w-full rounded-xl bg-amber-400 py-3 text-base font-bold text-emerald-950 shadow-lg transition hover:bg-amber-300 active:scale-[0.98]"
          >
            {isZh ? '開始點牌計番 →' : 'Open Tile Board →'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-emerald-950/60 px-3 py-2">
      <div>
        <p className="text-xs font-semibold text-white">{label}</p>
        {hint && <p className="text-[10px] text-emerald-300/70">{hint}</p>}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 shrink-0 accent-amber-400"
      />
    </label>
  );
}