import { Schema } from "effect";

import type { Edge, Puzzle, Constraint } from "./engine/model.ts";
import type { Compiler, Plugin } from "./engine/plugin.ts";
import type { Inference } from "./inference/engine.ts";

import { Joined, Separated, Unknown } from "./engine/model.ts";
import { edgeFields, positive } from "./engine/plugin.ts";
import { collectFacts } from "./inference/compile.ts";
import { inferences } from "./inference/registry.ts";
import { propagateState } from "./propagate.ts";
import { connectivity } from "./rules/connectivity.ts";
import { placementCover } from "./rules/placement-cover.ts";
import { plugins } from "./rules/registry.ts";
import { readMask } from "./shapes.ts";

export type { Edge, Puzzle } from "./engine/model.ts";
export { Joined, Separated, Unknown } from "./engine/model.ts";

const puzzleSchema = Schema.Struct({
    version: Schema.Literal(1),
    board: Schema.Struct({
        width: positive,
        height: positive,
        mask: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
    rules: Schema.Array(Schema.Unknown),
    clues: Schema.Array(Schema.Unknown),
    givens: Schema.Array(
        Schema.Struct({
            ...edgeFields,
            state: Schema.Literals(["Joined", "Separated"]),
        }),
    ),
});

const readTag = Schema.decodeUnknownSync(Schema.Struct({ _tag: Schema.String }));
export function createDecoder(
    registry: readonly Plugin[],
    deductions: readonly Inference[] = inferences,
) {
    const byName = new Map(registry.map((plugin) => [plugin.name, plugin]));
    if (byName.size !== registry.length) throw new Error("Duplicate plugin name");
    return function decodePuzzle(input: unknown): Puzzle {
        const {
            board: { width, height, mask },
            rules,
            clues,
            givens,
        } = Schema.decodeUnknownSync(puzzleSchema, {
            onExcessProperty: "error",
        })(input);
        if (width * height > 4096) throw new Error("Maximum board size is 4096 cells");
        const active = mask
            ? readMask(mask, width, height)
            : new Array<boolean>(width * height).fill(true);

        const edges: Edge[] = [];
        for (let a = 0; a < width * height; a++) {
            if (!active[a]) continue;
            if (a % width < width - 1 && active[a + 1]) edges.push({ a, b: a + 1 });
            if (active[a + width]) edges.push({ a, b: a + width });
        }

        const offsets = { Right: [1, 0], Left: [-1, 0], Down: [0, 1], Up: [0, -1] } as const;
        const initial = new Uint8Array(edges.length);
        function edgeIndex({ cell: [x, y], direction }: Parameters<Compiler["edgeIndex"]>[0]) {
            const [dx, dy] = offsets[direction];
            const nx = x + dx,
                ny = y + dy;
            if (x >= width || y >= height || nx < 0 || ny < 0 || nx >= width || ny >= height)
                throw new Error(`Invalid internal edge at (${x}, ${y}) ${direction}`);
            const a = y * width + x,
                b = ny * width + nx;
            const index = edges.findIndex((e) => e.a === Math.min(a, b) && e.b === Math.max(a, b));
            if (index < 0) throw new Error("Edge touches a missing cell");
            return index;
        }

        const board = { width, height, active, edges };
        const claims = new Map<string, string>();
        const symbols = new Uint8Array(active.length);
        const seen = new Set<string>();
        const collector = collectFacts(board, symbols);
        const compiler: Compiler = {
            ...collector.inputs,
            symbols,
            claimSymbol(cell, tag) {
                if (!compiler.claim("symbol:" + cell, tag))
                    throw new Error("Duplicate " + tag + " cell");
                symbols[cell] = 1;
            },
            board,
            edgeIndex,
            claim(key, tag) {
                if (claims.get(key) === tag) return false;
                if (claims.has(key)) throw new Error("Conflicting clues at " + key);
                claims.set(key, tag);
                return true;
            },
            setEdge(index, value) {
                if (initial[index] !== Unknown && initial[index] !== value)
                    throw new Error("Conflicting constraints on the same edge");
                initial[index] = value;
            },
        };
        for (const given of givens)
            compiler.setEdge(edgeIndex(given), given.state === "Joined" ? Joined : Separated);
        const constraints: Constraint[] = [connectivity];
        for (const kind of ["rules", "clues"] as const) {
            for (const raw of kind === "rules" ? rules : clues) {
                const { _tag } = readTag(raw);
                const plugin = byName.get(_tag);
                if (!plugin || plugin.kind !== kind)
                    throw new Error("Unknown " + kind + " entry: " + _tag);
                if (kind === "rules" && seen.has(_tag)) throw new Error("Duplicate rule: " + _tag);
                if (kind === "rules") seen.add(_tag);
                const constraint = plugin.compile(raw, compiler);
                if (constraint) constraints.push(constraint);
            }
        }
        const facts = collector.finish(deductions, constraints);
        const sources = constraints.filter((c) => c.placements);
        if (sources.length > 1) throw new Error("Multiple placement sources");
        if (!facts.Contradiction && !sources.length) {
            for (const constraint of constraints) {
                const placements = constraint.fallbackPlacements?.(facts, () =>
                    propagateState({ ...board, constraints, initial, facts }, initial.slice()),
                );
                if (!placements) continue;
                // The originating rule still validates complete answers independently.
                constraints.push({
                    name: "PlacementCover",
                    ...placementCover(board, placements),
                    validate: () => true,
                });
                break;
            }
        }
        return { ...board, constraints, initial, facts };
    };
}
export const decodePuzzle = createDecoder(plugins);
