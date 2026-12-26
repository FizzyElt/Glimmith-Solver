import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";
import { Plus, Minus, X, SlidersHorizontal, Shapes, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";

import type { Draft } from "./model.ts";

import { kinds } from "../rules/rose-window.ts";
import { addShape } from "./model.ts";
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

export function ShapeDialog({
    close,
    save,
    initial,
}: {
    initial?: string[];
    close: () => void;
    save: (shape: string[]) => void;
}) {
    const columns = Math.max(7, initial?.[0]?.length ?? 0),
        height = Math.max(7, initial?.length ?? 0);
    const [cells, draw] = useState(
            () =>
                new Set(
                    initial?.flatMap((row, y) =>
                        Array.from(row, (c, x) => (c === "#" ? y * columns + x : -1)).filter(
                            (i) => i >= 0,
                        ),
                    ),
                ),
        ),
        [error, setError] = useState("");
    const pen = useRef<boolean | null>(null);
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
            {error && <p {...stylex.props(s.error)}>{error}</p>}
            <div {...stylex.props(s.row, s.between)}>
                <span {...stylex.props(s.small)}>面積 {cells.size} 格</span>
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
                            click={() => editorStore.trigger.toggleRule({ rule: "differentiation" })}
                        />
                    </div>
                    <div {...stylex.props(s.small)}>共邊的區域必須面積不同</div>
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
                                {d.shapes.map((shape, i) => {
                                    const scale = Math.max(3, shape[0]!.length, shape.length);
                                    return (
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
                                            <svg
                                                width={52}
                                                height={52}
                                                viewBox={`0 0 ${scale * 20} ${scale * 20}`}
                                            >
                                                {shape.map((row, y) =>
                                                    Array.from(
                                                        row,
                                                        (c, x) =>
                                                            c === "#" && (
                                                                <rect
                                                                    key={x}
                                                                    x={
                                                                        (scale - row.length) * 10 +
                                                                        x * 20 +
                                                                        1
                                                                    }
                                                                    y={
                                                                        (scale - shape.length) *
                                                                            10 +
                                                                        y * 20 +
                                                                        1
                                                                    }
                                                                    width={18}
                                                                    height={18}
                                                                    rx={3}
                                                                    fill="#b6a1ff"
                                                                />
                                                            ),
                                                    ),
                                                )}
                                            </svg>
                                        </div>
                                    );
                                })}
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
                        圍欄<span>{Object.keys(d.fences).length}</span>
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
