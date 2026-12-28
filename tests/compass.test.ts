import assert from "node:assert/strict";
import { test } from "node:test";

import sample from "../fixtures/compass.json" with { type: "json" };
import { expandSide, fromJSON, resize } from "../src/editor/model.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const base = { version: 1, board: { width: 3, height: 3 }, clues: [], rules: [], givens: [] };
const clue = (counts: unknown, cell = [1, 1]) => ({ _tag: "Compass", cell, counts });

test("compass counts full rows and columns on each side, including diagonals", () => {
    const partitions = [...solutions(decodePuzzle(base))];
    const sides = { Up: [0, 1, 2], Down: [6, 7, 8], Left: [0, 3, 6], Right: [2, 5, 8] };
    for (const counts of [
        { Up: 0 },
        { Down: 2 },
        { Left: 1, Right: 3 },
        { Up: 1, Right: 2, Down: 3, Left: 1 },
    ]) {
        const expected = partitions.filter((labels) =>
            Object.entries(counts).every(
                ([key, n]) =>
                    sides[key as keyof typeof sides].filter((i) => labels[i] === labels[4])
                        .length === n,
            ),
        );
        const actual = [...solutions(decodePuzzle({ ...base, clues: [clue(counts)] }))];
        assert.deepEqual(actual.map((l) => l.join()).sort(), expected.map((l) => l.join()).sort());
    }
});

test("7x7 compass spiral has the unique partition from 0517", () => {
    assert.deepEqual(solve(decodePuzzle(sample)), {
        status: "unique",
        labels: ["1111122", "1333112", "4111011", "4101151", "4116151", "4416151", "0116111"]
            .join("")
            .split("")
            .map(Number),
    });
    const draft = fromJSON(sample);
    assert.deepEqual(expandSide(draft, "left", 1).compasses["4,6"], { Up: 2, Left: 0, Right: 0 });
    assert.equal(resize(draft, 7, 7, { x: 3, y: 6, on: false }).compasses["3,6"], undefined);
});

test("blank compasses count for Solitary and numbered compasses filter shape placements", () => {
    const line = { ...base, board: { width: 3, height: 1 } };
    const solitary = {
        ...line,
        rules: [{ _tag: "Solitary" }],
        clues: [clue({}, [0, 0]), clue({ Left: 0 }, [2, 0])],
    };
    assert.deepEqual(solve(decodePuzzle(solitary)), { status: "unique", labels: [1, 1, 2] });
    const pool = {
        ...line,
        rules: [{ _tag: "ShapePool", shapes: [["#"], ["##"]] }],
        clues: [clue({ Left: 1 }, [1, 0])],
    };
    assert.deepEqual(solve(decodePuzzle(pool)), { status: "unique", labels: [1, 1, 2] });
    assert.equal(
        solve(decodePuzzle({ ...line, clues: [clue({ Right: 2 }, [1, 0])] })).status,
        "unsatisfiable",
    );
});

test("rejects invalid directions, counts, locations and overlapping symbols", () => {
    for (const counts of [{ North: 1 }, { Left: -1 }, { Up: 1.5 }, { Right: "0" }])
        assert.throws(() => decodePuzzle({ ...base, clues: [clue(counts)] }));
    assert.throws(() => decodePuzzle({ ...sample, clues: [clue({}, [4, 2])] }));
    assert.throws(() =>
        decodePuzzle({ ...base, clues: [clue({}), { _tag: "Area", cell: [1, 1], size: 1 }] }),
    );
});

