import type { Board } from "./model.ts";

export function cellNeighbors(board: Board, include?: (edge: number) => boolean) {
    const neighbors = board.active.map((): number[] => []);
    for (const [i, { a, b }] of board.edges.entries()) {
        if (include && !include(i)) continue;
        neighbors[a]!.push(b);
        neighbors[b]!.push(a);
    }
    return neighbors;
}

// Index once when growing or translating many small regions on the same board.
export function incidentEdges(board: Board) {
    const incident = board.active.map((): number[] => []);
    for (const [i, { a, b }] of board.edges.entries()) {
        incident[a]!.push(i);
        incident[b]!.push(i);
    }
    return incident;
}

export function regionEdges(incident: readonly number[][], cells: readonly number[]) {
    const boundary = new Set<number>();
    const inside: number[] = [];
    // Interior edges occur twice, boundary edges only once.
    for (const cell of cells)
        for (const edge of incident[cell]!) {
            if (boundary.delete(edge)) inside.push(edge);
            else boundary.add(edge);
        }
    return { inside, boundary };
}
