import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { decodePuzzle, Joined } from "../src/puzzle.ts";
import { boundedPlacements, makePlacement } from "../src/shapes.ts";
import { solutions, solve } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const L = ["..#", "###"];
function puzzle(mask: string[], shapes: string[][] = [L], size?: number) {
    const rules: unknown[] = [{ _tag: "ShapePool", shapes }];
    if (size !== undefined) rules.push({ _tag: "RegionSize", size });
    return {
        version: 1,
        board: { width: mask[0]?.length, height: mask.length, mask },
        rules,
        clues: [],
        givens: [],
    };
}

test("screenshot has exactly the pictured partition without any givens", () => {
    const p = decodePuzzle(JSON.parse(readFileSync("fixtures/shape-pool.json", "utf8")));
    assert.deepEqual(solve(p), {
        status: "unique",
        labels: [1, 0, 2, 2, 0, 1, 1, 1, 2, 3, 0, 4, 0, 2, 3, 0, 4, 5, 3, 3, 4, 4, 5, 5, 5],
    });
});

test("all eight rotations and reflections of L, with padding and size constraint", () => {
    for (const mask of [
        L,
        ["#..", "###"],
        ["###", "..#"],
        ["###", "#.."],
        ["##", "#.", "#."],
        ["##", ".#", ".#"],
        ["#.", "#.", "##"],
        [".#", ".#", "##"],
    ]) {
        const p = decodePuzzle(puzzle(mask, [["....", "...#", ".###"]], 4));
        assert.equal(solve(p).status, "unique");
    }
});
test("same area does not imply the correct shape", () => {
    for (const mask of [["##", "##"], ["####"], ["###", ".#."], ["##.", ".##"]]) {
        const p = decodePuzzle(puzzle(mask));
        assert.equal(solve(p).status, "unsatisfiable");
        assert.equal(validate(p, new Uint8Array(p.edges.length).fill(Joined)), undefined);
    }
});
test("mixed pool, repeated shapes, holes and size filters", () => {
    const shapes = [["#"], ["##"], ["#", "#"]];
    const mask = ["##.##"];
    assert.equal(Array.from(solutions(decodePuzzle(puzzle(mask, shapes)))).length, 4);
    assert.deepEqual(solve(decodePuzzle(puzzle(mask, shapes, 2))), {
        status: "unique",
        labels: [1, 1, 0, 2, 2],
    });
    assert.equal(solve(decodePuzzle(puzzle(mask, shapes, 3))).status, "unsatisfiable");
});
test("reject invalid masks, disconnected shapes and givens crossing a hole", () => {
    for (const shapes of [[], [[]], [["."]], [["#.#"]], [["#.", "#"]], [["#?"]]]) {
        assert.throws(() => decodePuzzle(puzzle(["###"], shapes)));
    }
    for (const mask of [["..."], ["#?"], ["##", "#"]])
        assert.throws(() => decodePuzzle(puzzle(mask)));
    assert.throws(() =>
        decodePuzzle({
            ...puzzle(["#.#"]),
            givens: [{ cell: [0, 0], direction: "Right", state: "Separated" }],
        }),
    );
});

test("shape pruning agrees with exhaustive partitions for every partial 2x2 board", () => {
    const p = decodePuzzle(puzzle(["##", "##"], [["#"], ["##", "#."]]));
    for (let code = 0; code < 81; code++) {
        for (let i = 0; i < 4; i++) p.initial[i] = Math.floor(code / 3 ** i) % 3;
        const expected = Array.from(
            solutions({ ...p, constraints: p.constraints.filter((c) => c.name !== "ShapePool") }),
        ).filter((labels) =>
            labels.every((id) => [1, 3].includes(labels.filter((c) => c === id).length)),
        );
        assert.deepEqual(Array.from(solutions(p)).sort(), expected.sort());
    }
});

test("bounded placements cover every free polyomino through area six without duplicates", () => {
    const board = decodePuzzle({
        version: 1,
        board: { width: 6, height: 6 },
        rules: [],
        clues: [],
        givens: [],
    });
    const placements = boundedPlacements(board, 2, 6);
    const counts = [1, 2, 3, 4, 5, 6].map(
        (size) => new Set(placements.filter((p) => p.cells.length === size).map((p) => p.key)).size,
    );
    assert.deepEqual(counts, [0, 1, 2, 5, 12, 35]);
    assert.equal(new Set(placements.map((p) => p.cells.join())).size, placements.length);
});

test("complete regions agree with translated shapes around a hole", () => {
    const board = decodePuzzle(puzzle(["###", "#.#", "###"], [["##", "#."]]));
    const placements = board.constraints.find((c) => c.placements)!.placements!;
    assert.equal(placements.length, 4);
    for (const p of placements) {
        const region = makePlacement(board, p.cells);
        assert.equal(region.key, p.key);
        assert.deepEqual(
            region.inside,
            [...p.inside].sort((a, b) => a - b),
        );
        assert.deepEqual(
            region.boundary,
            [...p.boundary].sort((a, b) => a - b),
        );
        assert.equal(region.inside.length, 2);
        assert.equal(region.boundary.length, 2);
    }
});
