import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";

import { patterns, patternNames, type Pattern } from "../rules/palisade.ts";
import { editorStore } from "./store.ts";
import { s } from "./styles.ts";

export const names: Record<Pattern, string> = {
    none: "無邊",
    single: "單邊",
    corner: "相鄰兩邊",
    opposite: "相對兩邊",
    triple: "三邊",
    full: "四邊",
};

export function FenceIcon({ pattern, size = 24 }: { pattern: Pattern; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
            <g transform="rotate(45 24 24)">
                <rect x="8" y="8" width="32" height="32" rx="3" fill="#fff8ee" stroke="#38354b" />
                {[0, 1, 2, 3].map((side) => (
                    <g key={side} transform={`rotate(${90 * side} 24 24)`}>
                        {patterns[pattern] & (1 << side) ? (
                            <path
                                d="M12 12H36"
                                stroke="#191a24"
                                strokeWidth="3.5"
                                strokeLinecap="round"
                            />
                        ) : (
                            <circle cx="24" cy="12" r="1.7" fill="#918b89" />
                        )}
                    </g>
                ))}
            </g>
            <rect x="22" y="22" width="4" height="4" fill="#31323d" />
        </svg>
    );
}

export function FencePicker() {
    const pattern = useSelector(editorStore, (snap) => snap.context.pattern);
    return (
        <div {...stylex.props(s.fences)} role="group" aria-label="圍欄形狀">
            {patternNames.map((p) => (
                <button
                    key={p}
                    {...stylex.props(s.button, s.fence, p === pattern && s.active)}
                    aria-pressed={p === pattern}
                    title={names[p]}
                    aria-label={names[p]}
                    onClick={() => editorStore.trigger.setPattern({ pattern: p })}
                >
                    <FenceIcon pattern={p} size={28} />
                </button>
            ))}
        </div>
    );
}
