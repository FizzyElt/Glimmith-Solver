import type { KnownFacts } from "../inference/facts.ts";
import type { Placement } from "../shapes.ts";
import type { BranchContext, BranchSuggestion } from "./branches.ts";
import type { SolverContext } from "./context.ts";

export const Unknown = 0;
export const Joined = 1;
export const Separated = 2;

export interface Edge {
    readonly a: number;
    readonly b: number;
}
export interface Board {
    readonly width: number;
    readonly height: number;
    readonly active: readonly boolean[];
    readonly edges: readonly Edge[];
}
export interface Solution {
    readonly board: Board;
    readonly state: Readonly<Uint8Array>;
    readonly labels: readonly number[];
    readonly regions: readonly (readonly number[])[];
    shapeOf(cell: number): string;
}
export interface Constraint {
    readonly name: string;
    // A numeric value can raise the default limit on undecided edges for probing.
    readonly probeEdges?: boolean | number;
    readonly areaComparisons?: ReadonlyMap<number, { large: number; small: number }>;
    readonly placements?: readonly Placement[];
    // Optional exhaustive source, evaluated only if no explicit pool was supplied.
    fallbackPlacements?(
        facts: KnownFacts,
        initialContext: () => SolverContext | undefined,
    ): readonly Placement[] | undefined;
    acceptsPlacement?(placement: Placement): boolean;
    allowsNeighbors?(a: Placement, b: Placement): boolean;
    suggest?(ctx: BranchContext): Iterable<BranchSuggestion>;
    propagate?(ctx: SolverContext): boolean;
    validate(solution: Solution): boolean;
}
export interface Puzzle extends Board {
    readonly facts: KnownFacts;
    readonly initial: Uint8Array;
    readonly constraints: readonly Constraint[];
}
