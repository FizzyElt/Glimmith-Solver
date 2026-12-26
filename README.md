# Glimmith 區域求解器

使用 Node.js 26 與 pnpm。執行 `pnpm install` 後，使用 `pnpm dev` 解內建範例，或執行 `pnpm dev path/to/puzzle.json` 讀取自己的題目。

## 盤面編輯器

執行 `pnpm editor`，開啟 Vite 顯示的本機網址。介面使用 React、SVG 和 StyleX，求解在瀏覽器的 Web Worker 執行。預設載入 [5×6 範例](fixtures/mixed.json)，按「求解」即可查看彩色分區。

1. 按「新盤面」清除規則和線索，保留寬高。可在「盤面設定」調整尺寸。縮小盤面會裁掉右側或下方超出的內容。
2. 用「格子」點擊或拖曳來挖空、補回格子。挖空時會移除相鄰標記。選擇分隔線、連接線、雙生或異生後在內部邊上繪製。右鍵或橡皮擦可清除標記。
3. 在「全域規則」設定面積限制或開啟形狀池。「新增形狀」提供 7×7 畫布，自動裁掉空白並檢查連通性與重複形狀。
4. 求解時可按「取消」。有多解時僅顯示第一組。按「編輯」回到原題。可復原與重做，重新整理前請用「匯出」保存題目。匯出的 JSON 只含啟用中的規則，可直接給 CLI 使用。

`pnpm build` 產生靜態檔案至 `dist/`，`pnpm preview` 可預覽建置結果。瀏覽器測試使用 Playwright，安裝 Chromium 及其系統相依套件後執行 `pnpm test:editor`。


## 輸入

複製 [3×3 範例](fixtures/basic.json) 後修改。格式版本為 1，所有欄位都必填。

- `board` 指定外框的 `width`、`height`，目前限制為 4096 格。可選填 `mask` 表示缺格。
- `rules` 可以留空陣列，或加入 `RegionSize`（每區恰好有 `size` 格）、`ShapePool`（形狀池）、`RoseWindow`（玫瑰窗）、`Mismatch`（相異）、`Mixing`（混合）和 `RegionRange`（面積上下限）。規則可同時使用，每種最多一條。
- `clues` 可留空陣列，或列出雙生、異生、拼塊、圍欄與面積數字。未支援的規則或符號會回報輸入錯誤。
- `givens` 列出已知內部邊。左上角為 `[0, 0]`，向右增加 x，向下增加 y。方向可用 `Right`、`Down`、`Left`、`Up`。用 `Joined` 指定同區，`Separated` 指定不同區。未列出的內部邊由求解器決定，外框自動封閉。

輸出的相同數字表示同一個上下左右連通的區域。範例的唯一解如下。

```text
1 1 2
1 2 2
3 3 3
```

## 開發

`decodePuzzle` 以 Effect Schema 解析輸入。`solve` 找到第二組解就回報多解，只顯示第一組。若只需要第一組解，可用 `solutions(puzzle).next()`。產生器依列優先順序回傳一維區域編號陣列。

每個搜尋分支複製邊狀態，重新計算已連通區域和可能連通範圍，再由獨立的 flood fill 驗證完整答案。搜尋尚無逾時限制，大題判定唯一解或無解可能耗時很久。

執行 `pnpm typecheck` 檢查型別，`pnpm test` 比對小棋盤窮舉結果並測試輸入和矛盾條件。

## 形狀池

執行 `pnpm dev fixtures/shape-pool.json` 可解 [5×5 缺格範例](fixtures/shape-pool.json)。以下規則要求每區都是四格 L 形。

```json
{ "_tag": "ShapePool", "shapes": [["..#", "###"]] }
```

每個形狀和 `board.mask` 都用等長字串逐列表示。`#` 代表有效格，`.` 代表空白。形狀必須上下左右連通，可平移、旋轉及鏡射。每區可重複選用池中的任一形狀，例如 `"shapes": [["##"], ["##", "#."]]` 允許兩格直條和三格 L 形。棋盤缺格不能指定相鄰邊，輸出以 `.` 顯示，程式回傳的編號為 0。

求解器會列舉能放入棋盤的形狀，移除與已知邊界衝突的擺法。若沒有任何擺法能同時覆蓋相鄰兩格，就將兩格分開。若覆蓋某格的所有擺法都包含同一個鄰格，就將兩格連接。

## 雙生

在 `clues` 中用格子座標和方向指定符號所在的內部邊。下例表示左上角的格子和正下方的格子必須分屬兩個形狀相同的區域。

