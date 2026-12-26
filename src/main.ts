import { readFileSync } from "node:fs";

import { decodePuzzle } from "./puzzle.ts";
import { solve } from "./solver.ts";

try {
    const path = process.argv[2] ?? new URL("../fixtures/basic.json", import.meta.url);
    const p = decodePuzzle(JSON.parse(readFileSync(path, "utf8")));
    const result = solve(p);
    console.log(
        { unsatisfiable: "無解", unique: "唯一解", multiple: "多解，顯示其中一組" }[result.status],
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
