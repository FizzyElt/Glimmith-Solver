import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
    findExactIdMatches,
    formatEntryLabel,
    parsePuzzleCatalog,
} from "./puzzle-catalog.ts";
import { decodePuzzle } from "./puzzle.ts";
import { solve } from "./solver.ts";

function resolveInputPath(arg: string | undefined): { path: string; label?: string } {
    if (!arg) {
        return { path: fileURLToPath(new URL("../fixtures/basic.json", import.meta.url)) };
    }
    if (existsSync(arg)) return { path: arg };

    const mapPath = fileURLToPath(new URL("../puzzles/Glimmith-id-map.json", import.meta.url));
    if (existsSync(mapPath)) {
        const entries = parsePuzzleCatalog(JSON.parse(readFileSync(mapPath, "utf8")));
        const matches = findExactIdMatches(entries, arg);
        if (matches.length === 1) {
            const entry = matches[0]!;
            const resolved = fileURLToPath(
                new URL(`../puzzles/solver/${entry.solverPath}`, import.meta.url),
            );
            if (existsSync(resolved)) {
                return { path: resolved, label: formatEntryLabel(entry) };
            }
        } else if (matches.length > 1) {
            const lines = matches
                .map((m) => `  - ${formatEntryLabel(m)} -> puzzles/solver/${m.solverPath}`)
                .join("\n");
            throw new Error(`ID "${arg}" 對應多個題目，請指定檔案路徑或內部編號：\n${lines}`);
        }
    }

    return { path: arg };
}

try {
    const { path, label } = resolveInputPath(process.argv[2]);
    if (label) console.log(label);
    const p = decodePuzzle(JSON.parse(readFileSync(path, "utf8")));
    const result = solve(p);
    console.log(
        {
            unsatisfiable: "無解",
            unique: "唯一解",
            multiple: "多解，顯示其中一組",
            unconfirmed: "唯一性未確認，顯示第一組解",
        }[result.status],
    );
    if (result.labels) {
        const digits = String(Math.max(...result.labels)).length;
        for (let i = 0; i < result.labels.length; i += p.width) {
            console.log(
                result.labels
                    .slice(i, i + p.width)
                    .map((n) => (n ? String(n) : ".").padStart(digits))
                    .join(" "),
            );
        }
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
}
