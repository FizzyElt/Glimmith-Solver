import antiTwins from "../../fixtures/anti-twins.json" with { type: "json" };
import area from "../../fixtures/area.json" with { type: "json" };
import basic from "../../fixtures/basic.json" with { type: "json" };
import brickPattern from "../../fixtures/brick-pattern.json" with { type: "json" };
import compass from "../../fixtures/compass.json" with { type: "json" };
import difference from "../../fixtures/difference.json" with { type: "json" };
import differentiation from "../../fixtures/differentiation.json" with { type: "json" };
import inequality from "../../fixtures/inequality.json" with { type: "json" };
import loopPattern from "../../fixtures/loop-pattern.json" with { type: "json" };
import matchSolitary from "../../fixtures/match-solitary.json" with { type: "json" };
import match from "../../fixtures/match.json" with { type: "json" };
import mixed from "../../fixtures/mixed.json" with { type: "json" };
import mixing from "../../fixtures/mixing.json" with { type: "json" };
import palisade from "../../fixtures/palisade.json" with { type: "json" };
import piece from "../../fixtures/piece.json" with { type: "json" };
import range from "../../fixtures/range.json" with { type: "json" };
import mismatch from "../../fixtures/rectangle-mismatch.json" with { type: "json" };
import rectangleSolitary from "../../fixtures/rectangle-solitary.json" with { type: "json" };
import rosePalisade from "../../fixtures/rose-palisade.json" with { type: "json" };
import roseWindow from "../../fixtures/rose-window.json" with { type: "json" };
import shapePool from "../../fixtures/shape-pool.json" with { type: "json" };
import solitary from "../../fixtures/solitary.json" with { type: "json" };
import twins from "../../fixtures/twins.json" with { type: "json" };
import watchtower from "../../fixtures/watchtower.json" with { type: "json" };

export interface SampleEntry {
    id: string;
    name: string;
    description: string;
    data: unknown;
}

export const samples: SampleEntry[] = [
    { id: "mixed", name: "綜合範例", description: "雙生・異生・固定面積", data: mixed },
    { id: "basic", name: "基礎盤面", description: "分隔線・固定面積", data: basic },
    { id: "rose-window", name: "窗花", description: "每區含各色窗花", data: roseWindow },
    { id: "difference", name: "差值", description: "10×10 形狀池與面積差", data: difference },
    { id: "inequality", name: "不等號", description: "至多 3 × 差異化", data: inequality },
    { id: "watchtower", name: "望塔", description: "交點接觸的區域數", data: watchtower },
    { id: "compass", name: "羅盤", description: "同區各方向的格數", data: compass },
    { id: "palisade", name: "圍欄", description: "邊界數量提示", data: palisade },
    { id: "rose-palisade", name: "窗花 × 圍欄", description: "雙重格內規則", data: rosePalisade },
    { id: "area", name: "面積數字", description: "區域格數提示", data: area },
    { id: "piece", name: "拼塊", description: "指定區域形狀", data: piece },
    { id: "twins", name: "雙生", description: "兩側區域同形", data: twins },
    { id: "anti-twins", name: "異生", description: "兩側區域異形", data: antiTwins },
    { id: "shape-pool", name: "形狀池", description: "限制可用形狀", data: shapePool },
    { id: "range", name: "面積範圍", description: "區域大小上下限", data: range },
    { id: "solitary", name: "獨居", description: "每區恰好一符號", data: solitary },
    { id: "match", name: "相同", description: "所有區域同形", data: match },
    {
        id: "match-solitary",
        name: "相同 × 獨居",
        description: "從圍欄推算共同形狀",
        data: matchSolitary,
    },
    { id: "mixing", name: "混合", description: "相鄰區域異形", data: mixing },
    { id: "loop-pattern", name: "環紋", description: "禁止三條邊框交會", data: loopPattern },
    {
        id: "brick-pattern",
        name: "磚紋",
        description: "雙格拼排，禁止四條邊框交會",
        data: brickPattern,
    },
    { id: "differentiation", name: "差異化", description: "相鄰區域異面積", data: differentiation },
    {
        id: "rectangle-solitary",
        name: "方塊 × 獨居",
        description: "所有區域為矩形",
        data: rectangleSolitary,
    },
    {
        id: "rectangle-mismatch",
        name: "方塊 × 相異",
        description: "全盤面矩形不重複",
        data: mismatch,
    },
];
