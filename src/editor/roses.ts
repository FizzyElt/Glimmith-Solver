import { kinds, type RoseKind } from "../rules/rose-window.ts";

export const roseLabels = {
    red: "紅圓窗",
    green: "綠菱窗",
    blue: "藍方窗",
    yellow: "黃星窗",
    purple: "紫六角窗",
} satisfies Record<RoseKind, string>;

export function isRose(tool: string): tool is RoseKind {
    return kinds.some((kind) => kind === tool);
}
