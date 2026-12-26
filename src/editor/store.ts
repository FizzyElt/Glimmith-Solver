import { createStore } from "@xstate/store-react";

import type { Pattern } from "../rules/palisade.ts";
import type { solve } from "../solver.ts";
import type { Draft, Tool } from "./model.ts";

import mixed from "../../fixtures/mixed.json" with { type: "json" };
import {
    appendAreaDigit,
    cycleToolVariant,
    fromJSON,
    moveActiveCell,
    resize,
    stepAreaValue,
    toJSON,
} from "./model.ts";
import { isRose } from "./roses.ts";

export type SolveResult = ReturnType<typeof solve>;

export interface EditorContext {
    draft: Draft;
    past: Draft[];
    future: Draft[];
    tool: Tool;
    pattern: Pattern;
    areaValue: number;
    selectedArea: string | null;
    areaTyping: { digits: string; time: number };
    answer: SolveResult | null;
    busy: boolean;
    error: string;
    settingsOpen: boolean;
}

export function getMaxArea(draft: Draft): number {
    return Math.max(1, draft.rows.join("").replaceAll(".", "").length);
}

export function getActiveAreaCell(ctx: Pick<EditorContext, "tool" | "selectedArea" | "draft">): string | null {
    if (ctx.tool !== "area" || !ctx.selectedArea) return null;
    const [x, y] = ctx.selectedArea.split(",").map(Number) as [number, number];
    return ctx.draft.rows[y]?.[x] === "#" ? ctx.selectedArea : null;
}

export function validateDraft(d: Draft): string | null {
    if (!d.rows.join("").includes("#")) return "盤面至少要有一格";
    if (d.pool && !d.shapes.length) return "請加入形狀，或關閉形狀池";
    return null;
}

export function hasGlobalRules(d: Draft): boolean {
    return Boolean(d.limit || d.rectangle || d.mismatch || d.mixing || d.differentiation || d.solitary || d.pool || d.shapes.length);
}

function withDraft(
    ctx: EditorContext,
    next: Draft,
    pushHistory = true,
    extra?: Partial<EditorContext>,
): EditorContext {
    const past = pushHistory ? [...ctx.past.slice(-99), ctx.draft] : ctx.past;
    let selectedArea = extra && "selectedArea" in extra ? (extra.selectedArea ?? null) : ctx.selectedArea;
    if (selectedArea) {
        const [x, y] = selectedArea.split(",").map(Number) as [number, number];
        if (next.rows[y]?.[x] !== "#") selectedArea = null;
    }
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
    };
}

