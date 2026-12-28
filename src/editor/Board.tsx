import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";
import { useEffect, useRef, useState } from "react";

import type { RoseKind } from "../rules/rose-window.ts";

import { CompassIcon } from "./Compass.tsx";
import { addShape, hasVertex, id, isMark, isComparison, type Comparison } from "./model.ts";
import { FenceIcon, names } from "./Palisade.tsx";
import { isRose } from "./roses.ts";
import { ShapeDialog } from "./Settings.tsx";
import { editorStore, getActiveAreaCell } from "./store.ts";
import { s } from "./styles.ts";

export function DifferenceIcon({ value, size = 23 }: { value: number; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="-20 -20 40 40" aria-hidden>
            <path
                d="M0 -19 L19 0 L0 19 L-19 0 Z"
                fill="#fff6e5"
                stroke="#14172b"
                strokeWidth="2"
                strokeLinejoin="round"
            />
            <text
                x="0"
                y="0"
                textAnchor="middle"
                dominantBaseline="central"
                fontWeight="700"
                fontSize={Math.min(18, 36 / String(value).length)}
                fill="#19192b"
            >
                {value}
            </text>
        </svg>
    );
}

export function InequalityIcon({
    mark,
    down = false,
    size = 22,
}: {
    mark: Comparison;
    down?: boolean;
    size?: number;
}) {
    return (
        <svg width={size} height={size} viewBox="-16 -16 32 32" aria-hidden>
            <circle r="15" fill="#fff6e5" stroke="#14172b" strokeWidth="2" />
            <path
                d="M-5 -9 L8 0 L-5 9"
                transform={`rotate(${(down ? 90 : 0) + (mark === "Less" ? 180 : 0)})`}
                fill="none"
                stroke="#19192b"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

export function TowerIcon({ count, size = 22 }: { count: number; size?: number }) {
    const dots =
        count === 1
            ? [[0, 0]]
            : count === 4
              ? [
                    [-5, -5],
                    [5, 5],
                    [-5, 5],
                    [5, -5],
                ]
              : [[-5, 5], [5, -5], ...(count === 3 ? [[0, 0]] : [])];
    return (
        <svg width={size} height={size} viewBox="-16 -16 32 32" aria-hidden>
            <circle r="15" fill="#fff6e5" stroke="#14172b" strokeWidth="2" />
            <circle r="12.5" fill="none" stroke="#544a49" />
            {dots.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r="2.6" fill="#19192b" />
            ))}
        </svg>
    );
}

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

interface DragState {
    tower?: boolean;
    on: boolean;
    erase: boolean;
    seen: Set<string>;
    edgeAxis: "h" | "v" | null;
    edgeLine: number;
    shiftLock: boolean;
}

interface PanState {
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    scaleX: number;
    scaleY: number;
}

