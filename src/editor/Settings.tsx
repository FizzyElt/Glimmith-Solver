import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";
import {
    Plus,
    Minus,
    X,
    SlidersHorizontal,
    Shapes,
    RotateCcw,
    RotateCw,
    FlipHorizontal2,
    Eraser,
    Trash2,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

import type { BoardSide, Draft } from "./model.ts";

import { kinds } from "../rules/rose-window.ts";
import { maskShapeKey } from "../shapes.ts";
import { addShape, flipShape, rotateShape, isComparison } from "./model.ts";
import { roseLabels } from "./roses.ts";
import { editorStore, hasGlobalRules } from "./store.ts";
import { s } from "./styles.ts";

function Step({ label, value, set }: { label: string; value: number; set: (v: number) => void }) {
    const [text, edit] = useState<string | null>(null);
    return (
        <div>
            <span {...stylex.props(s.small)}>{label}</span>
            <div {...stylex.props(s.step)}>
                <button
                    {...stylex.props(s.button, s.icon)}
                    disabled={value <= 1}
                    aria-label={"減少" + label}
                    onClick={() => set(value - 1)}
                >
                    <Minus size={15} />
                </button>
                <input
                    {...stylex.props(s.number)}
                    inputMode="numeric"
                    aria-label={label}
                    value={text ?? value}
                    onChange={(e) => edit(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    onBlur={() => {
                        if (text !== null && Number.isSafeInteger(+text) && +text > 0) set(+text);
                        edit(null);
                    }}
                />
                <button
                    {...stylex.props(s.button, s.icon)}
                    aria-label={"增加" + label}
                    onClick={() => set(value + 1)}
                >
                    <Plus size={15} />
                </button>
            </div>
        </div>
    );
}

function Toggle({ label, on, click }: { label: string; on: boolean; click: () => void }) {
    return (
        <button
            role="switch"
            aria-checked={on}
            aria-label={label}
            {...stylex.props(s.toggle, on && s.on)}
            onClick={click}
        >
            <span {...stylex.props(s.knob)} />
        </button>
    );
}

function MiniShape({ shape, size = 32 }: { shape: string[]; size?: number }) {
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

const defaults: Record<string, Draft["limit"]> = {
    fixed: { _tag: "RegionSize", size: 3 },
    range: { _tag: "RegionRange", min: 3, max: 5 },
    min: { _tag: "RegionRange", min: 2 },
    max: { _tag: "RegionRange", max: 5 },
};

const sideLabels: readonly [BoardSide, string][] = [
    ["top", "上側"],
    ["bottom", "下側"],
    ["left", "左側"],
    ["right", "右側"],
];

export function Settings() {
    const open = useSelector(editorStore, (snap) => snap.context.settingsOpen);
    const d = useSelector(editorStore, (snap) => snap.context.draft);
    const [drawing, setDrawing] = useState(false);

    if (!open) return null;

    const limit = d.limit;
    const setLimit = (next: Draft["limit"]) => editorStore.trigger.setLimit({ limit: next });
    const mode = !limit
        ? "none"
        : limit._tag === "RegionSize"
          ? "fixed"
          : limit.min === undefined
            ? "max"
            : limit.max === undefined
              ? "min"
              : "range";
    const w = d.rows[0]!.length;
    const h = d.rows.length;
    const hasRules = hasGlobalRules(d);

    return (
        <aside {...stylex.props(s.drawer)} aria-label="設定面板">
            <div {...stylex.props(s.drawerHeader)}>
                <h2 {...stylex.props(s.title, s.row)}>
                    <SlidersHorizontal size={16} />
                    盤面與規則設定
                </h2>
                <button
                    {...stylex.props(s.button, s.icon)}
                    aria-label="關閉設定"
                    onClick={() => editorStore.trigger.setSettingsOpen({ open: false })}
                >
                    <X size={17} />
                </button>
            </div>
            <div {...stylex.props(s.drawerBody)}>
                <section {...stylex.props(s.section)}>
                    <h3 {...stylex.props(s.caption)}>盤面尺寸</h3>
                    <div {...stylex.props(s.split)}>
                        <Step
                            label="寬度"
                            value={w}
                            set={(width) => editorStore.trigger.resizeBoard({ width, height: h })}
                        />
                        <Step
                            label="高度"
                            value={h}
                            set={(height) => editorStore.trigger.resizeBoard({ width: w, height })}
                        />
                    </div>
                    <span {...stylex.props(s.small)}>四邊增減行列</span>
                    <div {...stylex.props(s.sideGrid)}>
                        {sideLabels.map(([side, label]) => {
                            const canShrink = side === "top" || side === "bottom" ? h > 1 : w > 1;
                            return (
                                <div key={side} {...stylex.props(s.sideRow)}>
                                    <span>{label}</span>
                                    <div {...stylex.props(s.sideBtns)}>
                                        <button
                                            {...stylex.props(s.button, s.sideBtn)}
                                            disabled={!canShrink}
                                            aria-label={"減少" + label}
                                            title={"移除" + label + "一行"}
                                            onClick={() =>
                                                editorStore.trigger.expandBoardSide({
                                                    side,
                                                    delta: -1,
                                                })
                                            }
                                        >
                                            <Minus size={13} />
                                        </button>
                                        <button
                                            {...stylex.props(s.button, s.sideBtn)}
                                            aria-label={"增加" + label}
                                            title={"在" + label + "新增一行"}
                                            onClick={() =>
                                                editorStore.trigger.expandBoardSide({
                                                    side,
                                                    delta: 1,
                                                })
                                            }
                                        >
                                            <Plus size={13} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    <div {...stylex.props(s.row, s.between, s.small)}>
                        <span>有效格數</span>
                        <span>
                            {d.rows.join("").replaceAll(".", "").length} / {w * h}
                        </span>
                    </div>
                </section>
                <section {...stylex.props(s.section)}>
                    <div {...stylex.props(s.row, s.between, s.space)}>
                        <h3 {...stylex.props(s.title, s.row)}>
                            <Shapes size={16} />
                            全域規則
                        </h3>
                        <button
                            {...stylex.props(s.button)}
                            aria-label="清除全域規則"
                            title="一鍵清除所有全域規則"
                            disabled={!hasRules}
                            onClick={() => editorStore.trigger.clearGlobalRules()}
                        >
                            <RotateCcw size={14} />
                            清除
                        </button>
                    </div>
                    <label {...stylex.props(s.row, s.between)}>
                        面積限制
                        <select
                            {...stylex.props(s.select)}
                            aria-label="面積限制"
                            value={mode}
                            onChange={(e) => setLimit(defaults[e.target.value] ?? null)}
                        >
                            <option value="none">無限制</option>
                            <option value="fixed">固定面積</option>
                            <option value="range">範圍</option>
                            <option value="min">至少</option>
                            <option value="max">至多</option>
                        </select>
                    </label>
                    {limit?._tag === "RegionSize" && (
                        <Step
                            label="每區格數"
                            value={limit.size}
                            set={(size) => setLimit({ ...limit, size })}
                        />
                    )}
                    {limit?._tag === "RegionRange" && (
                        <div {...stylex.props(mode === "range" && s.split)}>
                            {limit.min !== undefined && (
                                <Step
                                    label="最少格數"
                                    value={limit.min}
                                    set={(min) =>
                                        setLimit(
                                            limit.max === undefined
                                                ? { ...limit, min }
                                                : { ...limit, min, max: Math.max(min, limit.max) },
                                        )
                                    }
                                />
                            )}
                            {limit.max !== undefined && (
                                <Step
                                    label="最多格數"
                                    value={limit.max}
                                    set={(max) =>
                                        setLimit(
                                            limit.min === undefined
                                                ? { ...limit, max }
                                                : { ...limit, max, min: Math.min(max, limit.min) },
                                        )
                                    }
                                />
                            )}
                        </div>
                    )}
                    <div {...stylex.props(s.divider)} />
                    <label {...stylex.props(s.row, s.between)}>
                        矩形限制
                        <select
                            {...stylex.props(s.select)}
                            aria-label="矩形限制"
                            value={d.rectangle ?? "none"}
                            onChange={(e) => {
                                const value = e.target.value;
                                editorStore.trigger.setRectangle({
                                    rectangle:
                                        value === "Rectangle" || value === "NonRectangle"
                                            ? value
                                            : null,
                                });
                            }}
                        >
                            <option value="none">無限制</option>
                            <option value="Rectangle">方塊</option>
                            <option value="NonRectangle">非方塊</option>
                        </select>
                    </label>
                    {d.rectangle && (
                        <div {...stylex.props(s.small)}>
                            {d.rectangle === "Rectangle"
                                ? "所有區域都必須是矩形"
                                : "每個區域都不能是矩形"}
                        </div>
                    )}
                    <div {...stylex.props(s.divider)} />
                    <div {...stylex.props(s.row, s.between)}>
                        相同
                        <Toggle
                            label="相同"
                            on={d.match}
                            click={() => editorStore.trigger.toggleRule({ rule: "match" })}
                        />
                    </div>
                    <div {...stylex.props(s.small)}>所有區域的形狀都必須相同，可旋轉或鏡射</div>
                    <div {...stylex.props(s.divider)} />
                    <div {...stylex.props(s.row, s.between)}>
                        相異
                        <Toggle
                            label="相異"
                            on={d.mismatch}
                            click={() => editorStore.trigger.toggleRule({ rule: "mismatch" })}
                        />
                    </div>
                    <div {...stylex.props(s.small)}>所有區域的形狀都必須不同</div>
                    <div {...stylex.props(s.divider)} />
                    <div {...stylex.props(s.row, s.between)}>
                        混合
                        <Toggle
                            label="混合"
                            on={d.mixing}
                            click={() => editorStore.trigger.toggleRule({ rule: "mixing" })}
                        />
                    </div>
                    <div {...stylex.props(s.small)}>共邊的區域必須形狀不同</div>
                    <div {...stylex.props(s.divider)} />
                    <div {...stylex.props(s.row, s.between)}>
                        差異化
                        <Toggle
                            label="差異化"
                            on={d.differentiation}
                            click={() =>
                                editorStore.trigger.toggleRule({ rule: "differentiation" })
                            }
                        />
                    </div>
                    <div {...stylex.props(s.small)}>共邊的區域必須面積不同</div>
                    <div {...stylex.props(s.divider)} />
                    <div {...stylex.props(s.row, s.between)}>
                        環紋
                        <Toggle
                            label="環紋"
                            on={d.loopPattern}
                            click={() => editorStore.trigger.toggleRule({ rule: "loopPattern" })}
                        />
                    </div>
                    <div {...stylex.props(s.small)}>不能有正好 3 條邊框交會的點</div>
                    <div {...stylex.props(s.divider)} />
                    <div {...stylex.props(s.row, s.between)}>
                        磚紋
                        <Toggle
                            label="磚紋"
                            on={d.brickPattern}
                            click={() => editorStore.trigger.toggleRule({ rule: "brickPattern" })}
                        />
                    </div>
                    <div {...stylex.props(s.small)}>不能有正好 4 條邊框交會的點</div>
                    <div {...stylex.props(s.small)}>兩種規則都計入外框與缺格邊界</div>
                    <div {...stylex.props(s.divider)} />
                    <div {...stylex.props(s.row, s.between)}>
                        獨居
                        <Toggle
                            label="獨居"
                            on={d.solitary}
                            click={() => editorStore.trigger.toggleRule({ rule: "solitary" })}
                        />
                    </div>
                    <div {...stylex.props(s.small)}>每個區域恰好包含一個格內符號</div>
                    <div {...stylex.props(s.divider)} />
                    <div {...stylex.props(s.row, s.between)}>
                        形狀池
                        <Toggle
                            label="形狀池"
                            on={d.pool}
                            click={() => editorStore.trigger.toggleRule({ rule: "pool" })}
                        />
                    </div>
                    <div {...stylex.props(s.small)}>允許旋轉與鏡射</div>
                    {d.pool && (
                        <>
                            <div {...stylex.props(s.shapes)}>
                                {d.shapes.map((shape, i) => (
                                    <div key={i} {...stylex.props(s.shape)}>
                                        <button
                                            {...stylex.props(s.button, s.icon, s.remove)}
                                            aria-label={"移除形狀 " + (i + 1)}
                                            onClick={() =>
                                                editorStore.trigger.removePoolShape({
                                                    index: i,
                                                })
                                            }
                                        >
                                            <X size={14} />
                                        </button>
                                        <MiniShape shape={shape} size={52} />
                                    </div>
                                ))}
                            </div>
                            <button
                                {...stylex.props(s.button, s.add)}
                                onClick={() => setDrawing(true)}
                            >
                                <Plus size={16} />
                                新增形狀
                            </button>
                        </>
                    )}
                </section>
                <section {...stylex.props(s.section)}>
                    <h3 {...stylex.props(s.caption, s.space)}>盤面統計</h3>
                    <div {...stylex.props(s.row, s.between, s.small)}>
                        面積數字<span>{Object.keys(d.areas).length}</span>
                    </div>
                    <div {...stylex.props(s.row, s.between, s.small)}>
                        拼塊<span>{Object.keys(d.pieces).length}</span>
                    </div>
                    <div {...stylex.props(s.row, s.between, s.small)}>
                        羅盤<span>{Object.keys(d.compasses).length}</span>
                    </div>
                    <div {...stylex.props(s.row, s.between, s.small)}>
                        圍欄<span>{Object.keys(d.fences).length}</span>
                    </div>
                    <div {...stylex.props(s.row, s.between, s.small)}>
                        差值
                        <span>
                            {Object.values(d.marks).filter((m) => typeof m === "number").length}
                        </span>
                    </div>
                    <div {...stylex.props(s.row, s.between)}>
                        不等號<span>{Object.values(d.marks).filter(isComparison).length}</span>
                    </div>
                    <div {...stylex.props(s.row, s.between, s.small)}>
                        望塔<span>{Object.keys(d.towers).length}</span>
                    </div>
                    {kinds.map((kind) => {
                        const count = Object.values(d.roses).filter((k) => k === kind).length;
                        return (
                            count > 0 && (
                                <div key={kind} {...stylex.props(s.row, s.between, s.small)}>
                                    {roseLabels[kind]}
                                    <span>{count}</span>
                                </div>
                            )
                        );
                    })}
                    {(
                        [
                            ["Twins", "雙生"],
                            ["AntiTwins", "異生"],
                            ["Separated", "分隔線"],
                            ["Joined", "連接線"],
                        ] as const
                    ).map(([mark, name]) => (
                        <div key={mark} {...stylex.props(s.row, s.between, s.small)}>
                            {name}
                            <span>{Object.values(d.marks).filter((m) => m === mark).length}</span>
                        </div>
                    ))}
                </section>
            </div>
            {drawing && (
                <ShapeDialog
                    close={() => setDrawing(false)}
                    save={(rows) =>
                        editorStore.trigger.setShapes({ shapes: addShape(d.shapes, rows) })
                    }
                />
            )}
        </aside>
    );
}
