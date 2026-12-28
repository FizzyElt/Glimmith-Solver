import { useEffect, type Dispatch, type SetStateAction } from "react";

import { findExactPublicIdMatches, normalizeQuery } from "../puzzle-catalog.ts";
import { isEditingText } from "./events.ts";
import { importPuzzleEntry, type PuzzleCatalogState } from "./IdImport.tsx";
import { canCycleTool, type Tool } from "./model.ts";
import { isRose } from "./roses.ts";
import {
    editorStore,
    getActiveAreaCell,
    getAreaTypingTarget,
    importDraftText,
    runSolver,
} from "./store.ts";

type SetOpen = Dispatch<SetStateAction<boolean>>;

export function useEditorShortcuts(
    catalog: PuzzleCatalogState,
    shortcuts: ReadonlyMap<string, Tool | "rose">,
    setSamplesOpen: SetOpen,
    setIdImportOpen: SetOpen,
) {
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.altKey || document.querySelector("dialog[open]")) return;
            if (isEditingText(e.target)) return;

            if (e.ctrlKey || e.metaKey) {
                const lower = e.key.toLowerCase();
                if (lower === "z") {
                    e.preventDefault();
                    if (e.shiftKey) editorStore.trigger.redo();
                    else editorStore.trigger.undo();
                } else if (lower === "y") {
                    e.preventDefault();
                    editorStore.trigger.redo();
                } else if (lower === "k" && catalog.available) {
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

            const shortcut = shortcuts.get(e.key.toUpperCase());
            if (shortcut) {
                e.preventDefault();
                if (shortcut === "rose") {
                    if (isRose(ctx.tool)) editorStore.trigger.cycleVariant({ delta: 1 });
                    else editorStore.trigger.selectTool({ tool: ctx.lastRose });
                } else {
                    let tool: Tool = shortcut;
                    if (shortcut === "Twins" && ctx.tool === "Twins") tool = "AntiTwins";
                    if (shortcut === "Greater" && ctx.tool === "Greater") tool = "Less";
                    editorStore.trigger.selectTool({ tool });
                }
                return;
            }
            if (ctx.tool === "difference" && /^[0-9]$/.test(e.key)) {
                e.preventDefault();
                editorStore.trigger.setDifference({ value: Number(e.key) });
                return;
            }
            if (ctx.tool === "watchtower" && /^[1-4]$/.test(e.key)) {
                e.preventDefault();
                editorStore.trigger.setTowerCount({ count: Number(e.key) });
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
            if (isEditingText(e.target)) return;
            const text = e.clipboardData?.getData("text")?.trim();
            if (!text) return;
            if (text.startsWith("{")) {
                e.preventDefault();
                importDraftText(text, "剪貼簿");
                return;
            }
            if (import.meta.env.DEV && catalog.available) {
                const norm = normalizeQuery(text);
                if (/^\d{5}$/.test(norm)) {
                    const exact = findExactPublicIdMatches(catalog.entries, norm);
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

        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("paste", onPaste);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("paste", onPaste);
        };
    }, [catalog, shortcuts, setSamplesOpen, setIdImportOpen]);
}
