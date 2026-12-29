# Glimmith 區域求解器

將盤面分成上下左右連通的區域，讓每一區都符合題目的規則與線索。可以在瀏覽器畫題、匯入 JSON，或從命令列求解。

## 快速開始

開發者可先讀[求解器架構與核心流程](docs/solver-architecture.md)，從 3×3 範例了解邊狀態、推論、搜尋與驗證。再參考[規則交互推論紀錄](docs/rule-interactions/README.md)，了解多條規則如何共同排除候選與確定邊。

使用 Node.js 26 和 pnpm，套件管理器版本見 [package.json](package.json)。在專案根目錄執行以下指令。

```sh
pnpm install
pnpm editor
```

開啟 Vite 顯示的網址。首次使用時會載入 [5×6 範例](fixtures/mixed.json)，按「求解」可看到 15 個區域。按「編輯」回到題目，按「新盤面」可保留尺寸重新開始。再次開啟時，編輯器會嘗試還原這個瀏覽器上次儲存的草稿。

## 從命令列求解

```sh
pnpm dev
pnpm dev fixtures/compass.json
```

不帶參數時求解 [3×3 基本範例](fixtures/basic.json)。第二行示範如何傳入檔案路徑，也可以換成編輯器匯出的 JSON。基本範例的輸出如下。

```text
唯一解
1 1 2
1 2 2
3 3 3
```

相同數字代表同一區，`.` 代表缺格。多解時只顯示第一組。**30 秒是確認唯一性的時間預算**，從開始求解起算。若到時還沒有解，求解器會繼續找，直到得到第一組解或確認無解。只想找一組解、跳過唯一性檢查時，見[程式介面](docs/development.md#只找第一組解)。

### 使用本機題庫

題庫不隨 Git 提供。若本機已有 `puzzles/Glimmith-id-map.json` 和 `puzzles/solver/` 下對應的題目檔，就能用公開 ID 或內部編號求解。例如下列兩行在對應題庫中都會載入 Zone 3 的 1136。

```sh
pnpm dev 1136
pnpm dev 47648
```

CLI 優先讀取已存在的檔案，其次比對公開 ID，再比對內部編號。若同一 ID 對應多題，請從列出的路徑選一個。使用 `pnpm editor` 時也可按 `Ctrl+K` 搜尋本機題庫。

## 文件導覽

| 想做的事                       | 文件                                             |
| ------------------------------ | ------------------------------------------------ |
| 畫題、使用快捷鍵、匯入與備份   | [編輯器操作](docs/editor.md)                     |
| 查找規則名稱、座標、JSON 範例  | [題目格式與規則速查](docs/puzzle-format.md)      |
| 呼叫求解器、執行測試、新增規則 | [開發指南](docs/development.md)                  |
| 了解多條規則如何一起推論       | [規則交互推論](docs/rule-interactions/README.md) |
