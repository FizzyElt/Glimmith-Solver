import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fromJSON, toJSON } from "../src/editor/model.ts";
import { propagate, propagateState } from "../src/propagate.ts";
import { decodePuzzle, Joined, Unknown } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";

const rectangle = { _tag: "Rectangle" },
    non = { _tag: "NonRectangle" };
const base = { version: 1, board: { width: 3, height: 2 }, rules: [], clues: [], givens: [] };

test("both rules match independently filtered partitions including holes and mixed shapes", () => {
    for (const mask of [["###", "###"], ["###", "#.#", "###"], ["#"], ["###"], ["#", "#", "#"]]) {
        const input = { ...base, board: { width: mask[0]!.length, height: mask.length, mask } };
        const all = [...solutions(decodePuzzle(input))];
        for (const rule of [rectangle, non]) {
            const expected = all.filter((labels) =>
                [...new Set(labels)].every((id) => {
                    if (!id) return true;
                    // A rectangle contains every combination of its rows and columns.
                    const w = input.board.width;
                    const full = labels.every(
                        (cell, i) =>
                            cell !== id ||
                            labels.every(
                                (v, j) => v !== id || labels[i - (i % w) + (j % w)] === id,
                            ),
                    );
                    return full === (rule === rectangle);
                }),
            );
            const actual = [...solutions(decodePuzzle({ ...input, rules: [rule] }))];
            assert.deepEqual(actual.sort(), expected.sort());
        }
    }
});

test("joined corners fill their bounding box or conflict with a hole or cut", () => {
    for (const mask of [
        ["##", "##"],
        ["##", "#."],
    ]) {
        const input = {
            ...base,
            board: { width: 2, height: 2, mask },
            rules: [rectangle],
            givens: ["Right", "Down"].map((direction) => ({
                cell: [0, 0],
                direction,
                state: "Joined",
            })),
        };
        const p = decodePuzzle(input),
            state = p.initial.slice();
        assert.equal(propagate(p, state), mask[1] === "##");
        if (mask[1] === "##") {
            assert.ok(state.every((e) => e === Joined));
            assert.equal(
                solve(
                    decodePuzzle({
                        ...input,
                        givens: [
                            ...input.givens,
                            { cell: [1, 0], direction: "Down", state: "Separated" },
                        ],
                    }),
                ).status,
                "unsatisfiable",
            );
        }
    }
});

test("pool, piece, editor round trip and mutually exclusive settings", () => {
    const pool = { _tag: "ShapePool", shapes: [["###"], ["##", "#."]] };
    for (const rule of [rectangle, non]) {
        const input = { ...base, rules: [rule, pool] };
        const draft = fromJSON(input);
        assert.equal(draft.rectangle, rule._tag);
        const result = [...solutions(decodePuzzle(toJSON(draft)))];
        assert.equal(result.length, rule === rectangle ? 1 : 2);
        const piece = { _tag: "Piece", cell: [0, 0], shape: ["##", "#."] };
        assert.equal(
            solve(decodePuzzle({ ...input, clues: [piece] })).status,
            rule === rectangle ? "unsatisfiable" : "multiple",
        );
    }
    assert.throws(() => decodePuzzle({ ...base, rules: [rectangle, non] }));
    assert.equal(fromJSON(base).rectangle, null);
});

test("the original 10x10 solitary puzzle resolves during propagation without a supplied pool", () => {
    const input = JSON.parse(readFileSync("fixtures/rectangle-solitary.json", "utf8"));
    const p = decodePuzzle(input);
    const state = p.initial.slice();
    const ctx = propagateState(p, state);
    assert.equal(ctx?.candidates?.length, 10);
    assert.ok(!state.includes(Unknown));
    const rows = [
        "AAAABBBBBB",
        "AAAABBBBBB",
        "AAAACCCCCC",
        "DDEECCCCCC",
        "DDEEFFFFGG",
        "DDEEFFFFGG",
        "DDEEHHIIII",
        "DDEEHHIIII",
        "JJJJHHIIII",
        "JJJJHHIIII",
    ];
    assert.deepEqual(solve(p), {
        status: "unique",
        labels: Array.from(rows.join(""), (c) => c.charCodeAt(0) - 64),
    });
    assert.deepEqual(toJSON(fromJSON(input)).rules, input.rules);
});

test("automatic placements include thin rectangles in both orientations and filter area clues", () => {
    for (const [width, height] of [
        [2, 3],
        [3, 2],
    ] as const) {
        const p = decodePuzzle({
            ...base,
            board: { width, height },
            rules: [rectangle],
            clues: [{ _tag: "Area", cell: [0, 0], size: 2 }],
        });
        const ctx = propagateState(p, p.initial.slice())!;
        const options = ctx.candidates!.filter((c) => c.cells.includes(0));
        assert.deepEqual(options.map((p) => p.cells.join()).sort(), ["0,1", "0," + width]);
        assert.equal(options[0]!.key, options[1]!.key);
        assert.ok(ctx.candidates!.some((c) => c.cells.length === 1));
    }
});

test("an explicit pool takes priority in either rule order", () => {
    const pool = { _tag: "ShapePool", shapes: [["###"]] };
    for (const rules of [
        [pool, rectangle],
        [rectangle, pool],
    ]) {
        const p = decodePuzzle({ ...base, rules });
        assert.equal(p.constraints.filter((c) => c.placements).length, 1);
        assert.deepEqual(solve(p), { status: "unique", labels: [1, 1, 1, 2, 2, 2] });
    }
});

test("non-rectangles and oversized boards skip the automatic cover", () => {
    const p = decodePuzzle({ ...base, rules: [non] });
    assert.ok(!p.constraints.some((c) => c.placements));
    const large = decodePuzzle({
        ...base,
        board: { width: 64, height: 64 },
        rules: [rectangle],
        givens: ["Down", "Right"].map((direction) => ({
            cell: [0, 0],
            direction,
            state: "Joined",
        })),
    });
    assert.ok(!large.constraints.some((c) => c.placements));
    const state = large.initial.slice();
    assert.ok(propagate(large, state));
    assert.equal(state[large.edges.findIndex((e) => e.a === 1 && e.b === 65)], Joined);
});
