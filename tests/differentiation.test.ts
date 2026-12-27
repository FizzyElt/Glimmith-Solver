import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import brick from "../fixtures/differentiation-brick.json" with { type: "json" };
import alternating from "../fixtures/differentiation-two-sizes.json" with { type: "json" };
import { fromJSON, toJSON } from "../src/editor/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle, Joined } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";

const rule = { _tag: "Differentiation" };
const base = { version: 1, board: { width: 3, height: 2 }, rules: [rule], clues: [], givens: [] };

test("the illustrated partition requires different adjacent areas", () => {
    const input = JSON.parse(readFileSync("fixtures/differentiation.json", "utf8"));
    const draft = fromJSON(input);
    assert.ok(draft.differentiation && !draft.mixing);
    assert.equal(solve(decodePuzzle({ ...input, rules: [] })).status, "multiple");
    assert.deepEqual(solve(decodePuzzle(toJSON(draft))), {
        status: "unique",
        labels: [1, 2, 2, 1, 3, 2, 4, 5, 5, 6, 6, 6],
    });
});

test("adjacent straight and bent triominoes satisfy Mixing but not Differentiation", () => {
    const input = JSON.parse(readFileSync("fixtures/anti-twins.json", "utf8"));
    const rules = [...input.rules, { _tag: "RegionSize", size: 3 }, { _tag: "Mixing" }];
    assert.notEqual(solve(decodePuzzle({ ...input, rules })).status, "unsatisfiable");
    assert.equal(
        solve(decodePuzzle({ ...input, rules: [...rules, rule] })).status,
        "unsatisfiable",
    );
});

test("diagonal contact and disconnected islands allow equal areas", () => {
    for (const mask of [["#.", ".#"], ["##.##"]]) {
        const input = { ...base, board: { width: mask[0]!.length, height: mask.length, mask } };
        const size = mask.length === 2 ? 1 : 2;
        assert.equal(
            solve(
                decodePuzzle({
                    ...input,
                    rules: [rule, { _tag: "RegionRange", min: size, max: size }],
                }),
            ).status,
            "unique",
        );
    }
});

test("equal numbers force a join and twins force a contradiction", () => {
    const p = decodePuzzle({
        ...base,
        clues: [0, 1].map((x) => ({ _tag: "Area", cell: [x, 0], size: 3 })),
    });
    const state = p.initial.slice();
    assert.ok(propagate(p, state));
    assert.equal(state[0], Joined);
    const twins = decodePuzzle({
        ...base,
        clues: [{ _tag: "Twins", cell: [0, 0], direction: "Right" }],
    });
    assert.equal(propagate(twins, twins.initial.slice()), false);
});

test("all 3x2 partitions agree with independent area checks with and without a pool", () => {
    for (const rules of [
        [],
        [{ _tag: "ShapePool", shapes: [["#"], ["##"], ["###"], ["##", "#."]] }],
        [{ _tag: "Rectangle" }],
        [{ _tag: "RegionRange", min: 2, max: 4 }],
        [{ _tag: "RegionRange", min: 2, max: 4 }, { _tag: "BrickPattern" }],
    ]) {
        const p = decodePuzzle({ ...base, rules });
        const expected = [...solutions(p)].filter((labels) => {
            const size = (i: number) => labels.filter((v) => v === labels[i]).length;
            return p.edges.every(({ a, b }) => labels[a] === labels[b] || size(a) !== size(b));
        });
        for (const extra of [[], [{ _tag: "Mixing" }]]) {
            const actual = [
                ...solutions(decodePuzzle({ ...base, rules: [...rules, rule, ...extra] })),
            ];
            assert.deepEqual(actual.sort(), expected.sort());
        }
    }
});

test("brick pattern selects a unique tiling of the masked 10x7 board", () => {
    const result = solve(decodePuzzle(brick));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels.filter(Boolean)).size, 23);
    const withoutBrick = { ...brick, rules: brick.rules.filter((r) => r._tag !== "BrickPattern") };
    assert.equal(solve(decodePuzzle(withoutBrick)).status, "multiple");
});

test("two-size coloring matches exhaustive partitions with holes, givens and brick corners", () => {
    for (const mask of [
        ["###", "###", "###"],
        ["###", "#.#", "###"],
        ["###", "##.", "###"],
    ]) {
        const board = { width: 3, height: 3, mask };
        for (const rules of [[], [{ _tag: "BrickPattern" }]]) {
            const input = { ...base, board, rules };
            const puzzle = decodePuzzle(input);
            const all = [...solutions(puzzle)];
            for (const min of [1, 2, 3, 4]) {
                const range = { _tag: "RegionRange", min, max: min + 1 };
                for (const givens of [
                    [],
                    [{ cell: [0, 0], direction: "Right", state: "Joined" }],
                    [{ cell: [0, 0], direction: "Right", state: "Separated" }],
                ]) {
                    const expected = all.filter((labels) => {
                        if (
                            givens.length &&
                            (labels[0] === labels[1]) !== (givens[0]!.state === "Joined")
                        )
                            return false;
                        const sizes = labels.map((id) => labels.filter((n) => n === id).length);
                        return (
                            labels.every(
                                (id, i) => !id || sizes[i] === min || sizes[i] === min + 1,
                            ) &&
                            puzzle.edges.every(
                                ({ a, b }) => labels[a] === labels[b] || sizes[a] !== sizes[b],
                            )
                        );
                    });
                    const actual = [
                        ...solutions(
                            decodePuzzle({ ...input, rules: [...rules, range, rule], givens }),
                        ),
                    ];
                    assert.deepEqual(
                        actual.map((l) => l.join()).sort(),
                        expected.map((l) => l.join()).sort(),
                    );
                }
            }
        }
    }
});

test("six- and seven-cell regions tile the masked board uniquely even without area clues", () => {
    const result = solve(decodePuzzle(alternating));
    assert.equal(result.status, "unique");
    const areas = new Map<number, number>();
    for (const label of result.labels) if (label) areas.set(label, (areas.get(label) ?? 0) + 1);
    assert.equal([...areas.values()].filter((n) => n === 6).length, 8);
    assert.equal([...areas.values()].filter((n) => n === 7).length, 7);
    assert.deepEqual(solve(decodePuzzle({ ...alternating, clues: [] })), result);
});
