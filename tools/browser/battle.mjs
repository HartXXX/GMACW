/**
 * Plays Wilson's Creek at one screen by pressing what the page offers, as two people would, and stops on any error.
 * The game must be running: npx vite --port 5199 --strictPort. SEED, TURNS and SHOTS=<folder> are optional.
 */
import { createRequire } from "node:module";
import { player } from "./player.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const SEED = Number(process.env.SEED ?? 1), LIMIT = Number(process.env.SECONDS ?? 50) * 1000, SHOTS = process.env.SHOTS;
const size = process.env.TABLET ? { viewport: { width: 744, height: 1133 }, hasTouch: true } : { viewport: { width: 1670, height: 940 } };
const browser = await chromium.launch();
const page = await (await browser.newContext(size)).newPage();
const faults = [];
await page.addInitScript((seed) => {
  let a = seed;
  Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}, SEED);
await page.goto(process.env.URL ?? "http://localhost:5199/");
if (process.env.HISTORY) await page.getByRole("radio", { name: /historical/ }).click();
await page.getByRole("button", { name: "Begin the battle" }).click();
const both = player(page, SEED, faults, SHOTS);
const start = Date.now();
let steps = 0, title = "";
while (Date.now() - start < LIMIT && !faults.length && !/victory|A draw/.test(title)) { title = await both.step(); steps++; }
console.log(JSON.stringify({ seed: SEED, steps, seconds: Math.round((Date.now() - start) / 1000), ended: title, faults, seen: both.seen }));
await browser.close();
process.exit(faults.length ? 1 : 0);
