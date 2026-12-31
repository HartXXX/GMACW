/** The charts of the series rules (SR) and of the Wilson's Creek battle rules (WC). */
import type { Side } from "./types";

/** SR 2.11: what a side's fatigue takes from every company's morale. No fatigue, no penalty. */
export function fatiguePenalty(fatigue: number): number {
  return fatigue <= 0 ? 0 : fatigue <= 3 ? 1 : fatigue <= 5 ? 2 : fatigue === 6 ? 3 : fatigue <= 9 ? 4 : fatigue <= 11 ? 5 : 6;
}
export function fatigueName(fatigue: number): string {
  return ["None", "Low", "Moderate", "High", "Severe", "Collapsing", "Routing"][fatiguePenalty(fatigue)];
}
/** SR 3.11(b): one level better, to the top of the level below. */
export function levelDown(fatigue: number): number {
  return [0, 0, 3, 5, 6, 9, 11][fatiguePenalty(fatigue)];
}
/** SR 3.10(b): an officer is wounded on this roll or lower. */
export const woundedOn = (influence: number): number => (influence <= 2 ? 4 : influence <= 4 ? 5 : influence <= 6 ? 6 : 7);

/** WC 7.0(b): each player rolls and reads their own column. */
export function artillery(side: Side, roll: number): number {
  const csa = roll <= 1 ? 1 : roll <= 4 ? 0 : roll <= 7 ? -1 : -2;
  return side === "csa" ? csa : csa === 0 ? 0 : -csa;
}

export type ChargeResult = "disastrous" | "stubborn" | "enough" | "providence";
/** WC 7.0(a), on the modified roll; past either end of the table the end is read. */
export const chargeResult = (roll: number): ChargeResult => (roll <= 1 ? "disastrous" : roll <= 5 ? "stubborn" : roll <= 8 ? "enough" : "providence");
export const CHARGE_NAME: Record<ChargeResult, string> = { disastrous: "Disastrous Charge", stubborn: "Stubborn Enemies", enough: "That's Enough of That", providence: "By Providence" };

export type Focus = "hold" | "break" | "drive" | "protect" | "capture";
/** WC 5.0. */
export const FOCUS: Record<Focus, { name: string; vp: number; bonus: number; how: string }> = {
  hold: { name: "Hold the Line", vp: 2, bonus: 1, how: "End the battle with at least half your companies still on the map." },
  break: { name: "Break Their Spirit", vp: 2, bonus: 1, how: "Force 3 enemy companies into reserve or out of the game (all of them, if fewer than 3 took the field)." },
  drive: { name: "Drive Them Back", vp: 2, bonus: 1, how: "End the battle with a company within 2 hexes of the enemy's starting edge." },
  protect: { name: "Protect the Officers", vp: 4, bonus: 3, how: "End the battle with all your officers unwounded and on the map." },
  capture: { name: "Capture Officers", vp: 4, bonus: 3, how: "Capture a wounded enemy officer." },
};
export const focusFor = (roll: number): Focus => (["hold", "break", "drive", "protect", "capture"] as const)[Math.floor(roll / 2)];

export type MomentId = "shadow" | "contact" | "official" | "concern" | "sigel" | "illness" | "ghastly" | "nice" | "lyon" | "smoke" | "ammo" | "cavalry" | "exhaustion" | "sturgis" | "retreat" | "whipped";
/** WC 3.0: the Moments, four for each turn, on 00–33, 34–63, 64–88 and 89–99. */
export const MOMENTS: Record<MomentId, { name: string; text: string; quote: string; by: string }> = {
  shadow: { name: "Acoustic Shadow", text: "The Union may move up to 5 markers up to 2 hexes closer to the enemy, not next to them.", quote: "It filled my heart with joy…", by: "John Short, age nine, Short Farm" },
  contact: { name: "First Contact", text: "The Union may place one marker within 4 hexes of any Confederate marker.", quote: "About 5 o'clock a.m. our advanced skirmishers engaged the enemy's pickets and drove them in.", by: "Lt. Col. William H. Merritt, 1st Iowa" },
  official: { name: "That Is Official", text: "The Union may move one marker 1 hex closer to the enemy, not next to them.", quote: "Well, by God! That is official.", by: "A Confederate officer, at breakfast" },
  concern: { name: "Cavalryman's Concern", text: "The Confederates must move one marker 1 hex further from the enemy.", quote: "There's going to be fighting like hell in less than ten minutes.", by: "A Confederate cavalryman, to the Ray family" },
  sigel: { name: "Sigel Attacks", text: "1 Confederate fatigue for each brigade next to a Union marker.", quote: "The shots passed over their heads, creating a stampede.", by: "Col. Franz Sigel" },
  illness: { name: "Sudden Illness", text: "2 Confederate fatigue.", quote: "You were the only two fighting men I had until now we are in a battle, and you're both sick.", by: "Capt. Hale, Texas cavalry" },
  ghastly: { name: "Ghastly Forces", text: "The Union may turn up one Confederate marker.", quote: "They stood as firm as ever, but their ranks were thinned.", by: "William Watson, 3rd Louisiana" },
  nice: { name: "Nice Shot", text: "1 less Confederate fatigue.", quote: "That was a good shot.", by: "Gen. Ben McCulloch" },
  lyon: { name: "Lyon Falls", text: "Lyon is tested at once, and dies on a 0–8.", quote: "Come on, my brave boys, I will lead you. Forward!", by: "Gen. Nathaniel Lyon" },
  smoke: { name: "Bloody Hill Smoke", text: "−1 to every test of a company on Bloody Hill's summit this turn.", quote: "Vast sheets of the deadly musket and mini-balls came pouring through our ranks.", by: "Peter Lane, on the south slope" },
  ammo: { name: "Ammunition Shortage", text: "−1 to every test this turn, for both sides.", quote: "He said, 'Link, have you got any water in your canteen?'", by: "Pvt. Eugene Ware, 1st Iowa" },
  cavalry: { name: "Cavalry Charge", text: "In each battle this turn the Confederates may activate one company free, with no test.", quote: "With a yell, we went toward that line of blue, like the wind.", by: "Albert Blocker, Confederate trooper" },
  exhaustion: { name: "Exhaustion", text: "Every activation costs 1 more fatigue, for both sides.", quote: "After this last repulse the field was ours, and we sat down on the ground.", by: "Pvt. Eugene Ware, 1st Iowa" },
  sturgis: { name: "Sturgis Takes Command", text: "1 less Union fatigue if Lyon is dead. If not, he is wounded and out of the fight.", quote: "What shall we do? Shall we fall back?", by: "Major Samuel Sturgis" },
  retreat: { name: "Safe Retreat", text: "The Union may move one marker up to 3 hexes toward a map edge, with no fatigue.", quote: "This column of over 4,000 men returned to Springfield unmolested by the enemy.", by: "Otto Lademann, 3rd Missouri" },
  whipped: { name: "Whipped Rebels", text: "Every Confederate activation costs 1 more fatigue.", quote: "The rebels were whipped at Wilson's Creek.", by: "A Federal soldier" },
};
const BY_TURN: MomentId[][] = [["shadow", "contact", "official", "concern"], ["sigel", "illness", "ghastly", "nice"], ["lyon", "smoke", "ammo", "cavalry"], ["exhaustion", "sturgis", "retreat", "whipped"]];
export const momentFor = (turn: number, roll: number): MomentId => BY_TURN[turn - 1][roll <= 33 ? 0 : roll <= 63 ? 1 : roll <= 88 ? 2 : 3];
export const TURN_TIME = ["", "0400–0600", "0600–0900", "0900–1100", "1100–1300"];