```json
{ "_tag": "Twins", "cell": [0, 0], "direction": "Down" }
```

形狀允許平移、旋轉和鏡射。雙生本身就會設定分隔線，不必再填 `givens`。同一區域可以接觸多個符號。搭配形狀池時，求解器會排除在符號另一側找不到同形且不重疊擺法的候選位置。沒有形狀池時，求解器會在完整分區後比對形狀。

執行 `pnpm dev fixtures/twins.json` 可解 [雙生範例](fixtures/twins.json)。只給定棋盤輪廓、兩種三格形狀和三個雙生符號時，共有 6 組解。

## 異生

在 `clues` 加入 `AntiTwins`，要求指定邊兩側的區域形狀不同。平移、旋轉或鏡射後能重合的形狀仍算相同。兩區面積可以不同，也可以相同。

```json
{ "_tag": "AntiTwins", "cell": [0, 0], "direction": "Down" }
```

異生會自動設定分隔線，可以和雙生用在不同邊。執行 `pnpm dev fixtures/anti-twins.json` 可解 [異生範例](fixtures/anti-twins.json)，其中三格直條和三格 L 形符合異生條件。

## 新增規則

1. 在 [src/rules](src/rules) 建立模組，用 [definePlugin](src/engine/plugin.ts) 宣告名稱、輸入位置、Effect Schema 和編譯函式。全局規則放在 `rules`，同名規則每題最多一條。可重複出現的線索放在 `clues`。
2. 實作 `validate` 檢查完整答案。需要剪枝時加上 `propagate`。兩者回傳 `false` 都表示目前分支無解。
3. 在 [registry.ts](src/rules/registry.ts) 的 `plugins` 陣列註冊模組，補上有解、無解和混合規則測試。可先用 `createDecoder([...plugins, myPlugin])` 在測試中局部註冊，範例見 [plugins.test.ts](tests/plugins.test.ts)。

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

- 編譯時可以用 `compiler.edgeIndex` 解析座標，並以 `compiler.setEdge` 設定固定邊。可參考 [雙生和異生](src/rules/shape-pair.ts) 如何處理重複及衝突的線索。
- 每個搜尋分支有自己的 [SolverContext](src/engine/context.ts)。使用 `ctx.join(i)`、`ctx.separate(i)` 設定邊，若回傳 `false`，規則要回報矛盾。使用 `ctx.regions` 取得目前連通區域，`ctx.possibleRegions()` 會連同未知邊一起計算。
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

[分支選擇器](src/engine/branches.ts) 在每個搜尋節點以「每個選項至少能決定的未知邊數 ÷ 選項數」評分。同分時先選選項少的，再選與其他建議共用較多邊的。單邊二分的基準分數是 1/2。拼塊、形狀池與圍欄會提供建議，其餘規則仍可照常推論與驗證。調整策略可能改變多解題的列舉順序。

### 相容性

既有 JSON、CLI、`decodePuzzle`、`solve` 和 `solutions` 的使用方式不變。TypeScript 的 `Puzzle` 已將 `size`、`pool`、`twins` 和 `antiTwins` 改為 `constraints` 陣列。可用 `constraint.name` 查詢已編譯的規則與線索。若需要修改參數或移除線索，請修改原始 JSON 後重新呼叫 `decodePuzzle`，讓固定邊也同步更新。

## 玫瑰窗

從編輯器左側選取紅圓窗、綠菱窗、藍方窗、黃星窗或紫六角窗，點擊或拖曳有效格即可放置。每格最多一個符號，重畫會替換。右鍵或橡皮擦點擊格心可移除。放置第一個符號會自動啟用規則，移除最後一個則停用。

每題可使用 1～5 種窗花。每個區域必須恰好包含盤面上出現的每種窗花各一個，可另含空白格。例如只放紅與藍時，每區都要有一紅一藍。若紅藍總數不同則無解。

在 `rules` 中使用 `RoseWindow`，每筆 `symbols` 設定零起算的 `cell: [x, y]` 和 `kind`（`red`、`green`、`blue`、`yellow`、`purple`）。可匯入 [3×4 範例](fixtures/rose-window.json)，或執行 `pnpm dev fixtures/rose-window.json`。

## 拼塊

選擇「拼塊」後點擊有效格，在畫布上畫出整個區域的形狀，再按「儲存拼塊」。再次點擊該格即可修改，右鍵點擊格心可以移除。拼塊與玫瑰窗使用同一個格內位置，放置時會替換原符號。

在 `clues` 加入以下線索，即可指定左上角的格子屬於三格 L 形區域。

