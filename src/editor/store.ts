import { createStore } from "@xstate/store-react";

import type { CompassCounts } from "../rules/compass.ts";
import type { Pattern } from "../rules/palisade.ts";
import type { RoseKind } from "../rules/rose-window.ts";
import type { solve } from "../solver.ts";
import type { BoardSide, Draft, Tool } from "./model.ts";

import mixed from "../../fixtures/mixed.json" with { type: "json" };
import {
    appendAreaDigit,
    cycleToolVariant,
    expandSide,
    fromJSON,
    isMark,
    moveActiveCell,
    resize,
    stepAreaValue,
    toJSON,
} from "./model.ts";
import { isRose } from "./roses.ts";

export type SolveResult = ReturnType<typeof solve>;

export interface BoardView {
    zoom: number;
    panX: number;
    panY: number;
}

export const defaultView: BoardView = { zoom: 1, panX: 0, panY: 0 };

const STORAGE_KEY = "glimmith:draft:v1";

function getStorage(): Storage | null {
    if (typeof window === "undefined") return null;
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

function loadSavedDraft(): Draft {
    const storage = getStorage();
    if (!storage) return fromJSON(mixed);
    try {
        const raw = storage.getItem(STORAGE_KEY);
        if (raw) return fromJSON(JSON.parse(raw));
    } catch {
        // Fall back to default sample if stored draft is corrupted
    }
    return fromJSON(mixed);
}

export interface EditorContext {
    draft: Draft;
    past: Draft[];
    future: Draft[];
    tool: Tool;
    lastRose: RoseKind;
    differenceValue: number;
    compass: CompassCounts;
    towerCount: number;
    pattern: Pattern;
    lastPiece: string[] | null;
    areaValue: number;
    selectedArea: string | null;
    hoveredCell: string | null;
    areaTyping: { digits: string; time: number; cell: string | null };
    answer: SolveResult | null;
    busy: boolean;
    error: string;
    notice: string;
    settingsOpen: boolean;
    view: BoardView;
}

export function getMaxArea(draft: Draft): number {
    return Math.max(1, draft.rows.join("").replaceAll(".", "").length);
}

function isActiveCell(draft: Draft, location: string | null): string | null {
    if (!location) return null;
    const [x, y] = location.split(",").map(Number) as [number, number];
    return draft.rows[y]?.[x] === "#" ? location : null;
}

export function getActiveAreaCell(
    ctx: Pick<EditorContext, "tool" | "selectedArea" | "draft">,
): string | null {
    if (ctx.tool !== "area") return null;
    return isActiveCell(ctx.draft, ctx.selectedArea);
}

export function getAreaTypingTarget(
    ctx: Pick<EditorContext, "tool" | "selectedArea" | "hoveredCell" | "draft">,
): string | null {
    if (ctx.tool !== "area") return null;
    return isActiveCell(ctx.draft, ctx.hoveredCell) ?? isActiveCell(ctx.draft, ctx.selectedArea);
}

export function validateDraft(d: Draft): string | null {
    if (!d.rows.join("").includes("#")) return "盤面至少要有一格";
    if (d.pool && !d.shapes.length) return "請加入形狀，或關閉形狀池";
    return null;
}

export function hasGlobalRules(d: Draft): boolean {
    return Boolean(
        d.limit ||
        d.rectangle ||
        d.match ||
        d.mismatch ||
        d.mixing ||
        d.differentiation ||
        d.loopPattern ||
        d.brickPattern ||
        d.solitary ||
        d.pool ||
        d.shapes.length,
    );
}

function withDraft(
    ctx: EditorContext,
    next: Draft,
    pushHistory = true,
    extra?: Partial<EditorContext>,
): EditorContext {
    const past = pushHistory ? [...ctx.past.slice(-99), ctx.draft] : ctx.past;
    let selectedArea =
        extra && "selectedArea" in extra ? (extra.selectedArea ?? null) : ctx.selectedArea;
    if (selectedArea && !isActiveCell(next, selectedArea)) selectedArea = null;
    return {
        ...ctx,
        ...extra,
        draft: next,
        past,
        future: [],
        selectedArea,
        answer: null,
        busy: false,
        error: "",
        notice: extra && "notice" in extra ? (extra.notice ?? "") : "",
    };
}

export function createEditorStore(initialDraft: Draft = fromJSON(mixed)) {
    return createStore({
        context: {
            draft: initialDraft,
            past: [],
            future: [],
            tool: "cell",
            lastRose: "red",
            differenceValue: 1,
            compass: { Right: 2 },
            towerCount: 2,
            pattern: "corner",
            lastPiece: null,
            areaValue: 3,
            selectedArea: null,
            hoveredCell: null,
            areaTyping: { digits: "", time: 0, cell: null },
            answer: null,
            busy: false,
            error: "",
            notice: "",
            settingsOpen: false,
            view: defaultView,
        } as EditorContext,
        on: {
            selectTool: (ctx, event: { tool: Tool }): EditorContext => ({
                ...ctx,
                tool: event.tool,
                lastRose: isRose(event.tool) ? event.tool : ctx.lastRose,
                selectedArea: event.tool === "area" ? ctx.selectedArea : null,
                areaTyping:
                    event.tool === "area" ? ctx.areaTyping : { digits: "", time: 0, cell: null },
                answer: null,
                busy: false,
                error: "",
                notice: "",
            }),
            setDifference: (ctx, event: { value: number }): EditorContext => ({
                ...ctx,
                differenceValue: Math.min(4096, Math.max(0, event.value)),
            }),
            setTowerCount: (ctx, event: { count: number }): EditorContext => ({
                ...ctx,
                towerCount: event.count,
            }),
            applyTower: (
                ctx,
                event: { key: string; erase: boolean; pushHistory: boolean },
            ): EditorContext => {
                const towers = { ...ctx.draft.towers };
                if (event.erase) {
                    if (!(event.key in towers)) return ctx;
                    delete towers[event.key];
                } else {
                    if (towers[event.key] === ctx.towerCount) return ctx;
                    towers[event.key] = ctx.towerCount;
                }
                return withDraft(ctx, { ...ctx.draft, towers }, event.pushHistory);
            },
            setPattern: (ctx, event: { pattern: Pattern }): EditorContext => ({
                ...ctx,
                pattern: event.pattern,
            }),
            setCompass: (ctx, event: { counts: CompassCounts }): EditorContext => ({
                ...ctx,
                compass: event.counts,
            }),
            setAreaValue: (ctx, event: { value: number }): EditorContext => ({
                ...ctx,
                areaValue: Math.min(4096, Math.max(1, event.value)),
                areaTyping: { digits: "", time: 0, cell: null },
            }),
            stepArea: (ctx, event: { delta: 1 | -1 }): EditorContext => ({
                ...ctx,
                areaValue: stepAreaValue(ctx.areaValue, getMaxArea(ctx.draft), event.delta),
                areaTyping: { digits: "", time: 0, cell: null },
            }),
            cycleVariant: (ctx, event: { delta: 1 | -1 }): EditorContext => {
                if (ctx.busy || ctx.answer) return ctx;
                if (ctx.tool === "area") {
                    return {
                        ...ctx,
                        areaValue: stepAreaValue(ctx.areaValue, getMaxArea(ctx.draft), event.delta),
                        areaTyping: { digits: "", time: 0, cell: null },
                    };
                }
                if (ctx.tool === "difference")
                    return {
                        ...ctx,
                        differenceValue: Math.min(
                            4096,
                            Math.max(0, ctx.differenceValue + event.delta),
                        ),
                    };
                if (ctx.tool === "watchtower")
                    return { ...ctx, towerCount: ((ctx.towerCount + event.delta + 3) % 4) + 1 };
                const next = cycleToolVariant(ctx.tool, ctx.pattern, event.delta);
                if (!next) return ctx;
                return {
                    ...ctx,
                    tool: next.tool,
                    lastRose: isRose(next.tool) ? next.tool : ctx.lastRose,
                    pattern: next.pattern,
                };
            },
            selectAreaCell: (ctx, event: { location: string | null }): EditorContext => ({
                ...ctx,
                selectedArea: event.location,
                areaTyping: { digits: "", time: 0, cell: null },
            }),
            setHoveredCell: (ctx, event: { location: string | null }): EditorContext =>
                ctx.hoveredCell === event.location ? ctx : { ...ctx, hoveredCell: event.location },
            toggleCell: (
                ctx,
                event: { x: number; y: number; on: boolean; pushHistory: boolean },
            ): EditorContext => {
                const w = ctx.draft.rows[0]!.length;
                const h = ctx.draft.rows.length;
                return withDraft(
                    ctx,
                    resize(ctx.draft, w, h, { x: event.x, y: event.y, on: event.on }),
                    event.pushHistory,
                );
            },
            applyEdgeMark: (
                ctx,
                event: { key: string; erase: boolean; pushHistory: boolean },
            ): EditorContext => {
                const nextMarks = { ...ctx.draft.marks };
                if (event.erase) {
                    if (!(event.key in nextMarks)) return ctx;
                    delete nextMarks[event.key];
                } else if (isMark(ctx.tool) || ctx.tool === "difference") {
                    const mark = ctx.tool === "difference" ? ctx.differenceValue : ctx.tool;
                    if (nextMarks[event.key] === mark) return ctx;
                    nextMarks[event.key] = mark;
                } else {
                    return ctx;
                }
                return withDraft(ctx, { ...ctx.draft, marks: nextMarks }, event.pushHistory);
            },
            applyCellSymbol: (
                ctx,
                event: { location: string; erase: boolean; pushHistory: boolean },
            ): EditorContext => {
                const { location, erase, pushHistory } = event;
                const { draft, tool, areaValue, pattern, selectedArea } = ctx;
                const rose = isRose(tool);
                if (erase) {
                    if (
                        !(location in draft.compasses) &&
                        !(location in draft.areas) &&
                        !(location in draft.fences) &&
                        !(location in draft.pieces) &&
                        !(location in draft.roses)
                    ) {
                        return ctx;
                    }
                }
                if (tool === "area" && !erase) {
                    if (
                        draft.areas[location] === areaValue &&
                        !draft.roses[location] &&
                        !draft.pieces[location] &&
                        !draft.fences[location]
                    ) {
                        return {
                            ...ctx,
                            selectedArea: location,
                            areaTyping: { digits: "", time: 0, cell: null },
                        };
                    }
                }
                const compasses = { ...draft.compasses };
                if (tool === "compass" && !erase) compasses[location] = ctx.compass;
                else delete compasses[location];
                const areas = { ...draft.areas };
                if (tool === "area" && !erase) areas[location] = areaValue;
                else delete areas[location];
                const fences = { ...draft.fences };
                if (tool === "palisade" && !erase) fences[location] = pattern;
                else delete fences[location];
                const pieces = { ...draft.pieces };
                delete pieces[location];
                const roses = { ...draft.roses };
                if (erase || tool === "compass" || tool === "palisade" || tool === "area")
                    delete roses[location];
                else if (rose) roses[location] = tool;

                const nextSelectedArea =
                    tool === "area" && !erase
                        ? location
                        : erase && selectedArea === location
                          ? null
                          : selectedArea;
                const nextTyping =
                    (tool === "area" && !erase) || (erase && selectedArea === location)
                        ? { digits: "", time: 0, cell: null }
                        : ctx.areaTyping;

                return withDraft(
                    ctx,
                    { ...draft, roses, pieces, fences, areas, compasses },
                    pushHistory,
                    {
                        selectedArea: nextSelectedArea,
                        areaTyping: nextTyping,
                    },
                );
            },
            setPiece: (ctx, event: { location: string; shape: string[] }): EditorContext => {
                const { location, shape } = event;
                const roses = { ...ctx.draft.roses };
                delete roses[location];
                const compasses = { ...ctx.draft.compasses };
                const fences = { ...ctx.draft.fences };
                delete compasses[location];
                delete fences[location];
                const areas = { ...ctx.draft.areas };
                delete areas[location];
                return withDraft(
                    ctx,
                    {
                        ...ctx.draft,
                        roses,
                        compasses,
                        fences,
                        areas,
                        pieces: { ...ctx.draft.pieces, [location]: shape },
                    },
                    true,
                    { lastPiece: shape },
                );
            },
            deletePiece: (ctx, event: { location: string }): EditorContext => {
                if (!(event.location in ctx.draft.pieces)) return ctx;
                const pieces = { ...ctx.draft.pieces };
                delete pieces[event.location];
                return withDraft(ctx, { ...ctx.draft, pieces }, true);
            },
            typeAreaDigit: (ctx, event: { digit: string; now: number }): EditorContext => {
                if (ctx.busy || ctx.answer || ctx.tool !== "area") return ctx;
                const targetCell = getAreaTypingTarget(ctx);
                const continuing =
                    ctx.areaTyping.digits.length > 0 &&
                    ctx.areaTyping.cell === targetCell &&
                    event.now - ctx.areaTyping.time <= 700;
                const next = appendAreaDigit(continuing ? ctx.areaTyping.digits : "", event.digit);
                if (!next) return ctx;
                const areaTyping = { digits: next.digits, time: event.now, cell: targetCell };
                if (!targetCell) {
                    return { ...ctx, areaValue: next.value, areaTyping };
                }
                const roses = { ...ctx.draft.roses };
                const pieces = { ...ctx.draft.pieces };
                const compasses = { ...ctx.draft.compasses };
                const fences = { ...ctx.draft.fences };
                delete roses[targetCell];
                delete pieces[targetCell];
                delete compasses[targetCell];
                delete fences[targetCell];
                return withDraft(
                    ctx,
                    {
                        ...ctx.draft,
                        roses,
                        pieces,
                        compasses,
                        fences,
                        areas: { ...ctx.draft.areas, [targetCell]: next.value },
                    },
                    !continuing,
                    { areaValue: next.value, selectedArea: targetCell, areaTyping },
                );
            },
            backspaceArea: (
                ctx,
                event: { key: "Backspace" | "Delete"; now: number },
            ): EditorContext => {
                if (ctx.busy || ctx.answer || ctx.tool !== "area") return ctx;
                const activeCell = getAreaTypingTarget(ctx);
                if (!activeCell || ctx.draft.areas[activeCell] === undefined) return ctx;
                if (
                    event.key === "Backspace" &&
                    ctx.areaTyping.digits.length > 1 &&
                    ctx.areaTyping.cell === activeCell &&
                    event.now - ctx.areaTyping.time <= 1500
                ) {
                    const trimmed = ctx.areaTyping.digits.slice(0, -1);
                    const value = Number(trimmed);
                    return withDraft(
                        ctx,
                        { ...ctx.draft, areas: { ...ctx.draft.areas, [activeCell]: value } },
                        false,
                        {
                            areaValue: value,
                            selectedArea: activeCell,
                            areaTyping: { digits: trimmed, time: event.now, cell: activeCell },
                        },
                    );
                }
                const areas = { ...ctx.draft.areas };
                delete areas[activeCell];
                return withDraft(ctx, { ...ctx.draft, areas }, true, {
                    selectedArea: activeCell,
                    areaTyping: { digits: "", time: 0, cell: null },
                });
            },
            moveSelectedArea: (ctx, event: { dx: number; dy: number }): EditorContext => {
                if (ctx.busy || ctx.answer || ctx.tool !== "area") return ctx;
                const activeCell = getActiveAreaCell(ctx);
                if (!activeCell) return ctx;
                const next = moveActiveCell(ctx.draft.rows, activeCell, event.dx, event.dy);
                if (!next) return ctx;
                return {
                    ...ctx,
                    selectedArea: next,
                    hoveredCell: null,
                    areaTyping: { digits: "", time: 0, cell: null },
                };
            },
            resizeBoard: (ctx, event: { width: number; height: number }): EditorContext =>
                withDraft(ctx, resize(ctx.draft, event.width, event.height), true),
            expandBoardSide: (ctx, event: { side: BoardSide; delta: 1 | -1 }): EditorContext => {
                const next = expandSide(ctx.draft, event.side, event.delta);
                if (next === ctx.draft) return ctx;
                return withDraft(ctx, next, true);
            },
            setLimit: (ctx, event: { limit: Draft["limit"] }): EditorContext =>
                withDraft(ctx, { ...ctx.draft, limit: event.limit }, true),
            setRectangle: (ctx, event: { rectangle: Draft["rectangle"] }): EditorContext =>
                withDraft(ctx, { ...ctx.draft, rectangle: event.rectangle }, true),
            toggleRule: (
                ctx,
                event: {
                    rule:
                        | "match"
                        | "mismatch"
                        | "mixing"
                        | "differentiation"
                        | "loopPattern"
                        | "brickPattern"
                        | "solitary"
                        | "pool";
                },
            ): EditorContext =>
                withDraft(ctx, { ...ctx.draft, [event.rule]: !ctx.draft[event.rule] }, true),
            setShapes: (ctx, event: { shapes: string[][] }): EditorContext =>
                withDraft(ctx, { ...ctx.draft, shapes: event.shapes }, true),
            removePoolShape: (ctx, event: { index: number }): EditorContext =>
                withDraft(
                    ctx,
                    { ...ctx.draft, shapes: ctx.draft.shapes.filter((_, i) => i !== event.index) },
                    true,
                ),
            clearGlobalRules: (ctx): EditorContext =>
                withDraft(
                    ctx,
                    {
                        ...ctx.draft,
                        limit: null,
                        rectangle: null,
                        match: false,
                        mismatch: false,
                        mixing: false,
                        differentiation: false,
                        loopPattern: false,
                        brickPattern: false,
                        solitary: false,
                        pool: false,
                        shapes: [],
                    },
                    true,
                ),
            newBoard: (ctx): EditorContext =>
                withDraft(
                    ctx,
                    {
                        ...ctx.draft,
                        rows: ctx.draft.rows.map((r) => "#".repeat(r.length)),
                        marks: {},
                        towers: {},
                        roses: {},
                        areas: {},
                        compasses: {},
                        fences: {},
                        pieces: {},
                        pool: false,
                        match: false,
                        mismatch: false,
                        mixing: false,
                        differentiation: false,
                        loopPattern: false,
                        brickPattern: false,
                        solitary: false,
                        rectangle: null,
                        shapes: [],
                        limit: null,
                    },
                    true,
                    {
                        selectedArea: null,
                        areaTyping: { digits: "", time: 0, cell: null },
                        view: defaultView,
                        notice: "已建立新盤面（Ctrl+Z 可復原）",
                    },
                ),
            loadSample: (ctx, event?: { data?: unknown; name?: string }): EditorContext =>
                withDraft(ctx, fromJSON(event?.data ?? mixed), true, {
                    selectedArea: null,
                    areaTyping: { digits: "", time: 0, cell: null },
                    view: defaultView,
                    notice: event?.name ? `已載入範例：${event.name}` : "",
                }),
            importDraft: (ctx, event: { draft: Draft; notice?: string }): EditorContext =>
                withDraft(ctx, event.draft, true, {
                    selectedArea: null,
                    areaTyping: { digits: "", time: 0, cell: null },
                    view: defaultView,
                    notice: event.notice ?? "",
                }),
            clearMarks: (ctx): EditorContext =>
                withDraft(
                    ctx,
                    {
                        ...ctx.draft,
                        marks: {},
                        towers: {},
                        roses: {},
                        areas: {},
                        compasses: {},
                        fences: {},
                        pieces: {},
                    },
                    true,
                    {
                        selectedArea: null,
                        areaTyping: { digits: "", time: 0, cell: null },
                        notice: "已清除所有標記（Ctrl+Z 可復原）",
                    },
                ),
            undo: (ctx): EditorContext => {
                if (!ctx.past.length) return ctx;
                const previous = ctx.past.at(-1)!;
                return {
                    ...ctx,
                    draft: previous,
                    past: ctx.past.slice(0, -1),
                    future: [...ctx.future, ctx.draft],
                    answer: null,
                    busy: false,
                    error: "",
                    notice: "",
                };
            },
            redo: (ctx): EditorContext => {
                if (!ctx.future.length) return ctx;
                const next = ctx.future.at(-1)!;
                return {
                    ...ctx,
                    draft: next,
                    past: [...ctx.past, ctx.draft],
                    future: ctx.future.slice(0, -1),
                    answer: null,
                    busy: false,
                    error: "",
                    notice: "",
                };
            },
            setError: (ctx, event: { error: string }): EditorContext => ({
                ...ctx,
                error: event.error,
                notice: "",
            }),
            setNotice: (ctx, event: { notice: string }): EditorContext => ({
                ...ctx,
                notice: event.notice,
                error: "",
            }),
            solveStarted: (ctx): EditorContext => ({
                ...ctx,
                busy: true,
                answer: null,
                error: "",
                notice: "",
            }),
            solveSucceeded: (ctx, event: { answer: SolveResult }): EditorContext => ({
                ...ctx,
                busy: false,
                answer: event.answer,
                error: "",
                notice: "",
            }),
            solveFailed: (ctx, event: { error: string }): EditorContext => ({
                ...ctx,
                busy: false,
                answer: null,
                error: event.error,
                notice: "",
            }),
            resetSolve: (ctx): EditorContext => ({
                ...ctx,
                busy: false,
                answer: null,
                error: "",
                notice: "",
            }),
            toggleSettings: (ctx): EditorContext => ({
                ...ctx,
                settingsOpen: !ctx.settingsOpen,
            }),
            setSettingsOpen: (ctx, event: { open: boolean }): EditorContext => ({
                ...ctx,
                settingsOpen: event.open,
            }),
            setView: (ctx, event: { view: BoardView }): EditorContext => ({
                ...ctx,
                view: {
                    zoom: Math.min(4, Math.max(0.5, event.view.zoom)),
                    panX: event.view.panX,
                    panY: event.view.panY,
                },
            }),
            resetView: (ctx): EditorContext => ({
                ...ctx,
                view: defaultView,
            }),
        },
    });
}

export const editorStore = createEditorStore(loadSavedDraft());

let activeWorker: Worker | null = null;
let lastSavedDraft: Draft | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let lastNotice = "";

editorStore.subscribe((snapshot) => {
    const ctx = snapshot.context;
    if (!ctx.busy && activeWorker) {
        activeWorker.terminate();
        activeWorker = null;
    }
    const storage = getStorage();
    if (storage && ctx.draft !== lastSavedDraft) {
        lastSavedDraft = ctx.draft;
        try {
            storage.setItem(STORAGE_KEY, JSON.stringify(toJSON(ctx.draft)));
        } catch {
            // Ignore storage quota errors
        }
    }
    if (ctx.notice !== lastNotice) {
        lastNotice = ctx.notice;
        if (noticeTimer) {
            clearTimeout(noticeTimer);
            noticeTimer = null;
        }
        if (ctx.notice) {
            noticeTimer = setTimeout(() => {
                if (editorStore.get().context.notice === lastNotice) {
                    editorStore.trigger.setNotice({ notice: "" });
                }
            }, 2600);
        }
    }
});

export function runSolver() {
    const ctx = editorStore.get().context;
    if (ctx.busy || ctx.answer) {
        editorStore.trigger.resetSolve();
        return;
    }
    const problem = validateDraft(ctx.draft);
    if (problem) {
        editorStore.trigger.setError({ error: problem });
        return;
    }
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    activeWorker = w;
    editorStore.trigger.solveStarted();
    w.onmessage = ({ data }) => {
        if (activeWorker !== w) return;
        activeWorker = null;
        w.terminate();
        if (data.error) editorStore.trigger.solveFailed({ error: data.error });
        else editorStore.trigger.solveSucceeded({ answer: data });
    };
    w.onerror = () => {
        if (activeWorker !== w) return;
        activeWorker = null;
        w.terminate();
        editorStore.trigger.solveFailed({ error: "無法執行求解器" });
    };
    w.postMessage(toJSON(ctx.draft));
}

export function exportDraftJSON() {
    const ctx = editorStore.get().context;
    const problem = validateDraft(ctx.draft);
    if (problem) {
        editorStore.trigger.setError({ error: problem });
        return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
        new Blob([JSON.stringify(toJSON(ctx.draft), null, 2)], { type: "application/json" }),
    );
    a.download = "glimmith.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function copyDraftJSON() {
    const ctx = editorStore.get().context;
    const problem = validateDraft(ctx.draft);
    if (problem) {
        editorStore.trigger.setError({ error: problem });
        return;
    }
    try {
        await navigator.clipboard.writeText(JSON.stringify(toJSON(ctx.draft), null, 2));
        editorStore.trigger.setNotice({ notice: "已複製 JSON 到剪貼簿" });
    } catch {
        editorStore.trigger.setError({ error: "無法寫入剪貼簿" });
    }
}

export function importDraftText(text: string, source = "匯入") {
    try {
        editorStore.trigger.importDraft({
            draft: fromJSON(JSON.parse(text)),
            notice: `已從${source}載入盤面`,
        });
    } catch (err) {
        editorStore.trigger.setError({
            error: "匯入失敗 · " + String(err).slice(0, 120),
        });
    }
}
