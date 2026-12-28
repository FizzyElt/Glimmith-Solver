import * as stylex from "@stylexjs/stylex";
import { useSelector } from "@xstate/store-react";
import {
    Puzzle,
    Hash,
    Upload,
    Download,
    Copy,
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
    ChevronDown,
    ZoomIn,
    ZoomOut,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { kinds } from "../rules/rose-window.ts";
import "@fontsource-variable/noto-sans-tc";

import {
    Board,
    RoseIcon,
    SymbolIcon,
    TowerIcon,
    InequalityIcon,
    DifferenceIcon,
} from "./Board.tsx";
import { CompassIcon, CompassPicker } from "./Compass.tsx";
import {
    IdImport,
    importPuzzleEntry,
    usePuzzleCatalog,
    type PuzzleCatalogState,
} from "./IdImport.tsx";
import { canCycleTool, isComparison } from "./model.ts";
import { findExactPublicIdMatches, normalizeQuery } from "../puzzle-catalog.ts";
import { FencePicker, FenceIcon, names } from "./Palisade.tsx";
import { isRose, roseLabels } from "./roses.ts";
import { samples } from "./samples.ts";
import { Settings } from "./Settings.tsx";
import {
    copyDraftJSON,
    editorStore,
    exportDraftJSON,
    getActiveAreaCell,
    getAreaTypingTarget,
    getMaxArea,
    hasGlobalRules,
    importDraftText,
    runSolver,
} from "./store.ts";
import { s } from "./styles.ts";

if (import.meta.env.DEV) void import("virtual:stylex:runtime");

const dockItems = [
    ["cell", "格子", "C", <SquareDashed size={19} />, "點擊或拖曳格子，切換有效與缺格"],
    ["Separated", "分隔線", "S", <Minus size={19} strokeWidth={3} />, "在相鄰格子的邊上畫分隔線"],
    ["Joined", "連接線", "J", <Link2 size={19} />, "連接必須屬於同一區的格子"],
    ["Twins", "雙生", "T", <SymbolIcon same />, "兩側區域必須形狀相同"],
    ["AntiTwins", "異生", "T", <SymbolIcon same={false} />, "兩側區域必須形狀不同"],
    [
        "difference",
        "差值",
        "D",
        <DifferenceIcon value={1} />,
        "數字表示兩側區域的面積差，0 表示等大",
    ],
    ["Greater", "不等號", "I", null, "尖端指向面積較小的區域，再按 I 反向"],
    [
        "watchtower",
        "望塔",
        "W",
        <TowerIcon count={3} />,
        "在交點放置望塔，點數代表接觸的不同區域數",
    ],
    ["rose", "窗花", "R", null, "每區須含每種已放置的窗花各一個"],
    ["palisade", "圍欄", "P", <FenceIcon pattern="corner" />, "選擇圍欄形狀，再點擊或拖曳格子"],
    [
        "compass",
        "羅盤",
        "G",
        <CompassIcon size={23} counts={{ Right: 2 }} />,
        "輸入同區各方向格數，留白不限，再點擊格子",
    ],
    ["area", "面積", "A", <Hash size={19} />, "點擊或懸停格子後直接按數字鍵輸入面積"],
    ["piece", "拼塊", "B", <Puzzle size={19} />, "點選格子繪製形狀，Shift+點擊可重複貼上"],
    ["erase", "橡皮擦", "E", <Eraser size={19} />, "點擊格心或邊界清除標記"],
] as const;

const groupBreakAfter = new Set([2, 7, 12]);

function RosePicker() {
    const tool = useSelector(editorStore, (snap) => snap.context.tool);
    return (
        <div {...stylex.props(s.fences)} role="group" aria-label="窗花樣式">
            {kinds.map((kind) => (
                <button
                    key={kind}
                    {...stylex.props(s.button, s.fence, tool === kind && s.active)}
                    aria-pressed={tool === kind}
                    title={roseLabels[kind]}
                    aria-label={roseLabels[kind]}
                    onClick={() => editorStore.trigger.selectTool({ tool: kind })}
                >
                    <RoseIcon kind={kind} size={24} />
                </button>
            ))}
        </div>
    );
}

function NumberPicker({ difference }: { difference: boolean }) {
    const value = useSelector(editorStore, ({ context }) =>
        difference ? context.differenceValue : context.areaValue,
    );
    const max = useSelector(editorStore, ({ context }) =>
        difference ? 4096 : getMaxArea(context.draft),
    );
    const min = difference ? 0 : 1;
    const label = difference ? "差值" : "面積數值";
    function setNumber(text: string) {
        const next = Number(text);
        if (!text.trim() || !Number.isSafeInteger(next) || next < min || next > 4096) return;
        if (difference) editorStore.trigger.setDifference({ value: next });
        else editorStore.trigger.setAreaValue({ value: next });
    }
    function step(delta: 1 | -1) {
        if (difference) editorStore.trigger.cycleVariant({ delta });
        else editorStore.trigger.stepArea({ delta });
    }
    const [text, edit] = useState<string | null>(null);
    return (
        <div {...stylex.props(s.step, s.areaPicker)} role="group" aria-label={label}>
            <button
                {...stylex.props(s.button, s.icon)}
                disabled={value <= min}
                aria-label={"減少" + label}
                onClick={() => step(-1)}
            >
                <Minus size={15} />
            </button>
            <input
                {...stylex.props(s.number)}
                inputMode="numeric"
                aria-label={difference ? "差值數字" : "面積格數"}
                value={text ?? value}
                onChange={(e) => {
                    const next = e.target.value;
                    edit(next);
                    setNumber(next);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={() => {
                    if (text !== null) setNumber(text);
                    edit(null);
                }}
            />
            <button
                {...stylex.props(s.button, s.icon)}
                disabled={value >= max}
                aria-label={"增加" + label}
                onClick={() => step(1)}
            >
                <Plus size={15} />
            </button>
        </div>
    );
}

function TopBar({
    samplesOpen,
    setSamplesOpen,
    idImportOpen,
    setIdImportOpen,
    catalog,
}: {
    samplesOpen: boolean;
    setSamplesOpen: (open: boolean) => void;
    idImportOpen: boolean;
    setIdImportOpen: (open: boolean) => void;
    catalog: PuzzleCatalogState;
}) {
    const file = useRef<HTMLInputElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const canUndo = useSelector(editorStore, (snap) => snap.context.past.length > 0);
    const canRedo = useSelector(editorStore, (snap) => snap.context.future.length > 0);
    const hasMarks = useSelector(editorStore, ({ context: { draft: d } }) =>
        Boolean(
            Object.keys(d.marks).length ||
            Object.keys(d.towers).length ||
            Object.keys(d.roses).length ||
            Object.keys(d.pieces).length ||
            Object.keys(d.compasses).length ||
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

    useEffect(() => {
        if (!samplesOpen) return;
        const onPointerDown = (e: PointerEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setSamplesOpen(false);
            }
        };
        window.addEventListener("pointerdown", onPointerDown);
        return () => window.removeEventListener("pointerdown", onPointerDown);
    }, [samplesOpen, setSamplesOpen]);

    return (
        <header {...stylex.props(s.topBar)}>
            <div {...stylex.props(s.island, (samplesOpen || idImportOpen) && s.menuOpen)}>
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
                    onClick={() => {
                        setSamplesOpen(false);
                        setIdImportOpen(false);
                        editorStore.trigger.newBoard();
                    }}
                >
                    <FilePlus2 size={16} />
                    <span {...stylex.props(s.desktop)}>新盤面</span>
                </button>
                <div ref={menuRef} {...stylex.props(s.menuAnchor)}>
                    <button
                        {...stylex.props(s.button, samplesOpen && s.active)}
                        aria-label="載入範例"
                        aria-expanded={samplesOpen}
                        aria-haspopup="menu"
                        title="載入內建範例"
                        onClick={() => {
                            if (!samplesOpen) setIdImportOpen(false);
                            setSamplesOpen(!samplesOpen);
                        }}
                    >
                        <Grid2X2 size={16} />
                        <span {...stylex.props(s.desktop)}>載入範例</span>
                        <ChevronDown size={13} />
                    </button>
                    {samplesOpen && (
                        <div {...stylex.props(s.menu)} role="menu" aria-label="範例清單">
                            {samples.map((sample) => (
                                <button
                                    key={sample.id}
                                    role="menuitem"
                                    {...stylex.props(s.menuItem)}
                                    onClick={() => {
                                        setSamplesOpen(false);
                                        editorStore.trigger.loadSample({
                                            data: sample.data,
                                            name: sample.name,
                                        });
                                    }}
                                >
                                    <span>{sample.name}</span>
                                    <span {...stylex.props(s.menuDesc)}>{sample.description}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                {import.meta.env.DEV && (
                    <IdImport
                        open={idImportOpen}
                        setOpen={setIdImportOpen}
                        onOpen={() => setSamplesOpen(false)}
                        catalog={catalog}
                    />
                )}
                <div {...stylex.props(s.vDivider)} />
                <input
                    type="file"
                    accept=".json,application/json"
                    hidden
                    ref={file}
                    onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) importDraftText(await f.text(), f.name);
                    }}
                />
                <button
                    {...stylex.props(s.button)}
                    aria-label="匯入 JSON"
                    title="匯入 JSON（也支援拖放檔案或 Ctrl+V 貼上）"
                    onClick={() => file.current?.click()}
                >
                    <Upload size={16} />
                    <span {...stylex.props(s.desktop)}>匯入</span>
                </button>
                <button
                    {...stylex.props(s.button, s.icon)}
                    aria-label="複製 JSON"
                    title="複製 JSON 到剪貼簿"
                    onClick={() => void copyDraftJSON()}
                >
                    <Copy size={16} />
                </button>
                <button
                    {...stylex.props(s.button)}
                    aria-label="匯出 JSON"
                    title="匯出 JSON 檔案"
                    onClick={exportDraftJSON}
                >
                    <Download size={16} />
                    <span {...stylex.props(s.desktop)}>匯出</span>
                </button>
            </div>

            <div {...stylex.props(s.island)}>
                <button
                    {...stylex.props(s.button, s.icon)}
                    title="復原 (Ctrl+Z)"
                    aria-label="復原"
                    disabled={!canUndo}
                    onClick={() => editorStore.trigger.undo()}
                >
                    <Undo2 size={17} />
                </button>
                <button
                    {...stylex.props(s.button, s.icon)}
                    title="重做 (Ctrl+Y)"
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
                <button
                    {...stylex.props(s.button, s.primary)}
                    title={
                        busy ? "取消求解 (Esc)" : hasAnswer ? "返回編輯 (Esc)" : "求解 (Ctrl+Enter)"
                    }
                    onClick={runSolver}
                >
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
    const notice = useSelector(editorStore, (snap) => snap.context.notice);
    const busy = useSelector(editorStore, (snap) => snap.context.busy);
    const answer = useSelector(editorStore, (snap) => snap.context.answer);
    const tool = useSelector(editorStore, (snap) => snap.context.tool);
    const pattern = useSelector(editorStore, (snap) => snap.context.pattern);
    const areaValue = useSelector(editorStore, (snap) => snap.context.areaValue);
    const labels = answer?.labels;

    return (
        <div
            role="status"
            {...stylex.props(s.status, !!error && s.error, !error && !!notice && s.notice)}
        >
            {error ||
                notice ||
                (busy ? (
                    "求解中…（Esc 取消）"
                ) : answer ? (
                    labels ? (
                        <>
                            <span {...stylex.props(s.pill)}>
                                {answer.status === "unique"
                                    ? "唯一解"
                                    : answer.status === "multiple"
                                      ? "多解 · 顯示第一組"
                                      : "唯一性未確認 · 顯示第一組"}
                            </span>
                            {new Set(labels.filter(Boolean)).size} 個區域 · Esc 返回編輯
                        </>
                    ) : (
                        "無解，請檢查規則與邊界 · Esc 返回編輯"
                    )
                ) : (
                    <>
                        <MousePointer2 size={14} />
                        {tool === "palisade"
                            ? names[pattern] + " · 點擊格子放置"
                            : isRose(tool)
                              ? roseLabels[tool] + " · 每區須含各色窗花"
                              : tool === "area"
                                ? `面積 ${areaValue} · 懸停或點擊後按數字鍵`
                                : isComparison(tool)
                                  ? "不等號 · 尖端指向面積較小的區域，按 I 反向"
                                  : dockItems.find((t) => t[0] === tool)?.[4]}
                        {tool === "area" || tool === "difference"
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
    const towerCount = useSelector(editorStore, (s) => s.context.towerCount);
    const tool = useSelector(editorStore, (snap) => snap.context.tool);
    const lastRose = useSelector(editorStore, (snap) => snap.context.lastRose);
    const pattern = useSelector(editorStore, (snap) => snap.context.pattern);

    return (
        <div {...stylex.props(s.bottomOverlay)}>
            <StatusPill />
            {isComparison(tool) && (
                <div {...stylex.props(s.popover)}>
                    <div {...stylex.props(s.fences)} role="group" aria-label="不等號方向">
                        {(["Greater", "Less"] as const).map((mark) => {
                            const label = mark === "Greater" ? "尖端向右或下" : "尖端向左或上";
                            return (
                                <button
                                    key={mark}
                                    {...stylex.props(s.button, s.fence, tool === mark && s.active)}
                                    aria-label={label}
                                    title={label}
                                    aria-pressed={tool === mark}
                                    onClick={() => editorStore.trigger.selectTool({ tool: mark })}
                                >
                                    <InequalityIcon mark={mark} size={26} />
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            {tool === "watchtower" && (
                <div {...stylex.props(s.popover)}>
                    <div {...stylex.props(s.fences)} role="group" aria-label="望塔點數">
                        {[1, 2, 3, 4].map((count) => (
                            <button
                                key={count}
                                {...stylex.props(
                                    s.button,
                                    s.fence,
                                    towerCount === count && s.active,
                                )}
                                aria-pressed={towerCount === count}
                                aria-label={`望塔 ${count} 點`}
                                title={`${count} 個區域`}
                                onClick={() => editorStore.trigger.setTowerCount({ count })}
                            >
                                <TowerIcon count={count} size={26} />
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {isRose(tool) && (
                <div {...stylex.props(s.popover)}>
                    <RosePicker />
                </div>
            )}
            {tool === "compass" && <CompassPicker />}
            {tool === "palisade" && (
                <div {...stylex.props(s.popover)}>
                    <FencePicker />
                </div>
            )}
            {(tool === "area" || tool === "difference") && (
                <div {...stylex.props(s.popover)}>
                    <NumberPicker key={tool} difference={tool === "difference"} />
                </div>
            )}
            <nav {...stylex.props(s.dock)} aria-label="工具">
                {dockItems.map(([value, label, key, icon, help], i) => {
                    const active =
                        value === "rose"
                            ? isRose(tool)
                            : value === "Greater"
                              ? isComparison(tool)
                              : tool === value;
                    return (
                        <Fragment key={value}>
                            <button
                                {...stylex.props(s.button, s.dockTool, active && s.active)}
                                aria-label={label}
                                title={`${label} (${key}) · ${help}`}
                                aria-pressed={active}
                                onClick={() =>
                                    editorStore.trigger.selectTool({
                                        tool: value === "rose" ? lastRose : value,
                                    })
                                }
                            >
                                {value === "Greater" ? (
                                    <InequalityIcon mark={isComparison(tool) ? tool : "Greater"} />
                                ) : value === "rose" ? (
                                    <RoseIcon kind={isRose(tool) ? tool : lastRose} size={21} />
                                ) : value === "palisade" ? (
                                    <FenceIcon pattern={pattern} size={22} />
                                ) : (
                                    icon
                                )}
                            </button>
                            {groupBreakAfter.has(i) && <div {...stylex.props(s.vDivider)} />}
                        </Fragment>
                    );
                })}
            </nav>
        </div>
    );
}

function ZoomControl() {
    const view = useSelector(editorStore, (snap) => snap.context.view);
    if (view.zoom === 1 && view.panX === 0 && view.panY === 0) return null;
    const step = (factor: number) =>
        editorStore.trigger.setView({
            view: { ...view, zoom: Math.min(4, Math.max(0.5, view.zoom * factor)) },
        });
    return (
        <div {...stylex.props(s.zoomControl)} role="group" aria-label="縮放控制">
            <button
                {...stylex.props(s.button, s.sideBtn)}
                aria-label="縮小盤面"
                title="縮小 (Ctrl+-)"
                onClick={() => step(1 / 1.25)}
            >
                <ZoomOut size={14} />
            </button>
            <button
                {...stylex.props(s.button, s.zoomLabel)}
                aria-label="重設縮放"
                title="重設縮放與位置 (Ctrl+0)"
                onClick={() => editorStore.trigger.resetView()}
            >
                {Math.round(view.zoom * 100)}%
            </button>
            <button
                {...stylex.props(s.button, s.sideBtn)}
                aria-label="放大盤面"
                title="放大 (Ctrl++)"
                onClick={() => step(1.25)}
            >
                <ZoomIn size={14} />
            </button>
        </div>
    );
}

function App() {
    const canvas = useRef<HTMLElement>(null);
    const wheel = useRef({ sum: 0, time: 0 });
    const dragDepth = useRef(0);
    const [dropping, setDropping] = useState(false);
    const [samplesOpen, setSamplesOpen] = useState(false);
    const [idImportOpen, setIdImportOpen] = useState(false);
    const catalog = usePuzzleCatalog();
    const catalogRef = useRef(catalog);
    catalogRef.current = catalog;

    useEffect(() => {
        const onWheel = (e: WheelEvent) => {
            if (document.querySelector("dialog[open]")) return;
            const ctx = editorStore.get().context;

            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const svg = canvas.current?.querySelector<SVGSVGElement>(
                    'svg[data-board-svg="true"]',
                );
                const factor = Math.exp(-e.deltaY * 0.0025);
                const nextZoom = Math.min(4, Math.max(0.5, ctx.view.zoom * factor));
                if (Math.abs(nextZoom - ctx.view.zoom) < 0.0001) return;

                let panX = ctx.view.panX;
                let panY = ctx.view.panY;
                if (svg) {
                    const matrix = svg.getScreenCTM();
                    if (matrix) {
                        const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                            matrix.inverse(),
                        );
                        const w = ctx.draft.rows[0]!.length;
                        const h = ctx.draft.rows.length;
                        const cx = -43 + (w * 80 + 78) / 2;
                        const cy = -43 + (h * 80 + 78) / 2;
                        const ratio = ctx.view.zoom / nextZoom;
                        panX = cx - pt.x + (pt.x - cx + ctx.view.panX) * ratio;
                        panY = cy - pt.y + (pt.y - cy + ctx.view.panY) * ratio;
                    }
                }
                editorStore.trigger.setView({ view: { zoom: nextZoom, panX, panY } });
                return;
            }

            if (ctx.busy || ctx.answer || (!canCycleTool(ctx.tool) && ctx.tool !== "area")) return;
            const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
            if (!raw) return;
            e.preventDefault();
            const scale = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 120 : 1;
            const delta = raw * scale;
            const now = performance.now();
            if (now - wheel.current.time > 250 || Math.sign(delta) !== Math.sign(wheel.current.sum))
                wheel.current.sum = 0;
            wheel.current.time = now;
            wheel.current.sum += delta;
            if (Math.abs(wheel.current.sum) < 40) return;
            const dir = wheel.current.sum > 0 ? 1 : -1;
            wheel.current.sum = 0;
            editorStore.trigger.cycleVariant({
                delta: ctx.tool === "area" || ctx.tool === "difference" ? (dir > 0 ? -1 : 1) : dir,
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
                const lower = e.key.toLowerCase();
                if (lower === "z") {
                    e.preventDefault();
                    if (e.shiftKey) editorStore.trigger.redo();
                    else editorStore.trigger.undo();
                } else if (lower === "y") {
                    e.preventDefault();
                    editorStore.trigger.redo();
                } else if (lower === "k" && catalogRef.current.available) {
                    e.preventDefault();
                    setSamplesOpen(false);
                    setIdImportOpen((open) => !open);
                } else if (e.key === "Enter") {
                    e.preventDefault();
                    runSolver();
                } else if (e.key === "0") {
                    e.preventDefault();
                    editorStore.trigger.resetView();
                } else if (e.key === "=" || e.key === "+") {
                    e.preventDefault();
                    const v = editorStore.get().context.view;
                    editorStore.trigger.setView({ view: { ...v, zoom: v.zoom * 1.25 } });
                } else if (e.key === "-") {
                    e.preventDefault();
                    const v = editorStore.get().context.view;
                    editorStore.trigger.setView({ view: { ...v, zoom: v.zoom / 1.25 } });
                }
                return;
            }

            const ctx = editorStore.get().context;
            if (e.key === "Escape") {
                if (ctx.busy || ctx.answer) {
                    e.preventDefault();
                    editorStore.trigger.resetSolve();
                } else if (getActiveAreaCell(ctx)) {
                    e.preventDefault();
                    editorStore.trigger.selectAreaCell({ location: null });
                } else if (ctx.settingsOpen) {
                    e.preventDefault();
                    editorStore.trigger.setSettingsOpen({ open: false });
                } else {
                    setSamplesOpen(false);
                    setIdImportOpen(false);
                }
                return;
            }

            if (ctx.busy || ctx.answer) return;

            if (
                (e.key === "[" || e.key === "]") &&
                (canCycleTool(ctx.tool) || ctx.tool === "area")
            ) {
                e.preventDefault();
                editorStore.trigger.cycleVariant({ delta: e.key === "]" ? 1 : -1 });
                return;
            }

            const lower = e.key.toLowerCase();
            if (lower === "c") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "cell" });
                return;
            }
            if (lower === "s") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "Separated" });
                return;
            }
            if (lower === "j") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "Joined" });
                return;
            }
            if (lower === "t") {
                e.preventDefault();
                editorStore.trigger.selectTool({
                    tool: ctx.tool === "Twins" ? "AntiTwins" : "Twins",
                });
                return;
            }
            if (lower === "d") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "difference" });
                return;
            }
            if (ctx.tool === "difference" && /^[0-9]$/.test(e.key)) {
                e.preventDefault();
                editorStore.trigger.setDifference({ value: Number(e.key) });
                return;
            }
            if (lower === "i") {
                e.preventDefault();
                editorStore.trigger.selectTool({
                    tool: ctx.tool === "Greater" ? "Less" : "Greater",
                });
                return;
            }
            if (lower === "w") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "watchtower" });
                return;
            }
            if (ctx.tool === "watchtower" && /^[1-4]$/.test(e.key)) {
                e.preventDefault();
                editorStore.trigger.setTowerCount({ count: Number(e.key) });
                return;
            }
            if (lower === "r") {
                e.preventDefault();
                if (isRose(ctx.tool)) {
                    editorStore.trigger.cycleVariant({ delta: 1 });
                } else {
                    editorStore.trigger.selectTool({ tool: ctx.lastRose });
                }
                return;
            }
            if (lower === "g") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "compass" });
                return;
            }
            if (lower === "p") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "palisade" });
                return;
            }
            if (lower === "a") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "area" });
                return;
            }
            if (lower === "b") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "piece" });
                return;
            }
            if (lower === "e") {
                e.preventDefault();
                editorStore.trigger.selectTool({ tool: "erase" });
                return;
            }

            if (ctx.tool !== "area") return;
            if (/^[0-9]$/.test(e.key)) {
                e.preventDefault();
                editorStore.trigger.typeAreaDigit({ digit: e.key, now: performance.now() });
                return;
            }
            if (e.key === "Backspace" || e.key === "Delete") {
                if (getAreaTypingTarget(ctx)) {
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

        const onPaste = (e: ClipboardEvent) => {
            if (document.querySelector("dialog[open]")) return;
            const target = e.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === "INPUT" ||
                    target.tagName === "TEXTAREA" ||
                    target.tagName === "SELECT" ||
                    target.isContentEditable)
            )
                return;
            const text = e.clipboardData?.getData("text")?.trim();
            if (!text) return;
            if (text.startsWith("{")) {
                e.preventDefault();
                importDraftText(text, "剪貼簿");
                return;
            }
            if (import.meta.env.DEV && catalogRef.current.available) {
                const norm = normalizeQuery(text);
                if (/^\d{5}$/.test(norm)) {
                    const exact = findExactPublicIdMatches(catalogRef.current.entries, norm);
                    if (exact.length === 1) {
                        e.preventDefault();
                        void importPuzzleEntry(exact[0]!);
                    } else if (exact.length > 1) {
                        e.preventDefault();
                        setSamplesOpen(false);
                        setIdImportOpen(true);
                    }
                }
            }
        };

        const el = canvas.current;
        el?.addEventListener("wheel", onWheel, { passive: false });
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("paste", onPaste);
        return () => {
            el?.removeEventListener("wheel", onWheel);
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("paste", onPaste);
        };
    }, []);

    return (
        <div
            {...stylex.props(s.app)}
            onDragEnter={(e) => {
                if (!e.dataTransfer.types.includes("Files")) return;
                e.preventDefault();
                dragDepth.current += 1;
                setDropping(true);
            }}
            onDragOver={(e) => {
                if (!e.dataTransfer.types.includes("Files")) return;
                e.preventDefault();
            }}
            onDragLeave={() => {
                dragDepth.current = Math.max(0, dragDepth.current - 1);
                if (dragDepth.current === 0) setDropping(false);
            }}
            onDrop={async (e) => {
                e.preventDefault();
                dragDepth.current = 0;
                setDropping(false);
                const f =
                    Array.from(e.dataTransfer.files).find(
                        (file) => file.name.endsWith(".json") || file.type === "application/json",
                    ) ?? e.dataTransfer.files[0];
                if (f) importDraftText(await f.text(), f.name);
            }}
        >
            <TopBar
                samplesOpen={samplesOpen}
                setSamplesOpen={setSamplesOpen}
                idImportOpen={idImportOpen}
                setIdImportOpen={setIdImportOpen}
                catalog={catalog}
            />
            <main ref={canvas} {...stylex.props(s.canvas)}>
                <div {...stylex.props(s.stage)}>
                    <Board />
                </div>
            </main>
            <ZoomControl />
            <ToolDock />
            <Settings />
            {dropping && (
                <div {...stylex.props(s.dropOverlay)}>
                    <div {...stylex.props(s.dropLabel)}>放開以匯入 JSON 盤面</div>
                </div>
            )}
        </div>
    );
}

createRoot(document.getElementById("root")!).render(<App />);
