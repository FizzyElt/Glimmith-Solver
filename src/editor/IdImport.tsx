import * as stylex from "@stylexjs/stylex";
import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
    findExactPublicIdMatches,
    formatEntryLabel,
    normalizeQuery,
    searchPuzzleCatalog,
    type PuzzleCatalogEntry,
} from "../puzzle-catalog.ts";
import { editorStore, importDraftText } from "./store.ts";
import { s } from "./styles.ts";

export interface PuzzleCatalogState {
    available: boolean;
    entries: PuzzleCatalogEntry[];
}

interface CatalogResponse {
    available?: unknown;
    entries?: unknown;
}

const emptyCatalog: PuzzleCatalogState = { available: false, entries: [] };
let cachedCatalog: PuzzleCatalogState | null = null;
let catalogPromise: Promise<PuzzleCatalogState> | null = null;

function fetchCatalog(): Promise<PuzzleCatalogState> {
    if (!import.meta.env.DEV) return Promise.resolve(emptyCatalog);
    if (cachedCatalog) return Promise.resolve(cachedCatalog);
    if (!catalogPromise) {
        catalogPromise = fetch("/__puzzles/catalog.json")
            .then(async (res) => {
                if (!res.ok) return emptyCatalog;
                const data = (await res.json()) as CatalogResponse;
                if (data.available !== true || !Array.isArray(data.entries)) return emptyCatalog;
                return {
                    available: data.entries.length > 0,
                    entries: data.entries as PuzzleCatalogEntry[],
                };
            })
            .catch(() => emptyCatalog)
            .then((result) => {
                cachedCatalog = result;
                return result;
            });
    }
    return catalogPromise;
}

