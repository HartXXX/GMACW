/**
 * Plays Wilson's Creek at one screen by pressing what the page offers, as two people would, and stops on any error.
 * The game must be running: npx vite --port 5199 --strictPort. SEED, TURNS and SHOTS=<folder> are optional.
 */
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const SEED = Number(process.env.SEED ?? 1), LIMIT = Number(process.env.SECONDS ?? 50) * 1000, SHOTS = process.env.SHOTS;
const size = process.env.TABLET ? { viewport: { width: 744, height: 1133 }, hasTouch: true } : { viewport: { width: 1670, height: 940 } };
const browser = await chromium.launch();
const page = await (await browser.newContext(size)).newPage();
page.setDefaultTimeout(4000);
const faults = [];
page.on("pageerror", (e) => faults.push(String(e)));
page.on("console", (m) => m.type() === "error" && faults.push(m.text()));
page.on("response", (r) => r.status() >= 400 && !r.url().endsWith("favicon.ico") && faults.push(`${r.status()} ${r.url()}`));
await page.addInitScript((seed) => {
  let a = seed;
  Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}, SEED);
let n = SEED * 7919;
const chance = (k) => { n = (n * 1103515245 + 12345) % 2147483648; return Math.floor((n / 2147483648) * k); };
await page.goto(process.env.URL ?? "http://localhost:5199/");
if (process.env.HISTORY) await page.getByRole("radio", { name: /historical/ }).click();
await page.getByRole("button", { name: "Begin the battle" }).click();
const seen = {};
const shot = async (name) => { if (SHOTS && !seen[name]) { await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const start = Date.now();
let steps = 0, stuck = 0, last = "";
while (Date.now() - start < LIMIT) {
  const now = await page.evaluate(() => {
    const body = document.querySelector(".orders-body");
    const marks = (k) => [...document.querySelectorAll(`.hex-mark.${k}`)].map((x) => x.dataset.hex);
    return { title: body.querySelector("h2")?.textContent ?? "", error: body.querySelector(".error[role=alert]")?.textContent, buttons: [...body.querySelectorAll("button:not(:disabled)")].map((x) => x.textContent), move: marks("move"), far: marks("far"), attack: marks("attack"), choice: marks("choice"), text: body.innerText, log: document.querySelectorAll(".log li").length };
  });
  const kind = now.title.replace(/^Move .*/, "Move").replace(/.* comes on$/, "Comes on").replace(/.* falls back$/, "Falls back").replace(/[^A-Za-z]+/g, "-").replace(/^-|-$/g, "");
  await shot(kind);
  seen[kind] = (seen[kind] ?? 0) + 1;
  if (now.error) faults.push(`${now.title}: ${now.error}`);
  const stamp = JSON.stringify([now.title, now.text, now.log, now.move.length]);
  stuck = stamp === last ? stuck + 1 : 0;
  last = stamp;
  if (stuck > 6) faults.push(`stuck at ${now.title}: ${now.buttons}`);
  if (faults.length || /victory|A draw/.test(now.title)) break;
  const press = async (words) => page.locator(".orders-body").getByRole("button", { name: words }).first().click();
  const tap = async (list) => {
    const hex = list[chance(list.length)];
    // The hex is brought onto the glass, then tapped in its middle.
    const at = await page.evaluate((h) => {
      const [c, r] = h.split(",").map(Number), x = 96 + 110 * c, y = (c % 2 ? 54 : 109) + 110 * r;
      const f = document.querySelector(".map-frame"), z = Number(getComputedStyle(document.querySelector(".map-stage")).getPropertyValue("--z"));
      const box = f.getBoundingClientRect();
      const see = () => { const m = document.querySelector(".map-stage").getBoundingClientRect(); return { x: m.left + x * z, y: m.top + y * z }; };
      let p = see();
      if (p.x < box.left + 20 || p.x > box.right - 90 || p.y < box.top + 20 || p.y > box.bottom - 20) { f.scrollTo({ left: x * z - f.clientWidth / 2, top: y * z - f.clientHeight / 2, behavior: "instant" }); p = see(); }
      return p;
    }, hex);
    await page.mouse.click(at.x, at.y);
  };
  const t = now.title;
  if (/^Pass the screen/.test(t)) await press(/^I am the/);
  else if (t === "Place your markers") await press("Everyone is in place");
  else if (t === "Activation Markers") await press(String(1 + chance(4)));
  else if (/^Bid/.test(t)) await press(String(chance(3)));
  else if (t === "Battle?") await press("Attack");
  else if (t === "You are the defender") await press(["Top", "Bottom", "Left", "Right"][chance(4)]);
  else if (/^Who takes/.test(t)) { if (!/[1-9]\d* in reserve/.test(now.text)) await page.locator(".chip").first().click(); else await press(/on the field/); }
  else if (/^Form up/.test(t)) await press("Form up here");
  else if (/^Try again/.test(t)) await press(chance(2) ? "Roll again" : /^Let it/);
  else if (/harge/.test(t)) await press(chance(3) ? "Charge" : "Do not charge");
  else if (/^Which officer/.test(t)) await page.locator(".orders-body .row button").first().click();
  else if (t === "Volley") await tap(now.attack);
  else if (t === "Activate a company") {
    const line = now.buttons.filter((x) => /^[↑↗↘↓↙↖]/.test(x));
    if (now.buttons.includes("Bring it on, no test")) await press("Bring it on, no test");
    else if (line.length && !chance(3)) await press(line[0]);
    else if (now.buttons.includes("Activate it")) await press("Activate it");
    else if (!chance(4) && await page.locator(".orders-body .chip:not(:disabled)").count()) await page.locator(".orders-body .chip:not(:disabled)").first().click();
    else if (now.choice.length) await tap(now.choice);
    else await press("Pass");
  } else if (/^Move|comes on$/.test(t)) {
    // Toward the nearest enemy, as an attacker goes.
    const foes = await page.evaluate(() => { const who = document.querySelector(".orders").classList.contains("usa") ? "csa" : "usa"; return [...document.querySelectorAll(`.piece.company.${who}`)].map((x) => x.dataset.hex); });
    const far = (h) => { const [c, r] = h.split(",").map(Number); return Math.min(...foes.map((f) => { const [a, b] = f.split(",").map(Number); return Math.hypot(a - c, b - r); })); };
    await tap([...now.move, ...now.far].sort((a, b) => far(a) - far(b)).slice(0, 1));
  } else if (/^March/.test(t) && now.move.length) {
    // Toward the middle of the map, where the armies meet.
    const far = (h) => { const [c, r] = h.split(",").map(Number); return Math.abs(c - 17) + Math.abs(r - 7); };
    await tap([...now.move, ...now.far].sort((a, b) => far(a) - far(b)).slice(0, 2));
  } else if (now.move.length + now.far.length) await tap(now.move.length && chance(4) ? now.move : [...now.move, ...now.far]);
  else if (now.choice.length) await tap(now.choice);
  else await page.locator(".orders-body .row button").last().click();
  steps++;
}
console.log(JSON.stringify({ seed: SEED, steps, seconds: Math.round((Date.now() - start) / 1000), ended: last.slice(2, 40), faults, seen }));
await browser.close();
process.exit(faults.length ? 1 : 0);
