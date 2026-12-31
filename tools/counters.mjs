/**
 * Draws every counter and marker into public/art/ (not kept in the repository) from the folder tools/layers.py made:
 * node tools/counters.mjs <folder>. Run tools/maps.py first: the counters are cut from the map's own paper.
 *
 * On the field a counter is some 43 pixels wide, so each has one figure, one number and one line. The paper's tint is the
 * side, the strip is the brigade. An officer on the map is a seal with the rating, hollow once wounded.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BRIGADES, COMPANIES, OFFICERS } from "../src/rules/roster.ts";
const { chromium } = createRequire(import.meta.url)("playwright");
const layers = process.argv[2], art = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/art");
if (!layers) throw new Error("node tools/counters.mjs <folder made by tools/layers.py>");

const INK = "#2f2116", PAPER = "#cdc1a8", LIGHT = "#f6ecd6", DARK = "#2a1d12";
const UNION = "#31557f", RED = "#96392c";
const STRIP = { "1B": "#6d6a62", "2B": "#6f8a83", "3B": "#a4733f", "4B": "#cdb98a", MCB: "#7a2f2a", ARKST: "#8d867a", MSG: "#c39a35" };
const strip = (brigade) => STRIP[brigade] ?? STRIP.MSG;
const on = (ground) => [STRIP["4B"], STRIP.MSG].includes(ground) ? DARK : LIGHT;
const data = (f) => `data:${f.endsWith("ttf") ? "font/ttf" : "image/png"};base64,${fs.readFileSync(path.join(layers, f)).toString("base64")}`;

/** Each figure's height, top, and distance from its own edge of a counter 300 wide. */
const FIGURE = { usa: [330, 4, -6], "usa-r": [400, 8, -58], "usa-o": [372, 10, -30], "usa-w": [330, 16, -10], csa: [330, 4, -6], "csa-r": [400, 12, 4], "csa-o": [400, 8, -34], "csa-w": [340, 12, 0] };
const css = `
@font-face { font-family: Press; src: url(${data("press.ttf")}); }
* { box-sizing: border-box; }
body { margin: 0; font-family: Press; }
.counter { position: relative; width: 300px; height: 300px; overflow: hidden; border: 7px solid ${INK}; background: ${PAPER}; color: ${DARK}; }
.counter.usa { background: radial-gradient(circle at 60% 35%, rgb(88 122 155 / 0.16), rgb(62 98 138 / 0.55)), ${PAPER}; }
.counter.csa { background: radial-gradient(circle at 40% 35%, rgb(170 95 65 / 0.1), rgb(152 66 46 / 0.46)), ${PAPER}; }
.rule { position: absolute; inset: 6px 6px 0; border: 2px solid ${INK}; opacity: 0.7; }
.counter img { position: absolute; max-width: none; filter: sepia(0.32) saturate(0.85) contrast(1.12) drop-shadow(0 0 2px #1c120a) drop-shadow(0 0 1px #1c120a); }
.number { position: absolute; top: 22px; font-size: 172px; line-height: 1; color: #241509; text-shadow: 0 0 5px #f0e4cb, 0 0 5px #f0e4cb, 0 0 9px #f0e4cb, 3px 0 0 #f0e4cb, -3px 0 0 #f0e4cb, 0 3px 0 #f0e4cb, 0 -3px 0 #f0e4cb; }
.usa .number { left: 24px; }
.csa .number { right: 24px; }
.strip { position: absolute; inset: auto 0 0; display: flex; align-items: center; justify-content: center; height: 86px; border-top: 6px solid ${INK}; font-size: 50px; letter-spacing: -1px; white-space: nowrap; }
svg { display: block; font-family: Press; }`;

const ordinal = (d) => d + ({ 1: "st", 2: "nd", 3: "rd" }[d] ?? "th");
function line(c) {
  const [, regiment, company] = c.name.match(/^(.*) Co\. (.*)$/) ?? [null, c.name.replace(" Recruits", ""), "Rct."];
  return `${company}, ${regiment.replace(/^MSG (\d)D$/, (_, d) => `${ordinal(d)} Div.`)}`;
}
const counter = (side, figure, number, brigade, words) => {
  const [height, top, edge] = FIGURE[figure];
  return `<div class="counter ${side}"><i class="rule"></i><img src="${pictures[figure]}" style="height:${height}px;top:${top}px;${side === "usa" ? "right" : "left"}:${edge}px"><b class="number" style="font-weight:400">${number}</b><div class="strip" style="background:${strip(brigade)};color:${on(strip(brigade))}"><span>${words}</span></div></div>`;
};
const seal = (side, rating) => `<svg viewBox="0 0 120 120" width="120" height="120"><circle cx="60" cy="60" r="52" fill="${rating ? (side === "usa" ? UNION : RED) : "#e3d5b8"}" stroke="${INK}" stroke-width="7"/>${rating ? `<text x="60" y="86" text-anchor="middle" font-size="76" fill="${LIGHT}">${rating}</text>` : `<circle cx="60" cy="60" r="41" fill="none" stroke="${side === "usa" ? UNION : RED}" stroke-width="11"/>`}</svg>`;

