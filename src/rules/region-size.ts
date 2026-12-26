import { Schema } from "effect";

import { type Constraint, Unknown } from "../engine/model.ts";
import { type Compiler, definePlugin, positive } from "../engine/plugin.ts";
// With a fixed size, adjacent regions can never differ in area.
const fixedSizes = new WeakSet<Compiler>();
export function hasFixedSize(compiler: Compiler) {
    return fixedSizes.has(compiler);
}

export const regionSize = definePlugin(
    "RegionSize",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("RegionSize"), size: positive }),
    ({ size }, compiler) => bounds(compiler, size, size),
);

export const regionRange = definePlugin(
    "RegionRange",
    "rules",
    Schema.Struct({
        _tag: Schema.Literal("RegionRange"),
        min: Schema.optionalKey(positive),
        max: Schema.optionalKey(positive),
    }),
    ({ min, max }, compiler) => {
        if (min === undefined && max === undefined) throw new Error("請設定面積下限或上限");
        return bounds(compiler, min ?? 1, max ?? Number.MAX_SAFE_INTEGER);
    },
);

function bounds(compiler: Compiler, min: number, max: number): Omit<Constraint, "name"> {
    if (min > max) throw new Error("範圍下限不可大於上限");
    if (min === max) fixedSizes.add(compiler);
    const accepts = (n: number) => n >= min && n <= max;
    return {
        acceptsPlacement: (c) => accepts(c.cells.length),
        validate: ({ regions }) => regions.every((region) => accepts(region.length)),
        propagate(ctx) {
            const p = ctx.board;
            const { roots, sizes } = ctx.regions;
            if (sizes.some((n) => n > max)) return false;
            const exits = new Int32Array(roots.length);
            const last = new Int32Array(roots.length);
            for (const [i, { a, b }] of p.edges.entries()) {
                if (ctx.edge(i) !== Unknown) continue;
                const x = roots[a]!,
                    y = roots[b]!;
                if (x === y) continue;
                if (sizes[x]! + sizes[y]! > max) {
                    if (!ctx.separate(i)) return false;
                    continue;
                }
                exits[x] = exits[x]! + 1;
                exits[y] = exits[y]! + 1;
                last[x] = last[y] = i;
            }
            // No final region can cross the perimeter of a possible component.
            const possible = ctx.possibleRegions();
            if (possible.sizes.some((n) => Math.ceil(n / max) > Math.floor(n / min))) return false;
            for (const [i, n] of sizes.entries()) {
                if (n === 0 || n >= min) continue;
                if (exits[i] === 0) return false;
                if (exits[i] === 1 && !ctx.join(last[i]!)) return false;
            }
            // A component smaller than two minimum regions must stay together.
            for (const [i, { a }] of p.edges.entries()) {
                if (ctx.edge(i) === Unknown && possible.sizes[possible.roots[a]!]! < 2 * min) {
                    if (!ctx.join(i)) return false;
                }
            }
            return true;
        },
    };
}