export function usePuzzleCatalog(): PuzzleCatalogState {
    const [catalog, setCatalog] = useState<PuzzleCatalogState>(cachedCatalog ?? emptyCatalog);

    useEffect(() => {
        if (!import.meta.env.DEV || cachedCatalog) return;
        let cancelled = false;
        void fetchCatalog().then((result) => {
            if (!cancelled) setCatalog(result);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    return catalog;
}

export async function importPuzzleEntry(entry: PuzzleCatalogEntry): Promise<boolean> {
    try {
        const url = "/__puzzles/solver/" + entry.solverPath.split("/").map(encodeURIComponent).join("/");
        const res = await fetch(url);
        if (!res.ok) {
            editorStore.trigger.setError({
                error: `找不到題目檔案 · ${formatEntryLabel(entry)}`,
            });
            return false;
        }
        const text = await res.text();
        importDraftText(text, formatEntryLabel(entry));
        return true;
    } catch (err) {
        editorStore.trigger.setError({
            error: "讀取題目失敗 · " + String(err).slice(0, 120),
        });
        return false;
    }
}

export function IdImport({
    open,
    setOpen,
    onOpen,
    catalog,
}: {
    open: boolean;
    setOpen: (open: boolean) => void;
    onOpen?: () => void;
    catalog: PuzzleCatalogState;
}) {
    const anchorRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState("");
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [loading, setLoading] = useState(false);

    const trimmed = normalizeQuery(query);
    const matches = useMemo(
        () => searchPuzzleCatalog(catalog.entries, query, 16),
        [catalog.entries, query],
    );
    const exactPublicMatches = useMemo(
        () => (/^\d{5}$/.test(trimmed) ? findExactPublicIdMatches(catalog.entries, trimmed) : []),
        [catalog.entries, trimmed],
    );

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        window.addEventListener("pointerdown", onPointerDown);
        return () => window.removeEventListener("pointerdown", onPointerDown);
    }, [open, setOpen]);

    useEffect(() => {
        if (!open) return;
        setSelectedIndex(0);
        const frame = requestAnimationFrame(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
        });
        return () => cancelAnimationFrame(frame);
    }, [open]);

    if (!catalog.available) return null;

    async function selectEntry(entry: PuzzleCatalogEntry) {
        if (loading) return;
        setLoading(true);
        const ok = await importPuzzleEntry(entry);
        setLoading(false);
        if (ok) {
            setQuery("");
            setOpen(false);
        }
    }

    function handleChange(next: string) {
        setQuery(next);
        setSelectedIndex(0);
        const norm = normalizeQuery(next);
        if (/^\d{5}$/.test(norm)) {
            const exact = findExactPublicIdMatches(catalog.entries, norm);
            if (exact.length === 1) {
                void selectEntry(exact[0]!);
            }
        }
    }

    return (
        <div ref={anchorRef} {...stylex.props(s.menuAnchor)}>
            <button
                {...stylex.props(s.button, open && s.active)}
                aria-label="ID 匯入"
                aria-expanded={open}
                aria-haspopup="dialog"
                title="輸入題目 ID 快速匯入 (Ctrl+K)"
                onClick={() => {
                    if (!open) onOpen?.();
                    setOpen(!open);
                }}
            >
                <Search size={16} />
                <span {...stylex.props(s.desktop)}>ID 匯入</span>
            </button>
            {open && (
                <div
                    {...stylex.props(s.menu, s.idMenu)}
                    role="dialog"
                    aria-label="依 ID 匯入題目"
                >
                    <div {...stylex.props(s.idInputWrap)}>
                        <Search size={14} />
                        <input
                            ref={inputRef}
                            {...stylex.props(s.idInput)}
                            type="text"
                            inputMode="search"
                            placeholder="輸入 5 碼 ID 自動匯入（如 47562）"
                            aria-label="題目 ID"
                            value={query}
                            disabled={loading}
                            onChange={(e) => handleChange(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                    e.preventDefault();
                                    setOpen(false);
                                } else if (e.key === "ArrowDown") {
                                    e.preventDefault();
                                    if (matches.length > 0) {
                                        setSelectedIndex((i) => (i + 1) % matches.length);
                                    }
                                } else if (e.key === "ArrowUp") {
                                    e.preventDefault();
                                    if (matches.length > 0) {
                                        setSelectedIndex(
                                            (i) => (i - 1 + matches.length) % matches.length,
                                        );
                                    }
                                } else if (e.key === "Enter") {
                                    e.preventDefault();
                                    const picked = matches[selectedIndex] ?? matches[0];
                                    if (picked) void selectEntry(picked);
                                }
                            }}
                        />
                        {query && (
                            <button
                                type="button"
                                {...stylex.props(s.button, s.sideBtn)}
                                aria-label="清除搜尋"
                                onClick={() => {
                                    setQuery("");
                                    setSelectedIndex(0);
                                    inputRef.current?.focus();
                                }}
                            >
                                <X size={13} />
                            </button>
                        )}
                    </div>
                    <div {...stylex.props(s.idHint)}>
                        {loading
                            ? "載入中…"
                            : exactPublicMatches.length > 1
                              ? `ID #${trimmed} 對應 ${exactPublicMatches.length} 題，請選擇：`
                              : trimmed && matches.length === 0
                                ? `找不到符合「${trimmed}」的題目`
                                : trimmed
                                  ? `找到 ${matches.length}${matches.length === 16 ? "+" : ""} 筆 · Enter 匯入`
                                  : `共 ${catalog.entries.length} 題 · 打滿 5 碼自動匯入，或搜尋編號／分類`}
                    </div>
                    {matches.length > 0 && (
                        <div {...stylex.props(s.idList)} role="listbox" aria-label="符合的題目">
                            {matches.map((entry, idx) => (
                                <button
                                    key={entry.solverPath}
                                    type="button"
                                    role="option"
                                    aria-selected={idx === selectedIndex}
                                    {...stylex.props(
                                        s.menuItem,
                                        idx === selectedIndex && s.idItemActive,
                                    )}
                                    onMouseEnter={() => setSelectedIndex(idx)}
                                    onClick={() => void selectEntry(entry)}
                                >
                                    <div {...stylex.props(s.idItemHeader)}>
                                        <span {...stylex.props(s.idPublic)}>
                                            #{entry.publicId}
                                        </span>
                                        <span {...stylex.props(s.idInternal)}>
                                            {entry.internalId}
                                        </span>
                                    </div>
                                    <span {...stylex.props(s.menuDesc)}>
                                        {[entry.zone, entry.category].filter(Boolean).join(" / ")}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
