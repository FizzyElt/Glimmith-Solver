import * as stylex from "@stylexjs/stylex";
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
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/noto-sans-tc";

import type { Pattern } from "../rules/palisade.ts";
import type { solve } from "../solver.ts";
import type { Draft, Tool } from "./model.ts";

import mixed from "../../fixtures/mixed.json" with { type: "json" };
import { kinds } from "../rules/rose-window.ts";
import { Board, RoseIcon, SymbolIcon } from "./Board.tsx";
import {
    appendAreaDigit,
    canCycleTool,
    cycleToolVariant,
    fromJSON,
    moveActiveCell,
    stepAreaValue,
    toJSON,
} from "./model.ts";
import { FencePicker, FenceIcon, names } from "./Palisade.tsx";
import { roseLabels } from "./roses.ts";
import { Settings } from "./Settings.tsx";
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

function AreaPicker({
    value,
    max,
    change,
}: {
    value: number;
    max: number;
    change: (v: number) => void;
}) {
    const [text, edit] = useState<string | null>(null);
    return (
        <div {...stylex.props(s.step, s.areaPicker)} role="group" aria-label="面積數值">
            <button
                {...stylex.props(s.button, s.icon)}
                disabled={value <= 1}
                aria-label="減少面積數值"
                onClick={() => change(stepAreaValue(value, max, -1))}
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
                        change(+next);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={() => {
                    if (text !== null && Number.isSafeInteger(+text) && +text >= 1 && +text <= 4096)
                        change(+text);
                    edit(null);
                }}
            />
            <button
                {...stylex.props(s.button, s.icon)}
                disabled={value >= max}
                aria-label="增加面積數值"
                onClick={() => change(stepAreaValue(value, max, 1))}
            >
                <Plus size={15} />
            </button>
        </div>
    );
}

