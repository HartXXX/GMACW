/**
 * The order of battle (Wilson's Creek rules 9.0 and 10.0). A company's id is its counter's name in the module, so its
 * picture is `<id>.png`. The officer's number is the one printed on the counter: it serves as both Command Range and
 * Command Influence, which the rules name apart and the counters do not (docs/readings.md, 2).
 */
import type { Side } from "./types";

export interface Brigade { id: string; side: Side; name: string; commander: string; art: string; back: string }
export interface Company { id: string; side: Side; brigade: string; name: string; short: string; morale: number; officer: string }
export interface Officer { id: string; side: Side; brigade: string; name: string; rating: number }

export const BRIGADES: Brigade[] = [
  { id: "1B", side: "usa", name: "1st Brigade", commander: "Sturgis", art: "AoW1BDE", back: "AoW" },
  { id: "2B", side: "usa", name: "2nd Brigade", commander: "Sigel", art: "AoW2BDE", back: "AoW" },
  { id: "3B", side: "usa", name: "3rd Brigade", commander: "Andrews", art: "AoW3BDE", back: "AoW" },
  { id: "4B", side: "usa", name: "4th Brigade", commander: "Deitzler", art: "AoW4BDE", back: "AoW" },
  { id: "MCB", side: "csa", name: "McCulloch's Brigade", commander: "McCulloch", art: "WAMCB", back: "WA" },
  { id: "ARKST", side: "csa", name: "Arkansas State Troops", commander: "Pearce", art: "AKST345", back: "AKST" },
  { id: "2D", side: "csa", name: "2nd Division, State Guard", commander: "Price", art: "MSG2D", back: "MSG" },
  { id: "3D", side: "csa", name: "3rd Division, State Guard", commander: "Price", art: "MSG3D", back: "MSG" },
  { id: "4D", side: "csa", name: "4th Division, State Guard", commander: "Price", art: "MSG4D", back: "MSG" },
  { id: "6D", side: "csa", name: "6th Division, State Guard", commander: "Price", art: "MSG6D", back: "MSG" },
  { id: "7D", side: "csa", name: "7th Division, State Guard", commander: "Price", art: "MSG7D", back: "MSG" },
];
export const brigadeById = new Map(BRIGADES.map((b) => [b.id, b]));

/** Brigade, regiment's name, its short form, the counter's prefix, morale, and "companies:officer[:rating[:morale]]". */
const REGIMENTS: [string, string, string, string, number, string][] = [
  ["1B", "1st US", "1 US", "1B.1US", 6, "B:Gilbert:3 C:Plummer:3 D:Huston:4 R:Wood:4:5"],
  ["1B", "2nd MO", "2 MO", "1B.2MO", 4, "AB:Osterhaus:4"],
  ["1B", "2nd KS", "2 KS", "1B.2KS", 4, "I:S._Wood"],
  ["2B", "3rd MO", "3 MO", "2B.3MO", 4, "A:Cramer B:Zeis C:Hartmann D:Hackman E:Strodtman FG:Blandowsky HI:Friedlein K:Maumain"],
  ["2B", "5th MO", "5 MO", "2B.5MO", 4, "B:Gottschall C:Solomon D:Mehl E:Richardson F:Arnaud G:Stark IK:Meisner"],
  ["3B", "1st MO", "1 MO", "3B.1MO", 4, "A:Fuchs B:Maurice C:Stone D:Richardson E:Cole F:Gratz G:Cavender H:Yates I:Miller K:Burke"],
  ["3B", "2nd US", "2 US", "3B.2US", 6, "B:Griffin:3 E:McLoughlin:3 R:Lothrop:3:5"],
  ["4B", "1st IA", "1 IA", "4B.1IA", 4, "A:Cummins B:Mahanna C:Mason D:Matthies E:Streaper F:Wise G:Wentz H:Gottschalk I:Herron K:Cook"],
  ["4B", "1st KS", "1 KS", "4B.1KS", 4, "A:Chenoweth B:Roberts CD:Swift EF:Walker GH:Stockton IK:Fairchild"],
  ["4B", "2nd KS", "2 KS", "4B.2KS", 4, "AB:Hone CD:McClure EF:Crawford GH:Russell K:Tholen"],
  ["MCB", "3rd LA", "3 LA", "MCB.3LA", 4, "A:Brusle B:Hinson CD:Pierson EF:Harris H:Richards I:Gunnels GK:Viglini"],
  ["MCB", "2nd ARK", "2 AR", "MCB.2ARK", 4, "A:Gipson B:Embry C:Gray DE:Arrington F:Gamble GH:Pettus"],
  ["MCB", "3rd ARK", "3 AR", "MCB.3ARK", 4, "A:Hobbs B:Knott C:Stuart D:Hollowell"],
  ["ARKST", "3rd ARKST", "3 AST", "ARKST.3RD", 4, "AB:Sparks CD:Bell EF:Griffith GH:Brown IK:Corcoran"],
  ["ARKST", "4th ARKST", "4 AST", "ARKST.4TH", 4, "AB:Sanders CD:Tinnen EF:Humphreys GH:Johnson IK:Denny"],
  ["ARKST", "5th ARKST", "5 AST", "ARKST.5TH", 4, "A:Titsworth B:Dismukes CD:Whaling EF:Dowd GH:Hartzig IK:Arnold"],
];
/** The State Guard's companies share officers: division, officer, rating, and the companies under that officer. */
const GUARD: [string, string, number, number[]][] = [
  ["2D", "Rosser", 2, [1, 2, 3]], ["2D", "Graves", 2, [4, 5, 6]], ["2D", "Weightman", 3, [7, 8, 9]], ["2D", "Clarkson", 2, [10, 11, 12]],
  ["3D", "Burbridge", 2, [1, 2]], ["4D", "Hughes", 3, [1, 2, 3, 4, 5, 6]], ["6D", "Kelly", 2, [1, 2]], ["7D", "Wingo", 2, [1, 2, 3]], ["7D", "Foster", 2, [4, 5, 6]],
];

export const COMPANIES: Company[] = [];
export const OFFICERS: Officer[] = [];
for (const [brigade, regiment, short, prefix, morale, line] of REGIMENTS) {
  const side = brigadeById.get(brigade)!.side;
  for (const word of line.split(" ")) {
    const [letters, name, rating, own] = word.split(":");
    const id = `${prefix}.C${letters}`;
    const said = letters === "R" ? "Recruits" : letters.split("").join("/");
    COMPANIES.push({ id, side, brigade, name: `${regiment} ${letters === "R" ? "Recruits" : `Co. ${said}`}`, short: `${short} ${letters === "R" ? "Rct" : letters}`, morale: Number(own ?? morale), officer: `${id}.CO` });
    OFFICERS.push({ id: `${id}.CO`, side, brigade, name: name.replace("_", " "), rating: Number(rating ?? 2) });
  }
}
for (const [division, name, rating, numbers] of GUARD) {
  const officer = `MSG.${division}.C${numbers.join("")}.CO`;
  OFFICERS.push({ id: officer, side: "csa", brigade: division, name, rating });
  for (const n of numbers) COMPANIES.push({ id: `MSG.${division}.C${n}`, side: "csa", brigade: division, name: `MSG ${division} Co. ${n}`, short: `${division} ${n}`, morale: 5, officer });
}
export const companyById = new Map(COMPANIES.map((c) => [c.id, c]));
export const officerById = new Map(OFFICERS.map((o) => [o.id, o]));
