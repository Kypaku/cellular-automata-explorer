# Rule verdicts: behaviour class and gliders for three complete 1D rule spaces

Automated verdicts of the CA2026 cellular automaton explorer (version 0.6.3,
[10.5281/zenodo.24893623](https://doi.org/10.5281/zenodo.24893623)) for every rule of three
rule spaces of one-dimensional cellular automata:

| File | Rule space | Rules | Starts |
|---|---|---|---|
| `elementary.csv` | elementary CA: 2 states, 3 cells (Wolfram numbering 0–255) | 256 | random |
| `totalistic-3color.csv` | totalistic, 3 states, 3 cells (Wolfram codes 0–2186) | 2187 | random |
| `totalistic-2color-5cell.csv` | totalistic, 2 states, 5 cells (codes 0–63) | 64 | random |

Each row holds two independent verdicts: the behaviour class (`classify.ts`, loosely following
Wolfram's four classes) and whether moving localized structures were found (`gliders.ts`).
Every code has its own row, but rules that are the same up to a mirror image or a swap of colours are tested once, by
their smallest code, and the others get its verdict (columns `tested_code` and `symmetry`).

`complex-3color.png` shows all 179 3-colour rules classed `Complex`, in code order. Each tile is
120 × 120 cells from one random start, time running down, with the code under it; the class comes
from a vote over several starts, so a single tile need not look complex.

`transients.csv` tells how long these 179 rules run before they start to repeat, and the 3-colour table
carries its summary. It narrows the list down to 24 rules (12 up to colour swap), shown in
`long-transients-3color.png` (300 × 300 cells each): see [Transients](#transients-which-complex-rules-keep-going).

## Counts

| Space, start | Dead | Fixed | Periodic | Chaotic | Complex | gliders |
|---|---:|---:|---:|---:|---:|---:|
| elementary, random | 24 | 43 | 145 | 26 | 18 | 22 |
| 3-colour totalistic, random | 189 | 246 | 523 | 1050 | 179 | 154 |
| 2-colour 5-cell totalistic, random | 12 | 7 | 11 | 30 | 4 | 4 |

Each number as a list of rules with pictures: <https://kypaku.github.io/pages/ca2026/dataset.html>.

## Transients: which `Complex` rules keep going

The class looks at 160 steps and cannot tell a rule that stays complex from one that is slow to settle.
The transient can: the number of steps from a random start until the row enters the cycle that it then
repeats for ever, averaged over many starts, on rings of 10 to 400 cells. Hudcová and Mikolov
([arXiv:2108.01573](https://arxiv.org/abs/2108.01573)) showed that its growth with the size of the ring
separates the kinds of behaviour. The 179 `Complex` 3-colour rules fall into four groups
(column `transient_group`):

| Group | Rules | Transient at 400 cells | What it means |
|---|---:|---|---|
| `long` | 24 | 1514 to 10051 steps | structures meet many times before the row settles: the candidates for class 4 |
| `short` | 90 | 167 to 785 steps | settles after a structure could cross the ring about twice at most: `Complex` only because 160 steps are too few |
| `steep` | 52 | faster than the 1.6th power of the ring size | mostly chaos, also between static walls; some have visible localized structures (963, 1521, 1951, 2049) |
| `unresolved` | 13 | not reached | on some ring up to 400 cells more than 5 % of the starts did not repeat within 1,000,000 steps; on smaller rings the mean is low (185 to 2332 steps) |

The 24 `long` rules, colour-swapped twins together: 65/593, 136/1394, 148/1070, 173/629, 379/1391, 394/824,
622/1388, 964/1222, 1153/1273, 1599/1635, 1659/1815 and 2007/2043.

- The borders lie in gaps of the data. Among the rules measured up to 400 cells none has a transient
  between 785 and 1514 steps, and none a growth between 1.38 and 1.79. `unresolved` has no such clear
  border.
- `short` holds two kinds. For 28 rules the transient hardly depends on the ring (growth 0.26 to 0.52, e.g. 357
  and 1329); for 62 it is proportional to the ring but short (growth 0.86 to 1.38, e.g. 914). The growth alone
  would put these 62 next to the `long` ones. Hudcová and Mikolov note the same for elementary rules: the
  interesting ones are those whose linear growth is steep.
- `long` is a shortlist, not a proof of class 4, and a rule outside it can still be one: elementary 54,
  usually counted as class 4, comes out `steep`, and its growth is exponential in the paper too.

**Check on the elementary rules.** `transients.csv` also holds the 88 elementary rules that differ up to
mirror image and colour swap, for comparison with Table 1 of the paper. The 27 rules that it calls bounded have a
growth of at most 0.02 here and the 38 logarithmic ones 0.14 to 0.42; all of them are `short`. Of the 9 linear ones 8
are `short`, and the ninth, rule 110, is the only elementary rule in `long`. The remaining 14 (exponential,
affine and fractal) are `steep` or `unresolved`.

## Changes in version 0.6.3

**The class `Stable` is gone.** It held 64 elementary rules, among them 170 and 184, and no rule of the other two spaces. All 64 are now `Periodic`.

- `Stable` meant that no row repeats within 160 steps while the number of cells of every colour stays constant. In all 64
  the whole row moves sideways and repeats after 1 or 2 steps, only shifted, so it is back in place after 201 steps on 201
  cells. 52 other elementary rules that repeat with a shift were called `Periodic` all along, e.g. 15 next to 170.
- The other two spaces could not have such rules: a totalistic rule treats left and right alike, so it cannot move a whole random row to one side.
- `Stable` and `Periodic` are both class 2 of Wolfram. No other class changed, and neither did the gliders.
- 14 other elementary rules were `Periodic` already, but some of their starts gave `Stable`. Their votes are now 5 of 5, and
  their statistics may come from another start.

## Changes in version 0.6.2

**The elementary rules are no longer tested from a single cell**, so `elementary.csv` has 256 rows instead of 512. The classes
describe what a rule does from a random row; a single cell shows one picture, and naming it with the same words misled:

- 91 of the 256 rules had another class than from a random start. All 15 `Undefined` verdicts came from there: 14 were
  plain wedges that had not finished growing after 160 steps. Rule 250, a growing checkerboard, was called `Chaotic`, and so was rule 110.
- 128 rules had gliders only from the single cell, mostly one moving cell, a diagonal line or the edge of a growing pattern.
- A swap of colours turns a black cell on white into a white cell on black, so equal rules got different classes: 22 was
  `Chaotic` and its twin 151 `Dead`.

The versions up to 0.6.1 on Zenodo keep those rows. The simulator still draws every rule from a single cell.

**`Dead` and `Fixed` are checked on a longer row.** 3-colour 42 was called `Dead` although gliders survive in it: the
class went to the most frequent outcome, and on 201 cells most starts die. The longer the row, the more often something
survives, so a rule that comes out `Dead` or `Fixed` is now run again from 15 starts on 801 cells for 1600 steps. It is `Dead`
only if all of them die; otherwise the starts that did not die vote. The new column `ring_cells` tells which row decided.

- 38 `Dead` 3-colour rules are now `Fixed` (20) or `Periodic` (18, among them 42), and 4 `Fixed` ones `Periodic`. Of the 5-cell rules, 20 and 53 went from
  `Dead` and 52 from `Fixed` to `Periodic`. No elementary rule changed.
- `Complex` is the same, and so are the `long` rules.

**The glider test also accepts a proof.** It missed gliders with a gap inside, which it cut in two, and gliders that survive in few starts.
When the vote finds none, 15 starts are now searched for a structure that is left alone and circles the ring for ever; one is enough. This adds
3-colour 42, 331, 705, 727, 817 and 958 and 5-cell 20, with their colour swaps. The new column `glider_test` tells `track` from `repeat`.

**Equal rules are tested once.** Rules that are the same up to a mirror image or a swap of colours are now tested once, by the smallest code among them,
and share the verdict. Before, each was tested on random starts of its own, so near a threshold two equal rules
could get different verdicts: 21 pairs of 3-colour rules had different classes, and 9 differed in gliders.

- That leaves 88 elementary, 1107 3-colour and 36 2-colour 5-cell rules to test. The new columns `tested_code` and `symmetry` tell which
  rule was tested.
- The vote on the class now stops early only when the first five starts agree, not three. 3-colour 173 had got
  `Chaotic` from three starts by chance: over 200 starts it reads as `Complex` in about 60 %.
- Before the check on the longer row, 31 classes changed by this: 8 elementary, 21 3-colour and 2 2-colour 5-cell. In the gliders column
  3 elementary rules changed (113, 125 and 212 have none now) and 9 3-colour ones.
- `long` has two rules more, 173 and 1388, the twins of 629 and 622. `transients.csv` holds one rule of each pair.

## Changes in version 0.6.1

The glider test is corrected in two places; the classes are the same.

- It looked only at steps 300 to 599, so gliders that are gone by then were missed, for example the walls that run
  across 2-colour 5-cell 11 and 52. Now it looks at steps 20 to 599.
- A structure had to move 2 cells. A wide patch that shrinks to one side and then pulses in place passed that:
  this is what 0.6.0 counted in 3-colour 1599, 1635, 2007 and 2043. Now a structure must move at least as far as it is
  wide, and keep moving.

From a random start this adds 12 elementary rules and removes 4, adds 74 3-colour rules and removes 23, and adds
2 2-colour 5-cell rules. A 3-colour rule and its colour-swapped twin now differ in 9 pairs. `glider_speed` is now that
of the glider that moved farthest, not of the one that lasted longest.

## Changes in version 0.6.0

The glider test is new; the classes are the same. The old test required one colour to fill at least 70 % of
the diagram. Gliders that move over a patterned background failed that, so it found none in elementary 54
and 110 nor in any of the 22 `long` 3-colour rules, and counted the edges of nested triangles instead. The new
test is described under [Method](#method). `glider_shift` and `glider_dy` are replaced by `glider_votes`,
`glider_starts` and `glider_speed`.

## Changes in version 0.5.0-r2

Only additions and one correction in this text; the verdicts are the same.

- New: `transients.csv`, `long-transients-3color.png` and the four `transient` columns of
  `totalistic-3color.csv`.
- This text named 3-colour 1404 as an example of chaos between static walls. It is a poor one: over 200 starts it
  reads as `Periodic` in 75 %.

## Changes since version 0.4.0

The class test was corrected; 276 of the 2763 classes changed (11 elementary with a random start, 6 with
a single cell, 253 3-colour, 6 2-colour 5-cell). The gliders columns are the same.

- Version 0.4.0 treated state 0 as empty, so a rule and its colour-swapped twin could get different
  classes: this happened to 218 of the 1080 pairs of 3-colour rules, in 0.5.0 to 21. All 147 3-colour
  rules that 0.4.0 called `Stable` were wrong: only the number of cells of colour 0 was constant, often
  zero. 137 of them are `Chaotic`, 9 `Complex`, 1 `Periodic`.
- The class was decided by one random start. Now up to 15 starts vote (new columns `votes`, `starts`).
  3-colour 1599 is now `Complex`, like its twin 1635; 0.4.0 called it `Chaotic`.
- Rows split by walls into regions that each repeat with their own period are now `Periodic`
  (`local-cycles`), not `Complex`.

## What the verdicts are, and what they are not

They are the output of fixed heuristics with fixed thresholds, not a ground truth. Use them to
find candidates and to compare rule spaces, then look at the rules.

- Near a threshold the class depends on the random start. `votes` / `starts` shows it: 8 of 15 is
  nearly a coin toss, and 5 of 5 is better, not certain.
- How much depends on the starts shows when the other rule of each pair is tested on starts of its own, as the
  explorer does. In 17 of the 1080 pairs of 3-colour rules it then gets another class: 157/989, 181/1277, 544/1154,
  622/1388, 676/1406, 724/974, 736/970, 771/1591, 786/1888, 832/1042, 856/1258, 861/1501, 894/1924, 1044/1966,
  1572/1662, 1758/1884 and 1836/2118. In two of them, 157/989 and 1758/1884, both rules had 5 of 5.
- The `Complex` list contains rules usually counted as class 4 (elementary 54 and 110; 3-colour 357, 1329, 1572, 1599, 1635, 1662, 1815, 2007 and 2049) and also class-3 activity
  confined between static walls, which the test cannot tell apart from localized structures (see the
  vertical stripes in the contact sheet, e.g. 3-colour 1380, 1920, 2053).
- Rules whose domains of different periods are still sorting themselves out at step 160 also read
  as `Complex` (elementary 62; the striped tiles with slanted borders in the contact sheet, e.g.
  3-colour 55, 391, 1403).
- `Dead` and `Fixed` hold for rows of 801 cells and 15 starts. In 771/1591 one start of 15 kept a glider, and in the other rule of the pair, on
  starts of its own, none did: a rarer survivor would be missed.
- Wolfram gives 2-colour 5-cell 20 as a [class 4 rule](https://demonstrations.wolfram.com/SimpleInitialConditionsInCode20/) and names 20 and 52
  [among the candidates for universality](https://wolframscience.com/nksonline/page-1117a/). Here they are
  `Periodic`: when the start has settled, only a few gliders and pulsing structures are left. The class describes this end, not what happens on the way.
- What counts as a glider: any narrow structure that keeps moving across the background. That includes a wall between
  two different areas (5-cell 11 and 52, 3-colour 1665) and a dislocation in stripes, like the jams of traffic rule 184;
  stricter definitions ask for the same background on both sides.
- Rules with gliders. Elementary, 22 rules: 54, 110, 14, 25, 57, 62 and 184 with all their mirror images and
  colour swaps. 3-colour, 154 rules: 14 of the 24 `long` ones (not 65/593, 173/629, 1153/1273, 1599/1635 and
  2007/2043), 20 of the 52 `steep` ones (including 2049 from Wolfram's list), 62 of the 90 `short` ones,
  4 `unresolved`, 44 `Periodic`, 4 `Fixed` (705/1865 and 1665/1977) and 6 `Chaotic` (157/989, 231/1547 and 250/968). 2-colour 5-cell: 11, 20, 52 and 53.
- Elementary 106 and its equivalents 120, 169 and 225 have none by this test: their diagonal structures move at nearly the
  speed of the background, so that relative to it they do not get as far as they are wide.
- The glider test misses 3-colour 57/1889, whose diagonal gliders chaos swallows early, so that only 2 of
  5 starts show one, and structures wider than 20 cells. Wolfram's class 4 codes 357 and 1329 have none by this test: what lives on there grows and shrinks in place.

### Against a published list

Wolfram's classification, as tabulated by G. J. Martínez (2013,
[arXiv:1306.5577](https://arxiv.org/abs/1306.5577)), has elementary rules 41, 54, 106 and 110 in
class IV; with their mirror images and colour swaps that is 14 rules. The
`Complex` class holds all of them.

- For 106, 120, 169 and 225, one rule up to mirror image and colour swap, that is luck: the rule sits on the threshold.
  It is `Complex` by 8 votes of 15, but over 200 starts each of the four reads as `Chaotic` in 57–65 % and as
  `Complex` in the rest.
- The class has 4 rules that are not in the list: 62, 118, 131 and 145, again one rule up to symmetry. Their domains
  are still settling at step 160; with 500 steps instead of 160 they read as `Periodic`.
- The result for 41, 97, 107 and 121 (one rule up to symmetry) also depends on the length of the run: on this
  ring of 201 cells they too read as `Periodic` with 500 steps.

## Method

All runs use a ring of 201 cells (periodic boundary) and synchronous updates. Random starts are
drawn from a PRNG (mulberry32) seeded by the rule code and the number of the start, so every verdict
is reproducible. Parameters are in
`parameters.json`.

**Class** (160 generations per start): the first exact repeat of a row gives `Fixed` (period 1) or
`Periodic`; a uniform row gives `Dead`. Without a repeat the last 53 rows are examined:

1. the number of cells of every colour is constant and the rows repeat with a sideways shift (p ≤ 53) → `Periodic` (`shifted-cycle`);
2. every column repeats with a period of its own → `Periodic` (`local-cycles`);
3. the mean share of cells changed per step (flux) is ≥ 0.12: the window is compared with its best
   periodic background, possibly moving sideways (row y against row y − p shifted by s cells,
   p ≤ 8). An exact repeat with a shift → `Periodic` (`shifted-cycle`, p ≤ 53 here); if the cells off
   that background are within 4 cells of at least 85 % of all cells, they fill space → `Chaotic`;
   otherwise they are localized → `Complex`;
4. at most 14 % of the cells are off the most common colour → `Complex`;
5. anything else is `Undefined` (no rule here ends up so).

**Vote**: up to 15 starts are classified this way and the most frequent class
wins. The vote ends early when the first five starts agree or the leader can no longer be
overtaken. A tie goes to the first of `Complex`, `Chaotic`, `Undefined`, `Periodic`,
`Fixed`, `Dead`.

**Longer row**: a rule that the vote finds `Dead` or `Fixed` is run again from all 15 starts on 801 cells for 1600 steps. It is
`Dead` if every start dies. Otherwise the starts that did not die vote, so `votes` can be a small part of `starts`. In this run a sparse row
that repeats with a sideways shift (p ≤ 533) is `Periodic`, not `Complex`: a glider alone on the ring, whose way round takes longer than the run.
The whole test is not done on the longer row because it gets worse there: of the 88 elementary rules that differ up to symmetry 80 to 86
agree with the published list below at the row lengths and step numbers tried (401 and 801 cells, 160 to 1600 steps), and 87 as it is.

**Gliders** (600 generations, rows 20–599 examined): the background is the period p ≤ 8 and
shift s (|s| ≤ p·radius) with which row y equals row y − p shifted by s in the most cells; a
background that moves is used only if it fits at least 5 % of the cells better than the best one
that stands still. Cells that differ from it are defects. In every row the defects are grouped,
background gaps of up to 3 cells (6 for the 5-cell rules) still joining a group, and each group is
linked to the groups of the previous row that it comes within the radius of. A group linked to
exactly one group, which is linked to it alone, continues that group's track; a merge, a split, a
birth or a death ends tracks. A track that lasts at least 20 rows, is never wider than 20 cells
and moves, relative to the background, at least 2 cells and at least as far as its greatest width is a glider. How far
it moves is the smaller of two measures that agree for a steady motion: from its first row to its last, and twice the
way between its average places in the first and the second half of the track. Up to 5 random starts are run,
and a rule has gliders when 3 of them show one; the run stops as soon as the answer is settled.
If they do not, the ends of up to 15 starts are searched for a proof: the row repeats after p ≤ 64 steps with a sideways shift, and in each of these
steps long stretches of one colour are parted by structures at most 20 cells wide, no more than one per 32 cells (with more it is a pattern that shifts as a
whole, as in elementary 2). One such start is enough.

**Transient** (`scripts/transients.c`): uniform random starts on rings of 10, 15, 20, 25, 30, 35, 40, 50, 60,
80, 100, 130, 160, 200, 250, 300 and 400 cells. At least 200 starts per ring, then in steps of 20 until the 95 %
interval of the mean is within 5 % of it, at most 4000. The row is followed until it repeats, for at most
1,000,000 steps. When walls (cells that stay constant for ever) cut the ring into regions, each region is
solved on its own and the longest transient counts; `transients check` compares this with following the whole
row. Once more than 5 % of the starts on a ring do not repeat, larger rings are not tried. Starts without a
repeat are left out of the mean, so where `unfinished` is not 0 the mean is too low.

Full description: the "For researchers" section of the
[CA2026 README](https://github.com/Kypaku/cellular-automata-explorer#for-researchers).

## Columns

| Column | Meaning |
|---|---|
| `code` | rule code: Wolfram's elementary number, or the totalistic code `Σ f(S)·k^S` |
| `init` | the start, always `random` (up to version 0.6.1 `elementary.csv` also had `single`) |
| `table` | the code in base k, highest entry first: neighbourhoods 111…000 (elementary) or sums 6…0 (totalistic). Rule 110 = `01101110`, 3-colour 1599 = `2012020` |
| `tested_code` | the code that was tested for this rule and its equivalents: the smallest of them |
| `symmetry` | what turns the tested rule into this one: `mirror`, `swap` or `mirror+swap`; empty for the tested rule itself |
| `class` | `Dead`, `Fixed`, `Periodic`, `Chaotic` or `Complex` (up to version 0.6.2 also `Stable`) |
| `votes`, `starts` | how many of the classified starts gave this class. The statistics below are those of the first such start |
| `ring_cells` | cells of the row that decided the class: 201, or 801 for rules that the vote found `Dead` or `Fixed` |
| `reason` | which branch gave the class: `extinct`, `uniform`, `cycle`, `local-cycles`, `shifted-cycle`, `window` |
| `period` | period of the repeat, in rows (0 when there is none) |
| `flux` | mean share of cells that change per step in the window |
| `fill` | mean share of cells off the most common colour in the window (only without an exact repeat) |
| `residual` | share of window cells off the best periodic background (flux ≥ 0.12 only) |
| `defect_coverage` | share of window cells within 4 cells of such a cell (flux ≥ 0.12 only) |
| `background_period`, `background_shift` | period p and sideways shift s of that background |
| `gliders` | 1 when moving localized structures were found, else 0 |
| `glider_test` | how they were found: `track`, followed from row to row, or `repeat`, proved by a row that repeats with a shift |
| `glider_votes`, `glider_starts` | how many of the glider test's starts showed a glider, and how many were run; for `repeat` 1 and the number of the start that proved it |
| `glider_speed` | cells per step, relative to the background, of the glider that moved farthest in the first start that showed one (+ = to the right) |
| `transient_cells` | only in `totalistic-3color.csv`, as the next three, and only for `Complex` rules: the largest ring on which at least 95 % of the starts repeated (400 is the largest tried) |
| `transient` | mean transient on that ring, in steps |
| `transient_growth` | slope of log(transient) over log(cells) from 100 cells up: 0 = does not depend on the ring, 1 = proportional to it. Empty with fewer than three such rings and for `unresolved` rules |
| `transient_group` | `steep`: growth above 1.6 or, with fewer than three rings from 100 cells up, more than 2000 steps; otherwise `unresolved` when `transient_cells` is below 400, `short` below 1000 steps, `long` from 1000 steps |
| `url` | the rule in the online explorer. Its random start is not one of the seeded starts used here, so the picture differs in detail |

`transients.csv` has one row per rule and ring:

| Column | Meaning |
|---|---|
| `space`, `code` | `elementary` or `totalistic-3color`, and the rule code |
| `cells` | size of the ring |
| `starts`, `unfinished` | random starts, and how many of them did not repeat within 1,000,000 steps |
| `transient`, `se` | mean transient of the other starts in steps, and its standard error (empty when no start repeated) |

## Reproducing

The Zenodo record names the commit of the
[source repository](https://github.com/Kypaku/cellular-automata-explorer) that wrote these files
(classifier of CA2026 0.6.3). At that commit:

```sh
npm ci
npm run dataset        # writes data/rule-verdicts/, byte-identical to the published files
```

`npm run dataset` reads `transients.csv` and does not write it. To measure it again, compile the C program
(the published file was made with Microsoft C 2022 on x64; other compilers were not tried) and run it. It takes
about 15 minutes with 5 jobs; `--jobs` sets how many rules are measured at once:

```sh
cc -O3 -march=native -ffp-contract=off -o transients scripts/transients.c -lm
node scripts/transients.mjs --exe ./transients
```

## License and citation

The data is released under CC BY 4.0, the code under MIT. Please cite this dataset by its DOI
and, for the method, the software:
Kypaku, A. *CA2026: Cellular Automaton Explorer*, version 0.6.3.
https://doi.org/10.5281/zenodo.24893623
