import { Schema } from "effect";

import type { FactStore, RegionHint } from "../inference/facts.ts";
import type { Board, Constraint, Joined, Separated } from "./model.ts";

export const positive = Schema.Int.check(Schema.isGreaterThan(0));
const coordinate = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
export const edgeFields = {
    cell: Schema.Tuple([coordinate, coordinate]),
    direction: Schema.Literals(["Right", "Down", "Left", "Up"]),
};
const location = Schema.Struct(edgeFields);
export interface Compiler {
    board: Board;
    addFact: FactStore["add"];
    hintRegion(hint: RegionHint): void;
    readonly symbols: Readonly<Uint8Array>;
    claimSymbol(cell: number, tag: string): void;
    edgeIndex(position: typeof location.Type): number;
    setEdge(index: number, value: typeof Joined | typeof Separated): void;
    // Claims with the same group and location must agree.
    claim(key: string, tag: string): boolean;
}

export interface Plugin {
    name: string;
    kind: "rules" | "clues";
    compile(input: unknown, compiler: Compiler): Constraint | undefined;
}

export function definePlugin<T>(
    name: string,
    kind: Plugin["kind"],
    schema: Schema.ConstraintDecoder<T>,
    build: (data: T, compiler: Compiler) => Omit<Constraint, "name"> | undefined,
): Plugin {
    const decode = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" });
    return {
        name,
        kind,
        compile(input, compiler) {
            const result = build(decode(input), compiler);
            return result && { ...result, name };
        },
    };
}
