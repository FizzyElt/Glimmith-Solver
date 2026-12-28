import * as stylex from "@stylexjs/stylex";
import { X, RotateCw, FlipHorizontal2, Eraser, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { maskShapeKey } from "../shapes.ts";
import { flipShape, rotateShape } from "./model.ts";
import { s } from "./styles.ts";

export function MiniShape({ shape, size = 32 }: { shape: string[]; size?: number }) {
    const scale = Math.max(3, shape[0]!.length, shape.length);
    return (
        <svg width={size} height={size} viewBox={`0 0 ${scale * 20} ${scale * 20}`} aria-hidden>
            {shape.map((row, y) =>
                Array.from(
                    row,
                    (c, x) =>
                        c === "#" && (
                            <rect
                                key={x}
                                x={(scale - row.length) * 10 + x * 20 + 1}
                                y={(scale - shape.length) * 10 + y * 20 + 1}
                                width={18}
                                height={18}
                                rx={3}
                                fill="#b6a1ff"
                            />
                        ),
                ),
            )}
        </svg>
    );
}

function rowsToSet(rows: string[], columns: number): Set<number> {
    return new Set(
        rows.flatMap((row, y) =>
            Array.from(row, (c, x) => (c === "#" ? y * columns + x : -1)).filter((i) => i >= 0),
        ),
    );
}

function setToTrimmedRows(cells: Set<number>, columns: number, height: number): string[] {
    if (!cells.size) return [];
    let minX = columns,
        maxX = -1,
        minY = height,
        maxY = -1;
    for (const i of cells) {
        const x = i % columns;
        const y = Math.floor(i / columns);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    }
    return Array.from({ length: maxY - minY + 1 }, (_, dy) =>
        Array.from({ length: maxX - minX + 1 }, (_, dx) =>
            cells.has((minY + dy) * columns + (minX + dx)) ? "#" : ".",
        ).join(""),
    );
}

export function ShapeDialog({
    close,
    save,
    initial,
    presets,
    onDelete,
}: {
    initial?: string[];
    presets?: string[][];
    onDelete?: (() => void) | undefined;
    close: () => void;
    save: (shape: string[]) => void;
}) {
    const columns = Math.max(
            7,
            initial?.[0]?.length ?? 0,
            initial?.length ?? 0,
            ...(presets?.map((p) => Math.max(p.length, p[0]?.length ?? 0)) ?? []),
        ),
        height = columns;
    const [cells, draw] = useState(() => rowsToSet(initial ?? [], columns)),
        [error, setError] = useState("");
    const pen = useRef<boolean | null>(null);

    const uniquePresets = useMemo(() => {
        if (!presets?.length) return [];
        const seen = new Set<string>();
        const list: string[][] = [];
        for (const p of presets) {
            if (!p.length) continue;
            try {
                const key = maskShapeKey(p);
                if (seen.has(key)) continue;
                seen.add(key);
                list.push(p);
            } catch {
                // Skip invalid presets
            }
        }
        return list;
    }, [presets]);

    function paint(i: number) {
        if (pen.current === null) return;
        const on = pen.current;
        draw((old) => {
            const next = new Set(old);
            if (on) next.add(i);
            else next.delete(i);
            return next;
        });
        setError("");
    }

    function applyTransform(fn: (rows: string[]) => string[]) {
        const trimmed = setToTrimmedRows(cells, columns, height);
        if (!trimmed.length) return;
        draw(rowsToSet(fn(trimmed), columns));
        setError("");
    }

    return (
        <dialog
            ref={(el) => {
                if (el && !el.open) el.showModal();
            }}
            aria-label="繪製形狀"
            {...stylex.props(s.modal)}
            onCancel={close}
        >
            <div {...stylex.props(s.row, s.between)}>
                <strong>{initial ? "繪製拼塊" : "繪製形狀"}</strong>
                <button aria-label="關閉" {...stylex.props(s.button, s.icon)} onClick={close}>
                    <X size={18} />
                </button>
            </div>
            <div {...stylex.props(s.dialogTools)}>
                <button
                    {...stylex.props(s.button)}
                    disabled={!cells.size}
                    aria-label="順時針旋轉"
                    title="順時針旋轉 90°"
                    onClick={() => applyTransform(rotateShape)}
                >
                    <RotateCw size={14} />
                    旋轉
                </button>
                <button
                    {...stylex.props(s.button)}
                    disabled={!cells.size}
                    aria-label="左右鏡射"
                    title="左右鏡射"
                    onClick={() => applyTransform(flipShape)}
                >
                    <FlipHorizontal2 size={14} />
                    鏡射
                </button>
                <button
                    {...stylex.props(s.button)}
                    disabled={!cells.size}
                    aria-label="清空畫布"
                    title="清空畫布"
                    onClick={() => {
                        draw(new Set());
                        setError("");
                    }}
                >
                    <Eraser size={14} />
                    清空
                </button>
            </div>
            <div
                {...stylex.props(s.draw)}
                style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}
                onPointerLeave={() => (pen.current = null)}
                onPointerUp={() => (pen.current = null)}
                onPointerCancel={() => (pen.current = null)}
                onPointerMove={(e) => {
                    const i = (
                        document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
                    )?.dataset.pixel;
                    if (i !== undefined && e.buttons) paint(+i);
                }}
            >
                {Array.from({ length: columns * height }, (_, i) => (
                    <button
                        key={i}
                        data-pixel={i}
                        aria-label={"形狀格 " + (i + 1)}
                        aria-pressed={cells.has(i)}
                        {...stylex.props(s.pixel, cells.has(i) && s.paint)}
                        onPointerDown={() => {
                            pen.current = !cells.has(i);
                            paint(i);
                        }}
                        onClick={(e) => {
                            if (!e.detail) {
                                pen.current = !cells.has(i);
                                paint(i);
                                pen.current = null;
                            }
                        }}
                    />
                ))}
            </div>
            {uniquePresets.length > 0 && (
                <div {...stylex.props(s.presetSection)}>
                    <span {...stylex.props(s.small)}>快速套用</span>
                    <div {...stylex.props(s.presetRow)}>
                        {uniquePresets.map((preset, i) => (
                            <button
                                key={i}
                                {...stylex.props(s.button, s.presetBtn)}
                                aria-label={"套用形狀 " + (i + 1)}
                                title="點擊套用此形狀"
                                onClick={() => {
                                    draw(rowsToSet(preset, columns));
                                    setError("");
                                }}
                            >
                                <MiniShape shape={preset} size={30} />
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {error && <p {...stylex.props(s.error)}>{error}</p>}
            <div {...stylex.props(s.row, s.between)} style={{ marginTop: 14 }}>
                <div {...stylex.props(s.row)}>
                    <span {...stylex.props(s.small)}>面積 {cells.size} 格</span>
                    {onDelete && (
                        <button
                            {...stylex.props(s.button, s.danger)}
                            aria-label="刪除此拼塊"
                            onClick={() => {
                                onDelete();
                                close();
                            }}
                        >
                            <Trash2 size={14} />
                            刪除
                        </button>
                    )}
                </div>
                <button
                    {...stylex.props(s.button, s.primary)}
                    onClick={() => {
                        try {
                            save(
                                Array.from({ length: height }, (_, y) =>
                                    Array.from({ length: columns }, (_, x) =>
                                        cells.has(y * columns + x) ? "#" : ".",
                                    ).join(""),
                                ),
                            );
                            close();
                        } catch (e) {
                            setError((e as Error).message);
                        }
                    }}
                >
                    {initial ? "儲存拼塊" : "加入形狀池"}
                </button>
            </div>
        </dialog>
    );
}
