import { propagateState } from "../propagate.ts";
import { Joined, Separated, Unknown, type Puzzle } from "./model.ts";

// One level of lookahead. Only a contradiction can discard a child;
// the impact score changes search order, never the solution set.
export function probeEdges(p: Puzzle, state: Uint8Array) {
    const remaining = state.reduce((n, v) => n + Number(v === Unknown), 0);
    // Bound the number of trial propagations at any one node.
    const limit = p.constraints.reduce(
        (max, c) => (typeof c.probeEdges === "number" ? Math.max(max, c.probeEdges) : max),
        96,
    );
    if (remaining > limit) return;
    function trial(edge: number, value: number) {
        const child = state.slice();
        child[edge] = value;
        if (!propagateState(p, child)) return;
        const impact = remaining - child.reduce((n, v) => n + Number(v === Unknown), 0);
        return { child, impact };
    }
    let best = 0,
        children: Uint8Array[] | undefined;
    for (const [edge, value] of state.entries()) {
        if (value !== Unknown) continue;
        const joined = trial(edge, Joined),
            separated = trial(edge, Separated);
        if (!joined) return separated ? [separated.child] : [];
        if (!separated) return [joined.child];
        const score = joined.impact * separated.impact;
        if (score > best) {
            best = score;
            children = [joined.child, separated.child];
        }
    }
    return children;
}