const HEXAGON = "M130 6H390L512 228L390 450H130L8 228Z";
function marker({ side, ground, title, under, commander, lines, distraction }) {
  const tint = side === "usa" ? ["#3f6a94", 0.62] : ["#9c4a35", 0.54], ink = on(ground);
  const step = lines?.length > 3 ? 48 : 58;
  return `<svg viewBox="0 0 520 456" width="520" height="456"><defs><clipPath id="hex"><path d="${HEXAGON}"/></clipPath><radialGradient id="tint" cx=".5" cy=".5" r=".62"><stop offset="0" stop-color="${tint[0]}" stop-opacity=".08"/><stop offset="1" stop-color="${tint[0]}" stop-opacity="${tint[1]}"/></radialGradient></defs>
  <g clip-path="url(#hex)"><rect width="520" height="456" fill="${PAPER}"/><rect width="520" height="456" fill="url(#tint)"/>
  ${distraction ? "" : `${lines ? "" : `<image href="${pictures[`flag-${side}`]}" x="130" y="135" width="260" height="250" style="filter:sepia(.25)"/>`}<rect width="520" height="126" fill="${ground}"/><rect y="388" width="520" height="70" fill="${ground}"/><path d="M0 126H520M0 388H520" stroke="${INK}" stroke-width="7"/>`}</g>
  <path d="${HEXAGON}" fill="none" stroke="${INK}" stroke-width="13"/>
  <g text-anchor="middle" fill="${ink}">${distraction ? `<text x="260" y="246" font-size="66" fill="${DARK}">Distraction</text>` : `<text x="260" y="${under ? 58 : 80}" font-size="${title.length > 10 ? 44 : 52}">${title}</text>${under ? `<text x="260" y="108" font-size="46">${under}</text>` : ""}<text x="260" y="436" font-size="48">${commander}</text>`}
  ${(lines ?? []).map((t, i) => `<text x="260" y="${276 - ((lines.length - 1) * step) / 2 + i * step}" font-size="${step > 50 ? 52 : 44}" fill="${DARK}">${t}</text>`).join("")}</g></svg>`;
}
const GREY = "#5e5a50", GOLD = STRIP.MSG, WINE = STRIP.MCB;
const regiments = (brigade) => [...new Set(COMPANIES.filter((c) => c.brigade === brigade).map((c) => c.name.replace(/ (Co\.|Recruits).*/, "")))];
const colonels = (brigade) => OFFICERS.filter((o) => o.brigade === brigade).map((o) => o.name);
const FORCE = { AoW: ["usa", UNION, "Army", "of the West", "Lyon"], WA: ["csa", WINE, "Western", "Army", "McCulloch"], AKST: ["csa", GREY, "Arkansas", "State Troops", "Pearce"], MSG: ["csa", GOLD, "Missouri", "State Guard", "Price"] };
const markers = Object.entries(FORCE).map(([id, [side, ground, title, under, commander]]) => [id, { side, ground, title, under, commander }]);
for (const b of BRIGADES) {
  const [side, ground, title, under, commander] = FORCE[b.back];
  const face = b.back === "AoW" ? { title: b.name, under: b.commander } : b.back === "WA" ? { title: b.commander } : b.back === "MSG" ? { title: b.name.split(",")[0], under } : { title, under };
  markers.push([b.art, { side, ground, commander, ...face, lines: b.back === "MSG" ? colonels(b.id) : regiments(b.id).map((r) => r.replace("ARKST", "").trim()) }]);
}
markers.push(["AoWDis", { side: "usa", ground: UNION, distraction: true }], ["Cdis", { side: "csa", ground: WINE, distraction: true }]);

const pictures = Object.fromEntries([...Object.keys(FIGURE), "flag-usa", "flag-csa"].map((n) => [n, data(n + ".png")]));
const jobs = [];
for (const c of COMPANIES) for (const [end, pose] of [["", c.side], [".R", `${c.side}-r`]]) jobs.push([c.id + end, 150, 300, 300, counter(c.side, pose, c.morale, c.brigade, line(c))]);
for (const o of OFFICERS) for (const [end, pose, rating] of [["", "o", o.rating], [".W", "w", ""]]) jobs.push([o.id + end, 150, 300, 300, counter(o.side, `${o.side}-${pose}`, rating, o.brigade, o.name)]);
for (const side of ["usa", "csa"]) for (const rating of [0, 1, 2, 3, 4, 5, 6]) jobs.push([`seal-${side}-${rating || "w"}`, 120, 120, 120, seal(side, rating)]);
for (const [id, m] of markers) jobs.push([`force-${id}`, 260, 520, 456, marker(m)]);

for (const f of fs.readdirSync(art)) if (/^(1B|2B|3B|4B|MCB|ARKST|MSG|seal|force)[.-].*\.webp$/.test(f)) fs.unlinkSync(path.join(art, f));
const browser = await chromium.launch();
await Promise.all([0, 1, 2].map(async (k) => {
  const page = await browser.newPage({ viewport: { width: 520, height: 456 } });
  await page.setContent(`<style>${css}</style><div id="here"></div>`);
  await page.evaluate(() => document.fonts.load("20px Press"));
  for (const [id, wide, w, h, html] of jobs.filter((_, i) => i % 3 === k)) {
    // A name too long for its strip is set smaller; then the drawing is taken and shrunk to its size.
    await page.evaluate(async (html) => {
      const here = document.getElementById("here");
      here.innerHTML = html;
      await Promise.all([...here.querySelectorAll("img")].map((i) => i.decode()));
      const words = here.querySelector(".strip span");
      if (words && words.offsetWidth > 274) words.style.fontSize = `${Math.floor((50 * 274) / words.offsetWidth)}px`;
      if (here.querySelector("image")) await new Promise((r) => setTimeout(r, 80));
    }, html);
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: h }, omitBackground: true });
    const webp = await page.evaluate(async ([png, wide]) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob(), { resizeWidth: wide, resizeQuality: "high" });
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/webp", quality: 0.88 })).arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    }, [png.toString("base64"), wide]);
    fs.writeFileSync(path.join(art, `${id}.webp`), Buffer.from(webp, "base64"));
  }
}));
await browser.close();
fs.copyFileSync(path.join(layers, "press.ttf"), path.join(art, "press.ttf"));
console.log(jobs.length, "pictures");
