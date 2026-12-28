import { existsSync, readFileSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve, sep } from "node:path";
import type { Plugin } from "vite";

import { parsePuzzleCatalog, type PuzzleCatalogEntry } from "../puzzle-catalog.ts";

const CATALOG_ENDPOINT = "/__puzzles/catalog.json";
const SOLVER_PREFIX = "/__puzzles/solver/";

interface CachedCatalog {
    mtimeMs: number;
    json: string;
}

function createPuzzleMiddleware(rootDir: string) {
    const mapPath = resolve(rootDir, "puzzles/Glimmith-id-map.json");
    const solverRoot = resolve(rootDir, "puzzles/solver");
    let cache: CachedCatalog | null = null;

    function loadCatalogJson(): string | null {
        if (!existsSync(mapPath)) return null;
        try {
            const { mtimeMs } = statSync(mapPath);
            if (cache && cache.mtimeMs === mtimeMs) return cache.json;
            const raw = JSON.parse(readFileSync(mapPath, "utf8")) as unknown;
            const entries: PuzzleCatalogEntry[] = parsePuzzleCatalog(raw).filter((entry) => {
                const filePath = resolve(solverRoot, entry.solverPath);
                return filePath.startsWith(solverRoot + sep) && existsSync(filePath);
            });
            const json = JSON.stringify({ available: entries.length > 0, entries });
            cache = { mtimeMs, json };
            return json;
        } catch {
            return null;
        }
    }

    return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = req.url?.split("?")[0];
        if (!url) {
            next();
            return;
        }

        if (url === CATALOG_ENDPOINT) {
            const json = loadCatalogJson() ?? JSON.stringify({ available: false, entries: [] });
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.end(json);
            return;
        }

        if (url.startsWith(SOLVER_PREFIX)) {
            let relPath: string;
            try {
                relPath = decodeURIComponent(url.slice(SOLVER_PREFIX.length));
            } catch {
                res.statusCode = 400;
                res.end("Bad puzzle path");
                return;
            }
            const filePath = resolve(solverRoot, relPath);
            if (
                !filePath.startsWith(solverRoot + sep) ||
                !filePath.endsWith(".json") ||
                !existsSync(filePath)
            ) {
                res.statusCode = 404;
                res.end("Puzzle not found");
                return;
            }
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.end(readFileSync(filePath, "utf8"));
            return;
        }

        next();
    };
}

export function puzzleCatalogPlugin(): Plugin {
    return {
        name: "glimmith-puzzle-catalog",
        apply: "serve",
        configureServer(server) {
            server.middlewares.use(createPuzzleMiddleware(server.config.root));
        },
    };
}
