export interface RegionHint {
    readonly size: number;
    readonly key?: string;
}

// Each key has one immutable value per puzzle. Local clues need not agree
// unless another fact says their regions have a common area or shape.
export interface Facts {
    ActiveCells: number;
    SymbolCount: number;
    RegionHints: readonly RegionHint[];
    OneSymbolPerRegion: true;
    RegionCount: number;
    UniformShape: true;
    UniformArea: true;
    FixedArea: number;
    FixedShape: string;
    DistinctShapes: true;
    AdjacentDifferentShape: true;
    AdjacentDifferentArea: true;
    NonRectangle: true;
    NoFourWayBorders: true;
    HasSameShapePair: true;
    HasInequality: true;
    HasDifference: true;
    AreaRange: { readonly min: number; readonly max: number };
    HasDifferentShapePair: true;
    JoinAllEdges: true;
    Contradiction: true;
}

export type KnownFacts = Readonly<Partial<Facts>>;

export class FactStore {
    readonly #values: Partial<Facts> = {};
    get values(): KnownFacts {
        return this.#values;
    }

    add = <K extends keyof Facts>(key: K, value: Facts[K]) => {
        const previous = this.#values[key];
        if (previous === undefined) this.#values[key] = value;
        else if (previous !== value) this.#values.Contradiction = true;
    };

    finish(): KnownFacts {
        return Object.freeze(this.#values);
    }
}
