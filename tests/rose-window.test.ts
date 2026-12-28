import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import brick from "../fixtures/rose-brick.json" with { type: "json" };
import { fromJSON, resize } from "../src/editor/model.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { solve, solutions } from "../src/solver.ts";

const base = { version: 1, board: { width: 3, height: 2 }, rules: [], clues: [], givens: [] };
function rule(pattern: string) {
    const symbols = Array.from(pattern, (kind, i) => ({
        kind: kind === "r" ? "red" : "blue",
        cell: [i % 3, Math.floor(i / 3)],
    })).filter((_, i) => pattern[i] !== ".");
    return { _tag: "RoseWindow", symbols };
}

test("illustrated window has exactly the pictured solution", () => {
    const input = JSON.parse(readFileSync("fixtures/rose-window.json", "utf8"));
    assert.deepEqual(solve(decodePuzzle(input)), {
        status: "unique",
        labels: [1, 1, 1, 1, 2, 1, 2, 2, 1, 2, 1, 1],
    });
});

test("all 728 nonempty red/blue layouts match independent filtering of all 3x2 partitions", () => {
    const partitions = Array.from(solutions(decodePuzzle(base)));
    for (let n = 1; n < 729; n++) {
        const pattern = Array.from(
            n.toString(3).padStart(6, "0"),
            (digit) => ".rb"[Number(digit)],
        ).join("");
        const expected = partitions.filter((labels) => {
            for (const label of new Set(labels)) {
                for (const kind of ["r", "b"]) {
                    if (
                        pattern.includes(kind) &&
                        labels.filter((id, i) => id === label && pattern[i] === kind).length !== 1
                    )
                        return false;
                }
            }
            return true;
        });
        const actual = Array.from(solutions(decodePuzzle({ ...base, rules: [rule(pattern)] })));
        assert.deepEqual(
            actual.map((l) => l.join()).sort(),
            expected.map((l) => l.join()).sort(),
            pattern,
        );
    }
});

test("pool, fixed area and holes allow separate sets", () => {
    const input = {
        ...base,
        board: { ...base.board, mask: ["#.#", "#.#"] },
        rules: [
            rule("r.rb.b"),
            { _tag: "ShapePool", shapes: [["##"]] },
            { _tag: "RegionSize", size: 2 },
        ],
    };
    assert.deepEqual(solve(decodePuzzle(input)), { status: "unique", labels: [1, 0, 2, 1, 0, 2] });
    const draft = fromJSON(input);
    assert.deepEqual(resize(draft, 2, 2, { x: 0, y: 0, on: false }).roses, { "0,1": "blue" });
});
test("reject empty, duplicate, out-of-bounds and missing cells", () => {
    const r = rule("r");
    for (const symbols of [
        [],
        [...r.symbols, ...r.symbols],
        [{ cell: [3, 0], kind: "red" }],
        r.symbols,
    ]) {
        assert.throws(() =>
            decodePuzzle({
                ...base,
                board: { ...base.board, mask: [".##", "###"] },
                rules: [{ ...r, symbols }],
            }),
        );
    }
});

test("all 31 nonempty subsets of five kinds require one copy per region", () => {
    const kinds = ["red", "green", "blue", "yellow", "purple"];
    for (let mask = 1; mask < 32; mask++) {
        const used = kinds.filter((_, i) => mask & (1 << i));
        const symbols = [...used, ...used].map((kind, x) => ({ kind, cell: [x, 0] }));
        const input = {
            ...base,
            board: { width: symbols.length, height: 1 },
            rules: [{ _tag: "RoseWindow", symbols }],
        };
        assert.deepEqual(solve(decodePuzzle(input)), {
            status: "unique",
            labels: used.map(() => 1).concat(used.map(() => 2)),
        });
        if (used.length > 1) {
            symbols.pop();
            assert.equal(solve(decodePuzzle(input)).status, "unsatisfiable");
        }
    }
});

