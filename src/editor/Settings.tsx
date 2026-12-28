import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";
import { Plus, Minus, X, SlidersHorizontal, Shapes, RotateCcw } from "lucide-react";
import { Fragment, useState } from "react";

import type { BoardSide, Draft } from "./model.ts";

import { kinds } from "../rules/rose-window.ts";
import { addShape, isComparison } from "./model.ts";
import { roseLabels } from "./roses.ts";
import { ShapeDialog, MiniShape } from "./ShapeDialog.tsx";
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

const ruleToggles = [
    ["match", "相同", "所有區域的形狀都必須相同，可旋轉或鏡射"],
    ["mismatch", "相異", "所有區域的形狀都必須不同"],
    ["mixing", "混合", "共邊的區域必須形狀不同"],
    ["differentiation", "差異化", "共邊的區域必須面積不同"],
    ["loopPattern", "環紋", "不能有正好 3 條邊框交會的點"],
    ["brickPattern", "磚紋", "不能有正好 4 條邊框交會的點"],
    ["solitary", "獨居", "每個區域恰好包含一個格內符號"],
    ["pool", "形狀池", "允許旋轉與鏡射"],
] as const;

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
                    {ruleToggles.map(([rule, label, help]) => (
                        <Fragment key={rule}>
                            <div {...stylex.props(s.divider)} />
                            <div {...stylex.props(s.row, s.between)}>
                                {label}
                                <Toggle
                                    label={label}
                                    on={d[rule]}
                                    click={() => editorStore.trigger.toggleRule({ rule })}
                                />
                            </div>
                            <div {...stylex.props(s.small)}>{help}</div>
                            {rule === "brickPattern" && (
                                <div {...stylex.props(s.small)}>兩種規則都計入外框與缺格邊界</div>
                            )}
                        </Fragment>
                    ))}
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
