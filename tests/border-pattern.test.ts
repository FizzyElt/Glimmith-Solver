import assert from "node:assert/strict";
import { test } from "node:test";

import brickSample from "../fixtures/brick-pattern.json" with { type: "json" };
import loopSample from "../fixtures/loop-pattern.json" with { type: "json" };
import { fromJSON, toJSON } from "../src/editor/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const loop = { _tag: "LoopPattern" },
    brick = { _tag: "BrickPattern" };
const base = { version: 1, board: { width: 3, height: 3 }, rules: [], clues: [], givens: [] };

test("all small partitions match clockwise label transitions, including holes and exterior", () => {
    for (const mask of [
        ["###", "###", "###"],
        ["###", "#.#", "###"],
        [".##", "##.", "#.#"],
        ["#.", ".#"],
        ["#", "#", "#"],
    ]) {
        const width = mask[0]!.length,
            height = mask.length;
        const input = { ...base, board: { width, height, mask } };
        const all = [...solutions(decodePuzzle(input))];
        for (const rules of [[loop], [brick], [loop, brick]]) {
            const expected = all.filter((labels) => {
                const at = (x: number, y: number) =>
                    mask[y]?.[x] === "#" ? labels[y * width + x] : 0;
                for (let x = 0; x <= width; x++)
                    for (let y = 0; y <= height; y++) {
                        const around = [at(x - 1, y - 1), at(x, y - 1), at(x, y), at(x - 1, y)];
                        const degree = around.filter((n, i) => n !== around[(i + 1) % 4]).length;
                        if (
                            (degree === 3 && rules.includes(loop)) ||
                            (degree === 4 && rules.includes(brick))
                        )
                            return false;
                    }
                return true;
            });
            const actual = [...solutions(decodePuzzle({ ...input, rules }))];
            assert.deepEqual(
                actual.map((l) => l.join()).sort(),
                expected.map((l) => l.join()).sort(),
            );
        }
    }
});

test("loop joins the perimeter and brick prevents a fourth border", () => {
    const p = decodePuzzle({ ...base, rules: [loop] });
    const state = p.initial.slice();
    assert.ok(propagate(p, state));
    assert.equal(state.filter((v) => v === Joined).length, 8);
    assert.equal(validate(p, new Uint8Array(state.length).fill(Separated)), undefined);
    const q = decodePuzzle({ ...base, board: { width: 2, height: 2 }, rules: [brick] });
    const s = q.initial.slice();
    s.fill(Separated, 0, 3);
    assert.ok(propagate(q, s));
    assert.equal(s[3], Joined);
    assert.equal(validate(q, new Uint8Array(4).fill(Separated)), undefined);
});

test("four fixed borders at diagonal cells are allowed only by loop", () => {
    const input = { ...base, board: { width: 2, height: 2, mask: ["#.", ".#"] } };
    assert.equal(solve(decodePuzzle({ ...input, rules: [loop] })).status, "unique");
    assert.equal(solve(decodePuzzle({ ...input, rules: [brick] })).status, "unsatisfiable");
});

test("both examples need their pattern for uniqueness and round trip through the editor", () => {
    for (const sample of [loopSample, brickSample]) {
        const input = toJSON(fromJSON(sample));
        assert.deepEqual(input.rules, sample.rules);
        assert.equal(solve(decodePuzzle(input)).status, "unique");
        assert.equal(
            solve(decodePuzzle({ ...input, rules: input.rules.slice(0, -1) })).status,
            "multiple",
        );
    }
});