export function Board() {
    const draft = useSelector(editorStore, (snap) => snap.context.draft);
    const differenceValue = useSelector(editorStore, (s) => s.context.differenceValue);
    const towerCount = useSelector(editorStore, (s) => s.context.towerCount);
    const compass = useSelector(editorStore, (snap) => snap.context.compass);
    const pattern = useSelector(editorStore, (snap) => snap.context.pattern);
    const lastPiece = useSelector(editorStore, (snap) => snap.context.lastPiece);
    const areaValue = useSelector(editorStore, (snap) => snap.context.areaValue);
    const selectedArea = useSelector(editorStore, (snap) => getActiveAreaCell(snap.context));
    const tool = useSelector(editorStore, (snap) => snap.context.tool);
    const labels = useSelector(editorStore, (snap) => snap.context.answer?.labels);
    const view = useSelector(editorStore, (snap) => snap.context.view);

    const { rows, marks } = draft;
    const w = rows[0]!.length;
    const h = rows.length;
    const [editing, edit] = useState<string | null>(null);
    const [hover, setHover] = useState("");
    const [spaceHeld, setSpaceHeld] = useState(false);
    const [isPanning, setIsPanning] = useState(false);
    const drag = useRef<DragState | null>(null);
    const pan = useRef<PanState | null>(null);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.code !== "Space" || e.repeat || document.querySelector("dialog[open]")) return;
            const target = e.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === "INPUT" ||
                    target.tagName === "TEXTAREA" ||
                    target.tagName === "SELECT" ||
                    target.tagName === "BUTTON" ||
                    target.isContentEditable)
            )
                return;
            e.preventDefault();
            setSpaceHeld(true);
        };
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.code === "Space") setSpaceHeld(false);
        };
        const onBlur = () => {
            setSpaceHeld(false);
            setIsPanning(false);
            pan.current = null;
        };
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
        window.addEventListener("blur", onBlur);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
            window.removeEventListener("blur", onBlur);
        };
    }, []);

    const cells = [],
        edges: React.ReactNode[] = [],
        symbols: React.ReactNode[] = [],
        ticks = [];
    const active = (x: number, y: number) => rows[y]?.[x] === "#";
    const erasing = tool === "erase" || Boolean(drag.current?.erase);

    const baseX = -43;
    const baseY = -43;
    const baseW = w * 80 + 78;
    const baseH = h * 80 + 78;
    const vw = baseW / view.zoom;
    const vh = baseH / view.zoom;
    const vx = baseX + (baseW - vw) / 2 - view.panX;
    const vy = baseY + (baseH - vh) / 2 - view.panY;

    function point(event: React.PointerEvent<SVGSVGElement>, start: boolean) {
        if (!event.isPrimary) return;

        if (start && (event.button === 1 || (spaceHeld && event.button === 0))) {
            const matrix = event.currentTarget.getScreenCTM();
            if (!matrix) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            pan.current = {
                startClientX: event.clientX,
                startClientY: event.clientY,
                startPanX: view.panX,
                startPanY: view.panY,
                scaleX: 1 / matrix.a,
                scaleY: 1 / matrix.d,
            };
            setIsPanning(true);
            return;
        }
        if (pan.current) {
            const dx = (event.clientX - pan.current.startClientX) * pan.current.scaleX;
            const dy = (event.clientY - pan.current.startClientY) * pan.current.scaleY;
            editorStore.trigger.setView({
                view: {
                    zoom: view.zoom,
                    panX: pan.current.startPanX + dx,
                    panY: pan.current.startPanY + dy,
                },
            });
            return;
        }

        if (labels) return;
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
        const u = p.x / 80,
            v = p.y / 80,
            x = Math.floor(u),
            y = Math.floor(v);

        const tx = Math.round(u),
            ty = Math.round(v),
            vertex = tx + "," + ty;
        const nearTower = Math.hypot(u - tx, v - ty) < 0.24 && draft.towers[vertex] !== undefined;
        if (
            tool === "watchtower" ||
            drag.current?.tower ||
            (nearTower && (tool === "erase" || event.button === 2 || drag.current?.erase))
        ) {
            editorStore.trigger.setHoveredCell({ location: null });
            if (start) {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = {
                    tower: true,
                    on: true,
                    erase:
                        tool === "erase" ||
                        event.button === 2 ||
                        draft.towers[vertex] === towerCount,
                    seen: new Set(),
                    edgeAxis: null,
                    edgeLine: 0,
                    shiftLock: false,
                };
            }
            if (Math.hypot(u - tx, v - ty) > 0.4 || !hasVertex(rows, tx, ty)) {
                setHover("");
                return;
            }
            const key = "tower:" + vertex;
            setHover(key);
            const stroke = drag.current;
            if (stroke && !stroke.seen.has(key)) {
                editorStore.trigger.applyTower({
                    key: vertex,
                    erase: stroke.erase,
                    pushHistory: !stroke.seen.size,
                });
                stroke.seen.add(key);
            }
            return;
        }

        if (x < 0 || y < 0 || x >= w || y >= h) {
            setHover("");
            editorStore.trigger.setHoveredCell({ location: null });
            if (start) {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = {
                    on: true,
                    erase: event.button === 2 || tool === "erase",
                    seen: new Set(),
                    edgeAxis: null,
                    edgeLine: 0,
                    shiftLock: event.shiftKey,
                };
            }
            return;
        }

        const location = `${x},${y}`;
        editorStore.trigger.setHoveredCell({ location: active(x, y) ? location : null });

        const rose = isRose(tool);
        const center = Math.max(Math.abs(u - x - 0.5), Math.abs(v - y - 0.5)) < 0.31;
        const rightClick = event.button === 2;
        const fx = Math.abs(u - Math.round(u));
        const fy = Math.abs(v - Math.round(v));
        let down = fx > fy;

        if (start) {
            event.currentTarget.setPointerCapture(event.pointerId);
            let erase = rightClick || tool === "erase";
            if (!erase && event.button === 0) {
                if (rose && active(x, y) && draft.roses[location] === tool) {
                    erase = true;
                } else if (
                    tool === "palisade" &&
                    active(x, y) &&
                    draft.fences[location] === pattern
                ) {
                    erase = true;
                } else if (isMark(tool) || tool === "difference") {
                    const a0 = down ? x : Math.round(u) - 1;
                    const b0 = down ? Math.round(v) - 1 : y;
                    if (
                        draft.marks[id(a0, b0, down)] ===
                        (tool === "difference" ? differenceValue : tool)
                    )
                        erase = true;
                }
            }
            const isEdgeStart = !erase && (isMark(tool) || tool === "difference");
            drag.current = {
                on: !active(x, y),
                erase,
                seen: new Set(),
                edgeAxis: isEdgeStart ? (down ? "h" : "v") : null,
                edgeLine: isEdgeStart ? (down ? Math.round(v) : Math.round(u)) : 0,
                shiftLock: event.shiftKey,
            };
        }

        const stroke = drag.current;
        const cell = tool === "cell" && !stroke?.erase;
        const symbol =
            stroke?.erase || tool === "erase"
                ? center
                : rose ||
                  tool === "compass" ||
                  tool === "area" ||
                  tool === "piece" ||
                  tool === "palisade";
        if (symbol && !active(x, y)) {
            setHover("");
            return;
        }

        let a = down ? x : Math.round(u) - 1;
        let b = down ? Math.round(v) - 1 : y;

        // Vertex deadzone & soft rail / Shift axis lock while dragging edges
        if (stroke && !start && !cell && !symbol) {
            const nearVertex = fx < 0.2 && fy < 0.2;
            if (stroke.edgeAxis) {
                const lockedDown = stroke.edgeAxis === "h";
                const dist = lockedDown
                    ? Math.abs(v - stroke.edgeLine)
                    : Math.abs(u - stroke.edgeLine);
                if (stroke.shiftLock || event.shiftKey || (nearVertex && dist < 0.42)) {
                    down = lockedDown;
                    a = down ? x : stroke.edgeLine - 1;
                    b = down ? stroke.edgeLine - 1 : y;
                } else if (dist >= 0.42) {
                    stroke.edgeAxis = down ? "h" : "v";
                    stroke.edgeLine = down ? Math.round(v) : Math.round(u);
                }
            } else if (nearVertex) {
                return;
            }
        }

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
            if (tool === "piece" && !stroke.erase) {
                if (start) {
                    drag.current = null;
                    if (event.shiftKey && lastPiece) {
                        editorStore.trigger.setPiece({ location, shape: lastPiece });
                    } else {
                        edit(location);
                    }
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
        const eraseLit = lit && erasing;
        const eraseHasTarget = eraseLit && mark !== undefined;
        const joined = labels ? labels[i] === labels[i + (down ? w : 1)] : mark === "Joined";
        const hard = outer || (!joined && (mark !== undefined || !!labels));
        const color = eraseHasTarget
            ? "#ff7b72"
            : eraseLit
              ? "#8e97b3"
              : lit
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
                strokeWidth={
                    eraseHasTarget
                        ? 6
                        : eraseLit
                          ? 2.5
                          : lit
                            ? 6
                            : outer
                              ? 3
                              : hard
                                ? 4
                                : joined
                                  ? 0
                                  : 1.6
                }
                strokeDasharray={hard || (lit && !eraseLit) || eraseHasTarget ? undefined : "5 6"}
            />,
        );
        const preview =
            lit && !erasing && !outer
                ? tool === "difference"
                    ? differenceValue
                    : isMark(tool)
                      ? tool
                      : undefined
                : undefined;
        const symbol = preview ?? mark;
        if (
            typeof symbol === "number" ||
            isComparison(symbol) ||
            symbol === "Twins" ||
            symbol === "AntiTwins"
        ) {
            const size = typeof symbol === "number" ? 42 : 34;
            symbols.push(
                <g
                    key={key}
                    transform={`translate(${cx - size / 2} ${cy - size / 2})`}
                    opacity={eraseHasTarget ? 0.35 : symbol !== mark ? 0.65 : 1}
                    pointerEvents="none"
                >
                    {typeof symbol === "number" ? (
                        <DifferenceIcon value={symbol} size={size} />
                    ) : isComparison(symbol) ? (
                        <InequalityIcon mark={symbol} down={down} size={size} />
                    ) : (
                        <SymbolIcon same={symbol === "Twins"} size={size} />
                    )}
                </g>,
            );
        }
        if (symbol === "Joined")
            symbols.push(
                <path
                    key={key}
                    d="M-9 0H9"
                    transform={`translate(${cx} ${cy}) rotate(${down ? 90 : 0})`}
                    stroke={eraseHasTarget ? "#ff7b72" : "#b6a6ff"}
                    strokeWidth={5}
                    strokeLinecap="round"
                    opacity={eraseHasTarget ? 0.5 : undefined}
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
            const counts = draft.compasses[location];
            const area = draft.areas[location];
            const fence = draft.fences[location];
            const shape = draft.pieces[location];
            const kind = draft.roses[location];
            const hasCellSymbol = Boolean(counts || area || fence || shape || kind);
            const eraseCellTarget = lit && erasing && hasCellSymbol;

            const previewCompass = lit && !erasing && on && tool === "compass";
            if (counts || previewCompass)
                symbols.push(
                    <g
                        key={"compass" + i}
                        transform={`translate(${x * 80} ${y * 80})`}
                        opacity={eraseCellTarget ? 0.35 : previewCompass ? 0.65 : 1}
                    >
                        <CompassIcon counts={previewCompass ? compass : counts!} />
                    </g>,
                );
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
                        opacity={eraseCellTarget ? 0.35 : undefined}
                    >
                        {area}
                    </text>,
                );
            if (lit && !erasing && on && tool === "area" && area !== areaValue)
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
            if (eraseCellTarget)
                symbols.push(
                    <rect
                        key={"erase-cell" + i}
                        x={x * 80 + 5}
                        y={y * 80 + 5}
                        width={70}
                        height={70}
                        rx={10}
                        fill="rgba(255, 123, 114, 0.14)"
                        stroke="#ff7b72"
                        strokeWidth={2.5}
                        strokeDasharray="6 4"
                        pointerEvents="none"
                    />,
                );
            if (fence)
                symbols.push(
                    <g
                        key={"fence" + i}
                        aria-label={"圍欄：" + names[fence]}
                        transform={`translate(${x * 80 + 14} ${y * 80 + 14})`}
                        opacity={eraseCellTarget ? 0.35 : undefined}
                    >
                        <FenceIcon pattern={fence} size={52} />
                    </g>,
                );
            if (lit && !erasing && on && tool === "palisade" && fence !== pattern)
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
            if (shape) {
                const scale = 48 / Math.max(2, shape.length, shape[0]!.length);
                symbols.push(
                    <g
                        key={"piece" + i}
                        aria-label="拼塊"
                        transform={`translate(${x * 80 + 40 - (scale * shape[0]!.length) / 2} ${y * 80 + 40 - (scale * shape.length) / 2}) scale(${scale})`}
                        opacity={eraseCellTarget ? 0.35 : undefined}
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
            if (kind)
                symbols.push(
                    <g
                        key={"rose" + i}
                        transform={`translate(${x * 80 + 20},${y * 80 + 20})`}
                        opacity={eraseCellTarget ? 0.35 : undefined}
                    >
                        <RoseIcon kind={kind} size={40} />
                    </g>,
                );
            if (lit && !erasing && on && isRose(tool) && kind !== tool)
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
                            lit && !erasing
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

    const preview = !labels && hover.startsWith("tower:") ? hover.slice(6) : "";
    const towers = { ...draft.towers };
    if (preview && !erasing && tool === "watchtower") towers[preview] = towerCount;
    for (const [key, count] of Object.entries(towers)) {
        const [x, y] = key.split(",").map(Number) as [number, number];
        symbols.push(
            <g
                key={"tower:" + key}
                transform={`translate(${x * 80 - 16},${y * 80 - 16})`}
                opacity={key === preview ? (erasing ? 0.35 : 0.75) : 1}
                pointerEvents="none"
            >
                <TowerIcon count={count} size={32} />
            </g>,
        );
    }

    const endGesture = () => {
        drag.current = null;
        if (pan.current) {
            pan.current = null;
            setIsPanning(false);
        }
    };

    return (
        <>
            <svg
                {...stylex.props(
                    s.svg,
                    isPanning ? s.svgGrabbing : spaceHeld ? s.svgGrab : undefined,
                )}
                data-board-svg="true"
                aria-label="盤面"
                viewBox={`${vx} ${vy} ${vw} ${vh}`}
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => point(e, true)}
                onPointerMove={(e) => point(e, false)}
                onPointerLeave={() => {
                    setHover("");
                    editorStore.trigger.setHoveredCell({ location: null });
                }}
                onLostPointerCapture={endGesture}
                onPointerUp={endGesture}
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
                    presets={[...(lastPiece ? [lastPiece] : []), ...draft.shapes]}
                    close={() => edit(null)}
                    onDelete={
                        draft.pieces[editing]
                            ? () => editorStore.trigger.deletePiece({ location: editing })
                            : undefined
                    }
                    save={(rows) => {
                        const shape = addShape([], rows)[0]!;
                        editorStore.trigger.setPiece({ location: editing, shape });
                    }}
                />
            )}
        </>
    );
}
