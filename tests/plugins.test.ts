import { Schema } from "effect";
import assert from "node:assert/strict";
import { test } from "node:test";

import { definePlugin, positive } from "../src/engine/plugin.ts";
import { propagate } from "../src/propagate.ts";
import { createDecoder, decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { plugins } from "../src/rules/registry.ts";
import { solutions, solve } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const base = { version: 1, board: { width: 2, height: 1 }, rules: [], clues: [], givens: [] };
const count = definePlugin(
    "Count",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Count"), n: positive }),
    ({ n }) => ({
        validate: ({ regions }) => regions.length === n,
    }),
);

test("a local validation-only plugin does not change the default registry", () => {
    const decode = createDecoder([...plugins, count]);
    const rule = { _tag: "Count", n: 2 };
    const input = { ...base, rules: [rule] };
    assert.deepEqual(solve(decode(input)), { status: "unique", labels: [1, 2] });
    assert.throws(() => decodePuzzle(input));
    assert.throws(() => createDecoder([count, count]));
    assert.throws(() => decode({ ...base, clues: [rule] }));
    assert.throws(() => decode({ ...base, rules: [rule, rule] }));
    assert.throws(() => decode({ ...base, rules: [{ ...rule, n: 0 }] }));
    assert.throws(() => decode({ ...base, rules: [{ ...rule, typo: true }] }));
});

test("placement-only changes trigger another round, regardless of rule order", () => {
    const pool = { _tag: "ShapePool", shapes: [["#"], ["##"]] };
    const pairs = definePlugin(
        "Pairs",
        "rules",
        Schema.Struct({ _tag: Schema.Literal("Pairs") }),
        () => ({
            propagate(ctx) {
                ctx.retain((c) => c.cells.length === 2);
                return true;
            },
            validate: ({ regions }) => regions.every((r) => r.length === 2),
        }),
    );
    const decode = createDecoder([...plugins, pairs]);
    for (const rules of [
        [pool, { _tag: "Pairs" }],
        [{ _tag: "Pairs" }, pool],
    ]) {
        const p = decode({ ...base, rules });
        const state = p.initial.slice();
        assert.ok(propagate(p, state));
        assert.deepEqual(state, Uint8Array.of(Joined));
        assert.equal(validate(p, Uint8Array.of(Separated)), undefined);
        assert.equal(propagate(p, Uint8Array.of(Separated)), false);
        assert.deepEqual(Array.from(solutions(p)), [[1, 1]]);
    }
});

test("candidate reductions stay local to each search branch", () => {
    const p = decodePuzzle({ ...base, rules: [{ _tag: "ShapePool", shapes: [["#"], ["##"]] }] });
    for (let i = 0; i < 2; i++)
        assert.deepEqual(Array.from(solutions(p)), [
            [1, 1],
            [1, 2],
        ]);
});
