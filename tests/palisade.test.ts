import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fromJSON, resize } from "../src/editor/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { patternNames } from "../src/rules/palisade.ts";
import { solutions, solve } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const base = { version: 1, board: { width: 3, height: 3 }, clues: [], rules: [], givens: [] };
const clue = (i: number, pattern: string) => ({
    _tag: "Palisade",
    cell: [i % 3, Math.floor(i / 3)],
    pattern,
});
test("all six patterns at corner, side and center agree with independent 3x3 partitions", () => {
    const partitions = [...solutions(decodePuzzle(base))];
    for (const i of [0, 1, 4]) {
        for (const pattern of patternNames) {
            const expected = partitions.filter((l) => {
                const [t, r, b, left] = [
                    i - 3,
                    i % 3 === 2 ? -1 : i + 1,
                    i + 3,
                    i % 3 === 0 ? -1 : i - 1,
                ].map((n) => l[n] !== l[i]);
                const count = [t, r, b, left].filter(Boolean).length;
                return (
                    ["none", "single", t === b ? "opposite" : "corner", "triple", "full"][count] ===
                    pattern
                );
            });
            const p = decodePuzzle({ ...base, clues: [clue(i, pattern)] });
            assert.deepEqual(
                [...solutions(p)].map((l) => l.join()).sort(),
                expected.map((l) => l.join()).sort(),
            );
        }
    }
});
test("holes are borders; an opposite pair forces the other two sides open", () => {
    const input = {
        ...base,
        board: { ...base.board, mask: ["###", "#.#", "###"] },
        clues: [clue(1, "opposite")],
    };
    const p = decodePuzzle(input),
        state = p.initial.slice();
    assert.ok(propagate(p, state));
    for (const [i, e] of p.edges.entries())
        if (e.a === 1 || e.b === 1) assert.equal(state[i], Joined);
    assert.equal(validate(p, new Uint8Array(state.length).fill(Separated)), undefined);
    assert.deepEqual(resize(fromJSON(input), 3, 3, { x: 1, y: 0, on: false }).fences, {});
    assert.throws(() => decodePuzzle({ ...input, clues: [clue(4, "full")] }));
    assert.throws(() =>
        decodePuzzle({
            ...input,
            clues: [...input.clues, { _tag: "Piece", cell: [1, 0], shape: ["#"] }],
        }),
    );
});
test("a pool with only dominoes cannot supply four borders", () => {
    assert.equal(
        solve(
            decodePuzzle({
                ...base,
                board: { width: 2, height: 2 },
                rules: [{ _tag: "ShapePool", shapes: [["##"]] }],
                clues: [clue(0, "full")],
            }),
        ).status,
        "unsatisfiable",
    );
});
test("six disconnected windows share a single mismatch rule", () => {
    const p = decodePuzzle(JSON.parse(readFileSync("fixtures/palisade.json", "utf8")));
    assert.deepEqual(solve(p), {
        status: "unique",
        labels: [
            "12203330444",
            "11203350666",
            "12203550666",
            "00000000000",
            "77809990aab",
            "778099c0bbb",
            "8880ccc0dbb",
        ]
            .join("")
            .split("")
            .map((n) => parseInt(n, 16)),
    });
});

test("two red windows with 22 fences yield one partition", () => {
    const input = JSON.parse(readFileSync("fixtures/rose-palisade.json", "utf8"));
    const rows = [
        "1111111122",
        "1121221112",
        "1221211212",
        "1122212222",
        "1221112111",
        "1121212221",
        "1222211121",
        "1211211221",
        "1212222221",
        "1111111111",
    ];
    assert.deepEqual(solve(decodePuzzle(input)), {
        status: "unique",
        labels: Array.from(rows.join(""), Number),
    });
});

test("two-region inference matches exhaustive colorings with fences, holes and multiple kinds", () => {
    for (const mask of [
        ["###", "###", "###"],
        ["###", "#.#", "###"],
    ]) {
        for (const extra of [false, true]) {
            const symbols = [
                { kind: "red", cell: [0, 0] },
                { kind: "red", cell: [2, 2] },
            ];
            if (extra) symbols.push({ kind: "blue", cell: [2, 0] }, { kind: "blue", cell: [0, 2] });
            for (const i of [1, 3, 4, 6]) {
                if ((extra && i === 6) || (i === 4 && mask[1] === "#.#")) continue;
                for (const pattern of patternNames) {
                    const p = decodePuzzle({
                        ...base,
                        board: { ...base.board, mask },
                        rules: [{ _tag: "RoseWindow", symbols }],
                        clues: [clue(i, pattern)],
                    });
                    const expected = new Set<string>();
                    for (let bits = 0; bits < 256; bits++) {
                        const state = Uint8Array.from(p.edges, ({ a, b }) =>
                            ((bits >> a) ^ (bits >> b)) & 1 ? Separated : Joined,
                        );
                        const labels = validate(p, state);
                        if (labels) expected.add(labels.join());
                    }
                    assert.deepEqual(
                        Array.from(solutions(p), (l) => l.join()).sort(),
                        [...expected].sort(),
                        JSON.stringify([mask, extra, i, pattern]),
                    );
                }
            }
        }
    }
});
