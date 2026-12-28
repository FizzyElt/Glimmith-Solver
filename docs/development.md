# 開發指南

[快速入門](../README.md) · [題目 JSON 與規則](puzzle-format.md) · [規則交互推論](rule-interactions/README.md)

以下指令在專案根目錄執行。Node.js 26 可直接執行這個專案的 TypeScript 原始碼。

## 只找第一組解

如果目標是確認題目能解，使用 `solutions(puzzle).next()`。它在第一組解通過驗證後就會返回，無解時則要等搜尋結束。把下方的路徑換成任一題目檔即可。

```sh
node --input-type=module - fixtures/basic.json <<'JS'
import { readFileSync } from "node:fs"
import { decodePuzzle } from "./src/puzzle.ts"
import { solutions } from "./src/solver.ts"

const input = JSON.parse(readFileSync(process.argv[2], "utf8"))
const puzzle = decodePuzzle(input)
const first = solutions(puzzle).next()
console.log(first.done ? "無解" : first.value)
JS
```

結果是一維陣列。格子 `[x, y]` 的索引是 `y * puzzle.width + x`。有效格的區域編號從 1 開始，缺格為 0。若要列舉所有解，可以用 `for (const labels of solutions(puzzle))` 逐組處理。產生器沒有 30 秒限制。

## 確認唯一性

[CLI](../src/main.ts) 和[編輯器的 Web Worker](../src/editor/worker.ts) 都呼叫 [solve](../src/solver.ts)。`decodePuzzle` 解析失敗時會拋出錯誤，解析成功後才進入搜尋。

| `solve(puzzle).status` | 意義 | `labels` |
| --- | --- | --- |
| `unique` | 搜尋結束，只有一組解 | 第一組解 |
| `multiple` | 已找到第二組解 | 第一組解 |
| `unconfirmed` | 已有解，確認唯一性的時間預算已用完 | 第一組解 |
| `unsatisfiable` | 搜尋結束，沒有解 | 無此欄位 |

時間從呼叫 `solve` 開始計算。假設第 25 秒找到第一組解，約剩 5 秒檢查有沒有第二組。若第 35 秒才找到第一組解，就直接回報 `unconfirmed`。沒有找到解之前，30 秒不會中止搜尋。

## 執行檢查

| 指令 | 用途 |
| --- | --- |
| `pnpm typecheck` | TypeScript 型別檢查 |
| `pnpm test` | 執行 `tests/*.test.ts`，包含小盤面完整解集比對與範例回歸 |
| `node --test tests/watchtower.test.ts` | 單獨執行一份測試 |
| `pnpm build` | 將編輯器與求解 Worker 建置到 `dist/` |
| `pnpm preview` | 本機預覽已建置的靜態檔案 |
| `pnpm test:editor` | 重新建置後用 Playwright 執行 [瀏覽器測試](../e2e/editor.spec.ts) |

瀏覽器測試需有 Chromium 及其系統相依套件。可用 `pnpm exec playwright install chromium` 安裝瀏覽器。測試會自行啟動預覽伺服器，使用 `127.0.0.1:4188`。本機題庫只在開發模式啟用，靜態預覽不會載入。

## 程式導覽

| 模組 | 職責 |
| --- | --- |
| [puzzle.ts](../src/puzzle.ts) 與 [規則清單](../src/rules/registry.ts) | 以 Effect Schema 檢查輸入，建立邊、固定條件、靜態事實與候選池 |
| [propagate.ts](../src/propagate.ts) 和 [SolverContext](../src/engine/context.ts) | 反覆套用規則，直到狀態穩定或出現矛盾 |
| [solver.ts](../src/solver.ts) 和 [validate.ts](../src/validate.ts) | 選擇分支、搜尋，最後獨立走訪連通區域並驗證完整答案 |
| [編輯器資料模型](../src/editor/model.ts) 和 [狀態管理](../src/editor/store.ts) | JSON 轉換、盤面尺寸、歷史紀錄、草稿與求解任務 |
| [主介面](../src/editor/main.tsx) 和 [快捷鍵](../src/editor/useEditorShortcuts.ts) | 工具列、快捷鍵、貼上與匯入 |
| [盤面](../src/editor/Board.tsx) 和 [手勢](../src/editor/useBoardGestures.ts) | SVG 繪製、拖曳、擦除與平移 |
| [設定](../src/editor/Settings.tsx) 和 [形狀畫布](../src/editor/ShapeDialog.tsx) | 全域規則、形狀池與格內拼塊 |

修改題目時，請編輯原始 JSON 後重新呼叫 `decodePuzzle`，讓已知邊、事實和候選一起更新。`Puzzle.constraints` 是編譯結果，可用 `constraint.name` 查詢。一條約束可能合併多筆線索。

## 新增規則

