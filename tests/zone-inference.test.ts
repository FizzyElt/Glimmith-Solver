import assert from "node:assert/strict";
import { test } from "node:test";

import {decodePuzzle, Joined, Separated} from "../src/puzzle.ts";
import {solutions} from "../src/solver.ts";
import {validate} from "../src/validate.ts";

const rose=(...cells:number[][])=>({_tag:"RoseWindow",symbols:cells.map(cell=>({cell,kind:"red"}))});
const area=(x:number,y:number,size:number)=>({_tag:"Area",cell:[x,y],size});
const range=(min:number)=>({_tag:"RegionRange",min});
const cut=(x:number,y:number)=>({cell:[x,y],direction:"Right",state:"Separated"});

function compare(width:number,height:number, rules:unknown[], clues:unknown[], givens:unknown[]=[]) {
    const input={version:1,board:{width,height},rules:[],clues:[],givens:[]};
    const p=decodePuzzle({...input,rules,clues,givens});
    const expected=[];
    for(const l of solutions(decodePuzzle(input))){
        const edges=Uint8Array.from(p.edges,({a,b})=>l[a]===l[b]?Joined:Separated);
        if(validate(p,edges))expected.push(l.join());
    }
    assert.ok(expected.length);
    assert.deepEqual([...solutions(p)].map(l=>l.join()).sort(),expected.sort());
}

test("two regions may be oriented by numbers away from either symbol",()=>{
    for(const n of [2,3,4])compare(3,2,[rose([0,0],[2,1])],[area(1,0,n),area(1,1,6-n)]);
    compare(3,2,[rose([0,0],[2,1]),{_tag:"Match"}],[]);
});

test("the last two twins can cover the board around a closed region",()=>{
    compare(3,3,[rose([0,0],[1,1],[2,2])],[{_tag:"Twins",cell:[1,0],direction:"Right"}],[cut(0,1),cut(1,1),{...cut(1,0),direction:"Down"},{...cut(1,1),direction:"Down"}]);
});

test("minimum growth and disjoint cut bounds preserve every partition",()=>{
    compare(3,3,[range(4)],[],[cut(0,0)]);
    compare(3,4,[range(2)],[area(0,0,9)],[cut(0,2),cut(1,3)]);
});

test("a large area leaves room for numbered and unnumbered small regions",()=>{
    const rules=[range(2),{_tag:"Differentiation"},{_tag:"Mismatch"}];
    compare(3,3,rules,[area(0,0,2),area(1,1,7)]);
    const p=decodePuzzle({version:1,board:{width:4,height:4},rules:[range(3),...rules.slice(1)],clues:[area(0,0,3),area(1,1,10),area(2,2,10)],givens:[]});
    const result=[...solutions(p)];
    assert.ok(result.length);
    assert.ok(result.every(l=>new Set(l).size===3));
});
