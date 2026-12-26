import { Schema } from "effect";

import type { Board } from "../engine/model.ts";
import type { Placement } from "../shapes.ts";

import { Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";

type Pair = { a: number; b: number; same: boolean };
const pairs = new WeakMap<Board, Pair[]>();
function registerPair(board: Board, pair: Pair) {
    if (!pairs.has(board)) pairs.set(board, []);
    pairs.get(board)!.push(pair);
}

export function shapePairs(board: Board): readonly Pair[] {
    return pairs.get(board) ?? [];
}

function shapePair(name: string, requireSame: boolean) {
    return definePlugin(
        name,
        "clues",
        Schema.Struct({ ...edgeFields, _tag: Schema.Literal(name) }),
        (data, compiler) => {
            const index = compiler.edgeIndex(data);
            if (!compiler.claim("shape-pair:" + index, name)) return;
            compiler.setEdge(index, Separated);
            const { a, b } = compiler.board.edges[index]!;
            registerPair(compiler.board, { a, b, same: requireSame });
            return {
                validate: ({ labels, shapeOf }) =>
                    labels[a] !== labels[b] && (shapeOf(a) === shapeOf(b)) === requireSame,
                propagate(ctx) {
                    const candidates = ctx.candidates;
                    if (!candidates) return true;
                    const left = candidates.filter((c) => c.cells.includes(a));
                    const right = candidates.filter((c) => c.cells.includes(b));
                    function supported(c: Placement, others: Placement[]) {
                        return others.some(
                            (other) =>
                                (other.key === c.key) === requireSame &&
                                !c.cells.some((cell) => other.cells.includes(cell)),
                        );
                    }
                    ctx.retain((c) => {
                        if (c.cells.includes(a)) return supported(c, right);
                        if (c.cells.includes(b)) return supported(c, left);
                        return true;
                    });

                    return true;
                },
            };
        },
    );
}
export const twins = shapePair("Twins", true);
export const antiTwins = shapePair("AntiTwins", false);
