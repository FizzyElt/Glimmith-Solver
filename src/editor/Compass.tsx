import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";

import type { CompassCounts } from "../rules/compass.ts";

import { editorStore } from "./store.ts";
import { s } from "./styles.ts";

const directions = [
    ["Up", "上", 40, 16],
    ["Right", "右", 64, 40],
    ["Down", "下", 40, 64],
    ["Left", "左", 16, 40],
] as const;

export function CompassIcon({ counts, size = 80 }: { counts: CompassCounts; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 80 80" aria-label="羅盤">
            <path d="M11 11L69 69M11 69L69 11" stroke="#161827" strokeWidth="7" />
            <path d="M11 11L69 69M11 69L69 11" stroke="#fff9e8" strokeWidth="3" />
            {directions.map(([key, label, x, y]) => {
                const n = counts[key];
                if (n === undefined) return null;
                return (
                    <text
                        key={key}
                        x={x}
                        y={y}
                        aria-label={label + n}
                        fontSize={Math.min(22, 44 / String(n).length)}
                        fontWeight="700"
                        textAnchor="middle"
                        dominantBaseline="central"
                        paintOrder="stroke"
                        stroke="#171826"
                        strokeWidth="4"
                        strokeLinejoin="round"
                        fill="#fff9e8"
                    >
                        {n}
                    </text>
                );
            })}
        </svg>
    );
}

export function CompassPicker() {
    const counts = useSelector(editorStore, (snap) => snap.context.compass);
    return (
        <div {...stylex.props(s.popover)} role="group" aria-label="羅盤格數">
            {directions.map(([key, label]) => (
                <label key={key} {...stylex.props(s.step, s.small, s.compassField)}>
                    {label}
                    <input
                        {...stylex.props(s.number)}
                        aria-label={"羅盤" + label}
                        inputMode="numeric"
                        size={4}
                        placeholder="—"
                        value={counts[key] ?? ""}
                        onChange={(e) => {
                            const value = e.target.value;
                            if (!/^\d*$/.test(value) || Number(value) > 4096) return;
                            const next = { ...counts };
                            if (value === "") delete next[key];
                            else next[key] = Number(value);
                            editorStore.trigger.setCompass({ counts: next });
                        }}
                    />
                </label>
            ))}
        </div>
    );
}
