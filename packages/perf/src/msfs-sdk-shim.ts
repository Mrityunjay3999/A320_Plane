// SPDX-License-Identifier: GPL-3.0-only
// Minimal stand-ins for the few @microsoft/msfs-sdk (MIT) utilities FlyByWire's take-off
// performance code uses, so that code can run outside MSFS unmodified. Semantics follow the
// MSFS SDK documentation: multi-dimensional linear interpolation over breakpoints with clamping.
export type ReadonlyFloat64Array = Readonly<Omit<Float64Array, 'set' | 'copyWithin' | 'sort' | 'fill' | 'reverse'>> & { readonly [i: number]: number };

type Node = { key: number; child: Node[] | number | Float64Array };

function build(entries: [number | Float64Array, ...number[]][], dim: number): Node[] {
  const by = new Map<number, [number | Float64Array, ...number[]][]>();
  for (const e of entries) { const k = e[e.length - dim] as number; if (!by.has(k)) by.set(k, []); by.get(k)!.push(e); }
  return [...by.keys()].sort((a, b) => a - b).map((key) => {
    const group = by.get(key)!;
    return { key, child: dim === 1 ? group[0][0] : build(group, dim - 1) };
  });
}

function lookup(nodes: Node[], keys: number[], i: number, n: number): Float64Array {
  const k = keys[i];
  const at = (node: Node): Float64Array => (typeof node.child === 'number' ? Float64Array.of(node.child) : node.child instanceof Float64Array ? node.child : lookup(node.child, keys, i + 1, n));
  if (k <= nodes[0].key) return at(nodes[0]);
  if (k >= nodes[nodes.length - 1].key) return at(nodes[nodes.length - 1]);
  let j = 0;
  while (nodes[j + 1].key < k) j++;
  const a = nodes[j], b = nodes[j + 1];
  const t = (k - a.key) / (b.key - a.key);
  const va = at(a), vb = at(b);
  const out = new Float64Array(n);
  for (let m = 0; m < n; m++) out[m] = va[m] + (vb[m] - va[m]) * t;
  return out;
}

/** Entries are [value, key0, key1, ...]; the first key is the outermost dimension. */
export class LerpLookupTable {
  private root: Node[];
  readonly dimensionCount: number;
  constructor(entries: readonly (readonly number[])[]) {
    this.dimensionCount = entries[0].length - 1;
    this.root = build(entries.map((e) => [...e]) as [number, ...number[]][], this.dimensionCount);
  }
  get(...keys: number[]): number { return lookup(this.root, keys, 0, 1)[0]; }
}

export class LerpVectorLookupTable {
  private root: Node[];
  readonly dimensionCount: number;
  private n: number;
  constructor(entries: readonly (readonly [ReadonlyFloat64Array | Float64Array, ...number[]])[]) {
    this.dimensionCount = entries[0].length - 1;
    this.n = (entries[0][0] as Float64Array).length;
    this.root = build(entries.map((e) => [e[0] as Float64Array, ...(e.slice(1) as number[])]) as [Float64Array, ...number[]][], this.dimensionCount);
  }
  get<T extends Float64Array>(out: T, ...keys: number[]): T { const v = lookup(this.root, keys, 0, this.n); out.set(v.subarray(0, out.length)); return out; }
}

export const MathUtils = {
  lerp(x: number, x0: number, x1: number, y0: number, y1: number, clampStart = false, clampEnd = false): number {
    if (x0 !== x1 && y0 !== y1) {
      const f = (x - x0) / (x1 - x0);
      if (clampStart && f < 0) return y0;
      if (clampEnd && f > 1) return y1;
      return y0 + f * (y1 - y0);
    }
    return y0;
  },
  round(value: number, precision = 1): number { return Math.round(value / precision) * precision; },
  clamp(v: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, v)); },
};
export const Vec2Math = { create: (x = 0, y = 0) => Float64Array.of(x, y) };
export const Vec3Math = { create: (x = 0, y = 0, z = 0) => Float64Array.of(x, y, z) };
export const VecNMath = { create: (n: number, ...v: number[]) => { const a = new Float64Array(n); v.forEach((x, i) => (a[i] = x)); return a; } };
