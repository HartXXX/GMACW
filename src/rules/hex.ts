/** The hex grid all five maps share: flat-topped, odd columns half a hex higher (vendor/hexgrid.py). */
import type { Hex } from "./types";

export const key = (c: number, r: number): Hex => `${c},${r}`;
export const parse = (h: Hex): [number, number] => {
  const i = h.indexOf(",");
  return [Number(h.slice(0, i)), Number(h.slice(i + 1))];
};
/** A hex's middle, in the pixels of the module's pictures. */
export function center(h: Hex): [number, number] {
  const [c, r] = parse(h);
  return [96 + 110 * c, (c % 2 ? 54 : 109) + 110 * r];
}
/** The six neighbours, clockwise from straight up. Some may lie off the map. */
export function around(h: Hex): Hex[] {
  const [c, r] = parse(h);
  const s = c % 2 ? -1 : 0;
  return [key(c, r - 1), key(c + 1, r + s), key(c + 1, r + s + 1), key(c, r + 1), key(c - 1, r + s + 1), key(c - 1, r + s)];
}
const cube = (h: Hex): [number, number] => {
  const [c, r] = parse(h);
  return [c, r - (c + (c & 1)) / 2];
};
export function distance(a: Hex, b: Hex): number {
  const [q, z] = cube(a);
  const [p, w] = cube(b);
  return Math.max(Math.abs(q - p), Math.abs(z - w), Math.abs(q + z - p - w));
}
/** The hexes both touch: for two hexes two apart, the one between them, or the pair whose spine the line runs along. */
export const between = (a: Hex, b: Hex): Hex[] => around(a).filter((h) => distance(h, b) === 1);

export type Step = { to: Hex; cost: number; from: Hex | null };
/**
 * Every hex within `limit` steps of `starts`. `enter(hex, from)` says whether a hex may be entered: "stop" enters it and
 * goes no further.
 */
export function reach(starts: Hex[], limit: number, enter: (hex: Hex, from: Hex) => boolean | "stop"): Map<Hex, Step> {
  const seen = new Map<Hex, Step>(starts.map((to) => [to, { to, cost: 0, from: null }]));
  let edge = starts;
  for (let cost = 1; cost <= limit && edge.length; cost++) {
    const next: Hex[] = [];
    for (const from of edge) {
      for (const to of around(from)) {
        if (seen.has(to)) continue;
        const may = enter(to, from);
        if (!may) continue;
        seen.set(to, { to, cost, from });
        if (may !== "stop") next.push(to);
      }
    }
    edge = next;
  }
  return seen;
}
export function pathTo(steps: Map<Hex, Step>, to: Hex): Hex[] {
  const path: Hex[] = [];
  for (let at: Hex | null = to; at; at = steps.get(at)?.from ?? null) path.unshift(at);
  return path;
}
