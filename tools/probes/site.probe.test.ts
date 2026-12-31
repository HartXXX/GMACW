/**
 * Whole games through the site's games API, each player choosing at random from their own view, with a third member
 * watching. A local copy of the site must be running: PROBES=1 npx vitest run tools/probes/site.probe.test.ts
 */
import { expect, it } from "vitest";
import { randomCommand, seeded } from "../../src/engine/random";
import type { View } from "../../src/engine/server";
import { other, type Side } from "../../src/rules/types";

const SITE = process.env.SITE ?? "http://localhost:8788";
const WHO: Record<Side, string> = { usa: "alice@example.com", csa: "bob@example.com" }, WATCHER = "carol@example.com";
type Answer = { status: number; id: string; error?: string; stale?: boolean; view: View; meta: { version: number; canUndo: boolean; status: string; winner: string | null } };
const call = async (who: string, path: string, body?: unknown): Promise<Answer> => {
  const r = await fetch(SITE + "/members/api/games" + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", "x-dev-email": who }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...((await r.json()) as object) } as Answer;
};
/** Nothing of a side's secrets in a view that is not theirs. */
function sealed({ view }: Answer, side: Side) {
  const s = view.state;
  for (const m of s.markers) if (m.side === side && !m.shown && !m.seen && s.phase !== "over") expect(Object.keys(m).sort()).toEqual(["at", "back", "id", "shown", "side"]);
  for (const secret of [s.pool[side], s.bids[side]]) expect(secret === null || secret === -1).toBe(true);
  if (s.battle) expect(s.battle.focus[side]).toBe(null);
  expect(s.log.every((l) => s.phase === "over" || l.only !== side)).toBe(true);
}
const games = [1, 2, 3].map((seed) => ({ seed, variant: seed === 2 ? "history" : "free", options: seed === 3 ? ["end"] : [] }));
it.runIf(process.env.PROBES).concurrent.each(games)("game $seed", async ({ seed, variant, options }) => {
  const die = seeded(seed);
  expect((await call(WHO.usa, "", { kind: "gmacw", side: "usa", opponent: "computer" })).status).toBe(400);
  const { id, error } = await call(WHO.usa, "", { kind: "gmacw", side: "usa", variant, options, invite: WHO.csa });
  expect(error).toBeUndefined();
  await call(WHO.csa, `/${id}/join`, {});
  const see = (who: string) => call(who, `/${id}`);
  const send = (side: Side, at: Answer, command: { name: string; args?: unknown }) => call(WHO[side], `/${id}/move`, { v: at.meta.version, k: at.view.key, cmd: { name: command.name, args: command.args ?? {} } });
  let [a, b] = [await see(WHO.usa), await see(WHO.csa)];
  expect(a.view.state.options).toEqual({ setup: variant, objectives: options.length ? "end" : "turn" });
  expect((await send("usa", a, { name: "__proto__" })).error).toBeTruthy();
  expect((await send("usa", a, { name: "march", args: { marker: "x", to: "1,1" } })).error).toBeTruthy();
  expect((await call(WATCHER, `/${id}/move`, { v: a.meta.version, cmd: { name: "ready", args: {} } })).status).toBe(403);
  // Both set up at once: the second command was made before the first was known.
  a = await send("usa", a, { name: "ready" });
  expect(a.error).toBeUndefined();
  b = await send("csa", b, { name: "ready" });
  expect([b.error, b.stale]).toEqual([undefined, undefined]);
  let steps = 0, now = b, over = false;
  while (!over && steps < 1500) {
    const side = now.view.waiting[0];
    const mine = now.view.you === side ? now : await see(WHO[side]);
    const command = randomCommand(mine.view.state, side, die);
    now = await send(side, mine, command);
    expect(now.error, `${command.name} ${JSON.stringify(command.args)}`).toBeUndefined();
    if (steps++ % 4 === 0) { const [foe, watcher] = await Promise.all([see(WHO[other(side)]), see(WATCHER)]); sealed(foe, side); sealed(watcher, "usa"); sealed(watcher, "csa"); sealed(now, other(side)); }
    over = now.view.state.phase === "over";
  }
  expect(over).toBe(true);
  expect(now.meta.winner).toBe(now.view.state.result!.winner);
  console.log(seed, steps, "steps", now.view.state.result!.text, now.meta.status);
}, 170000);
