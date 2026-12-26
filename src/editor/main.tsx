import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";
import {
    Puzzle,
    Hash,
    Upload,
    Download,
    Play,
    Undo2,
    Redo2,
    Eraser,
    Grid2X2,
    MousePointer2,
    Link2,
    SquareDashed,
    Square,
    RotateCcw,
    FilePlus2,
    Minus,
    Plus,
    Trash2,
    SlidersHorizontal,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/noto-sans-tc";

import { kinds } from "../rules/rose-window.ts";
import { Board, RoseIcon, SymbolIcon } from "./Board.tsx";
import { canCycleTool, fromJSON } from "./model.ts";
import { FencePicker, FenceIcon, names } from "./Palisade.tsx";
import { roseLabels } from "./roses.ts";
import { Settings } from "./Settings.tsx";
import {
    editorStore,
    exportDraftJSON,
    getActiveAreaCell,
    getMaxArea,
    hasGlobalRules,
    runSolver,
} from "./store.ts";
import { s } from "./styles.ts";

if (import.meta.env.DEV) void import("virtual:stylex:runtime");

const tools = [
    ["cell", "格子", <SquareDashed size={19} />, "點擊或拖曳格子，切換有效與缺格"],
    ["Separated", "分隔線", <Minus size={19} strokeWidth={3} />, "在相鄰格子的邊上畫分隔線"],
    ["Joined", "連接線", <Link2 size={19} />, "連接必須屬於同一區的格子"],
    ["Twins", "雙生", <SymbolIcon same />, "兩側區域必須形狀相同"],
    ["AntiTwins", "異生", <SymbolIcon same={false} />, "兩側區域必須形狀不同"],
    ...kinds.map(
        (kind) =>
            [
                kind,
                roseLabels[kind],
                <RoseIcon kind={kind} />,
                "每區須含每種已放置的窗花各一個",
            ] as const,
    ),
    ["palisade", "圍欄", <FenceIcon pattern="corner" />, "選擇圍欄形狀，再點擊或拖曳格子"],
    ["area", "面積", <Hash size={19} />, "點擊格子放置面積，可直接按數字鍵改寫"],
    ["piece", "拼塊", <Puzzle size={19} />, "點選格子，繪製或修改所在區域的形狀"],
    ["erase", "橡皮擦", <Eraser size={19} />, "點擊格心或邊界清除標記"],
] as const;

const groupBreakAfter = new Set([2, 4, 9, 12]);

function AreaPicker() {
    const value = useSelector(editorStore, (snap) => snap.context.areaValue);
    const max = useSelector(editorStore, (snap) => getMaxArea(snap.context.draft));
    const [text, edit] = useState<string | null>(null);
    return (
        <div {...stylex.props(s.step, s.areaPicker)} role="group" aria-label="面積數值">
            <button
                {...stylex.props(s.button, s.icon)}
                disabled={value <= 1}
                aria-label="減少面積數值"
                onClick={() => editorStore.trigger.stepArea({ delta: -1 })}
            >
                <Minus size={15} />
            </button>
            <input
                {...stylex.props(s.number)}
                inputMode="numeric"
                aria-label="面積格數"
                value={text ?? value}
                onChange={(e) => {
                    const next = e.target.value;
                    edit(next);
                    if (next && Number.isSafeInteger(+next) && +next >= 1 && +next <= 4096)
                        editorStore.trigger.setAreaValue({ value: +next });
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={() => {
                    if (text !== null && Number.isSafeInteger(+text) && +text >= 1 && +text <= 4096)
                        editorStore.trigger.setAreaValue({ value: +text });
                    edit(null);
                }}
            />
            <button
                {...stylex.props(s.button, s.icon)}
                disabled={value >= max}
                aria-label="增加面積數值"
                onClick={() => editorStore.trigger.stepArea({ delta: 1 })}
            >
                <Plus size={15} />
            </button>
        </div>
    );
}

function TopBar() {
    const file = useRef<HTMLInputElement>(null);
    const canUndo = useSelector(editorStore, (snap) => snap.context.past.length > 0);
    const canRedo = useSelector(editorStore, (snap) => snap.context.future.length > 0);
    const hasMarks = useSelector(editorStore, ({ context: { draft: d } }) =>
        Boolean(
            Object.keys(d.marks).length ||
                Object.keys(d.roses).length ||
                Object.keys(d.pieces).length ||
                Object.keys(d.fences).length ||
                Object.keys(d.areas).length,
        ),
    );
    const activeGlobalRules = useSelector(editorStore, ({ context: { draft } }) =>
        hasGlobalRules(draft),
    );
    const settingsOpen = useSelector(editorStore, (snap) => snap.context.settingsOpen);
    const busy = useSelector(editorStore, (snap) => snap.context.busy);
    const hasAnswer = useSelector(editorStore, (snap) => snap.context.answer !== null);

    return (
        <header {...stylex.props(s.topBar)}>
            <div {...stylex.props(s.island)}>
                <div {...stylex.props(s.brandGroup)}>
                    <svg width="24" height="27" viewBox="0 0 34 38" aria-hidden>
                        <path fill="#b9a2ff" d="M17 0 32 9 17 17 2 9Z" />
                        <path fill="#8872df" d="M1 11 16 20V37L1 28Z" />
                        <path fill="#6bd8ca" d="M18 20 33 11 33 28 18 37Z" />
                        <path fill="#e3d9ff" d="M17 0 17 17 2 9Z" />
                    </svg>
                    <span {...stylex.props(s.brand, s.desktop)}>Glimmith</span>
                </div>
                <div {...stylex.props(s.vDivider)} />
                <button
                    {...stylex.props(s.button)}
                    aria-label="新盤面"
                    title="新盤面"
                    onClick={() => editorStore.trigger.newBoard()}
                >
                    <FilePlus2 size={16} />
                    <span {...stylex.props(s.desktop)}>新盤面</span>
                </button>
                <button
                    {...stylex.props(s.button)}
                    aria-label="載入範例"
                    title="載入範例"
                    onClick={() => editorStore.trigger.loadSample()}
                >
                    <Grid2X2 size={16} />
                    <span {...stylex.props(s.desktop)}>載入範例</span>
                </button>
                <div {...stylex.props(s.vDivider)} />
                <input
                    type="file"
                    accept=".json,application/json"
                    hidden
                    ref={file}
                    onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f)
                            try {
                                editorStore.trigger.importDraft({
                                    draft: fromJSON(JSON.parse(await f.text())),
                                });
                            } catch (err) {
                                editorStore.trigger.setError({
                                    error: "匯入失敗 · " + String(err).slice(0, 120),
                                });
                            }
                    }}
                />
                <button
                    {...stylex.props(s.button)}
                    aria-label="匯入 JSON"
                    title="匯入 JSON"
                    onClick={() => file.current?.click()}
                >
                    <Upload size={16} />
                    <span {...stylex.props(s.desktop)}>匯入</span>
                </button>
                <button
                    {...stylex.props(s.button)}
                    aria-label="匯出 JSON"
                    title="匯出 JSON"
                    onClick={exportDraftJSON}
                >
                    <Download size={16} />
                    <span {...stylex.props(s.desktop)}>匯出</span>
                </button>
            </div>

            <div {...stylex.props(s.island)}>
                <button
                    {...stylex.props(s.button, s.icon)}
                    title="復原"
                    aria-label="復原"
                    disabled={!canUndo}
                    onClick={() => editorStore.trigger.undo()}
                >
                    <Undo2 size={17} />
                </button>
                <button
                    {...stylex.props(s.button, s.icon)}
                    title="重做"
                    aria-label="重做"
                    disabled={!canRedo}
                    onClick={() => editorStore.trigger.redo()}
                >
                    <Redo2 size={17} />
                </button>
                <button
                    {...stylex.props(s.button, s.icon)}
                    title="清除所有邊界和符號"
                    aria-label="清除所有邊界和符號"
                    disabled={!hasMarks}
                    onClick={() => editorStore.trigger.clearMarks()}
                >
                    <Trash2 size={16} />
                </button>
                <div {...stylex.props(s.vDivider)} />
                <button
                    {...stylex.props(s.button, settingsOpen && s.active)}
                    aria-label="設定"
                    aria-expanded={settingsOpen}
                    title="盤面與規則設定"
                    onClick={() => editorStore.trigger.toggleSettings()}
                >
                    <SlidersHorizontal size={16} />
                    <span {...stylex.props(s.desktop)}>設定</span>
                    {activeGlobalRules && <span {...stylex.props(s.badge)} aria-hidden />}
                </button>
                <button {...stylex.props(s.button, s.primary)} onClick={runSolver}>
                    {busy ? (
                        <Square size={15} />
                    ) : hasAnswer ? (
                        <RotateCcw size={15} />
                    ) : (
                        <Play size={15} fill="currentColor" />
                    )}
                    {busy ? "取消" : hasAnswer ? "編輯" : "求解"}
                </button>
            </div>
        </header>
    );
}