test("three disjoint color pairs preserve every valid 3x3 partition", () => {
    const input = { ...base, board: { width: 3, height: 3 } };
    const partitions = [...solutions(decodePuzzle(input))];
    for (const pattern of ["rrr...bbb", "r.bbr.b.r", "rbr...brb", "rr.b..rbb"]) {
        const expected = partitions.filter((labels) => {
            for (const label of new Set(labels)) {
                for (const color of ["r", "b"]) {
                    if (labels.filter((n, i) => n === label && pattern[i] === color).length !== 1)
                        return false;
                }
            }
            return true;
        });
        const actual = [...solutions(decodePuzzle({ ...input, rules: [rule(pattern)] }))];
        assert.deepEqual(
            actual.map((l) => l.join()).sort(),
            expected.map((l) => l.join()).sort(),
            pattern,
        );
    }
});

test("rose window and brick pattern determine six regions on the masked 11x12 board", () => {
    const result = solve(decodePuzzle(brick));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels.filter(Boolean)).size, 6);
    const withoutBrick = decodePuzzle({ ...brick, rules: brick.rules.slice(0, 1) });
    assert.equal([...solutions(withoutBrick)].length, 7);
});

test("0999 pairs the colors across all 49 watchtower blocks", () => {
    const symbols = [
        { cell: [12, 0], kind: "green" },
        { cell: [13, 0], kind: "purple" },
        { cell: [10, 2], kind: "red" },
        { cell: [11, 2], kind: "blue" },
        { cell: [6, 4], kind: "green" },
        { cell: [7, 4], kind: "yellow" },
        { cell: [10, 4], kind: "red" },
        { cell: [11, 4], kind: "green" },
        { cell: [10, 5], kind: "purple" },
        { cell: [6, 6], kind: "red" },
        { cell: [7, 6], kind: "blue" },
        { cell: [6, 7], kind: "yellow" },
        { cell: [2, 8], kind: "blue" },
        { cell: [3, 8], kind: "yellow" },
        { cell: [8, 8], kind: "green" },
        { cell: [9, 8], kind: "blue" },
        { cell: [8, 9], kind: "yellow" },
        { cell: [4, 10], kind: "green" },
        { cell: [5, 10], kind: "purple" },
        { cell: [10, 10], kind: "red" },
        { cell: [11, 10], kind: "blue" },
        { cell: [4, 11], kind: "yellow" },
        { cell: [10, 11], kind: "purple" },
        { cell: [0, 12], kind: "red" },
        { cell: [1, 12], kind: "purple" },
    ];
    const p = decodePuzzle({
        ...base,
        board: { width: 14, height: 14 },
        rules: [{ _tag: "RoseWindow", symbols }],
        clues: Array.from({ length: 49 }, (_, i) => ({
            _tag: "Watchtower",
            vertex: [2 * (i % 7) + 1, 2 * Math.floor(i / 7) + 1],
            count: 1,
        })),
    });
    assert.equal(p.constraints.find((c) => c.placements)?.placements?.length, 5);
    const result = solve(p);
    assert.equal(result.status, "unique");
    assert.equal(Math.max(...result.labels), 5);
});

test("paired rose paths leave unmarked cells free to extend either region", () => {
    const colors = { r: "red", g: "green", b: "blue" } as const;
    const symbols = Array.from("rgbgrrbbg", (c, i) => ({
        kind: colors[c as keyof typeof colors],
        cell: [i % 3, 1 + Math.floor(i / 3)],
    }));
    const p = decodePuzzle({
        ...base,
        board: { width: 3, height: 4 },
        rules: [{ _tag: "RoseWindow", symbols }],
        givens: [0, 1, 2].map((x) => ({ cell: [x, 2], direction: "Down", state: "Joined" })),
    });
    assert.ok(!p.constraints.some((c) => c.placements));
    assert.equal(solve(p).status, "multiple");
});