1. 在 [src/rules](../src/rules) 建立模組，用 [definePlugin](../src/engine/plugin.ts) 宣告名稱、輸入位置、Effect Schema 和編譯函式。全域規則放在 `rules`，同名規則每題最多一條。可重複出現的線索放在 `clues`。
2. 實作 `validate` 檢查完整答案。需要剪枝時加上 `propagate`。兩者回傳 `false` 都表示目前分支無解。
3. 在 [registry.ts](../src/rules/registry.ts) 的 `plugins` 陣列註冊模組，補上有解、無解和混合規則測試。可先用 `createDecoder([...plugins, myPlugin])` 在測試中局部註冊，範例見 [plugins.test.ts](../tests/plugins.test.ts)。

例如，這條示範規則要求區域總數為 `n`，只在完整分區後檢查。

```ts
import { Schema } from "effect";
import { definePlugin, positive } from "../engine/plugin.ts";

export const count = definePlugin(
    "Count",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Count"), n: positive }),
    ({ n }) => ({
        validate: ({ regions }) => regions.length === n,
    }),
);
```

### 推論與驗證

規則可透過 `compiler.addFact` 提供全盤事實。所有線索讀完後，引擎會在建立候選池前完成[靜態推論](rule-interactions/static-inference.md)。

- 編譯時可以用 `compiler.edgeIndex` 解析座標，並以 `compiler.setEdge` 設定固定邊。可參考 [雙生和異生](../src/rules/shape-pair.ts) 如何處理重複及衝突的線索。
- 每個搜尋分支有自己的 [SolverContext](../src/engine/context.ts)。使用 `ctx.join(i)`、`ctx.separate(i)` 設定邊，若回傳 `false`，規則要回報矛盾。使用 `ctx.regions` 取得目前連通區域的根節點與大小，`ctx.regionMembers` 依根節點列出有效格，合併後會重建快取。`ctx.possibleRegions()` 會連同未知邊一起計算。
- 每題最多由一條規則提供初始 `placements`。其他規則可以用 `ctx.retain(predicate)` 移除不可能的擺法。沒有候選位置來源時，這項操作不會修改狀態。邊或候選集合改變都會觸發新一輪推論。編譯後的約束由所有分支共用，請勿在其中儲存搜尋進度。
- 驗證時 `labels[cell]` 是從 1 開始的區域編號，缺格為 0。可用 `regions[id - 1]` 取得該區的格子，或用 `shapeOf(cell)` 取得有效格所在區域的標準化形狀。

### 提供搜尋分支

規則可選擇實作 `*suggest(ctx)`。引擎會等所有推論穩定後才收集建議。每次 `yield` 提供一組分支，每個合法解必須恰好符合其中一個分支。漏掉選項可能漏解，選項重疊則可能把唯一解誤判為多解。完整答案仍須通過 `validate`。

例如，若規則要求兩條未知邊的狀態一致，可一次決定兩條邊。

```ts
*suggest(ctx) {
    if (ctx.edge(a) !== Unknown || ctx.edge(b) !== Unknown) return;
    yield {
        branches: [
            { assignments: [{ edge: a, value: Joined }, { edge: b, value: Joined }] },
            { assignments: [{ edge: a, value: Separated }, { edge: b, value: Separated }] },
        ],
    };
}
```

[分支選擇器](../src/engine/branches.ts) 在每個搜尋節點以「每個選項至少能決定的未知邊數 ÷ 選項數」評分。同分時先選選項少的，再選與其他建議共用較多邊的。單邊二分的基準分數是 1/2。標記 `preferred: true` 的有效建議可直接採用。面積、拼塊、羅盤、圍欄和全盤候選池等都能提供建議。調整策略可能改變多解題的列舉順序。

### 單邊試探與搜尋順序

沒有全盤候選池、分支為單邊二選一且未知邊數在上限內時，[單層試探](../src/engine/probe.ts)會分別嘗試連接和分隔。只有矛盾能排除分支。兩側都可行時，優先選擇兩側推論確定邊數乘積最大的邊。

規則的 `probeEdges: true` 代表上限 96，也可以直接指定數字。多條規則取最大值。例如差值和不等號使用 150，[兩區望塔覆蓋所有內部交點](rule-interactions/watchtower.md)時使用 192。

在沒有全盤候選池的情況下，求解器可能輪流嘗試不同搜尋順序，例如優先擴張出口較少的區塊，或提高試探上限。找到第一組解後只延續找到它的那次搜尋，避免重複列舉。多解題的第一組解可能隨搜尋策略變動。修改剪枝時請比較完整解集，可參考[分支測試](../tests/branches.test.ts)和[望塔測試](../tests/watchtower.test.ts)。

### 讓編輯器支援新規則

格內線索要呼叫 `compiler.claimSymbol(cell, tag)`，才能檢查同格衝突並納入獨居計數。若能判定單個完整區域或兩個相鄰區域是否合法，可實作 `acceptsPlacement` 或 `allowsNeighbors`。只排除確定不合法的候選。

註冊求解器規則後，還要同步編輯器的 `Draft`、`fromJSON`、`toJSON`、清除操作和對應的工具或設定。加入 [fixtures](../fixtures) 範例後，[編輯器測試](../tests/editor.test.ts)會比較匯入再匯出前後的完整解集。
