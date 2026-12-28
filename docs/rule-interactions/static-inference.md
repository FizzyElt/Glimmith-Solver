# 靜態推論

[編譯器](../../src/inference/compile.ts)在所有規則與線索讀取完畢後、選擇候選來源之前執行一次[推論引擎](../../src/inference/engine.ts)。每張盤面有自己的事實集合，搜尋分支共用唯讀結果。JSON 格式保持不變。

## 一個例子

在[相同與獨居範例](../../fixtures/match-solitary.json)中，遮罩留下 108 格，18 格有符號。

1. 相同提供 `UniformShape`，同形必定等面積，因此得到 `UniformArea`。
2. 獨居提供 `OneSymbolPerRegion`，配合 `SymbolCount` 得到 `RegionCount = 18`。
3. 等面積且區域數已知，得到 `FixedArea = 108 / 18 = 6`。若無法整除，盤面無解。
4. 相同讀取共同面積，開始[列舉六格形狀](match.md)。實際候選的增刪仍由既有求解流程處理。

玫瑰窗也可以提供區域數。每區每種符號恰好一個，因此每種符號的總數都必須等於區域數。各種類數量不一致時，即可判定無解。單獨知道區域數無法假定區域等面積。

## 如何擴充

- 規則在編譯時用 `compiler.addFact("RegionCount", n)` 等方式宣告全盤必然成立的事實。面積或拼塊等局部提示用 `compiler.hintRegion({ size, key })`，未指定形狀時可省略 `key`。局部面積只有在確定等面積後才能套用到全盤。
- 新事實的型別放在 [facts.ts](../../src/inference/facts.ts)。每個事實只能有一個值。重複推得相同值沒有影響，互斥值會標記 `Contradiction`，求解時回報無解。
- 在 [registry.ts](../../src/inference/registry.ts) 用 `defineInference` 註冊推論，列出所有必要輸入。每條推論在輸入齊備後只執行一次。引擎反覆檢查尚未執行的推論，直到沒有新推論可執行或遇到矛盾。不可把缺少某項事實當成否定條件。
- 候選生成可讀取 `fallbackPlacements(facts)`，搜尋分支可讀取 `ctx.facts`。分支中才成立的資訊，例如某個剛封閉的區域形狀，留在分支內處理。每條遊戲規則仍須獨立驗證完整答案。

## 邊界與驗證

差異化要求相鄰區域面積不同，因而相鄰區域也必定異形。這與雙生衝突。若另已知等面積，所有共邊格都必須相連。此時每座孤島各成一區，不能據此推論全盤只有一區。相同加相異則能直接推出全盤只能有一區。

執行 `node --test tests/inference.test.ts` 檢查循環依賴、註冊順序、自訂區域數規則與矛盾。測試使用 `createDecoder(plugins, [])` 關閉註冊的推論，對照 60 組 3×2 盤面的完整解集。執行 `node --test tests/match.test.ts` 驗證 14×12 範例可以在分支搜尋前確定全部區域。
