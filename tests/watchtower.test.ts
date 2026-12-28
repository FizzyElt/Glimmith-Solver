import assert from "node:assert/strict";
import { test } from "node:test";

import rectangles from "../fixtures/rectangle-watchtower.json" with { type: "json" };
import detours from "../fixtures/watchtower-detours.json" with { type: "json" };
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

test("two cuts at a two-region tower force the other two edges to join", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 4, height: 4 },
        clues: [tower(2, [2, 2])],
        givens: ["Right", "Down"].map((direction) => ({
            cell: [1, 1],
            direction,
            state: "Separated",
        })),
    });
    const state = p.initial.slice();
    assert.ok(propagate(p, state));
    for (const a of [6, 9]) {
        const edge = p.edges.findIndex((e) => e.a === a && e.b === 10);
        assert.equal(state[edge], Joined);
    }
});

test("two-region towers at every interior vertex preserve all valid partitions", () => {
    const squares = [0, 1, 3, 4].map((i) => [i, i + 1, i + 3, i + 4]);
    const expected = [...solutions(decodePuzzle(base))].filter((labels) =>
        squares.every((cells) => new Set(cells.map((i) => labels[i])).size === 2),
    );
    const clues = [1, 2].flatMap((y) => [1, 2].map((x) => tower(2, [x, y])));
    const actual = [...solutions(decodePuzzle({ ...base, clues }))];
    assert.ok(expected.length);
    assert.deepEqual(actual.map((l) => l.join()).sort(), expected.map((l) => l.join()).sort());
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

test("a cut across the only diagonal detour forces a local join", () => {
    const board = { ...base.board, mask: ["###", "#.#", "###"] };
    const cut = { cell: [0, 0], direction: "Right", state: "Separated" };
    const input = { ...base, board, clues: [tower(2)], givens: [cut] };
    const open = decodePuzzle(input);
    const edge = open.edges.findIndex(({ a, b }) => a === 0 && b === 3);
    const state = open.initial.slice();
    assert.ok(propagate(open, state));
    assert.equal(state[edge], 0);
    const blocked = decodePuzzle({ ...input, givens: [cut, { ...cut, cell: [1, 2] }] });
    const forced = blocked.initial.slice();
    assert.ok(propagate(blocked, forced));
    assert.equal(forced[edge], Joined);
});

test("watchtower detours around holes agree with exhaustive partitions", () => {
    const board = { ...base.board, mask: ["###", "#.#", "###"] };
    const all = [...solutions(decodePuzzle({ ...base, board }))];
    for (const count of [1, 2, 3]) {
        const expected = all.filter((l) => new Set([l[0], l[1], l[3]]).size === count);
        const actual = [...solutions(decodePuzzle({ ...base, board, clues: [tower(count)] }))];
        assert.deepEqual(actual.map((l) => l.join()).sort(), expected.map((l) => l.join()).sort());
    }
});

test("twenty watchtowers alone determine the masked board with long diagonal detours", () => {
    const result = solve(decodePuzzle(detours));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels.filter(Boolean)).size, 12);
    assert.equal(result.labels[22], result.labels[33]);
    assert.notEqual(result.labels[22], result.labels[32]);
});

test("bounded tower covers preserve every partition with overlapping clues", () => {
    const input = { ...base, rules: [{ _tag: "RegionRange", min: 2, max: 7 }] };
    const all = [...solutions(decodePuzzle(input))];
    for (const a of [1, 2, 3, 4])
        for (const b of [1, 2, 3, 4]) {
            const expected = all.filter(
                (l) =>
                    new Set([l[0], l[1], l[3], l[4]]).size === a &&
                    new Set([l[1], l[2], l[4], l[5]]).size === b,
            );
            const p = decodePuzzle({ ...input, clues: [tower(a), tower(b, [2, 1])] });
            assert.deepEqual(
                [...solutions(p)].map((l) => l.join()).sort(),
                expected.map((l) => l.join()).sort(),
            );
        }
});

test("0985 resolves every edge from the bounded watchtower covers", () => {
    const p = decodePuzzle({
        ...base,
        board: {
            width: 8,
            height: 8,
            mask: [
                "########",
                "##.#####",
                "########",
                "########",
                "###.####",
                "######.#",
                "#.######",
                ".#######",
            ],
        },
        rules: [{ _tag: "RegionRange", min: 4, max: 7 }],
        clues: [
            tower(2, [4, 1]),
            tower(2, [3, 2]),
            tower(3, [7, 2]),
            tower(2, [4, 3]),
            tower(2, [5, 3]),
            tower(1, [8, 3]),
            tower(2, [6, 4]),
            tower(2, [7, 4]),
            tower(2, [3, 5]),
            tower(3, [5, 6]),
            tower(2, [6, 6]),
            tower(1, [1, 7]),
            tower(3, [6, 7]),
            tower(2, [4, 8]),
        ],
    });
    const state = p.initial.slice();
    assert.ok(propagate(p, state));
    assert.ok(!state.includes(0));
    const result = solve(p);
    assert.equal(result.status, "unique");
    assert.equal(Math.max(...result.labels), 10);
});
