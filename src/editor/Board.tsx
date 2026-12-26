import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";
import { useRef, useState } from "react";

import type { RoseKind } from "../rules/rose-window.ts";

import { addShape, id } from "./model.ts";
import { FenceIcon, names } from "./Palisade.tsx";
import { isRose } from "./roses.ts";
import { ShapeDialog } from "./Settings.tsx";
import { editorStore, getActiveAreaCell } from "./store.ts";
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

export function RoseIcon({ kind, size = 21 }: { kind: RoseKind; size?: number }) {
    const color = {
        red: "#ff7864",
        green: "#81e09c",
        blue: "#67cfff",
        yellow: "#ffda61",
        purple: "#c599ff",
    }[kind];
    return (
        <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
            <g fill={color} stroke="#121829" strokeWidth="2.5" strokeLinejoin="round">
                {kind === "red" ? (
                    <circle cx="20" cy="20" r="18" />
                ) : kind === "green" ? (
                    <path d="M20 1L39 20L20 39L1 20Z" />
                ) : kind === "yellow" ? (
                    <path d="M20 3L38 36H2Z" />
                ) : kind === "purple" ? (
                    <path d="M11 4H29L38 20L29 36H11L2 20Z" />
                ) : (
                    <rect x="3" y="3" width="34" height="34" rx="4" />
                )}
            </g>
            <path
                fill="#192137"
                d={
                    kind === "yellow"
                        ? "M20 13L23 22L31 25L23 28L20 34L17 28L9 25L17 22Z"
                        : "M20 4L24 16L36 20L24 24L20 36L16 24L4 20L16 16Z"
                }
            />
            <circle
                cx="20"
                cy={kind === "yellow" ? 25 : 20}
                r={kind === "yellow" ? 4.2 : 5}
                fill={kind === "red" ? "#ffdc85" : "white"}
                stroke="#192137"
                strokeWidth="2"
            />
        </svg>
    );
}

