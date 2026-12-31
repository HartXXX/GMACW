# Readings: where the rules leave a choice

The game plays the July 1, 2026 rules: Series Rules 1.0.1 (SR) and the Wilson's Creek Battle Book 1.0.0 (WC). Where they
are silent, or say two things, it takes the reading below. Each has a suggested fix for the book. **Bold** ones change how
the game plays the most.

## To decide

| # | Where | What is open | What the game does | Suggested fix |
| --- | --- | --- | --- | --- |
| 1 | WC 6.0 | The Center's hexes read "\*XXXX", and Bloody Hill's have no numbers | 1108 and 1208, and 1605 and 1705, from the April book | Print the four numbers |
| 2 | SR 3.6, counters | Command Range and Command Influence are two values; an officer's counter prints one | One number serves as both | Say so, or print both |
| 3 | WC 6.0 | **Objectives score "at Turn end": every turn, or once?** The Center alone is worth 28 VP over four turns, against a winning margin of 5 | Every turn; "Score the ground once" at the start of a game changes it to after Turn 4 | Score once, or lower the Center to 2 a turn |
| 4 | SR 3.15 | "The loser" of a battle retreats, and nothing says who lost | The side that missed its Battle Focus when the other made it; else the side with the smaller share of its companies standing; else the attacker | Add that sentence |
| 5 | SR 3.3(a) | The Battle Rules Grid that picks the tactical map is named and not printed | Hexes within 3 of Bloody Hill use Bloody Hill, within 1 of Wilson's Creek use Wilson's Creek, slopes elsewhere use Rugged, the rest the Clearing. The map most of the battle's hexes call for is used (`vendor/build_maps.py`) | Print the grid |
| 6 | SR 3.4 | Who acts first in a round | Both roll before every activation, the first included | Say so |
| 7 | SR 3.4 | Passing "instead of rolling" | The winner of the roll acts or passes; then the other may act. Two passes running end the round | Say so |
| 8 | SR 3.14(a)(2) | Friends beside a company broken by a charge test, and break: do their neighbors test too? | One step only | Say "do not test further" |
| 9 | SR 3.10(a) | An officer re-rolls several times for one test: tested once or each time? | After every re-roll that fails | Say "each" |
| 10 | SR 3.6 | How officers move | With their company. One left alone joins the nearest friend; a wounded one stays; with nobody on the map they wait for the next company in | Add an officer movement rule |
| 11 | SR 3.12 | Moving through friends on a tactical map | Not allowed | Say so (the operational map allows it) |
| 12 | SR 3.14(a)(1) | Who fires back at a volley | Every enemy company in range and in sight of the one that acted, even if it held its fire. Results are worked out together, on the morale each had before the volley | Say so, with an example |
| 13 | SR 3.8(e) | Reserves come in "with no intervening enemy" | A path of 5 hexes or fewer from a friend, clear of enemies; the edge hex costs 1. With no friend on the map, by their own edge | Say so |
| 14 | SR 3.4 | **"4 activations" in a round: each, or both together?** | Both together | See "Balance" below |
| 15 | WC 8.0 | The module's historical set-up breaks the book's (brigades more than 2 hexes from the labels, distractions with no brigade beside them) | Two starts: by the book's areas, or the module's | Pick one |
| 16 | WC 10.0 | 1st US Recruits: morale 5 in the book, 6 on the counter | 5 | Fix the counter |
| 17 | WC 4.2 | "Half of Sigel's forces" | 8 of his 15 companies, drawn at random | Say companies, rounded up, at random |
| 18 | WC 7.0(a) | By Providence: "all companies friendly to the defending company" | The defender's whole side on the map, at −1 | Say "within 2 hexes" if that is meant |
| 19 | WC 3.4 | Sturgis Takes Command, "ignore 4.1" | Lyon is out of the fight: no more tests for him, no VP, no loss of influence | Say so |
| 20 | SR 3.3 | The attacker's edge | Opposite the defender's | Say so |
| 21 | Rugged map | The legend shows only trees as Difficult, and light slope strokes have no entry | Light slopes and trees are Difficult, dense strokes Treacherous, as on Bloody Hill | Add light slopes to the legend |
| 22 | WC 4.2(a), 8.0 | Sigel "may not enter the map before Turn 2", and is set up on it | On the map from the start, and still until Turn 2 | Cut the first sentence |
| 23 | WC 6.0 | Lyon killed by the Turn 3 Moment | No VP: the book says "during a TM" | Say which |
| 24 | WC 4.1 | Lyon is tested on each failed test, or once a battle | Once for each 1st Brigade company whose test finally fails. If he dies by the Moment, the brigade tests at the start of its next battle | Say so |
| 25 | WC 3.3 | Cavalry Charge, "this TM round" | Once in each battle of the turn, on top of the four activations | Say so |
| 26 | SR 3.15 | The loser retreats "at the defending player's choice" | The defender picks the hexes, whoever lost | Give the choice to the loser |
| 27 | SR 3.4 | One side has nobody left to act | The round ends, and the battle too if nobody is left in reserve | Say so |
| 28 | SR 2.7 | A drawn marker when no brigade can move | It is spent | Say so |
| 29 | SR 2.5(b) | Tied bids, again and again | Both bid again; the third tie is drawn for | Cap it |
| 30 | SR 2.11 | Fatigue "per brigade" in one place, per side in another | Per side | Cut the first |
| 31 | SR 3.11(b) | A captured officer lowers fatigue "one level" | To the top of the level below: 6 becomes 5, 4 or 5 becomes 3 | Give the example |
| 32 | WC 3.3 | Bloody Hill Smoke: which are the summit hexes? | The open crown inside the ring of steep slopes | Shade them on the map |
| 33 | WC 6.0 | Do distractions hold or contest an objective? | No, only real brigades | Say so |

Smaller slips: SR 3.3 has two paragraphs (b), SR 3.6(a)(1) has two (B), and the counters read "Lyons" for Lyon.

## Balance, seen by playing

Games played at random (`tools/probes/random.probe.test.ts`) say nothing about good play, and still show where the numbers
lead:

- **Fatigue outruns recovery.** An activation costs 1 and a new turn gives back 2. At four or five markers a turn a side is
  Routing (−6) by Turn 3 or 4, and a company of morale 4 then passes almost nothing. At one to three a turn it stays near
  Moderate. Eight markers is a choice nobody can afford twice. Giving back 3 or 4 a turn would open it up.
- **Rounds are short for the size of the lines.** Twenty companies a side start 6 hexes apart and share four activations a
  round. In a battle of three rounds that is twelve activations in all, and it can end with hardly a shot. Four each, or a
  start 4 hexes apart, would bring the lines together.
- **Both sides seldom stand a charge.** After a volley and beside an enemy most tests need a 3 or less, so the charge
  table, the best part of the system, is rarely reached. The officers' re-rolls help most; +1 to the charger would too.
