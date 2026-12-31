# Great Moments of the American Civil War (web game)

A browser game of the owner's own design, *Great Moments of the American Civil War* (GMACW), that enforces its rules. The
first battle is Wilson's Creek. Two people play at one screen, or each at their own on the owner's site with the rules
running on the server. React + Vite + TypeScript; tests with vitest. Built on the shape of Thunder on the Mississippi.

**This repository is public.** No rulebooks, VASSAL modules, artwork, emails or game logs in it.

## Working agreement

The owner's standing rules live in the site's repository: HartXXX/inmygoop, `docs/working-agreement.md`. Read it before
starting. Where it and this file disagree, it wins. The game is served from `public/members/gmacw/` there.

## Where things are

| Path | What |
| --- | --- |
| `src/rules/` | The rules as pure functions: `hex.ts` (the grid), `om.ts` (operational map), `tm.ts` (tactical maps, morale), `tables.ts` (charts and Moments), `roster.ts` (order of battle) |
| `src/engine/session.ts` | The command layer: every change is `runCommand(state, side, command, { die })` |
| `src/engine/server.ts` | What the site calls: `create`, `act`, each side's view (`shownTo` hides the other's secrets), `notices`, `stage` |
| `src/engine/random.ts` | Games at random, for the tests and probes |
| `src/useStep.tsx` | The decision in front of a player: words, buttons, lit hexes, what a tap means |
| `src/Table.tsx`, `Board.tsx`, `App.tsx`, `OnlineGame.tsx` | The page, the map, one screen, one seat online |
| `src/data/maps.json` | Terrain, roads and the battle grid; made by `vendor/build_maps.py` from the module's pictures and the hand tables beside it |
| `docs/readings.md` | Where the rules are silent or disagree, what the game does, and a suggested fix. **The owner's list: keep it current** |
| `tools/maps.py` | The maps in `public/art/` (git-ignored) from the VASSAL module: one paper shade, no lines between sheets, quieter labels |
| `tools/layers.py`, `counters.mjs` | The soldiers, flags and typeface out of the owner's Canva designs (exported as PowerPoint), and every counter, seal and brigade marker drawn from them |
| `tools/browser/battle.mjs`, `online.mjs` | Whole games by pressing what the page offers: at one screen, or two members and a watcher on a local copy of the site |
| `tools/probes/site.probe.test.ts` | Whole games through the site's API, with nothing hidden in the wrong view |

## Commands

```bash
npm install
python3 -I tools/maps.py <module>/images     # the maps; the page needs them
python3 -I tools/layers.py <Union template.pptx> <McCulloch template.pptx> <markers.pptx> <folder>
node tools/counters.mjs <folder>             # every counter, and the typeface
npx vite --port 5199 --strictPort            # the game at one screen
npx vitest run                               # all tests, whole random games included
npx tsc --noEmit -p .                        # types
SEED=3 TABLET=1 node tools/browser/battle.mjs   # a game in the browser (the page must be running)
npm run build && npm run build:engine        # dist/ and dist-engine/gmacw.js, for the site
```

## Release to the site

On merged `main`: `npm run build` and `npm run build:engine`; in a worktree of inmygoop replace `public/members/gmacw/` with
`dist/` (the pictures in `art/` with it) and copy `dist-engine/gmacw.js` to `lib/games/gmacw/engine.js`. Check on a local copy
of the site with `tools/browser/online.mjs` and the site probe, then the site's own steps (working agreement).

## Standing rules

- **Every change adds a line to `CHANGELOG.md`** in the same pull request.
- **Never force-push.**
- **A rules change needs a test** that names the rule. A reading the rules do not settle goes in `docs/readings.md`.
- **Dice are inputs**: the caller passes a six-sided `die`; `d10` and `pick` in `types.ts` make even D10s and draws of it.
- **Nothing hidden leaves the server**: a new secret in the state is covered in `shownTo`, and a command that shows one sets
  `rolled`, so it is not taken back.
- **The page is the map's paper and inks** (owner, 2026-12-30: "I need to match w/ the map"): a new color comes from the palette at
  the top of `src/app.css`, headings are in the counters' typeface, and a counter carries one figure, one number, one line.
- **All choices are in the side panel**, nothing opens over the map. The smallest screen is an iPad (744 × 1133).
- **Do not edit generated data by hand.** Change the generator or its tables in `vendor/`.
