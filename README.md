# 港式台灣麻雀番數計算器 (HK-TW 16-Tile Mahjong Faan Calculator)

一個為港式十六張台灣麻雀設計的純前端計番與記分 Web App，支援點牌自動算番、真正**拉莊（×1.5 複利記數）／踢半**系統、**連莊**與**底數**計算、**即時收付**及最少轉帳結算。介面支援繁體中文（香港）與英文切換，所有設定與戰績均自動儲存於瀏覽器 `localStorage`（無須後端或登入）。

---

## 功能特色

### 1. 點牌自動算番（Tile Calculator）
- 預設番數規則參考《港式十六張新章麻雀規則（通用版）》p.18。
- 涵蓋六大分類：**基本／花字／叮**、**順子／步高**、**刻子／連刻／槓**、**喜元／花色／歸**、**特殊／天地人**、**自訂**。
- 可於「**番數設定**」自由開關個別番種、修改番數及計分選項。
- 算完手牌後可一鍵帶入記分表，並自動避免重複加計莊家／連莊番。

### 2. 真正「拉莊 ×1.5」與「踢半」記數系統
- 內建獨立 **4×4 玩家配對記數矩陣（A → B）**，應付籌碼先掛在枱面記數而非即時過數：
  - **拉莊**：同一對家再次輸給同一贏家（出銃／自摸／包牌）時，自動按 `舊數 × 1.5 + 新局` 複利累積（倍數可自訂）。
  - **斬纜上限**：預設 `0`（舖舖拉），支援快速切換「拉 3 局斬」、「拉 5 局斬」等上限，達標自動轉為現金結算。
  - **小數處理**：可選「保留小數」、「四捨五入 $1」或「進位 $1」。
  - **踢半**：被拉者反贏拉莊者或自摸時，舊數即時支付 50% 現金截數，新局另開記數。
  - **第三者結算**：預設其他玩家食胡／出銃時，自動將未牽涉的枱面舊數 100% 轉為現金清數（可於設定關閉）。
- 支援單筆「**踢半／全清**」、一鍵「**清枱結算**」，亦可暫時關閉拉莊改用每局即時現金結算。
- 玩家卡片同步顯示總淨值（`現金 + 枱面未清數`）及明細。

### 3. 連莊與底數
- **連莊**與「拉莊」獨立分開管理，支援兩種預設公式：
  - `1 + 2n`（莊 1、連一 3、連二 5、連三 7、連四 9）
  - `2n - 1`（連一起：1、3、5、7、9）
- 可設定閒家贏莊家時莊家是否同樣多付連莊番，以及流局時是否預設連莊 `+1`。
- 「**底／每番**」編輯器內建 **「底數自動 = 每番 × 5」** 開關及快捷套用（例如每番 `$2` → 底 `$10`）。

### 4. 即時收付與對局紀錄
- 支援記錄**出銃**、**自摸**、**雙／三響**、**包牌（3×）**、**流局**、**自由調整**，並保留手動覆寫現金金額選項。
- **即時收付**獨立於牌局運作（**不轉莊、不改連莊、不影響枱面拉莊記數**），每個預設可獨立設定 **`×番`** 或 **`固定$`**，以及方向（位位畀／賠 3 家／1 對 1）：
  - **規則預設（×番）**：圍骰（`+1番`）、一二三（`-1番`）、暗槓（`+1番`）、假暗槓（`-10番`）、被追牌（`-1番`）、詐胡（`-30番`）
  - **常用自訂預設（固定$）**：一台花（`$5`）、花齊 1234（`$2`）、追打（`$1`）、追唔到（`$1`）
- **撤銷上一筆**可同時還原現金紀錄、莊家／連莊狀態及枱面拉莊矩陣。
- 內建**最少轉帳結算**（自動計入枱面未清數）、一鍵**複製戰績**，以及可收合的**牌桌規矩備忘**（取牌、補花「請」、連莊擺骰、暗槓展示、上牌／食胡、詐胡）。

> **小貼士：** 如已使用「即時收付」計算 **一台花** 及 **暗槓**，建議於「番數設定」關閉對應番種（`一台花`、`槓`），避免重複計分。

---

## English Overview

A client-side **HK-TW 16-tile Mahjong** faan calculator and scoreboard built with Next.js (`zh-HK` / `en` UI, persisted in browser `localStorage` with no backend required).

- **Tile & Faan Calculator:** Rule defaults based on *HK-TW 16-Tile New-Style Mahjong Rules (General Edition)* p.18 across 6 categories (Basic & Ding, Runs & Steps, Pungs & Kongs, Suits & Sets, Special, Custom), with customizable toggles and direct hand-to-scoreboard export (with duplicate dealer/streak guard).
- **Real 拉莊 (1.5× Pending Tabs) & 踢半 (Kick Half):** Tracks directed 4×4 on-table IOUs (`A → B`). Repeat losses compound as `old × 1.5 + new` (configurable multiplier, cut-line cap `0 / 3 / 5`, and rounding mode). Reversing a matchup or self-drawing triggers a 50% cash kick-half settlement while opening a fresh tab; unrelated tabs can auto-settle in full on other wins. Player cards show combined net equity (`Cash + Tab`), with per-tab clear/half buttons, Settle All, and full snapshot undo.
- **Dealer Streak (連莊) & Base (`底數`):** Separate from 拉莊 with two formulas (`1 + 2n` or `2n - 1`), draw-streak/dealer-loss options, and an optional auto `Base = 5 × Per Faan` shortcut.
- **Instant Payouts:** Does not alter dealer, streak, or pending tabs. Each preset supports independent `×Faan` or `Flat $` mode and direction (`All 3 pay` / `Pays 3` / `1-to-1`), covering Triples (`+1F`), 1-2-3 (`-1F`), Closed Kong (`+1F`), Bad Kong (`-10F`), Chased (`-1F`), False Win (`-30F`), plus customizable flower/chase presets.
- **Settlement & Reference:** Minimal-transfer settlement calculation (including pending tabs), one-tap copyable summary, and a collapsible table etiquette quick-reference card.

> **Note:** When using Instant Payouts for `一台花` (4-Flower Set) and `暗槓` (Closed Kong), disable the matching hand rules (`一台花`, `槓`) in **Rules Setup** to avoid double-counting.

---

## 技術棧 / Tech Stack

- **Framework:** Next.js `16.5.3` (App Router / Turbopack)
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **Persistence:** Client-side `localStorage`（記分表鍵值 `tw_mj_score_v1`，無須資料庫）

## 專案結構 / Project Structure

```text
app/
  page.tsx                  # 主頁面與分頁切換
components/
  TileCalculator.tsx        # 點牌算番介面
  ScoreboardTab.tsx         # 記分表、拉莊/踢半面板、連莊與即時收付
lib/
  tiles.ts                  # 牌種、風位與常數定義
  rules.ts                  # 番數規則庫、設定與 localStorage 存取
  analyzer.ts               # 牌型解析與自動計番
  scoreboard.ts             # 拉莊/踢半矩陣、連莊、即時收付與最少轉帳結算
next.config.ts              # Next.js 設定
```

## 本地啟動 / Getting Started

```bash
git clone [https://github.com/raddithon/hk-tw-mahjong-faan-calc.git](https://github.com/raddithon/hk-tw-mahjong-faan-calc.git)
cd hk-tw-mahjong-faan-calc
npm install
npm run dev
```

開啟瀏覽器前往 `http://localhost:3000`。

### 型別檢查與建置 / Typecheck & Build

```bash
npx tsc --noEmit && npm run build
```
