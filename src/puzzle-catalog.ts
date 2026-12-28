export interface PuzzleCatalogEntry {
    publicId: string;
    internalId: string;
    zone: string;
    category: string;
    solverPath: string;
}

interface RawIdMapEntry {
    publicId?: unknown;
    internalId?: unknown;
    zone?: unknown;
    category?: unknown;
    path?: unknown;
}

interface RawIdMapFile {
    entries?: unknown;
}

export function toSolverPath(rawPath: string): string {
    return rawPath
        .replace(/^AGeri\/Puzzles\//, "")
        .replace(/\.puz$/i, ".json");
}

export function parsePuzzleCatalog(data: unknown): PuzzleCatalogEntry[] {
    if (!data || typeof data !== "object") return [];
    const entries = (data as RawIdMapFile).entries;
    if (!Array.isArray(entries)) return [];

    const result: PuzzleCatalogEntry[] = [];
    for (const item of entries) {
        if (!item || typeof item !== "object") continue;
        const raw = item as RawIdMapEntry;
        if (
            typeof raw.publicId !== "string" ||
            typeof raw.internalId !== "string" ||
            typeof raw.path !== "string"
        ) {
            continue;
        }
        result.push({
            publicId: raw.publicId,
            internalId: raw.internalId,
            zone: typeof raw.zone === "string" ? raw.zone : "",
            category: typeof raw.category === "string" ? raw.category : "",
            solverPath: toSolverPath(raw.path),
        });
    }
    return result;
}

export function normalizeQuery(raw: string): string {
    return raw.trim().replace(/^#/, "");
}

export function findExactPublicIdMatches(
    entries: readonly PuzzleCatalogEntry[],
    rawQuery: string,
): PuzzleCatalogEntry[] {
    const q = normalizeQuery(rawQuery);
    if (!q) return [];
    return entries.filter((e) => e.publicId === q);
}

export function findExactIdMatches(
    entries: readonly PuzzleCatalogEntry[],
    rawQuery: string,
): PuzzleCatalogEntry[] {
    const q = normalizeQuery(rawQuery);
    if (!q) return [];

    const byPublic = entries.filter((e) => e.publicId === q);
    if (byPublic.length > 0) return byPublic;

    const lower = q.toLowerCase();
    return entries.filter((e) => e.internalId.toLowerCase() === lower);
}

export function searchPuzzleCatalog(
    entries: readonly PuzzleCatalogEntry[],
    rawQuery: string,
    limit = 20,
): PuzzleCatalogEntry[] {
    const q = normalizeQuery(rawQuery);
    if (!q) return entries.slice(0, limit);

    const lower = q.toLowerCase();
    const buckets: PuzzleCatalogEntry[][] = [[], [], [], [], []];

    for (const entry of entries) {
        const internalLower = entry.internalId.toLowerCase();
        if (entry.publicId === q) {
            buckets[0]!.push(entry);
        } else if (internalLower === lower) {
            buckets[1]!.push(entry);
        } else if (entry.publicId.startsWith(q)) {
            buckets[2]!.push(entry);
        } else if (internalLower.startsWith(lower)) {
            buckets[3]!.push(entry);
        } else if (
            entry.publicId.includes(q) ||
            internalLower.includes(lower) ||
            entry.zone.toLowerCase().includes(lower) ||
            entry.category.toLowerCase().includes(lower) ||
            entry.solverPath.toLowerCase().includes(lower)
        ) {
            buckets[4]!.push(entry);
        }
    }

    const matches: PuzzleCatalogEntry[] = [];
    for (const bucket of buckets) {
        for (const entry of bucket) {
            matches.push(entry);
            if (matches.length >= limit) return matches;
        }
    }
    return matches;
}

export function formatEntryLabel(entry: PuzzleCatalogEntry): string {
    const parts = [entry.zone, entry.category, entry.internalId].filter(Boolean);
    return `#${entry.publicId} (${parts.join(" / ")})`;
}