export function createEditorStore(initialDraft: Draft = fromJSON(mixed)) {
    return createStore({
        context: {
            draft: initialDraft,
            past: [],
            future: [],
            tool: "cell",
            pattern: "corner",
            areaValue: 3,
            selectedArea: null,
            areaTyping: { digits: "", time: 0 },
            answer: null,
            busy: false,
            error: "",
            settingsOpen: false,
        } as EditorContext,
        on: {
            selectTool: (ctx, event: { tool: Tool }): EditorContext => ({
                ...ctx,
                tool: event.tool,
                selectedArea: event.tool === "area" ? ctx.selectedArea : null,
                areaTyping: event.tool === "area" ? ctx.areaTyping : { digits: "", time: 0 },
                answer: null,
                busy: false,
                error: "",
            }),
            setPattern: (ctx, event: { pattern: Pattern }): EditorContext => ({
                ...ctx,
                pattern: event.pattern,
            }),
            setAreaValue: (ctx, event: { value: number }): EditorContext => ({
                ...ctx,
                areaValue: Math.min(4096, Math.max(1, event.value)),
                areaTyping: { digits: "", time: 0 },
            }),
            stepArea: (ctx, event: { delta: 1 | -1 }): EditorContext => ({
                ...ctx,
                areaValue: stepAreaValue(ctx.areaValue, getMaxArea(ctx.draft), event.delta),
                areaTyping: { digits: "", time: 0 },
            }),
            cycleVariant: (ctx, event: { delta: 1 | -1 }): EditorContext => {
                if (ctx.busy || ctx.answer) return ctx;
                if (ctx.tool === "area") {
                    return {
                        ...ctx,
                        areaValue: stepAreaValue(ctx.areaValue, getMaxArea(ctx.draft), event.delta),
                        areaTyping: { digits: "", time: 0 },
                    };
                }
                const next = cycleToolVariant(ctx.tool, ctx.pattern, event.delta);
                if (!next) return ctx;
                return {
                    ...ctx,
                    tool: next.tool,
                    pattern: next.pattern,
                };
            },
            selectAreaCell: (ctx, event: { location: string | null }): EditorContext => ({
                ...ctx,
                selectedArea: event.location,
                areaTyping: { digits: "", time: 0 },
            }),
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
                    delete nextMarks[event.key];
                } else if (
                    ctx.tool === "Separated" ||
                    ctx.tool === "Joined" ||
                    ctx.tool === "Twins" ||
                    ctx.tool === "AntiTwins"
                ) {
                    nextMarks[event.key] = ctx.tool;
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
                            areaTyping: { digits: "", time: 0 },
                        };
                    }
                }
                const areas = { ...draft.areas };
                if (tool === "area" && !erase) areas[location] = areaValue;
                else delete areas[location];
                const fences = { ...draft.fences };
                if (tool === "palisade" && !erase) fences[location] = pattern;
                else delete fences[location];
                const pieces = { ...draft.pieces };
                delete pieces[location];
                const roses = { ...draft.roses };
                if (erase || tool === "palisade" || tool === "area") delete roses[location];
                else if (rose) roses[location] = tool;

                const nextSelectedArea =
                    tool === "area" && !erase
                        ? location
                        : erase && selectedArea === location
                          ? null
                          : selectedArea;
                const nextTyping =
                    (tool === "area" && !erase) || (erase && selectedArea === location)
                        ? { digits: "", time: 0 }
                        : ctx.areaTyping;

                return withDraft(
                    ctx,
                    { ...draft, roses, pieces, fences, areas },
                    pushHistory,
                    { selectedArea: nextSelectedArea, areaTyping: nextTyping },
                );
            },
            setPiece: (ctx, event: { location: string; shape: string[] }): EditorContext => {
                const { location, shape } = event;
                const roses = { ...ctx.draft.roses };
                delete roses[location];
                const fences = { ...ctx.draft.fences };
                delete fences[location];
                const areas = { ...ctx.draft.areas };
                delete areas[location];
                return withDraft(
                    ctx,
                    {
                        ...ctx.draft,
                        roses,
                        fences,
                        areas,
                        pieces: { ...ctx.draft.pieces, [location]: shape },
                    },
                    true,
                );
            },
            typeAreaDigit: (ctx, event: { digit: string; now: number }): EditorContext => {
                if (ctx.busy || ctx.answer || ctx.tool !== "area") return ctx;
                const continuing =
                    ctx.areaTyping.digits.length > 0 && event.now - ctx.areaTyping.time <= 700;
                const next = appendAreaDigit(
                    continuing ? ctx.areaTyping.digits : "",
                    event.digit,
                );
                if (!next) return ctx;
                const areaTyping = { digits: next.digits, time: event.now };
                const activeCell = getActiveAreaCell(ctx);
                if (!activeCell) {
                    return { ...ctx, areaValue: next.value, areaTyping };
                }
                const roses = { ...ctx.draft.roses };
                const pieces = { ...ctx.draft.pieces };
                const fences = { ...ctx.draft.fences };
                delete roses[activeCell];
                delete pieces[activeCell];
                delete fences[activeCell];
                return withDraft(
                    ctx,
                    {
                        ...ctx.draft,
                        roses,
                        pieces,
                        fences,
                        areas: { ...ctx.draft.areas, [activeCell]: next.value },
                    },
                    !continuing,
                    { areaValue: next.value, areaTyping },
                );
            },
            backspaceArea: (
                ctx,
                event: { key: "Backspace" | "Delete"; now: number },
            ): EditorContext => {
                if (ctx.busy || ctx.answer || ctx.tool !== "area") return ctx;
                const activeCell = getActiveAreaCell(ctx);
                if (!activeCell || ctx.draft.areas[activeCell] === undefined) return ctx;
                if (
                    event.key === "Backspace" &&
                    ctx.areaTyping.digits.length > 1 &&
                    event.now - ctx.areaTyping.time <= 1500
                ) {
                    const trimmed = ctx.areaTyping.digits.slice(0, -1);
                    const value = Number(trimmed);
                    return withDraft(
                        ctx,
                        { ...ctx.draft, areas: { ...ctx.draft.areas, [activeCell]: value } },
                        false,
                        { areaValue: value, areaTyping: { digits: trimmed, time: event.now } },
                    );
                }
                const areas = { ...ctx.draft.areas };
                delete areas[activeCell];
                return withDraft(ctx, { ...ctx.draft, areas }, true, {
                    areaTyping: { digits: "", time: 0 },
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
                    areaTyping: { digits: "", time: 0 },
                };
            },
            resizeBoard: (ctx, event: { width: number; height: number }): EditorContext =>
                withDraft(ctx, resize(ctx.draft, event.width, event.height), true),
            setLimit: (ctx, event: { limit: Draft["limit"] }): EditorContext =>
                withDraft(ctx, { ...ctx.draft, limit: event.limit }, true),
            setRectangle: (ctx, event: { rectangle: Draft["rectangle"] }): EditorContext =>
                withDraft(ctx, { ...ctx.draft, rectangle: event.rectangle }, true),
            toggleRule: (
                ctx,
                event: { rule: "mismatch" | "mixing" | "differentiation" | "solitary" | "pool" },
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
                        mismatch: false,
                        mixing: false,
                        differentiation: false,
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
                        roses: {},
                        areas: {},
                        fences: {},
                        pieces: {},
                        pool: false,
                        mismatch: false,
                        mixing: false,
                        differentiation: false,
                        solitary: false,
                        rectangle: null,
                        shapes: [],
                        limit: null,
                    },
                    true,
                    { selectedArea: null, areaTyping: { digits: "", time: 0 } },
                ),
            loadSample: (ctx): EditorContext =>
                withDraft(ctx, fromJSON(mixed), true, {
                    selectedArea: null,
                    areaTyping: { digits: "", time: 0 },
                }),
            importDraft: (ctx, event: { draft: Draft }): EditorContext =>
                withDraft(ctx, event.draft, true, {
                    selectedArea: null,
                    areaTyping: { digits: "", time: 0 },
                }),
            clearMarks: (ctx): EditorContext =>
                withDraft(
                    ctx,
                    {
                        ...ctx.draft,
                        marks: {},
                        roses: {},
                        areas: {},
                        fences: {},
                        pieces: {},
                    },
                    true,
                    { selectedArea: null, areaTyping: { digits: "", time: 0 } },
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
                };
            },
            setError: (ctx, event: { error: string }): EditorContext => ({
                ...ctx,
                error: event.error,
            }),
            solveStarted: (ctx): EditorContext => ({
                ...ctx,
                busy: true,
                answer: null,
                error: "",
            }),
            solveSucceeded: (ctx, event: { answer: SolveResult }): EditorContext => ({
                ...ctx,
                busy: false,
                answer: event.answer,
                error: "",
            }),
            solveFailed: (ctx, event: { error: string }): EditorContext => ({
                ...ctx,
                busy: false,
                answer: null,
                error: event.error,
            }),
            resetSolve: (ctx): EditorContext => ({
                ...ctx,
                busy: false,
                answer: null,
                error: "",
            }),
            toggleSettings: (ctx): EditorContext => ({
                ...ctx,
                settingsOpen: !ctx.settingsOpen,
            }),
            setSettingsOpen: (ctx, event: { open: boolean }): EditorContext => ({
                ...ctx,
                settingsOpen: event.open,
            }),
        },
    });
}

export const editorStore = createEditorStore();

let activeWorker: Worker | null = null;

editorStore.subscribe((snapshot) => {
    if (!snapshot.context.busy && activeWorker) {
        activeWorker.terminate();
        activeWorker = null;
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