```json
{ "_tag": "Piece", "cell": [0, 0], "shape": ["##", "#."] }
```

符號可以在該區域內的任意格。形狀允許平移、旋轉與鏡射。同一區域可以有多個拼塊，所有拼塊都必須與該區域同形。沒有拼塊的區域只需符合其餘規則。

可匯入 [9×7 拼塊與玫瑰窗範例](fixtures/piece.json)，或執行 `pnpm dev fixtures/piece.json`。這題有三個拼塊，唯一解包含四個區域。

開發規則時，如果能判斷一個完整候選區域是否合法，可以實作 `acceptsPlacement`。求解器會把這項檢查用於形狀池和單格拼塊的候選擺法。判斷時只可排除確定不合法的候選，完整解仍須經過 `validate`。

## 相異

在編輯器「全域規則」開啟「相異」，或在 `rules` 加入 `{ "_tag": "Mismatch" }`。所有區域的形狀都必須兩兩不同，即使兩區沒有相鄰也要比較。平移、旋轉或鏡射後能重合的形狀視為相同。

三格直條可以和三格 L 形共存，但直放與橫放的三格直條不能共存。搭配形狀池時，每種形狀最多使用一次。若只想限制某一條邊的兩側，請使用「異生」。

## 圍欄

左側選「圍欄」，選擇邊框圖示後，點擊或拖曳有效格放置。右鍵點格心可移除。每格共用一個符號位置，放置會替換已有的拼塊或玫瑰窗。黑線表示該側有邊界，圓點表示必須與鄰格連通。圖示可旋轉，外框和缺格都算邊界。

在 `clues` 中加入以下線索，表示指定格必須有兩條相對的邊界，另兩側都要連通。

```json
{ "_tag": "Palisade", "cell": [2, 1], "pattern": "opposite" }
```

`pattern` 可選 `none`（無邊）、`single`（單邊）、`corner`（相鄰兩邊）、`opposite`（相對兩邊）、`triple`（三邊）或 `full`（四邊）。無邊要求四側連通，清除符號則不限制邊界。

可直接匯入 [六區圍欄範例](fixtures/palisade.json)，或執行 `pnpm dev fixtures/palisade.json`。六個 3×3 區塊共用相異規則，共有 17 個圍欄符號，未預填任何答案。

## 面積

選左側「面積」，點擊有效格，輸入正整數後按 Enter 儲存。再點一次可修改，右鍵點格心可清除。面積數字與其他格內符號共用位置，儲存後會替換原符號。

在 `clues` 中加入以下線索，表示從左上角算起第 2 列、第 2 欄所在的區域必須恰好有 18 格。

```json
{ "_tag": "Area", "cell": [1, 1], "size": 18 }
```

同區的數字必須一致，相同數字可以分屬不同區。沒有數字的區域不受面積線索限制。右側的「面積限制」則會限制所有區域，包括沒有數字的區域。

可匯入 [8×8 面積範例](fixtures/area.json)，或執行 `pnpm dev fixtures/area.json`。這題的四種數字相加為 64，剛好用完全部格子，因此每個數字只對應一個區域。

## 混合

在編輯器「全域規則」開啟「混合」，或在 `rules` 加入 `{ "_tag": "Mixing" }`。共用至少一條邊的兩個區域必須形狀不同。平移、旋轉或鏡射後能重合的形狀視為相同。只碰到角或彼此分開的區域可以同形。「雙生」要求共邊的兩區同形，因此和「混合」同時使用會無解。

可匯入 [9×5 混合與面積範例](fixtures/mixing.json)，或執行 `pnpm dev fixtures/mixing.json`。這題的唯一解有 17 個區域。

## 面積限制

在「全域規則」的「面積限制」選單選擇一種模式。限制適用於所有區域，包括沒有數字或拼塊的區域。

| 模式 | 預設格數 | JSON 的 rules 項目 |
| --- | --- | --- |
| 無限制 | 任意 | 省略面積限制 |
| 固定面積 | 3 | `{ "_tag": "RegionSize", "size": 3 }` |
| 範圍 | 3 至 5 | `{ "_tag": "RegionRange", "min": 3, "max": 5 }` |
| 至少 | 2 以上 | `{ "_tag": "RegionRange", "min": 2 }` |
| 至多 | 5 以下 | `{ "_tag": "RegionRange", "max": 5 }` |

上下限都包含在內，須為正整數。範圍模式下，調整時若上下限交錯，另一端會跟著調整。舊檔若同時指定固定面積與範圍，編輯器會保留符合範圍的固定面積，兩者衝突時會提示匯入失敗。

