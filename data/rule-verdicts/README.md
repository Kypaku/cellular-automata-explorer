# Rule verdicts: behaviour class and gliders for three complete 1D rule spaces

Automated verdicts of the CA2026 cellular automaton explorer (version 0.4.0,
[10.5281/zenodo.25021116](https://doi.org/10.5281/zenodo.25021116)) for every rule of three
rule spaces of one-dimensional cellular automata:

| File | Rule space | Rules | Starts |
|---|---|---|---|
| `elementary.csv` | elementary CA: 2 states, 3 cells (Wolfram numbering 0–255) | 256 | random and single cell |
| `totalistic-3color.csv` | totalistic, 3 states, 3 cells (Wolfram codes 0–2186) | 2187 | random |
| `totalistic-2color-5cell.csv` | totalistic, 2 states, 5 cells (codes 0–63) | 64 | random |

Each row holds two independent verdicts: the behaviour class (`classify.ts`, loosely following
Wolfram's four classes) and whether moving localized structures were found (`gliders.ts`).
Mirror and colour-swap equivalents are not merged: every code has its own row.

`complex-3color.png` shows all 174 3-colour rules classed `Complex`, in code order. Each tile is
120 × 120 cells from a random start, time running down, with the code under it.

## Counts

| Space, start | Dead | Fixed | Periodic | Stable | Chaotic | Complex | Undefined | gliders |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| elementary, random | 24 | 43 | 79 | 63 | 27 | 20 | 0 | 39 |
| elementary, single cell | 44 | 23 | 50 | 64 | 44 | 10 | 21 | 92 |
| 3-colour totalistic, random | 232 | 229 | 493 | 147 | 908 | 174 | 4 | 18 |
| 2-colour 5-cell totalistic, random | 17 | 6 | 7 | 0 | 29 | 5 | 0 | 2 |

## What the verdicts are, and what they are not

They are the output of fixed heuristics with fixed thresholds, not a ground truth. Use them to
find candidates and to compare rule spaces, then look at the rules.

- The `Complex` list contains rules usually counted as class 4 (elementary 54 and 110 from a
  random start, 3-colour 1635) and also class-3 activity confined between static walls, which
  the test cannot tell apart from localized structures (see the vertical stripes in the contact
  sheet, e.g. 3-colour 2053, 2109, 2118).
- Some rules usually counted as class 4 are read as `Chaotic`: from a random start the activity
  of 3-colour code 1599 still covers most of the row at step 160 (coverage 0.89) and thins out into
  localized structures only over hundreds of steps, while the test looks at the last 53 of 160 steps.
- Rules whose domains of different periods are still sorting themselves out at step 160 read
  as `Complex` (elementary 61, 62, 109 from a random start).
- From a single cell, `Complex` only means sparse persistent activity: none of the 10 elementary
  rules it names is class 4. Eight carry one moving diagonal (6, 20, 38, 52, 134, 148, 166, 180),
  and 60 and 102 draw a nested triangle that changes fewer cells per step than the 0.12 threshold.
- The glider test also counts the edges of large nested triangles as moving structures
  (elementary 18, 146, 182; 3-colour 69, 357, 1565).

### Against a published list

Wolfram's classification, as tabulated by G. J. Martínez (2013,
[arXiv:1306.5577](https://arxiv.org/abs/1306.5577)), has elementary rules 41, 54, 106 and 110 in
class IV; with their mirror images and colour swaps
that is 14 rules. From a random start the `Complex` class holds 13 of them; 169 is read as
`Chaotic` (coverage 0.89, just over 0.85). Its other 7 rules come from three families whose
domains are still settling at step 160: 61, 67, 103; 62, 131, 145; 109. With 500 steps instead of
160 all 7 read as `Periodic`. Rule 106 and its colour swap 169 sit on the threshold: with 2000
steps 106 reads as `Chaotic` too (coverage 0.86).

## Method

All runs use a ring of 201 cells (periodic boundary) and synchronous updates. A random start is
drawn from a PRNG (mulberry32) seeded by the rule code, so every verdict is reproducible; a
single-cell start is one cell of state 1 in the middle. Parameters are in `parameters.json`.

**Class** (160 generations): the first exact repeat of a row gives `Fixed` (period 1) or
`Periodic`; an empty or uniform row gives `Dead`. Without a repeat the last 53 rows are examined:
constant live-cell count → `Stable`; mean fill ≤ 0.14 with little change → `Complex`. When the
mean share of cells changed per step (flux) is ≥ 0.12, the window is compared with its best
periodic background, possibly moving sideways (row y against row y − p shifted by s cells,
p ≤ 8). An exact repeat with a shift → `Periodic` (`shifted-cycle`); if the cells off that
background are within 4 cells of at least 85 % of all cells, they fill space → `Chaotic`;
otherwise they are localized → `Complex` (random start only; from a single cell the verdict stays
`Chaotic`). Anything else is `Undefined`.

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
| `reason` | which branch gave the class: `extinct`, `uniform`, `cycle`, `shifted-cycle`, `window` |
| `period` | period of the repeat, in rows (0 when there is none) |
| `flux` | mean share of cells that change per step in the window |
| `fill` | mean share of non-zero cells in the window (window branch only) |
| `residual` | share of window cells off the best periodic background (flux ≥ 0.12 only) |
| `defect_coverage` | share of window cells within 4 cells of such a cell (flux ≥ 0.12 only) |
| `background_period`, `background_shift` | period p and sideways shift s of that background |
| `gliders` | 1 when moving localized structures were found, else 0 |
| `glider_shift`, `glider_dy` | the matched copy is `glider_shift` cells sideways and `glider_dy` rows earlier |
| `url` | the rule in the online explorer. Its random start is not the seeded one used here, so the picture differs in detail |

## Reproducing

The Zenodo record names the commit of the
[source repository](https://github.com/Kypaku/cellular-automata-explorer) that wrote these files
(classifier of CA2026 0.4.0). At that commit:

```sh
npm ci
npm run dataset        # writes data/rule-verdicts/, byte-identical to the published files
```

## License and citation

The data is released under CC BY 4.0, the code under MIT. Please cite this dataset by its DOI
and, for the method, the software:
Kypaku, A. *CA2026: Cellular Automaton Explorer*, version 0.4.0.
https://doi.org/10.5281/zenodo.25021116
