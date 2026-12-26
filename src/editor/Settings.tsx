import * as stylex from "@stylexjs/stylex";
import { Plus, Minus, X, SlidersHorizontal, Shapes } from "lucide-react";
import { useRef, useState } from "react";

import type { Draft } from "./model.ts";

import { kinds } from "../rules/rose-window.ts";
import { resize, addShape } from "./model.ts";
import { roseLabels } from "./roses.ts";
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

export function Settings({ draft: d, update }: { draft: Draft; update: (d: Draft) => void }) {
    const [drawing, open] = useState(false);
    const w = d.rows[0]!.length,
        h = d.rows.length;
    return (
        <aside {...stylex.props(s.panel)}>
            <section {...stylex.props(s.section)}>
                <h2 {...stylex.props(s.title, s.row)}>
                    <SlidersHorizontal size={17} />
                    盤面設定
                </h2>
                <div {...stylex.props(s.split)}>
                    <Step label="寬度" value={w} set={(v) => update(resize(d, v, h))} />
                    <Step label="高度" value={h} set={(v) => update(resize(d, w, v))} />
                </div>
                <div {...stylex.props(s.row, s.between, s.small)}>
                    <span>有效格數</span>
                    <span>
                        {d.rows.join("").replaceAll(".", "").length} / {w * h}
                    </span>
                </div>
            </section>
            <section {...stylex.props(s.section)}>
                <h2 {...stylex.props(s.title, s.row, s.space)}>
                    <Shapes size={18} />
                    全域規則
                </h2>
                <div {...stylex.props(s.row, s.between)}>
                    固定面積
                    <Toggle
                        label="固定面積"
                        on={!!d.size}
                        click={() => update({ ...d, size: d.size ? null : 3 })}
                    />
                </div>
                {d.size ? (
                    <Step label="每區格數" value={d.size} set={(size) => update({ ...d, size })} />
                ) : (
                    <div {...stylex.props(s.small)}>每個區域包含相同格數</div>
                )}
                <div {...stylex.props(s.divider)} />
                <div {...stylex.props(s.row, s.between)}>
                    範圍
                    <Toggle
                        label="範圍"
                        on={!!d.range}
                        click={() => update({ ...d, range: d.range ? null : { min: 3, max: 5 } })}
                    />
                </div>
                {d.range && (
                    <div {...stylex.props(s.split)}>
                        <Step
                            label="最少格數"
                            value={d.range.min}
                            set={(min) =>
                                update({ ...d, range: { min, max: Math.max(min, d.range!.max) } })
                            }
                        />
                        <Step
                            label="最多格數"
                            value={d.range.max}
                            set={(max) =>
                                update({ ...d, range: { min: Math.min(max, d.range!.min), max } })
                            }
                        />
                    </div>
                )}
                <div {...stylex.props(s.small)}>每區格數須在範圍內，含上下限</div>
                <div {...stylex.props(s.divider)} />
                <div {...stylex.props(s.row, s.between)}>
                    相異
                    <Toggle
                        label="相異"
                        on={d.mismatch}
                        click={() => update({ ...d, mismatch: !d.mismatch })}
                    />
                </div>
                <div {...stylex.props(s.small)}>所有區域的形狀都必須不同</div>
                <div {...stylex.props(s.divider)} />
                <div {...stylex.props(s.row, s.between)}>
                    混合
                    <Toggle
                        label="混合"
                        on={d.mixing}
                        click={() => update({ ...d, mixing: !d.mixing })}
                    />
                </div>
                <div {...stylex.props(s.small)}>共邊的區域必須形狀不同</div>
                <div {...stylex.props(s.divider)} />
                <div {...stylex.props(s.row, s.between)}>
                    形狀池
                    <Toggle
                        label="形狀池"
                        on={d.pool}
                        click={() => update({ ...d, pool: !d.pool })}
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
                                                update({
                                                    ...d,
                                                    shapes: d.shapes.filter((_, j) => j !== i),
                                                })
                                            }
                                        >
                                            <X size={14} />
                                        </button>
                                        <svg
                                            width={56}
                                            height={56}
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
                                                                    (scale - shape.length) * 10 +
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
                        <button {...stylex.props(s.button, s.add)} onClick={() => open(true)}>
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
            {drawing && (
                <ShapeDialog
                    close={() => open(false)}
                    save={(rows) => update({ ...d, shapes: addShape(d.shapes, rows) })}
                />
            )}
        </aside>
    );
}
