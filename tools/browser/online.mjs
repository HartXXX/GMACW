/**
 * Two members play Wilson's Creek online, each in a browser of their own, and a third watches. A local copy of the site
 * must be running with the game in it (README there): SITE, SEED, SECONDS, FREE=1 (the free set-up) and SHOTS=<folder> (with folders a and b in it) are optional.
 */
import { createRequire } from "node:module";
import { player } from "./player.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const SITE = process.env.SITE ?? "http://localhost:8788", SEED = Number(process.env.SEED ?? 3), LIMIT = Number(process.env.SECONDS ?? 60) * 1000, SHOTS = process.env.SHOTS;
const call = async (who, path, body) => (await fetch(SITE + "/members/api/games" + path, { method: "POST", headers: { "content-type": "application/json", "x-dev-email": who }, body: JSON.stringify(body) })).json();
const A = "alice@example.com", B = "bob@example.com", C = "carol@example.com";
const { id, page: address, error } = await call(A, "", { kind: "gmacw", side: "usa", variant: process.env.FREE ? "free" : "history", options: ["end"], invite: B });
if (!id) throw new Error(error);
await call(B, `/${id}/join`, {});
const browser = await chromium.launch();
const faults = [];
const open = async (who, size) => {
  const page = await (await browser.newContext({ ...size, extraHTTPHeaders: { "x-dev-email": who } })).newPage();
  await page.goto(SITE + address);
  await page.locator(".orders-body h2").first().waitFor({ timeout: 15000 });
  return page;
};
const desk = { viewport: { width: 1670, height: 940 } }, tablet = { viewport: { width: 744, height: 1133 }, hasTouch: true };
const pages = await Promise.all([open(A, desk), open(B, tablet), open(C, desk)]);
const seats = [player(pages[0], SEED, faults, SHOTS && `${SHOTS}/a`, true), player(pages[1], SEED + 1, faults, SHOTS && `${SHOTS}/b`, true)];
await pages[0].getByRole("tab", { name: /Chat/ }).click();
await pages[0].locator(".tab-chat input, .tab-chat textarea").first().fill("Good luck out there.");
await pages[0].locator(".tab-chat input, .tab-chat textarea").first().press("Enter");
await pages[1].getByRole("tab", { name: /Chat/ }).click();
await pages[1].getByText("Good luck out there.").waitFor({ timeout: 10000 });
const start = Date.now();
let ends = 0, steps = 0;
const play = async (seat) => {
  while (Date.now() - start < LIMIT && !faults.length) {
    const title = await seat.step();
    if (/victory|A draw/.test(title)) return void ends++;
    if (/^(Waiting|Both sides)/.test(title)) await new Promise((r) => setTimeout(r, 200));
    else steps++;
  }
};
await Promise.all(seats.map(play));
if (SHOTS) { await pages[2].waitForTimeout(3500); for (const [i, name] of ["alice", "bob", "carol"].entries()) await pages[i].screenshot({ path: `${SHOTS}/${name}-last.png` }); }
console.log(JSON.stringify({ steps, seconds: Math.round((Date.now() - start) / 1000), ends, faults, a: seats[0].seen, b: seats[1].seen, watcher: await pages[2].locator(".orders-body h2").first().textContent() }));
await browser.close();
process.exit(faults.length ? 1 : 0);