function StatusPill() {
    const error = useSelector(editorStore, (snap) => snap.context.error);
    const busy = useSelector(editorStore, (snap) => snap.context.busy);
    const answer = useSelector(editorStore, (snap) => snap.context.answer);
    const tool = useSelector(editorStore, (snap) => snap.context.tool);
    const pattern = useSelector(editorStore, (snap) => snap.context.pattern);
    const areaValue = useSelector(editorStore, (snap) => snap.context.areaValue);
    const labels = answer?.labels;

    return (
        <div role="status" {...stylex.props(s.status, !!error && s.error)}>
            {error ||
                (busy ? (
                    "求解中…"
                ) : answer ? (
                    labels ? (
                        <>
                            <span {...stylex.props(s.pill)}>
                                {answer.status === "unique" ? "唯一解" : "多解 · 顯示第一組"}
                            </span>
                            {new Set(labels.filter(Boolean)).size} 個區域
                        </>
                    ) : (
                        "無解，請檢查規則與邊界"
                    )
                ) : (
                    <>
                        <MousePointer2 size={14} />
                        {tool === "palisade"
                            ? names[pattern] + " · 點擊格子放置"
                            : tool === "area"
                              ? `面積 ${areaValue} · 點擊放置，數字鍵改寫`
                              : tools.find((t) => t[0] === tool)?.[3]}
                        {tool === "area"
                            ? " · 滾輪 / [ ] 調整"
                            : canCycleTool(tool)
                              ? tool === "palisade"
                                  ? " · 滾輪 / [ ] 切換形狀"
                                  : " · 滾輪 / [ ] 切換符號"
                              : ""}{" "}
                        · 右鍵清除
                    </>
                ))}
        </div>
    );
}

