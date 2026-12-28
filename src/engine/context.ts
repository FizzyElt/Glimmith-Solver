import type { Placement } from "../shapes.ts";
import type { Board, Puzzle } from "./model.ts";

import { Joined, Separated, Unknown } from "./model.ts";

function components(p: Board, state: Uint8Array, includeUnknown: boolean) {
    const count = p.width * p.height;
    const roots = Int32Array.from({ length: count }, (_, i) => i);
    const sizes = Int32Array.from(p.active, Number);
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

export class SolverContext {
    readonly board: Board;
    readonly facts: Puzzle["facts"];
    readonly #constraints: Puzzle["constraints"];
    readonly #state: Uint8Array;
    #candidates: readonly Placement[] | undefined;
    #regions: ReturnType<typeof components> | undefined;
    #regionMembers: ReadonlyMap<number, readonly number[]> | undefined;
    #possibleRegions: ReturnType<typeof components> | undefined;
    #revision = 0;
    get revision() {
        return this.#revision;
    }
    constructor(p: Puzzle, state: Uint8Array) {
        this.board = p;
        this.facts = p.facts;
        this.#constraints = p.constraints;
        this.#state = state;
        this.#candidates = p.constraints.find((c) => c.placements)?.placements;
    }
    get regions() {
        return (this.#regions ??= components(this.board, this.#state, false));
    }
    get regionMembers(): ReadonlyMap<number, readonly number[]> {
        if (this.#regionMembers) return this.#regionMembers;
        const { roots } = this.regions;
        const members = new Map<number, number[]>();
        for (let i = 0; i < roots.length; i++) {
            if (!this.board.active[i]) continue;
            const root = roots[i]!;
            const cells = members.get(root);
            if (cells) cells.push(i);
            else members.set(root, [i]);
        }
        return (this.#regionMembers = members);
    }
    possibleRegions() {
        return (this.#possibleRegions ??= components(this.board, this.#state, true));
    }
    edge(i: number) {
        return this.#state[i]!;
    }
    join(i: number) {
        return this.assign(i, Joined);
    }
    separate(i: number) {
        return this.assign(i, Separated);
    }
    private assign(i: number, value: typeof Joined | typeof Separated) {
        if (this.edge(i) !== Unknown) return this.edge(i) === value;
        this.#state[i] = value;
        // Unknown edges already connect possible regions. Only a cut can split them.
        if (value === Joined) {
            this.#regions = undefined;
            this.#regionMembers = undefined;
        } else this.#possibleRegions = undefined;
        this.#revision++;
        return true;
    }
    allows(p: Placement) {
        return this.#constraints.every((c) => !c.acceptsPlacement || c.acceptsPlacement(p));
    }
    allowsNeighbors(a: Placement, b: Placement) {
        return this.#constraints.every((c) => !c.allowsNeighbors || c.allowsNeighbors(a, b));
    }
    get areaComparisons() {
        return this.#constraints.find((c) => c.areaComparisons)?.areaComparisons;
    }
    get candidates() {
        return this.#candidates;
    }
    retain(accept: (candidate: Placement) => boolean) {
        if (!this.#candidates) return;
        const kept = this.#candidates.filter(accept);
        if (kept.length !== this.#candidates.length) {
            this.#candidates = kept;
            this.#revision++;
        }
    }
}