function App() {
    const [d, set] = useState(() => fromJSON(mixed));
    const [pattern, setPattern] = useState<Pattern>("corner");
    const [areaValue, setAreaValue] = useState(3);
    const [selectedArea, setSelectedArea] = useState<string | null>(null);
    const [tool, select] = useState<Tool>("cell");
    const [error, notify] = useState("");
    const [answer, show] = useState<ReturnType<typeof solve> | null>(null);
    const [busy, setBusy] = useState(false);
    const worker = useRef<Worker | null>(null),
        file = useRef<HTMLInputElement>(null),
        stage = useRef<HTMLDivElement>(null),
        wheel = useRef({ sum: 0, time: 0 }),
        areaTyping = useRef({ digits: "", time: 0 });
    const past = useRef<Draft[]>([]),
        future = useRef<Draft[]>([]);
    const maxArea = Math.max(1, d.rows.join("").replaceAll(".", "").length);
    const selectAreaCell = (location: string | null) => {
        areaTyping.current = { digits: "", time: 0 };
        setSelectedArea(location);
    };
    const activeAreaCell =
        tool === "area" &&
        selectedArea &&
        (() => {
            const [x, y] = selectedArea.split(",").map(Number) as [number, number];
            return d.rows[y]?.[x] === "#" ? selectedArea : null;
        })();
    useEffect(() => {
        if (busy || answer || (!canCycleTool(tool) && tool !== "area")) return;
        const step = (delta: 1 | -1) => {
            if (tool === "area") {
                areaTyping.current = { digits: "", time: 0 };
                setAreaValue((v) => stepAreaValue(v, maxArea, delta));
                return;
            }
            const next = cycleToolVariant(tool, pattern, delta);
            if (!next) return;
            if (next.tool !== tool) select(next.tool);
            if (next.pattern !== pattern) setPattern(next.pattern);
        };
        const onWheel = (e: WheelEvent) => {
            if (e.ctrlKey || document.querySelector("dialog[open]")) return;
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
            step(tool === "area" ? (dir > 0 ? -1 : 1) : dir);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]"))
                return;
            const target = e.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === "INPUT" ||
                    target.tagName === "TEXTAREA" ||
                    target.tagName === "SELECT" ||
                    target.isContentEditable)
            )
                return;
            if (e.key === "[" || e.key === "]") {
                e.preventDefault();
                step(e.key === "]" ? 1 : -1);
                return;
            }
            if (tool !== "area") return;
            if (/^[0-9]$/.test(e.key)) {
                e.preventDefault();
                const now = performance.now();
                const continuing =
                    areaTyping.current.digits.length > 0 && now - areaTyping.current.time <= 700;
                const next = appendAreaDigit(continuing ? areaTyping.current.digits : "", e.key);
                if (!next) return;
                areaTyping.current = { digits: next.digits, time: now };
                setAreaValue(next.value);
                if (activeAreaCell) {
                    const roses = { ...d.roses },
                        pieces = { ...d.pieces },
                        fences = { ...d.fences };
                    delete roses[activeAreaCell];
                    delete pieces[activeAreaCell];
                    delete fences[activeAreaCell];
                    update(
                        {
                            ...d,
                            roses,
                            pieces,
                            fences,
                            areas: { ...d.areas, [activeAreaCell]: next.value },
                        },
                        !continuing,
                    );
                }
                return;
            }
            if ((e.key === "Backspace" || e.key === "Delete") && activeAreaCell) {
                if (d.areas[activeAreaCell] === undefined) return;
                e.preventDefault();
                const now = performance.now();
                if (
                    e.key === "Backspace" &&
                    areaTyping.current.digits.length > 1 &&
                    now - areaTyping.current.time <= 1500
                ) {
                    const trimmed = areaTyping.current.digits.slice(0, -1);
                    const value = Number(trimmed);
                    areaTyping.current = { digits: trimmed, time: now };
                    setAreaValue(value);
                    update({ ...d, areas: { ...d.areas, [activeAreaCell]: value } }, false);
                    return;
                }
                areaTyping.current = { digits: "", time: 0 };
                const areas = { ...d.areas };
                delete areas[activeAreaCell];
                update({ ...d, areas }, true);
                return;
            }
            if (e.key === "Escape" && activeAreaCell) {
                e.preventDefault();
                selectAreaCell(null);
                return;
            }
            if (activeAreaCell) {
                const move = (
                    {
                        ArrowUp: [0, -1],
                        ArrowDown: [0, 1],
                        ArrowLeft: [-1, 0],
                        ArrowRight: [1, 0],
                    } as const
                )[e.key];
                if (move) {
                    e.preventDefault();
                    const next = moveActiveCell(d.rows, activeAreaCell, move[0], move[1]);
                    if (next) selectAreaCell(next);
                }
            }
        };
        const el = stage.current;
        el?.addEventListener("wheel", onWheel, { passive: false });
        window.addEventListener("keydown", onKeyDown);
        return () => {
            el?.removeEventListener("wheel", onWheel);
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [activeAreaCell, answer, busy, d, maxArea, pattern, tool]);
    function reset() {
        worker.current?.terminate();
        worker.current = null;
        setBusy(false);
        show(null);
        notify("");
    }
    function update(next: Draft, start = true) {
        reset();
        if (start) {
            past.current.push(d);
            if (past.current.length > 100) past.current.shift();
        }
        future.current = [];
        set(next);
    }
    function history(back: boolean) {
        const next = (back ? past : future).current.pop();
        if (next) {
            reset();
            (back ? future : past).current.push(d);
            set(next);
        }
    }
    function valid() {
        if (!d.rows.join("").includes("#")) {
            notify("盤面至少要有一格");
            return false;
        }
        if (d.pool && !d.shapes.length) {
            notify("請加入形狀，或關閉形狀池");
            return false;
        }
        return true;
    }
    function run() {
        if (busy || answer) {
            reset();
            return;
        }
        if (!valid()) return;
        notify("");
        const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
        worker.current = w;
        setBusy(true);
        w.onmessage = ({ data }) => {
            if (worker.current !== w) return;
            reset();
            if (data.error) notify(data.error);
            else show(data);
        };
        w.onerror = () => {
            if (worker.current === w) {
                reset();
                notify("無法執行求解器");
            }
        };
        w.postMessage(toJSON(d));
    }
    function download() {
        if (!valid()) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
            new Blob([JSON.stringify(toJSON(d), null, 2)], { type: "application/json" }),
        );
        a.download = "glimmith.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    const labels = answer?.labels;
    return (
        <div {...stylex.props(s.app)}>
            <header {...stylex.props(s.header)}>
                <div {...stylex.props(s.row)}>
                    <svg width="34" height="38" viewBox="0 0 34 38" aria-hidden>
                        <path fill="#b9a2ff" d="M17 0 32 9 17 17 2 9Z" />
                        <path fill="#8872df" d="M1 11 16 20V37L1 28Z" />
                        <path fill="#6bd8ca" d="M18 20 33 11 33 28 18 37Z" />
                        <path fill="#e3d9ff" d="M17 0 17 17 2 9Z" />
                    </svg>
                    <span {...stylex.props(s.brand)}>Glimmith</span>
                    <span {...stylex.props(s.subtitle, s.desktop)}>盤面編輯器</span>
                </div>
                <div {...stylex.props(s.row)}>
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
                                    update(fromJSON(JSON.parse(await f.text())));
                                } catch (e) {
                                    notify("匯入失敗 · " + String(e).slice(0, 120));
                                }
                        }}
                    />
                    <button
                        {...stylex.props(s.button)}
                        aria-label="匯入 JSON"
                        onClick={() => file.current?.click()}
                    >
                        <Upload size={17} />
                        <span {...stylex.props(s.desktop)}>匯入</span>
                    </button>
                    <button {...stylex.props(s.button)} aria-label="匯出 JSON" onClick={download}>
                        <Download size={17} />
                        <span {...stylex.props(s.desktop)}>匯出</span>
                    </button>
                    <button {...stylex.props(s.button, s.primary)} onClick={run}>
                        {busy ? (
                            <Square size={16} />
                        ) : answer ? (
                            <RotateCcw size={16} />
                        ) : (
                            <Play size={16} fill="currentColor" />
                        )}
                        {busy ? "取消" : answer ? "編輯" : "求解"}
                    </button>
                </div>
            </header>
            <main {...stylex.props(s.grid)}>
                <nav {...stylex.props(s.tools)} aria-label="工具">
                    {tools.map(([value, label, icon, help], i) => (
                        <div key={value}>
                            {(i === 0 || i === 3 || i === 5) && (
                                <div {...stylex.props(s.caption, s.desktop, s.space)}>
                                    {i === 0 ? "繪製工具" : i === 3 ? "邊界符號" : "玫瑰窗"}
                                </div>
                            )}
                            <button
                                {...stylex.props(
                                    s.button,
                                    s.tool,
                                    s.full,
                                    tool === value && s.active,
                                )}
                                title={help}
                                aria-pressed={tool === value}
                                onClick={() => {
                                    reset();
                                    if (value !== "area") selectAreaCell(null);
                                    select(value);
                                }}
                            >
                                {value === "palisade" ? <FenceIcon pattern={pattern} /> : icon}
                                {label}
                            </button>
                            {value === "palisade" && tool === "palisade" && (
                                <FencePicker pattern={pattern} select={setPattern} />
                            )}
                            {value === "area" && tool === "area" && (
                                <AreaPicker
                                    value={areaValue}
                                    max={maxArea}
                                    change={(v) => {
                                        areaTyping.current = { digits: "", time: 0 };
                                        setAreaValue(v);
                                    }}
                                />
                            )}
                            {(i === 2 || i === 4 || i === tools.length - 5) && (
                                <div {...stylex.props(s.divider, s.desktop, s.full)} />
                            )}
                        </div>
                    ))}
                </nav>
                <section {...stylex.props(s.workspace)}>
                    <div {...stylex.props(s.bar)}>
                        <div {...stylex.props(s.row)}>
                            <button
                                {...stylex.props(s.button, s.outline)}
                                onClick={() =>
                                    update({
                                        ...d,
                                        rows: d.rows.map((r) => "#".repeat(r.length)),
                                        marks: {},
                                        roses: {},
                                        areas: {},
                                        fences: {},
                                        pieces: {},
                                        pool: false,
                                        mismatch: false,
                                        mixing: false,
                                        solitary: false,
                                        rectangle: null,
                                        shapes: [],
                                        limit: null,
                                    })
                                }
                            >
                                <FilePlus2 size={16} />
                                新盤面
                            </button>
                            <button
                                {...stylex.props(s.button)}
                                onClick={() => update(fromJSON(mixed))}
                            >
                                <Grid2X2 size={16} />
                                載入範例
                            </button>
                        </div>
                        <div {...stylex.props(s.row)}>
                            <button
                                {...stylex.props(s.button, s.icon)}
                                title="復原"
                                disabled={!past.current.length}
                                onClick={() => history(true)}
                            >
                                <Undo2 size={18} />
                            </button>
                            <button
                                {...stylex.props(s.button, s.icon)}
                                title="重做"
                                disabled={!future.current.length}
                                onClick={() => history(false)}
                            >
                                <Redo2 size={18} />
                            </button>
                            <button
                                {...stylex.props(s.button, s.icon)}
                                title="清除所有邊界和符號"
                                disabled={
                                    !Object.keys(d.marks).length &&
                                    !Object.keys(d.roses).length &&
                                    !Object.keys(d.pieces).length &&
                                    !Object.keys(d.fences).length &&
                                    !Object.keys(d.areas).length
                                }
                                onClick={() =>
                                    update({
                                        ...d,
                                        marks: {},
                                        roses: {},
                                        areas: {},
                                        fences: {},
                                        pieces: {},
                                    })
                                }
                            >
                                <Trash2 size={17} />
                            </button>
                        </div>
                    </div>
                    <div ref={stage} {...stylex.props(s.stage)}>
                        <Board
                            pattern={pattern}
                            areaValue={areaValue}
                            selectedArea={activeAreaCell || null}
                            onSelectArea={selectAreaCell}
                            draft={d}
                            tool={tool}
                            change={update}
                            labels={labels}
                        />
                    </div>
                    <div role="status" {...stylex.props(s.status, !!error && s.error)}>
                        {error ||
                            (busy ? (
                                "求解中…"
                            ) : answer ? (
                                labels ? (
                                    <>
                                        <span {...stylex.props(s.pill)}>
                                            {answer.status === "unique"
                                                ? "唯一解"
                                                : "多解 · 顯示第一組"}
                                        </span>
                                        {new Set(labels.filter(Boolean)).size} 個區域
                                    </>
                                ) : (
                                    "無解，請檢查規則與邊界"
                                )
                            ) : (
                                <>
                                    <MousePointer2 size={15} />
                                    {tool === "palisade"
                                        ? names[pattern] + " · 點擊格子放置，方向可旋轉"
                                        : tool === "area"
                                          ? `面積 ${areaValue} · 點擊放置，直接按數字鍵改寫`
                                          : tools.find((t) => t[0] === tool)?.[3]}
                                    {tool === "area"
                                        ? " · 滾輪 / [ ] 調整"
                                        : canCycleTool(tool)
                                          ? tool === "palisade"
                                              ? " · 滾輪 / [ ] 切換形狀"
                                              : " · 滾輪 / [ ] 切換符號"
                                          : ""}{" "}
                                    · 右鍵清除標記
                                </>
                            ))}
                    </div>
                </section>
                <Settings draft={d} update={update} />
            </main>
        </div>
    );
}
createRoot(document.getElementById("root")!).render(<App />);
