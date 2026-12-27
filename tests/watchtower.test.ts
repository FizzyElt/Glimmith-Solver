import assert from "node:assert/strict";
import { test } from "node:test";

import rectangles from "../fixtures/rectangle-watchtower.json" with { type: "json" };
import sample from "../fixtures/watchtower.json" with { type: "json" };
import { expandSide, fromJSON, resize, toJSON } from "../src/editor/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";

const base = { version: 1, board: { width: 3, height: 3 }, rules: [], givens: [], clues: [] };
const tower = (count: number, vertex = [1, 1]) => ({ _tag: "Watchtower", vertex, count });

test("watchtower counts distinct regions including diagonal contacts and remote connections", () => {
    const all = [...solutions(decodePuzzle(base))];
    for (const count of [1, 2, 3, 4]) {
        const expected = all.filter((l) => new Set([l[0], l[1], l[3], l[4]]).size === count);
        const actual = [...solutions(decodePuzzle({ ...base, clues: [tower(count)] }))];
        assert.deepEqual(actual.map((l) => l.join()).sort(), expected.map((l) => l.join()).sort());
    }
});

test("outer edges and holes do not add regions", () => {
    const board = { width: 2, height: 2, mask: ["##", ".#"] };
    for (const [count, value] of [
        [1, Joined],
        [3, Separated],
    ] as const) {
        const p = decodePuzzle({ ...base, board, clues: [tower(count)] });
        const state = p.initial.slice();
        assert.ok(propagate(p, state));
        assert.ok(state.every((v) => v === value));
    }
    assert.equal(
        solve(decodePuzzle({ ...base, board, clues: [tower(3, [2, 1])] })).status,
        "unsatisfiable",
    );
    for (const clues of [
        [tower(1, [0, 2])],
        [tower(1, [3, 1])],
        [tower(1), tower(2)],
        [tower(0)],
        [tower(5)],
    ]) {
        assert.throws(() => decodePuzzle({ ...base, board, clues }));
    }
});

test("screenshot round trips and solves uniquely", () => {
    assert.deepEqual(toJSON(fromJSON(sample)), sample);
    const result = solve(decodePuzzle(sample));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels.filter(Boolean)).size, 11);
});

test("resizing keeps vertices until their last touching cell disappears", () => {
    const d = fromJSON({ ...base, clues: [tower(1, [3, 3])] });
    assert.deepEqual(expandSide(d, "left", 1).towers, { "4,3": 1 });
    assert.deepEqual(resize(d, 3, 3, { x: 2, y: 2, on: false }).towers, {});
});

test("watchtower groups agree with exhaustive rectangle and nonconvex placement partitions", () => {
    for (const rule of [
        { _tag: "Rectangle" },
        { _tag: "ShapePool", shapes: [["#"], [".##", "#.#", "###"]] },
    ]) {
        const input = { ...base, rules: [rule] };
        const all = [...solutions(decodePuzzle(input))];
        if (rule._tag === "ShapePool") {
            assert.ok(all.some((l) => l[1] === l[3] && l[1] !== l[0] && l[1] !== l[4]));
        }
        for (const count of [1, 2, 3, 4]) {
            const expected = all.filter((l) => new Set([l[0], l[1], l[3], l[4]]).size === count);
            const actual = [...solutions(decodePuzzle({ ...input, clues: [tower(count)] }))];
            assert.deepEqual(
                actual.map((l) => l.join()).sort(),
                expected.map((l) => l.join()).sort(),
            );
        }
    }
});

test("rectangle placements and watchtowers resolve the 8x8 inequalities without branching", () => {
    const puzzle = decodePuzzle(rectangles);
    const state = puzzle.initial.slice();
    assert.ok(propagate(puzzle, state));
    assert.ok(!state.includes(0));
    const result = solve(puzzle);
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels).size, 39);
});
