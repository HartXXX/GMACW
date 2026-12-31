/** What random games look like: `PROBES=1 npx vitest run tools/probes/random.probe.test.ts`. */
import { it } from "vitest";
import { act, create, waitingFor } from "../../src/engine/server";
import { randomCommand, seeded } from "../../src/engine/random";
it.runIf(process.env.PROBES)("counts", () => {
  const n: Record<string, number> = {};
  const add = (k: string, by = 1) => (n[k] = (n[k] ?? 0) + by);
  for (let seed = 1; seed <= 8; seed++) {
    const die = seeded(seed);
    let g = create({}, die);
    const t0 = Date.now(); let steps = 0;
    while (g.state.phase !== "over") { const side = waitingFor(g.state)[0]; g = act(g, side, randomCommand(g.state, side, die), die).stored; steps++; }
    const s = g.state;
    console.log(seed, steps, "steps", Date.now() - t0, "ms", s.log.length, "lines", s.result!.text, s.vp, "fatigue", s.fatigue, "lost", s.lost.length, "bytes", JSON.stringify(g).length);
    for (const l of s.log) {
      if (/ charges /.test(l.text)) add("charges");
      if (/The charge fails/.test(l.text)) add("charge failed");
      if (/carries the ground/.test(l.text)) add("defender broke");
      if (/Both stand/.test(l.text)) add("both stand");
      if (/still rallying/.test(l.text)) add("rallying broke");
      const m = l.text.match(/needs (-?\d+) or lower\. (Passed|Failed)/);
      if (m) add(`need ${m[1].padStart(3)} ${m[2]}`);
      if (/^Volley/.test(l.text)) add("volleys");
      if (/^Round/.test(l.text)) add("rounds");
      if (/^Battle:/.test(l.text)) add(l.text);
    }
  }
  console.log(Object.entries(n).sort().map(([k, v]) => `${k}: ${v}`).join("\n"));
}, 60000);
