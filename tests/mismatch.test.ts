import assert from "node:assert/strict";
import { test } from "node:test";

import towers from "../fixtures/watchtower-mismatch.json" with { type: "json" };
import { fromJSON, toJSON } from "../src/editor/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solve, solutions } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const rule = { _tag: "Mismatch" };
const base = { version: 1, board: { width: 3, height: 2 }, clues: [], givens: [], rules: [rule] };

test("tutorial allows the straight and bent triominoes of equal area", () => {
    const p = decodePuzzle({ ...base, board: { width: 3, height: 4 } });
    const labels = [1, 2, 3, 1, 1, 3, 4, 4, 3, 4, 4, 4];
    const state = Uint8Array.from(p.edges, ({ a, b }) =>
        labels[a] === labels[b] ? Joined : Separated,
    );
    assert.deepEqual(validate(p, state), labels);
    assert.ok(propagate(p, state.slice()));
});

test("nonadjacent regions, rotations and reflections all count as duplicates", () => {
    for (const mask of [["#.##.#"], ["##.#", "...#"], ["#.....#", "###.###"]]) {
        const p = decodePuzzle({
            ...base,
            board: { width: mask[0]!.length, height: mask.length, mask },
        });
        const state = new Uint8Array(p.edges.length).fill(Joined);
        assert.equal(validate(p, state), undefined);
        assert.equal(propagate(p, state), false);
    }
});

test("all 3x2 solutions match independent filtering with and without a pool", () => {
    const pool = { _tag: "ShapePool", shapes: [["#"], ["##"], ["###"], ["##", "#."]] };
    for (const rules of [[], [pool], [{ _tag: "RegionRange", max: 5 }]]) {
        const expected = Array.from(solutions(decodePuzzle({ ...base, rules }))).filter(
            (labels) => {
                // On six cells only areas 1, 2 or 3 can repeat. Area 3 has two shapes.
                const ids = new Set(labels);
                const shapes = Array.from(ids, (id) => {
                    const cells = labels.flatMap((value, i) => (value === id ? [i] : []));
                    if (cells.length !== 3) return cells.length;
                    return new Set(cells.map((i) => i % 3)).size === 3 ? "line" : "bend";
                });
                return new Set(shapes).size === ids.size;
            },
        );
        for (const combined of [
            [...rules, rule],
            [rule, ...rules],
        ]) {
            const input = toJSON(fromJSON({ ...base, rules: combined }));
            assert.deepEqual(
                Array.from(solutions(decodePuzzle(input)))
                    .map((l) => l.join())
                    .sort(),
                expected.map((l) => l.join()).sort(),
            );
        }
    }
});

test("shape pool cannot reuse a domino, including a rotated copy", () => {
    const p = decodePuzzle({
        ...base,
        rules: [rule, { _tag: "ShapePool", shapes: [["##"], ["#", "#"]] }],
    });
    assert.equal(propagate(p, p.initial.slice()), false);
    assert.equal(solve(p).status, "unsatisfiable");
});

test("watchtowers and distinct shapes across two islands need both given cuts for uniqueness", () => {
    const result = solve(decodePuzzle(towers));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels.filter(Boolean)).size, 17);
    for (const given of towers.givens)
        assert.equal(solve(decodePuzzle({ ...towers, givens: [given] })).status, "multiple");
});
