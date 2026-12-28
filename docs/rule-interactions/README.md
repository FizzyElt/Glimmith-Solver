# 規則交互推論

這裡記錄求解器如何結合多條規則，提前確定邊或排除候選。各規則的玩法與輸入格式見[題目 JSON 與規則](../puzzle-format.md)。搜尋順序和擴充介面見[開發指南](../development.md)。

| 推論方式 | 涉及規則 | 回歸盤面 |
| --- | --- | --- |
| [望塔與區域邊界](watchtower.md) | 望塔、面積、面積範圍 | [全交點窮舉與對角繞路](../../tests/watchtower.test.ts)、[面積與望塔](../../fixtures/area-watchtower.json) |
| [玫瑰窗的分區與配對](rose-window.md) | 玫瑰窗、獨居、圍欄、望塔 | [兩區與圍欄](../../fixtures/rose-palisade.json)、[互補配對測試](../../tests/rose-window.test.ts) |
| [羅盤的方向計數與區域覆蓋](compass.md) | 羅盤、獨居、相同形狀 | [羅盤窮舉](../../tests/compass.test.ts)、[跨島覆蓋](../../tests/match.test.ts) |
| [差值與面積候選集合](area-domains.md) | 差值、面積、面積範圍、不等號、差異化、非矩形、區域數 | [小盤面窮舉與三區測試](../../tests/difference.test.ts) |
| [靜態推論與擴充方式](static-inference.md) | 相同、獨居、玫瑰窗、面積、拼塊、相異、混合、差異化、雙生、異生 | [14×12 相同與獨居](../../fixtures/match-solitary.json) |
| [候選區域的相容性檢查](placement-support.md) | 面積、拼塊、混合、差異化、雙生、異生 | [10×10 面積與差異化](../../fixtures/area-differentiation.json)、[12×12 面積與形狀配對](../../fixtures/area-twins.json) |
| [從獨居線索建立全盤覆蓋](solitary-cover.md) | 獨居、面積、拼塊、相異 | [10×9 獨居與相異](../../fixtures/solitary-mismatch.json) |
| [從同形推導全盤限制](match.md) | 相同、面積、拼塊、獨居、形狀池 | [3×4 相同](../../fixtures/match.json)、[14×12 相同與獨居](../../fixtures/match-solitary.json) |

## 如何新增紀錄

每種推論方式寫一篇，以英文短名命名，例如 `placement-support.md`。若新規則沿用既有推論，更新原文和上表即可。建議每篇回答以下問題。

1. **適用條件**　哪些規則與已知資訊足以啟用推論？
2. **推論過程**　能排除哪些候選或確定哪些邊？為什麼不會漏解？
3. **限制與反例**　哪些情況不能套用？資源不足時如何保留合法解？
4. **驗證方式**　連到實作、可重現的盤面與測試，寫明預期結果。優先記錄解集、未定邊數等可重現的指標。