export function Board() {
    const draft = useSelector(editorStore, (snap) => snap.context.draft);
    const pattern = useSelector(editorStore, (snap) => snap.context.pattern);
    const areaValue = useSelector(editorStore, (snap) => snap.context.areaValue);
    const selectedArea = useSelector(editorStore, (snap) => getActiveAreaCell(snap.context));
    const tool = useSelector(editorStore, (snap) => snap.context.tool);
    const labels = useSelector(editorStore, (snap) => snap.context.answer?.labels);

    const { rows, marks } = draft;
    const w = rows[0]!.length;
    const h = rows.length;
    const [editing, edit] = useState<string | null>(null);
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
        const rose = isRose(tool);
        const center = Math.max(Math.abs(u - x - 0.5), Math.abs(v - y - 0.5)) < 0.31;
        const symbol =
            stroke?.erase || tool === "erase"
                ? center
                : rose || tool === "area" || tool === "piece" || tool === "palisade";
        if (symbol && !active(x, y)) {
            setHover("");
            return;
        }
        const down = Math.abs(u - Math.round(u)) > Math.abs(v - Math.round(v));
        const a = down ? x : Math.round(u) - 1,
            b = down ? Math.round(v) - 1 : y;
        if (!cell && !symbol && (!active(a, b) || !active(a + Number(!down), b + Number(down)))) {
            setHover("");
            return;
        }
        const key = cell || symbol ? x + ":" + y : id(a, b, down);
        setHover(key);
        if (!stroke || stroke.seen.has(key)) return;
        const first = !stroke.seen.size;
        stroke.seen.add(key);
        if (symbol) {
            const location = [x, y].join(",");
            if (tool === "piece" && !stroke.erase) {
                if (start) {
                    drag.current = null;
                    edit(location);
                }
                return;
            }
            editorStore.trigger.applyCellSymbol({
                location,
                erase: stroke.erase,
                pushHistory: first,
            });
        } else if (cell) {
            editorStore.trigger.toggleCell({ x, y, on: stroke.on, pushHistory: first });
        } else {
            editorStore.trigger.applyEdgeMark({ key, erase: stroke.erase, pushHistory: first });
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
        if (lit && !outer && (tool === "Twins" || tool === "AntiTwins") && mark !== tool)
            symbols.push(
                <g
                    key={"preview-" + key}
                    transform={`translate(${cx - 17} ${cy - 17})`}
                    opacity={0.45}
                    pointerEvents="none"
                >
                    <SymbolIcon same={tool === "Twins"} size={34} />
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
            const location = [x, y].join(",");
            const area = draft.areas[location];
            if (area)
                symbols.push(
                    <text
                        key={"area" + i}
                        x={x * 80 + 40}
                        y={y * 80 + 40}
                        fontSize={Math.min(36, 90 / String(area).length)}
                        fontWeight="700"
                        textAnchor="middle"
                        dominantBaseline="central"
                        paintOrder="stroke"
                        stroke="#171826"
                        strokeWidth="5"
                        strokeLinejoin="round"
                        fill="#fff9e8"
                    >
                        {area}
                    </text>,
                );
            if (lit && on && tool === "area" && area !== areaValue)
                symbols.push(
                    <text
                        key={"preview-area" + i}
                        x={x * 80 + 40}
                        y={y * 80 + 40}
                        fontSize={Math.min(36, 90 / String(areaValue).length)}
                        fontWeight="700"
                        textAnchor="middle"
                        dominantBaseline="central"
                        paintOrder="stroke"
                        stroke="#171826"
                        strokeWidth="5"
                        strokeLinejoin="round"
                        fill="#fff9e8"
                        opacity={0.45}
                        pointerEvents="none"
                        aria-hidden="true"
                    >
                        {areaValue}
                    </text>,
                );
            if (!labels && on && tool === "area" && selectedArea === location)
                symbols.push(
                    <rect
                        key={"selected-area" + i}
                        x={x * 80 + 4}
                        y={y * 80 + 4}
                        width={72}
                        height={72}
                        rx={8}
                        fill="none"
                        stroke="#c1aaff"
                        strokeWidth={3}
                        pointerEvents="none"
                    />,
                );
            const fence = draft.fences[location];
            if (fence)
                symbols.push(
                    <g
                        key={"fence" + i}
                        aria-label={"圍欄：" + names[fence]}
                        transform={`translate(${x * 80 + 14} ${y * 80 + 14})`}
                    >
                        <FenceIcon pattern={fence} size={52} />
                    </g>,
                );
            if (lit && on && tool === "palisade" && fence !== pattern)
                symbols.push(
                    <g
                        key={"preview-fence" + i}
                        transform={`translate(${x * 80 + 14} ${y * 80 + 14})`}
                        opacity={0.45}
                        pointerEvents="none"
                    >
                        <FenceIcon pattern={pattern} size={52} />
                    </g>,
                );
            const shape = draft.pieces[location];
            if (shape) {
                const scale = 48 / Math.max(2, shape.length, shape[0]!.length);
                symbols.push(
                    <g
                        key={"piece" + i}
                        aria-label="拼塊"
                        transform={`translate(${x * 80 + 40 - (scale * shape[0]!.length) / 2} ${y * 80 + 40 - (scale * shape.length) / 2}) scale(${scale})`}
                    >
                        {shape.map((row, j) =>
                            Array.from(
                                row,
                                (v, k) =>
                                    v === "#" && (
                                        <rect
                                            key={k}
                                            x={k + 0.04}
                                            y={j + 0.04}
                                            width={0.92}
                                            height={0.92}
                                            rx={0.09}
                                            fill="#fffbe9"
                                            stroke="#1c2030"
                                            strokeWidth={0.12}
                                        />
                                    ),
                            ),
                        )}
                    </g>,
                );
            }
            const kind = draft.roses[location];
            if (kind)
                symbols.push(
                    <g key={"rose" + i} transform={`translate(${x * 80 + 20},${y * 80 + 20})`}>
                        <RoseIcon kind={kind} size={40} />
                    </g>,
                );
            if (lit && on && isRose(tool) && kind !== tool)
                symbols.push(
                    <g
                        key={"preview-rose" + i}
                        transform={`translate(${x * 80 + 21},${y * 80 + 21})`}
                        opacity={0.45}
                        pointerEvents="none"
                    >
                        <RoseIcon kind={tool} size={38} />
                    </g>,
                );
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
        <>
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
            {editing && (
                <ShapeDialog
                    initial={draft.pieces[editing] ?? []}
                    close={() => edit(null)}
                    save={(rows) => {
                        const shape = addShape([], rows)[0]!;
                        editorStore.trigger.setPiece({ location: editing, shape });
                    }}
                />
            )}
        </>
    );
}
