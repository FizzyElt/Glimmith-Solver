# Glimmith 區域求解器

使用 Node.js 26 與 pnpm。執行 `pnpm install` 後，使用 `pnpm dev` 解內建範例，或執行 `pnpm dev path/to/puzzle.json` 讀取自己的題目。

## 輸入

複製 [3×3 範例](fixtures/basic.json) 後修改。格式版本為 1，所有欄位都必填。

- `board` 指定矩形的 `width`、`height`，目前限制為 4096 格。
- `rules` 可以留空陣列，或放一條 `RegionSize`。每一區都必須恰好有 `size` 格。
- `clues` 目前只能是空陣列。未支援的規則或符號會回報輸入錯誤。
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
