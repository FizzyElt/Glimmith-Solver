import type { Puzzle } from "./puzzle.ts";

import { Joined, Separated, Unknown } from "./puzzle.ts";

function components(p: Puzzle, state: Uint8Array, includeUnknown: boolean) {
    const count = p.width * p.height;
    const roots = Int32Array.from({ length: count }, (_, i) => i);
    const sizes = new Int32Array(count).fill(1);
    function find(cell: number) {
        while (roots[cell] !== cell) cell = roots[cell]!;
        return cell;
    }
    for (const [i, { a, b }] of p.edges.entries()) {
        if (state[i] !== Joined && !(includeUnknown && state[i] === Unknown)) continue;
        let x = find(a),
            y = find(b);
        if (x === y) continue;
        if (sizes[x]! < sizes[y]!) [x, y] = [y, x];
        roots[y] = x;
        sizes[x] = sizes[x]! + sizes[y]!;
        sizes[y] = 0;
    }
    return { roots: roots.map(find), sizes };
}

// A cut between two components forbids every other edge between them.
function connectivity(p: Puzzle, state: Uint8Array, roots: Int32Array) {
    const cuts = new Set<number>();
    const pair = (x: number, y: number) => Math.min(x, y) * roots.length + Math.max(x, y);
    for (const [i, { a, b }] of p.edges.entries()) {
        if (state[i] !== Separated) continue;
        if (roots[a] === roots[b]) return false;
        cuts.add(pair(roots[a]!, roots[b]!));
    }
    for (const [i, { a, b }] of p.edges.entries()) {
        if (state[i] !== Unknown) continue;
        if (roots[a] === roots[b]) state[i] = Joined;
        else if (cuts.has(pair(roots[a]!, roots[b]!))) state[i] = Separated;
    }
    return true;
}

function regionSize(
    p: Puzzle,
    state: Uint8Array,
    target: number,
    { roots, sizes }: ReturnType<typeof components>,
) {
    if (sizes.some((n) => n > target)) return false;
    const exits = new Int32Array(roots.length);
    const last = new Int32Array(roots.length);
    for (const [i, { a, b }] of p.edges.entries()) {
        if (state[i] !== Unknown) continue;
        const x = roots[a]!,
            y = roots[b]!;
        if (sizes[x]! + sizes[y]! > target) {
            state[i] = Separated;
            continue;
        }
        exits[x] = exits[x]! + 1;
        exits[y] = exits[y]! + 1;
        last[x] = last[y] = i;
    }
    // No final region can cross the perimeter of a possible component.
    const possible = components(p, state, true);
    if (possible.sizes.some((n) => n % target !== 0)) return false;
    for (const [i, n] of sizes.entries()) {
        if (n === 0 || n === target) continue;
        if (exits[i] === 0) return false;
        if (exits[i] === 1) state[last[i]!] = Joined;
    }
    for (const [i, { a }] of p.edges.entries()) {
        if (state[i] === Unknown && possible.sizes[possible.roots[a]!] === target)
            state[i] = Joined;
    }
    return true;
}

export function propagate(p: Puzzle, state: Uint8Array) {
    let remaining = state.reduce((n, e) => n + Number(e === Unknown), 0);
    while (true) {
        const regions = components(p, state, false);
        if (!connectivity(p, state, regions.roots)) return false;
        if (p.size !== undefined && !regionSize(p, state, p.size, regions)) return false;
        const next = state.reduce((n, e) => n + Number(e === Unknown), 0);
        if (next === remaining) return true;
        remaining = next;
    }
}