test("joint compass deductions preserve all small partitions, with and without Solitary", () => {
    const partitions = [...solutions(decodePuzzle(base))];
    const solitary = [{ _tag: "Solitary" }];
    for (const [rules, clues] of [
        [[], [clue({ Right: 2 }, [0, 0]), clue({ Right: 1 }, [1, 0])]],
        [[], [clue({ Up: 2 }, [0, 2]), clue({ Up: 3 }, [2, 2])]],
        [[], [clue({ Down: 2 }, [2, 0]), clue({ Down: 2 }, [2, 1])]],
        [[], [clue({ Left: 2 }, [2, 1]), clue({ Left: 1 }, [1, 0])]],
        [
            solitary,
            [clue({ Right: 2 }, [0, 0]), clue({ Right: 2 }, [0, 1]), clue({ Right: 2 }, [0, 2])],
        ],
        [solitary, [clue({}, [0, 1]), clue({ Right: 6 }, [0, 0]), clue({}, [0, 2])]],
        [solitary, [clue({ Down: 1, Right: 1 }, [0, 0]), clue({ Up: 3 }, [2, 2])]],
        [[], [clue({ Down: 4 }, [1, 0]), clue({ Down: 0 }, [1, 1])]],
        [solitary, [clue({ Right: 1 }, [0, 0]), clue({ Up: 1 }, [2, 1]), clue({}, [0, 2])]],
        [solitary, [clue({ Up: 2 }, [0, 1]), clue({ Up: 1 }, [2, 1]), clue({}, [1, 2])]],
    ]) {
        const p = decodePuzzle({ ...base, rules, clues });
        const expected = partitions.filter((l) =>
            validate(
                p,
                Uint8Array.from(p.edges, ({ a, b }) => (l[a] === l[b] ? Joined : Separated)),
            ),
        );
        assert.ok(expected.length, JSON.stringify(clues));
        assert.deepEqual(
            [...solutions(p)].map((l) => l.join()).sort(),
            expected.map((l) => l.join()).sort(),
        );
    }
});

test("1258 resolves competing compass paths through unmarked cells", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 13, height: 13 },
        rules: [{ _tag: "Solitary" }],
        clues: [
            clue({ Down: 1 }, [1, 1]),
            clue({ Up: 4 }, [3, 1]),
            clue({ Up: 3, Down: 3 }, [5, 1]),
            clue({}, [7, 1]),
            clue({ Up: 2 }, [9, 1]),
            clue({ Up: 0, Left: 1 }, [11, 1]),
            clue({}, [1, 3]),
            clue({}, [2, 3]),
            clue({ Down: 2, Right: 2 }, [3, 3]),
            clue({ Up: 1 }, [5, 3]),
            clue({}, [6, 3]),
            clue({ Right: 0 }, [7, 3]),
            clue({ Left: 0, Right: 1 }, [9, 3]),
            clue({ Up: 0, Down: 1 }, [11, 3]),
            clue({}, [3, 4]),
            clue({}, [7, 4]),
            clue({ Up: 1, Right: 1 }, [1, 5]),
            clue({ Down: 3, Right: 2 }, [3, 5]),
            clue({ Up: 5, Right: 4 }, [5, 5]),
            clue({}, [6, 5]),
            clue({}, [7, 5]),
            clue({ Down: 1 }, [9, 5]),
            clue({ Right: 4 }, [11, 5]),
            clue({}, [1, 7]),
            clue({}, [3, 7]),
            clue({}, [5, 7]),
            clue({ Down: 2 }, [9, 7]),
            clue({ Down: 2 }, [11, 7]),
            clue({}, [1, 8]),
            clue({}, [9, 8]),
            clue({ Right: 0 }, [1, 9]),
            clue({ Left: 0, Right: 1 }, [3, 9]),
            clue({ Right: 0 }, [5, 9]),
            clue({ Left: 0 }, [7, 9]),
            clue({ Up: 2 }, [9, 9]),
            clue({ Up: 2, Right: 0 }, [11, 9]),
            clue({ Right: 0 }, [3, 10]),
            clue({ Left: 0 }, [7, 10]),
            clue({ Left: 0 }, [1, 11]),
            clue({ Up: 0, Left: 1 }, [3, 11]),
            clue({ Up: 1 }, [5, 11]),
            clue({ Left: 1 }, [7, 11]),
            clue({ Right: 2 }, [9, 11]),
            clue({ Down: 0, Left: 1 }, [11, 11]),
        ],
    });
    const result = solve(p);
    assert.equal(result.status, "unique");
    assert.equal(Math.max(...result.labels), 44);
});