可匯入 [7×7 範圍與拼塊範例](fixtures/range.json)，或執行 `pnpm dev fixtures/range.json`。唯一解共有 13 個區域。

## 獨居

在「全域規則」開啟「獨居」，或在 `rules` 加入 `{ "_tag": "Solitary" }`。每個區域必須恰好包含一個格內符號。面積數字、拼塊、圍欄與玫瑰窗符號各算一個。雙生、異生和預設邊線不計入。沒有符號的獨立區塊會使盤面無解。

可匯入 [3×4 獨居範例](fixtures/solitary.json)，或執行 `pnpm dev fixtures/solitary.json`。唯一解的三區分別包含圍欄、面積數字和拼塊。

新增格內符號時，請在編譯線索時呼叫 `compiler.claimSymbol(cell, tag)`，讓編輯器匯出的線索參與獨居計數並檢查同格衝突。

[7×7 獨居與面積範例](fixtures/solitary-two.json) 只有兩個符號，因此恰好分成兩區。每跨過一條分隔線就會換區。已知其中一區是 15 格，另一區就必須是 34 格。求解器會利用這兩項條件提前排除面積不符的分法。

## 方塊與非方塊

在「全域規則」的「矩形限制」選擇「無限制」、「方塊」或「非方塊」。JSON 的 `rules` 最多加入以下其中一項。

- 「方塊」使用 `{ "_tag": "Rectangle" }`，每個區域都必須是矩形。
- 「非方塊」使用 `{ "_tag": "NonRectangle" }`，每個區域都必須是非矩形。

矩形必須填滿沿格線包住該區域的最小長方形。單格、單排、單列及正方形都算矩形。L 形、缺角或中空的區域都算非矩形。兩種形狀混在同一個答案裡時，只有「無限制」允許這種組合。

「方塊」在沒有指定形狀池時，會自動列舉盤面能容納的矩形，並用面積、獨居、圍欄等規則篩選，再檢查每格能由哪些矩形覆蓋。自動候選只用於求解，匯出 JSON 時不會新增形狀池。若已指定形狀池，則只使用池內符合矩形限制的形狀。

為控制記憶體用量，若排除含缺格的矩形後，所有候選矩形的格數加總仍超過 150,000，求解器就改用原有的矩形補齊推論，保留全部可能解。

搭配「相異」時，選定一個區域會排除全盤其他相同形狀的候選。求解器會優先挑選可用擺法最少的未定格，先試較大的區域。若該格仍有超過 64 種擺法，就沿用一般分支評分。可匯入 [14×14 中空方塊與相異範例](fixtures/rectangle-mismatch.json) 測試。

可匯入 [10×10 方塊、獨居與圍欄範例](fixtures/rectangle-solitary.json)。這題可以直接推論出 10 個矩形，無須分支搜尋。

### 雙生與異生的聯合推論

雙生具有傳遞性。若 A 與 B 同形，B 與 C 同形，A 與 C 就不能有異生限制。異生本身不具傳遞性。求解器會把同形關係和格子連通狀態分開記錄。

同形群組中的任一區定形後，求解器會檢查其餘區域可容納的旋轉、鏡射與平移位置，並套用所有候選都同意的邊。已有形狀池時直接篩選池內候選。沒有形狀池時，超過 128 格的形狀會略過擺法列舉，仍保留面積檢查與完整答案驗證。

規則可設定 `probeEdges: true` 啟用單層分支試探。目前雙生與異生已啟用。當沒有全盤候選、剩餘未知邊不超過 96 條，且分支只決定單邊時，求解器會試著連接或切開每條未知邊。若其中一側矛盾，即可採用另一側。若兩側都可行，則優先選擇兩側推論確定邊數乘積最大的邊。多解題的答案順序可能改變。

可匯入 [7×7 非方塊與雙生、異生範例](fixtures/nonrectangle-pairs.json)，或執行 `pnpm dev fixtures/nonrectangle-pairs.json`。

## 差異化

在編輯器「全域規則」開啟「差異化」，或在 `rules` 加入 `{ "_tag": "Differentiation" }`。共用至少一條邊的兩區必須有不同的格數。只在角落接觸或相互分離的區域可以面積相同。

例如，三格直條和三格 L 形符合「混合」的形狀要求，但兩區若共邊，就違反「差異化」。雙生要求兩區同形，因此一定會和差異化衝突。

[3×4 範例](fixtures/differentiation.json) 依圖示分區加上四個面積線索。啟用差異化後有唯一解，共六區。
