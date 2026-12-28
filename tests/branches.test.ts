import assert from "node:assert/strict";
import { test } from "node:test";

import { selectBranches, type BranchSuggestion } from "../src/engine/branches.ts";
import { SolverContext } from "../src/engine/context.ts";
import { Joined, Separated, Unknown, type Constraint } from "../src/engine/model.ts";
import { probeEdges } from "../src/engine/probe.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { solutions } from "../src/solver.ts";

function line(width: number) {
    return decodePuzzle({
        version: 1,
        board: { width, height: 1 },
        rules: [],
        clues: [],
        givens: [],
    });
}

function equal(...edges: number[]): BranchSuggestion {
    return {
        branches: ([Joined, Separated] as const).map((value) => ({
            assignments: edges.map((edge) => ({ edge, value })),
        })),
    };
}

function choose(...options: BranchSuggestion[]) {
    const p = line(7);
    const ctx = new SolverContext(p, p.initial);
    return selectBranches(
        ctx,
        options.map((option) => ({
            name: "Test",
            validate: () => true,
            suggest: () => [option],
        })),
        0,
    );
}

test("prefer more guaranteed assignments per alternative, then fewer alternatives", () => {
    const three = {
        branches: [
            ...equal(1, 2, 3).branches,
            {
                assignments: [
                    { edge: 1, value: Joined },
                    { edge: 2, value: Separated },
                    { edge: 3, value: Joined },
                ],
            },
        ],
    } as const;
    assert.deepEqual(choose(three), three.branches);
    for (const options of [
        [three, equal(4, 5)],
        [equal(4, 5), three],
    ])
        assert.deepEqual(choose(...options), equal(4, 5).branches);
    assert.deepEqual(choose(equal(4, 5), equal(1, 2, 3)), equal(1, 2, 3).branches);
});

test("shared edges break ties, repeated assignments do not inflate impact", () => {
    assert.deepEqual(choose(equal(1, 2), equal(3, 4), equal(4)), equal(3, 4).branches);
    assert.deepEqual(choose(equal(1, 1, 1), equal(2, 3)), equal(2, 3).branches);
});

test("no-op and inconsistent alternatives discard the whole suggestion", () => {
    const fallback = equal(0).branches.slice().reverse();
    for (const assignments of [
        [],
        [
            { edge: 1, value: Joined },
            { edge: 1, value: Separated },
        ],
    ] as const) {
        assert.deepEqual(
            choose({ branches: [...equal(2, 3).branches, { assignments }] }),
            fallback,
        );
    }
});

test("custom branching sees stable propagation and only visits the two valid alternatives", () => {
    const p = line(4);
    let suggestions = 0,
        validations = 0;
    const rule: Constraint = {
        name: "Equal",
        suggest(ctx) {
            suggestions++;
            assert.equal(ctx.edge(0), Joined);
            assert.equal(ctx.edge(1), Unknown);
            assert.equal(ctx.edge(2), Unknown);
            return [equal(1, 2)];
        },
        validate({ state }) {
            validations++;
            return state[1] === state[2];
        },
    };
    const given: Constraint = {
        name: "Given",
        propagate: (ctx) => ctx.join(0),
        validate: ({ state }) => state[0] === Joined,
    };
    const result = Array.from(solutions({ ...p, constraints: [...p.constraints, rule, given] }));
    assert.deepEqual(result.sort(), [
        [1, 1, 1, 1],
        [1, 1, 2, 3],
    ]);
    assert.equal(suggestions, 1);
    assert.equal(validations, 2);
    assert.deepEqual(p.initial, new Uint8Array(3));
});

test("edge probes prune only failed alternatives and leave the parent untouched", () => {
    const p = line(4);
    const rule: Constraint = {
        name: "NoJoin",
        probeEdges: true,
        propagate: (ctx) => ctx.edge(1) !== Joined,
        validate: ({ state }) => state[1] === Separated,
    };
    const puzzle = { ...p, constraints: [...p.constraints, rule] };
    const children = probeEdges(puzzle, p.initial);
    assert.deepEqual(children, [Uint8Array.of(Unknown, Separated, Unknown)]);
    assert.deepEqual(p.initial, new Uint8Array(3));
    assert.deepEqual(
        [...solutions(puzzle)].sort(),
        [...solutions(p)].filter((l) => l[1] !== l[2]).sort(),
    );
    const impossible = { ...rule, propagate: (ctx: SolverContext) => ctx.edge(1) === Unknown };
    assert.deepEqual(probeEdges({ ...p, constraints: [impossible] }, p.initial), []);
});

test("probes prefer a decision that fixes more edges on both sides", () => {
    const p = line(4);
    const rule: Constraint = {
        name: "Pair",
        propagate(ctx) {
            if (ctx.edge(1) === Unknown) return true;
            return ctx.edge(1) === Joined ? ctx.join(2) : ctx.separate(2);
        },
        validate: ({ state }) => state[1] === state[2],
    };
    const children = probeEdges({ ...p, constraints: [rule] }, p.initial);
    assert.deepEqual(children, [Uint8Array.of(0, 1, 1), Uint8Array.of(0, 2, 2)]);
});

test("joins merge known regions and cuts split possible regions independently", () => {
    const p = line(3);
    const ctx = new SolverContext(p, p.initial.slice());
    const possible = ctx.possibleRegions();
    assert.deepEqual([...ctx.regionMembers.values()], [[0], [1], [2]]);
    assert.deepEqual([...ctx.regions.sizes], [1, 1, 1]);
    assert.deepEqual([...possible.sizes], [3, 0, 0]);

    assert.ok(ctx.join(0));
    const joined = ctx.regions;
    const members = ctx.regionMembers;
    assert.deepEqual([...members.values()], [[0, 1], [2]]);
    assert.deepEqual([...joined.sizes], [2, 0, 1]);
    assert.equal(ctx.possibleRegions(), possible);

    assert.ok(ctx.separate(1));
    assert.equal(ctx.regions, joined);
    assert.equal(ctx.regionMembers, members);
    assert.deepEqual([...ctx.possibleRegions().sizes], [2, 0, 1]);
});

test("switching search order before a late first answer enumerates each solution once", () => {
    const p = line(11);
    const late: Constraint = {
        name: "Late",
        validate: ({ state }) => state[0] === Separated && state[1] === Separated,
    };
    const results = [...solutions({ ...p, constraints: [...p.constraints, late] })];
    assert.equal(results.length, 256);
    assert.equal(new Set(results.map((labels) => labels.join())).size, 256);
    assert.ok(results.every((labels) => labels[0] !== labels[1] && labels[1] !== labels[2]));
    assert.deepEqual(p.initial, new Uint8Array(10));
});
