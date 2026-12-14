# Rule verdicts: behaviour class and gliders for three complete 1D rule spaces

Automated verdicts of the CA2026 cellular automaton explorer (version 0.5.0,
[10.5281/zenodo.24893623](https://doi.org/10.5281/zenodo.24893623)) for every rule of three
rule spaces of one-dimensional cellular automata:

| File | Rule space | Rules | Starts |
|---|---|---|---|
| `elementary.csv` | elementary CA: 2 states, 3 cells (Wolfram numbering 0–255) | 256 | random and single cell |
| `totalistic-3color.csv` | totalistic, 3 states, 3 cells (Wolfram codes 0–2186) | 2187 | random |
| `totalistic-2color-5cell.csv` | totalistic, 2 states, 5 cells (codes 0–63) | 64 | random |

Each row holds two independent verdicts: the behaviour class (`classify.ts`, loosely following
Wolfram's four classes) and whether moving localized structures were found (`gliders.ts`).
Mirror and colour-swap equivalents are not merged: every code has its own row.

`complex-3color.png` shows all 176 3-colour rules classed `Complex`, in code order. Each tile is
120 × 120 cells from one random start, time running down, with the code under it; the class comes
from a vote over several starts, so a single tile need not look complex.

## Counts

| Space, start | Dead | Fixed | Periodic | Stable | Chaotic | Complex | Undefined | gliders |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| elementary, random | 24 | 43 | 82 | 63 | 29 | 15 | 0 | 39 |
| elementary, single cell | 44 | 23 | 50 | 64 | 44 | 16 | 15 | 92 |
| 3-colour totalistic, random | 227 | 229 | 504 | 0 | 1051 | 176 | 0 | 18 |
| 2-colour 5-cell totalistic, random | 14 | 8 | 8 | 0 | 28 | 6 | 0 | 2 |

## Changes since version 0.4.0

The class test was corrected; 276 of the 2763 classes changed (11 elementary with a random start, 6 with
a single cell, 253 3-colour, 6 2-colour 5-cell). The gliders columns are the same.

- Version 0.4.0 treated state 0 as empty, so a rule and its colour-swapped twin could get different
  classes: this happened to 218 of the 1080 pairs of 3-colour rules, now to 21. All 147 3-colour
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
  nearly a coin toss. 3 of 3 is better, not certain: in 7 of the 21 mismatched pairs below both rules
  had 3 of 3.
- The 21 pairs of 3-colour twins with different classes are 76/998, 157/989, 173/629, 181/1277,
  544/1154, 622/1388, 627/1631, 676/1406, 724/974, 736/970, 786/1888, 832/1042, 861/1501, 894/1924,
  927/2059, 1039/1075, 1044/1966, 1404/2134, 1572/1662, 1758/1884 and 1836/2118. Over 200 other
  starts the two rules of a pair get each class about equally often, and no class gets more than
  84 % of the starts.
- The `Complex` list contains rules usually counted as class 4 (elementary 54 and 110 from a
  random start; 3-colour 357, 1329, 1599, 1635, 1815, 2007 and 2049) and also class-3 activity
  confined between static walls, which the test cannot tell apart from localized structures (see the
  vertical stripes in the contact sheet, e.g. 3-colour 1380, 1920, 2053).
- Rules whose domains of different periods are still sorting themselves out at step 160 also read
  as `Complex` (elementary 62; the striped tiles with slanted borders in the contact sheet, e.g.
  3-colour 55, 391, 1403).
- From a single cell, `Complex` only means sparse persistent activity, not class 4. Of the 16
  elementary rules it names, ten carry one moving diagonal (6, 20, 38, 52, 134, 148, 155, 166, 180,
  211), and six draw a nested triangle that changes fewer cells per step than the 0.12 threshold
  (60, 102, 153, 169, 195, 225).
- The glider test also counts the edges of large nested triangles as moving structures
  (elementary 18, 146, 182; 3-colour 69, 357, 1565).

### Against a published list

Wolfram's classification, as tabulated by G. J. Martínez (2013,
[arXiv:1306.5577](https://arxiv.org/abs/1306.5577)), has elementary rules 41, 54, 106 and 110 in
class IV; with their mirror images and colour swaps that is 14 rules. From a random start the
`Complex` class holds 11 of them.

- The other three, 120, 169 and 225, are read as `Chaotic`. Together with 106 they are one rule up to
  mirror image and colour swap, and it sits on the threshold: over 200 starts each of the four reads
  as `Chaotic` in 57–65 % and as `Complex` in the rest. 106 is `Complex` by 8 votes of 15.
- The class has 4 rules that are not in the list: 62, 131, 145 and 67. Their domains are still settling
  at step 160; with 500 steps instead of 160 all four read as `Periodic`.
- The result for 41, 97, 107 and 121 (one rule up to symmetry) also depends on the length of the run: on this
  ring of 201 cells they too read as `Periodic` with 500 steps.

## Method

All runs use a ring of 201 cells (periodic boundary) and synchronous updates. Random starts are
drawn from a PRNG (mulberry32) seeded by the rule code and the number of the start, so every verdict
is reproducible; a single-cell start is one cell of state 1 in the middle. Parameters are in
`parameters.json`.

**Class** (160 generations per start): the first exact repeat of a row gives `Fixed` (period 1) or
`Periodic`; a uniform row gives `Dead`. Without a repeat the last 53 rows are examined:

1. constant number of cells of every colour → `Stable`;
2. every column repeats with a period of its own → `Periodic` (`local-cycles`);
3. the mean share of cells changed per step (flux) is ≥ 0.12: the window is compared with its best
   periodic background, possibly moving sideways (row y against row y − p shifted by s cells,
   p ≤ 8). An exact repeat with a shift → `Periodic` (`shifted-cycle`, p ≤ 53 here); if the cells off
   that background are within 4 cells of at least 85 % of all cells, they fill space → `Chaotic`;
   otherwise they are localized → `Complex` (random start only; from a single cell the verdict
   stays `Chaotic`);
4. at most 14 % of the cells are off the most common colour → `Complex`;
5. anything else is `Undefined`.

**Vote** (random start only): up to 15 starts are classified this way and the most frequent class
wins. The vote ends early when the first three starts agree or the leader can no longer be
overtaken. A tie goes to the first of `Complex`, `Chaotic`, `Undefined`, `Stable`, `Periodic`,
`Fixed`, `Dead`.

**Gliders** (200 generations): a 6 × 6 block of a late row that is not just a cell repeating in
place is searched for in earlier rows, shifted sideways; at least 2 shifted copies on a
background that fills ≥ 70 % of the row count as a glider.

Full description: the "For researchers" section of the
[CA2026 README](https://github.com/Kypaku/cellular-automata-explorer#for-researchers).

## Columns

| Column | Meaning |
|---|---|
| `code` | rule code: Wolfram's elementary number, or the totalistic code `Σ f(S)·k^S` |
| `init` | `random` or `single` |
| `table` | the code in base k, highest entry first: neighbourhoods 111…000 (elementary) or sums 6…0 (totalistic). Rule 110 = `01101110`, 3-colour 1599 = `2012020` |
| `class` | `Dead`, `Fixed`, `Periodic`, `Stable`, `Chaotic`, `Complex` or `Undefined` |
| `votes`, `starts` | how many of the classified starts gave this class (1 and 1 for a single cell). The statistics below are those of the first such start |
| `reason` | which branch gave the class: `extinct`, `uniform`, `cycle`, `local-cycles`, `shifted-cycle`, `window` |
| `period` | period of the repeat, in rows (0 when there is none) |
| `flux` | mean share of cells that change per step in the window |
| `fill` | mean share of cells off the most common colour in the window (only without an exact repeat) |
| `residual` | share of window cells off the best periodic background (flux ≥ 0.12 only) |
| `defect_coverage` | share of window cells within 4 cells of such a cell (flux ≥ 0.12 only) |
| `background_period`, `background_shift` | period p and sideways shift s of that background |
| `gliders` | 1 when moving localized structures were found, else 0 |
| `glider_shift`, `glider_dy` | the matched copy is `glider_shift` cells sideways and `glider_dy` rows earlier |
| `url` | the rule in the online explorer. Its random start is not one of the seeded starts used here, so the picture differs in detail |

## Reproducing

The Zenodo record names the commit of the
[source repository](https://github.com/Kypaku/cellular-automata-explorer) that wrote these files
(classifier of CA2026 0.5.0). At that commit:

```sh
npm ci
npm run dataset        # writes data/rule-verdicts/, byte-identical to the published files
```

## License and citation

The data is released under CC BY 4.0, the code under MIT. Please cite this dataset by its DOI
and, for the method, the software:
Kypaku, A. *CA2026: Cellular Automaton Explorer*, version 0.5.0.
https://doi.org/10.5281/zenodo.24893623
