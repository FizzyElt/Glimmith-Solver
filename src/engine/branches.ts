import type { SolverContext } from "./context.ts";
import type { Constraint } from "./model.ts";

import { Joined, Separated, Unknown } from "./model.ts";

export type BranchContext = Pick<
    SolverContext,
    "edge" | "board" | "regions" | "regionMembers" | "candidates" | "allows"
>;
export interface EdgeAssignment {
    readonly edge: number;
    readonly value: typeof Joined | typeof Separated;
}
export interface Branch {
    readonly assignments: readonly EdgeAssignment[];
}
// Each solution of the current state must satisfy exactly one alternative.
export interface BranchSuggestion {
    // A rule may prefer branching on a complete region over a single edge.
    readonly preferred?: boolean;
    readonly branches: readonly Branch[];
}

// Only count distinct unknown edges. A suggestion is optional, so ignore it
// entirely if a branch conflicts with the state or could revisit this node.
function normalize(ctx: BranchContext, suggestion: BranchSuggestion) {
    if (suggestion.branches.length < 2) return;
    const branches: Branch[] = [];
    const edges = new Set<number>();
    let impact = Infinity;
    for (const branch of suggestion.branches) {
        const pending = new Map<number, EdgeAssignment>();
        for (const a of branch.assignments) {
            const current = ctx.edge(a.edge);
            if (current === a.value) continue;
            if (
                current !== Unknown ||
                (pending.has(a.edge) && pending.get(a.edge)!.value !== a.value)
            )
                return;
            pending.set(a.edge, a);
            edges.add(a.edge);
        }
        if (!pending.size) return;
        impact = Math.min(impact, pending.size);
        branches.push({ assignments: [...pending.values()] });
    }
    return { branches, edges, score: impact / branches.length };
}

export function selectBranches(
    ctx: BranchContext,
    constraints: readonly Constraint[],
    fallback: number,
): readonly Branch[] {
    const choices = [];
    const frequency = new Map<number, number>();
    // A plain edge fixes one variable in each of two alternatives.
    let bestScore = 1 / 2,
        bestCount = 2;
    for (const constraint of constraints) {
        if (!constraint.suggest) continue;
        for (const suggestion of constraint.suggest(ctx)) {
            const choice = normalize(ctx, suggestion);
            if (!choice) continue;
            if (suggestion.preferred) return choice.branches;
            for (const edge of choice.edges) frequency.set(edge, (frequency.get(edge) ?? 0) + 1);
            const count = choice.branches.length;
            if (choice.score < bestScore || (choice.score === bestScore && count > bestCount))
                continue;
            if (choice.score > bestScore || count < bestCount) choices.length = 0;
            bestScore = choice.score;
            bestCount = count;
            choices.push(choice);
        }
    }
    // Approximate degree by counting shared edges across proposals at this node.
    let best: readonly Branch[] | undefined,
        maxOverlap = -1;
    for (const choice of choices) {
        let overlap = 0;
        for (const edge of choice.edges) overlap += frequency.get(edge)! - 1;
        if (overlap > maxOverlap) {
            best = choice.branches;
            maxOverlap = overlap;
        }
    }
    return (
        best ?? [
            { assignments: [{ edge: fallback, value: Separated }] },
            { assignments: [{ edge: fallback, value: Joined }] },
        ]
    );
}

// Grow fragments with many fixed borders and few remaining exits first.
// Only the order changes: both states of the chosen edge remain possible.
export function growthEdge(ctx: BranchContext, fallback: number) {
    const { roots } = ctx.regions;
    const exits = new Int32Array(roots.length),
        cuts = new Int32Array(roots.length);
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        const x = roots[a]!,
            y = roots[b]!;
        if (x === y) continue;
        const counts = ctx.edge(i) === Separated ? cuts : exits;
        counts[x]!++;
        counts[y]!++;
    }
    const score = (r: number) => (cuts[r]! + 1) / exits[r]!;
    let best = 0,
        edge = fallback;
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        if (ctx.edge(i) !== Unknown) continue;
        const weight = score(roots[a]!) + score(roots[b]!);
        if (weight > best) {
            best = weight;
            edge = i;
        }
    }
    return edge;
}