function ToolDock() {
    const tool = useSelector(editorStore, (snap) => snap.context.tool);
    const pattern = useSelector(editorStore, (snap) => snap.context.pattern);

    return (
        <div {...stylex.props(s.bottomOverlay)}>
            <StatusPill />
            {tool === "palisade" && (
                <div {...stylex.props(s.popover)}>
                    <FencePicker />
                </div>
            )}
            {tool === "area" && (
                <div {...stylex.props(s.popover)}>
                    <AreaPicker />
                </div>
            )}
            <nav {...stylex.props(s.dock)} aria-label="工具">
                {tools.map(([value, label, icon, help], i) => (
                    <Fragment key={value}>
                        <button
                            {...stylex.props(s.button, s.dockTool, tool === value && s.active)}
                            aria-label={label}
                            title={`${label} · ${help}`}
                            aria-pressed={tool === value}
                            onClick={() => editorStore.trigger.selectTool({ tool: value })}
                        >
                            {value === "palisade" ? <FenceIcon pattern={pattern} size={22} /> : icon}
                        </button>
                        {groupBreakAfter.has(i) && <div {...stylex.props(s.vDivider)} />}
                    </Fragment>
                ))}
            </nav>
        </div>
    );
}

function App() {
    const canvas = useRef<HTMLElement>(null);
    const wheel = useRef({ sum: 0, time: 0 });

    useEffect(() => {
        const onWheel = (e: WheelEvent) => {
            if (e.ctrlKey || document.querySelector("dialog[open]")) return;
            const ctx = editorStore.get().context;
            if (ctx.busy || ctx.answer || (!canCycleTool(ctx.tool) && ctx.tool !== "area")) return;
            const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
            if (!raw) return;
            e.preventDefault();
            const scale = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 120 : 1;
            const delta = raw * scale;
            const now = performance.now();
            if (
                now - wheel.current.time > 250 ||
                Math.sign(delta) !== Math.sign(wheel.current.sum)
            )
                wheel.current.sum = 0;
            wheel.current.time = now;
            wheel.current.sum += delta;
            if (Math.abs(wheel.current.sum) < 40) return;
            const dir = wheel.current.sum > 0 ? 1 : -1;
            wheel.current.sum = 0;
            editorStore.trigger.cycleVariant({
                delta: ctx.tool === "area" ? (dir > 0 ? -1 : 1) : dir,
            });
        };

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.altKey || document.querySelector("dialog[open]")) return;
            const target = e.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === "INPUT" ||
                    target.tagName === "TEXTAREA" ||
                    target.tagName === "SELECT" ||
                    target.isContentEditable)
            )
                return;

            if (e.ctrlKey || e.metaKey) {
                if (e.key.toLowerCase() === "z") {
                    e.preventDefault();
                    if (e.shiftKey) editorStore.trigger.redo();
                    else editorStore.trigger.undo();
                } else if (e.key.toLowerCase() === "y") {
                    e.preventDefault();
                    editorStore.trigger.redo();
                }
                return;
            }

            const ctx = editorStore.get().context;
            if (e.key === "Escape") {
                if (getActiveAreaCell(ctx)) {
                    e.preventDefault();
                    editorStore.trigger.selectAreaCell({ location: null });
                } else if (ctx.settingsOpen) {
                    e.preventDefault();
                    editorStore.trigger.setSettingsOpen({ open: false });
                }
                return;
            }

            if (ctx.busy || ctx.answer) return;

            if ((e.key === "[" || e.key === "]") && (canCycleTool(ctx.tool) || ctx.tool === "area")) {
                e.preventDefault();
                editorStore.trigger.cycleVariant({ delta: e.key === "]" ? 1 : -1 });
                return;
            }

            if (ctx.tool !== "area") return;
            if (/^[0-9]$/.test(e.key)) {
                e.preventDefault();
                editorStore.trigger.typeAreaDigit({ digit: e.key, now: performance.now() });
                return;
            }
            if (e.key === "Backspace" || e.key === "Delete") {
                if (getActiveAreaCell(ctx)) {
                    e.preventDefault();
                    editorStore.trigger.backspaceArea({ key: e.key, now: performance.now() });
                }
                return;
            }
            const move = (
                {
                    ArrowUp: [0, -1],
                    ArrowDown: [0, 1],
                    ArrowLeft: [-1, 0],
                    ArrowRight: [1, 0],
                } as const
            )[e.key];
            if (move && getActiveAreaCell(ctx)) {
                e.preventDefault();
                editorStore.trigger.moveSelectedArea({ dx: move[0], dy: move[1] });
            }
        };

        const el = canvas.current;
        el?.addEventListener("wheel", onWheel, { passive: false });
        window.addEventListener("keydown", onKeyDown);
        return () => {
            el?.removeEventListener("wheel", onWheel);
            window.removeEventListener("keydown", onKeyDown);
        };
    }, []);

    return (
        <div {...stylex.props(s.app)}>
            <TopBar />
            <main ref={canvas} {...stylex.props(s.canvas)}>
                <div {...stylex.props(s.stage)}>
                    <Board />
                </div>
            </main>
            <ToolDock />
            <Settings />
        </div>
    );
}

createRoot(document.getElementById("root")!).render(<App />);
