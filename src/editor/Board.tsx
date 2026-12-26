import * as stylex from "@stylexjs/stylex";
import { useRef, useState } from "react";

import type { Draft, Tool } from "./model.ts";

import { id, resize } from "./model.ts";
import { s } from "./styles.ts";

export function SymbolIcon({ same, size = 21 }: { same: boolean; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
            <rect
                x="1"
                y="1"
                width="30"
                height="30"
                rx="8"
                fill={same ? "#70e3d3" : "#ffac78"}
                stroke="#131824"
                strokeWidth="2"
            />
            <path
                d={
                    same
                        ? "M9 8 Q16 12 23 8 M9 24 Q16 20 23 24 M13 10 V22 M19 10 V22"
                        : "M21 8 Q16 6 10 10 Q25 18 20 23 Q15 27 10 22 Q8 19 15 14"
                }
                stroke="#1c2230"
                strokeWidth="2.2"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

export function Board({
    draft,
    tool,
    change,
    labels,
}: {
    draft: Draft;
    tool: Tool;
    change: (d: Draft, start: boolean) => void;
    labels: number[] | undefined;
}) {
    const { rows, marks } = draft,
        w = rows[0]!.length,
        h = rows.length;
    const [hover, setHover] = useState("");
    const drag = useRef<{ on: boolean; erase: boolean; seen: Set<string> } | null>(null);
    const cells = [],
        edges: React.ReactNode[] = [],
        symbols: React.ReactNode[] = [],
        ticks = [];
    const active = (x: number, y: number) => rows[y]?.[x] === "#";
    function point(event: React.PointerEvent<SVGSVGElement>, start: boolean) {
        if (labels || !event.isPrimary) return;
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
        const u = p.x / 80,
            v = p.y / 80,
            x = Math.floor(u),
            y = Math.floor(v);
        if (start) {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
                on: !active(x, y),
                erase: event.button === 2 || tool === "erase",
                seen: new Set(),
            };
        }
        const stroke = drag.current;
        if (x < 0 || y < 0 || x >= w || y >= h) {
            setHover("");
            return;
        }
        const cell = tool === "cell" && !stroke?.erase;
        const down = Math.abs(u - Math.round(u)) > Math.abs(v - Math.round(v));
        const a = down ? x : Math.round(u) - 1,
            b = down ? Math.round(v) - 1 : y;
        if (!cell && (!active(a, b) || !active(a + Number(!down), b + Number(down)))) {
            setHover("");
            return;
        }
        const key = cell ? x + ":" + y : id(a, b, down);
        setHover(key);
        if (!stroke || stroke.seen.has(key)) return;
        const first = !stroke.seen.size;
        stroke.seen.add(key);
        if (cell) change(resize(draft, w, h, { x, y, on: stroke.on }), first);
        else {
            const next = { ...marks };
            if (stroke.erase) delete next[key];
            else if (tool !== "cell" && tool !== "erase") next[key] = tool;
            change({ ...draft, marks: next }, first);
        }
    }
    function line(x: number, y: number, down: boolean, outer: boolean) {
        const key = id(x, y, down),
            mark = marks[key],
            X = (x + 1) * 80,
            Y = (y + 1) * 80;
        const i = y * w + x,
            lit = hover === key && !labels;
        const joined = labels ? labels[i] === labels[i + (down ? w : 1)] : mark === "Joined";
        const hard = outer || (!joined && (!!mark || !!labels));
        const color = lit
            ? "#c1aaff"
            : outer
              ? "#b1b9d0"
              : labels
                ? "#151826"
                : mark === "Twins"
                  ? "#70e3d3"
                  : mark === "AntiTwins"
                    ? "#ffac78"
                    : hard
                      ? "#f7f6ff"
                      : joined
                        ? "#a793fc"
                        : "#78819c";
        const cx = X - (down ? 40 : 0),
            cy = Y - (down ? 0 : 40);
        edges.push(
            <line
                key={key}
                x1={X - (down ? 80 : 0)}
                y1={Y - (down ? 0 : 80)}
                x2={X}
                y2={Y}
                stroke={color}
                strokeLinecap="round"
                strokeWidth={lit ? 6 : outer ? 3 : hard ? 4 : joined ? 0 : 1.6}
                strokeDasharray={hard || lit ? undefined : "5 6"}
            />,
        );
        if (mark === "Twins" || mark === "AntiTwins")
            symbols.push(
                <g key={key} transform={`translate(${cx - 17} ${cy - 17})`}>
                    <SymbolIcon same={mark === "Twins"} size={34} />
                </g>,
            );
        if (mark === "Joined")
            symbols.push(
                <path
                    key={key}
                    d="M-9 0H9"
                    transform={`translate(${cx} ${cy}) rotate(${down ? 90 : 0})`}
                    stroke="#b6a6ff"
                    strokeWidth={5}
                    strokeLinecap="round"
                />,
            );
    }
    for (let x = 0; x < w; x++)
        ticks.push(
            <text key={"x" + x} x={x * 80 + 40} y={-18}>
                {x + 1}
            </text>,
        );
    for (let y = 0; y < h; y++) {
        ticks.push(
            <text key={"y" + y} x={-23} y={y * 80 + 45}>
                {y + 1}
            </text>,
        );
        for (let x = 0; x < w; x++) {
            const i = y * w + x,
                on = active(x, y),
                label = labels?.[i],
                lit = !labels && hover === x + ":" + y;
            cells.push(
                <g key={i} transform={`translate(${x * 80},${y * 80})`}>
                    <rect
                        width="80"
                        height="80"
                        fill={
                            lit
                                ? "#665499"
                                : !on
                                  ? "transparent"
                                  : label
                                    ? `hsl(${(label * 137 + 105) % 360} 56% 59%)`
                                    : "url(#glass)"
                        }
                        stroke={on || labels ? "none" : "#42475b"}
                        strokeDasharray="2 8"
                    />
                    {on && (
                        <g transform={`rotate(${((i * 3 + y) % 4) * 90} 40 40)`}>
                            <path
                                d="M0 0L80 0L19 35Z M0 80L52 43L80 80Z"
                                fill="#d8dfff"
                                opacity=".045"
                            />
                            <path d="M0 80L19 35L80 0L52 43Z" fill="#080d28" opacity=".07" />
                        </g>
                    )}
                </g>,
            );
            if (!on) continue;
            if (!active(x - 1, y)) line(x - 1, y, false, true);
            if (!active(x, y - 1)) line(x, y - 1, true, true);
            line(x, y, false, !active(x + 1, y));
            line(x, y, true, !active(x, y + 1));
        }
    }
    return (
        <svg
            {...stylex.props(s.svg)}
            aria-label="盤面"
            viewBox={`-43 -43 ${w * 80 + 78} ${h * 80 + 78}`}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => point(e, true)}
            onPointerMove={(e) => point(e, false)}
            onPointerLeave={() => setHover("")}
            onLostPointerCapture={() => (drag.current = null)}
            onPointerUp={() => (drag.current = null)}
        >
            <defs>
                <linearGradient id="glass" x2="1" y2="1">
                    <stop stopColor="#38435e" />
                    <stop offset="1" stopColor="#293249" />
                </linearGradient>
            </defs>
            <g fill="#9099b1" textAnchor="middle" fontSize="14">
                {ticks}
            </g>
            {cells}
            {edges}
            {symbols}
        </svg>
    );
}
