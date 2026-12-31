/** The two sides. */
export type Side = "usa" | "csa";
export const SIDES: Side[] = ["usa", "csa"];
export const SIDE_NAME: Record<Side, string> = { usa: "Union", csa: "Confederate" };
export const other = (side: Side): Side => (side === "usa" ? "csa" : "usa");
/** A hex of a map: column and row, counted from 0 at the top left ("17,6"). */
export type Hex = string;
/** A six-sided die, 1 to 6, from the caller (the site's server rolls it). */
export type Die = () => number;
export type Terrain = "." | "d" | "t";
export type MapId = "bloody" | "clearing" | "rugged" | "creek";

/** Both SR 1.2(e) ten-sided dice and draws from the pool are made from the caller's die, so that each is even. */
export function pick(n: number, die: Die): number {
  let sides = 1;
  let value = 0;
  while (true) {
    value = value * 6 + (die() - 1);
    sides *= 6;
    if (sides < n) continue;
    const even = sides - (sides % n);
    if (value < even) return value % n;
    sides = 1;
    value = 0;
  }
}
/** SR 1.2(e): a D10 reads 0 to 9. */
export const d10 = (die: Die): number => pick(10, die);
