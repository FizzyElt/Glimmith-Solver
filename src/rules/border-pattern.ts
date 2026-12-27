import { Schema } from "effect";

import { type Board, Separated, Unknown } from "../engine/model.ts";
import { definePlugin } from "../engine/plugin.ts";

function junctions({ width, height, active, edges }: Board) {
    const stride = width + 1;
    const vertices = Array.from({ length: stride * (height + 1) }, () => ({
        fixed: 0,
        edges: [] as number[],
    }));
    const corner = (cell: number) => cell + Math.floor(cell / width);
    // Each cell contributes two sides per corner. Shared sides are counted
    // twice here and replaced by one variable edge at each endpoint below.
    for (const [cell, on] of active.entries()) {
        if (!on) continue;
        const v = corner(cell);
        for (const i of [v, v + 1, v + stride, v + stride + 1]) vertices[i]!.fixed += 2;
    }
    for (const [index, { a, b }] of edges.entries()) {
        const v = corner(b);
        const end = v + (a % width === b % width ? 1 : stride);
        for (const i of [v, end]) {
            vertices[i]!.fixed -= 2;
            vertices[i]!.edges.push(index);
        }
    }
    return vertices;
}

function borderPattern(name: string, forbidden: number) {
    return definePlugin(
        name,
        "rules",
        Schema.Struct({ _tag: Schema.Literal(name) }),
        (_, { board, addFact }) => {
            if (forbidden === 4) addFact("NoFourWayBorders", true);
            const points = junctions(board).filter(
                ({ fixed, edges }) => fixed <= forbidden && fixed + edges.length >= forbidden,
            );
            return {
                validate({ state }) {
                    return points.every(
                        ({ fixed, edges }) =>
                            fixed + edges.filter((i) => state[i] === Separated).length !==
                            forbidden,
                    );
                },
                propagate(ctx) {
                    for (const { fixed, edges } of points) {
                        let count = fixed,
                            unknown = 0,
                            last = -1;
                        for (const i of edges) {
                            if (ctx.edge(i) === Separated) count++;
                            else if (ctx.edge(i) === Unknown) {
                                unknown++;
                                last = i;
                            }
                        }
                        if (!unknown && count === forbidden) return false;
                        if (unknown !== 1) continue;
                        if (count === forbidden && !ctx.separate(last)) return false;
                        if (count + 1 === forbidden && !ctx.join(last)) return false;
                    }
                    return true;
                },
            };
        },
    );
}

export const loopPattern = borderPattern("LoopPattern", 3);
export const brickPattern = borderPattern("BrickPattern", 4);
