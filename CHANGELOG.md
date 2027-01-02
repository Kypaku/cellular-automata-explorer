# Changelog

## 0.6.5 — 2027-01-02

Repeating patterns are typed in the initial row, without extra controls. The dataset stays at version 0.6.3.

### Changed

- Repeating patterns are written in the initial row itself: `(01)` repeats 01 to fill the row, `(01*10)` repeats it 10 times,
  and both mix with plain cells, e.g. `(01)110(01)` puts 110 on a background of 01. A fill follows the row width, and the
  link keeps the short form. The separate "Repeat pattern" controls of 0.6.4 are gone.

## 0.6.4 — 2027-01-02

The initial row can be filled with a repeating pattern, and the site has new pages about papers and other programs.
The class test and the glider test are unchanged, so the dataset stays at version 0.6.3.

### Added

- Repeating patterns in the initial row: with *custom field* chosen, "Repeat pattern" adds a pattern (e.g. `01` × 10) to the
  end of the row or fills the whole row with it. Different patterns can be added one after another. A note says when the
  row width is not a multiple of the pattern, so the pattern breaks where the ends of the row meet.
- Site: a [papers page](https://kypaku.github.io/pages/ca2026/papers.html) that groups research on one-dimensional
  cellular automata by question, with summaries, and a [programs page](https://kypaku.github.io/pages/ca2026/software.html)
  that compares other programs.
- Site: a [library page](https://kypaku.github.io/pages/ca2026/library.html) that lists all pages next to the simulator;
  the header of the simulator links to it.

## 0.6.3 — 2026-12-25

The class `Stable` is gone: its rules are `Periodic`.

### Changed

- Class test: a row that only moves sideways is `Periodic`. Before it was `Stable` when the number of cells of every colour stayed
  constant, and `Periodic` otherwise. In the dataset this moves 64 elementary rules, among them 170 and 184. The class is
  gone from the simulator, the dataset and the rule table; a tag `Stable` saved earlier is replaced when the rule is analysed again.

## 0.6.2 — 2026-12-24

The dataset tests equal rules once, and no longer tests the elementary rules from a single cell. `Dead` and `Fixed` are
checked on a longer row, and the glider test finds lone gliders that it missed.
Chosen patterns can be coloured on the diagram.

### Added

- Panel "Patterns" (was "View: convert field to patterns"): "Highlight patterns" colours every place of the chosen
  W×H patterns on the main diagram. Patterns are picked from the list of those found on it or drawn by hand, each with
  its own colour.

### Changed

- Dataset: rules that are the same up to a mirror image or a colour swap are tested once, by the smallest code, and
  share the verdict (new columns `tested_code` and `symmetry`), which halves the time of `npm run dataset`. Before, two equal rules could get different verdicts
  near a threshold: 21 pairs of 3-colour rules had different classes. 31 classes changed.
- Dataset and rule table: the elementary rules are no longer tested from a single cell. The classes describe what a rule
  does from a random row; from a single cell 91 of 256 rules got another class, among them all 15 `Undefined` ones, and
  128 more had "gliders". The class `Undefined` is empty now and has no row in the table. The simulator and its
  analysis panels keep the single-cell start.
- Class 4 candidates: 24 rules instead of 22, all in pairs. 173 and 1388, the twins of 629 and 622, are new.
- Rule table: one picture for each family, with links to the rules that share it.
- The vote on the class ends early only when the first five starts agree, not three.
- Dataset: new columns `ring_cells` and `glider_test`.

### Fixed

- Class test: a rule is `Dead` only if every start dies, on a row of 801 cells. Rules in which gliders survive now and then, such as
  3-colour 42 and 2-colour 5-cell 20, were called `Dead` because most starts on 201 cells die. A rule that the vote finds
  `Dead` or `Fixed` is run again on the longer row; 42 3-colour and 3 5-cell rules changed their class.
- Glider test: gliders with a gap inside and gliders that survive in few starts are found by a proof, a row that repeats moved
  sideways. New are 3-colour 42, 331, 705, 727, 817, 958 and 2-colour 5-cell 20, with their colour swaps.
- Panel "Rule Analysis": the hint said that three agreeing starts end the vote; it is five.

## 0.6.1 — 2026-12-24

The glider test corrected, and a page where every number of the dataset opens its rules.

### Added

- Page `dataset.html`: the counts of the dataset by class and gliders, where each number opens the rules behind it
  with their pictures (`npm run dataset-page`).

### Fixed

- Glider test: it searched only steps 300 to 599 and missed gliders that are gone by then (2-colour 5-cell 11 and
  52, many 3-colour rules). It now searches steps 20 to 599.
- Glider test: a patch that shrinks to one side and then pulses in place counted as moving (3-colour 1599, 1635, 2007,
  2043). A structure must now move at least as far as it is wide, and keep moving. With both changes the random
  start gives 25 elementary rules instead of 17, 137 3-colour rules instead of 86 and 2 2-colour 5-cell rules
  instead of none; 13 of the 22 class 4 candidates have gliders instead of 20.
- The README of the dataset still named version 0.5.0 in the citation and in the steps to reproduce it.

## 0.6.0 — 2026-12-23

A new glider test, which finds gliders on a patterned background.

### Changed

- The glider test is new. The old one required one colour to fill at least 70 % of the diagram, so it missed
  gliders that move over a patterned background: those of elementary rules 54 and 110 and of the long-lived
  3-colour rules. The new one marks the cells that differ from the best repeating background and follows each
  narrow group of them row by row; a group that lasts 20 rows and moves at least 2 cells is a glider. It runs
  600 steps and up to 5 random starts, 3 of which must show a glider. From a random start it now finds 54, 106
  and 110 with all their equivalents, and 20 of the 22 3-colour candidates for class 4. Its settings in the
  panel changed accordingly.
- Dataset: the `gliders` column is recomputed with the new test; `glider_shift` and `glider_dy` are replaced by
  `glider_votes`, `glider_starts` and `glider_speed`.

## 0.5.1 — 2026-12-14

The diagram and the rule controls fit on small screens together.

### Added

- Dataset: how long the 176 3-colour rules classed `Complex` run before they repeat, on rings of 10 to 400 cells
  (`transients.csv`, four new columns in `totalistic-3color.csv`, a contact sheet). 22 of them run long without
  growing explosively, the candidates for class 4; 87 settle soon. `scripts/transients.c` measures it,
  `scripts/transients.mjs` runs it.

### Changed

- Small screens: the diagram and the rule controls are side by side from a window width of 1000 px (was 1400 px).
  In narrower windows the controls come right below the diagram, the export panels after them.
- The buttons for probability cells, JSON rule and complex conditions share one line under the rule, so the
  diagram starts higher.
- The "old layout" (controls above the diagram) works only in windows of at least 1400 × 1100 px: in smaller ones it
  pushed the diagram out of sight. The choice is kept.

### Fixed

- Dataset README: 3-colour 1404 was a poor example of chaos between static walls; it now names 1380.
- `npm run zenodo`: Zenodo began to list published records among the drafts, and the script took the
  published 0.4.0 for a draft (Zenodo refused the change). Both upload scripts now check the state
  themselves and refuse to touch the files of a published record.

## 0.5.0 — 2026-12-13

The class of a rule no longer depends on how it is coloured, and the verdicts for whole rule spaces are a dataset.

### Added

- Dataset `data/rule-verdicts/`: class and glider verdicts for all 256 elementary rules (random and
  single-cell start), all 2187 3-colour totalistic rules and all 64 2-colour 5-cell totalistic rules, with the
  statistics behind each verdict, a link to the rule and a contact sheet of the 3-colour `Complex` rules.
  `npm run dataset` writes it, `npm run zenodo-dataset` uploads it to Zenodo as a separate record (CC BY 4.0):
  [10.5281/zenodo.25056543](https://doi.org/10.5281/zenodo.25056543). Its first versions, 0.4.0 and 0.4.0-r2, hold
  the classes of 0.4.0, which the change below corrects.

### Changed

- Class test (`classify.ts`): the class no longer depends on how a rule is coloured. Swapping colours 0
  and 2 of a 3-colour totalistic rule gives the same automaton, yet 218 of the 1080 such pairs had
  different classes; now 21 do, all rules whose class depends on the random start. Three causes:
  - State 0 was treated as empty. `Stable` now needs a constant number of cells of every colour, not of
    non-zero cells, and `fill` is the share of cells off the most common colour. All 147 3-colour
    totalistic rules called `Stable` were wrong: 137 are `Chaotic`, 9 `Complex`, 1 `Periodic`.
  - One random start decided. Now up to 15 seeded starts vote (new option `starts`, a field in the Rule
    Analysis panel; three starts that agree end the vote); `stats.votes` of `stats.starts` shows how
    sure the class is. 3-colour 1599 is `Complex`, like its twin 1635 (it was `Chaotic`).
  - Regions between walls, each repeating with its own period, read as `Complex`; they are now
    `Periodic` (new reason `local-cycles`), e.g. elementary 109.

  Of 3992 verdicts compared before and after, 379 changed. On 25 fresh random starts that the vote
  did not use, the new class is more frequent than the old one for 346 of the 373 changed rules with
  a random start, the old one for 26, and one is a tie. A scan takes about 2.4 times as long.

## 0.4.0 — 2026-12-09

The class test and the glider test, checked rule by rule on 3992 rules before and after.

### Added

- DOI: every release is archived on Zenodo ([10.5281/zenodo.24893623](https://doi.org/10.5281/zenodo.24893623),
  v0.3.0 included). `npm run zenodo` uploads a tag through the Zenodo API (RELEASE.md, "DOI (Zenodo)");
  `CITATION.cff` has the DOI, `README.md` the badge.

- `scripts/scan-rules.ts` and `scripts/compare-scans.mjs`: run the class and glider tests with their
  defaults over whole rule spaces (all 256 elementary rules from a random row and from one cell, all
  2187 three-colour totalistic codes, 5-cell two-colour totalistic, three-state descendants, random
  three-state and depth-2 tables: 3992 verdicts) and compare two such scans rule by rule, failing on
  any change not listed as allowed. Used to check the changes below.

### Changed

- Class test (`classify.ts`): a high share of changed cells no longer means `Chaotic` by itself. The
  window is compared with its best periodic, possibly moving background; a window that repeats
  exactly with a shift is `Periodic` (new reason `shifted-cycle`), cells off the background that fill
  space give `Chaotic`, localized ones `Complex`. New statistics: `residual`, `backgroundPeriod`,
  `backgroundShift`, `defectCoverage`. Before, a flickering or moving background read as chaos, so
  with the defaults no 3-colour totalistic rule was ever `Complex`. Effect at the defaults (every
  change is `Chaotic` → something else; no other verdict moved): elementary rules from a random row,
  50 `Chaotic` → `Periodic` (shifting stripes such as 3, 15, 154) and 20 → `Complex` (the class-4
  rules 54, 110, 124, 137, 147, 193 among them); from one cell 32 → `Periodic`; 3-colour totalistic
  codes 11 → `Periodic` and 174 → `Complex` (914, 1061, 1632, 1842 among them). Wolfram classes of the
  famous-rules gallery now match 14 of 15 rules (12 before; 1599 stays `Chaotic`); the class-3 rules
  18, 22, 30, 45, 60, 90, 105, 122, 126, 146, 150 stay `Chaotic`. A scan of all 2187 codes takes
  about 45% longer (classification plus gliders: 5.1 s → 7.3 s).
- Glider test (`gliders.ts`): the reference patches are taken late in the diagram (row
  `height − blockHeight − maxPeriods × blockHeight`) instead of the first row, and a match counts only
  if the pattern was not already at that column earlier. Before, a random first row drifting for a
  few steps before dying out counted as gliders (67 rules that end `Dead` or `Fixed` were flagged,
  now none), and checkerboard stripes could look like motion. Gliders from one cell on a flipped
  background (elementary 139, 209, 229, 245) are now found.

### Fixed

- `LICENSE`: restored the missing words of the MIT text ("in an action of contract, tort or otherwise"),
  so GitHub detects the license as MIT again.

## 0.3.0 — 2026-12-04

The panels below reached the site on 2026-11-26 together with the v0.2.0 build; this release names
them and adds the fixes found by the new edge-case tests.

### Added
- Drawing the initial row on the diagram: the **draw** switch next to *Start* in Initial Conditions turns the mode on (a button, so it works from the keyboard; it has a name for screen readers). While it is on, a click or a drag along the top edge of the diagram sets the cells of the first row to the state picked in the palette (one swatch per state, state 0 erases), and the diagram is recomputed when the pointer is released; **clear** empties the row. The result is the ordinary *custom field*: it shows up in the seed text field and travels in the link as `init=custom&seed=…` (background cells are dropped evenly from both ends, so the row stays centered), and older links open as before. With the mode off the diagram ignores the pointer, as it did. Pure helpers: `utils/caSeedDraw.ts`, handlers: `composables/useSeedDraw.ts`, tests: `tests/seedDraw.test.ts`.
- Rule passport panel (Tags & analysis tab, above Rule metrics): one card for the current rule — its class under mirroring and colour complement (i → k−1−i), listed by rule number with the smallest as canonical, each member one click away (one-step undo); Wolfram's class when the rule or an equivalent one is in the famous-rules gallery; library tags of the rule; Langton's λ, Wuensche's Z_left/Z_right and surjectivity; and a sentence or two built only from those numbers (e.g. "Surjective, not reversible; left-permutive; equivalent to rules 86, 135, 149."). Computed in the 0.3 worker (`passport` task). Logic: `utils/ca03/passport.ts`; tests in `tests/ca03/passport.test.ts` (88 elementary classes and the classes of 30, 110, 90 checked against a definition-based reference) and `tests/ca03/panels.test.ts`.
- Rule table panel (Tags & analysis, next to the other 0.3 panels): every input of the current rule as a small picture of coloured cells with the output cell under it, in Wolfram's order (111, 110, … 000 for an elementary rule; the largest neighbor sum first for a totalistic one). Clicking an output cell steps it to the next state, Shift+click or Shift+Enter steps back; the rule, its code and the link follow at once, the same way as a click on a legend square, and a totalistic rule stays totalistic. The grid is drawn for up to 256 entries and one previous row; otherwise the panel says why it is hidden. Logic: `utils/ca03/ruleTable.ts`, tests in `tests/ca03/ruleTable.test.ts` and `tests/ca03/panels.test.ts`.
- Ensemble panel (next to Rule metrics): statistics of the current rule over many random starting rows instead of one run. Set the number of runs (64 by default, up to 1024), width, steps, the starting rows (all states equally likely, or non-zero with probability p) and a seed; the same seed repeats the numbers. For every step it shows the mean share of each state, the mean Shannon entropy of the row and the damage from one changed cell (cells that differ and the width of the damage), each as a small chart with a ±σ band, plus the numbers at the last step, the front speed and the log₂ slope. **download CSV** saves all curves. It runs in a worker only when asked, can be cancelled, and a result is dropped when the rule changes. Logic: `utils/ca03/ensemble.ts`, tests in `tests/ca03/ensemble.test.ts`.

### Changed
- Rule formula: the formula is compiled in the background (the `formula` task of the 0.3 worker), so a long formula on a large table no longer freezes the page. While it compiles the panel says so (`role=status`); changing the rule or closing the panel cancels it; parse errors read as before.

### Fixed
- Z-parameter in Rule metrics and Rule passport now follows Wuensche (Complexity 4(3), 1999, sec. 6.2): Z_left is for building a preimage from left to right (it fixes the right cell of the neighbourhood), Z_right the converse, and the deeper blocks of the table count too (Z = 1 − Π(1 − R_m)). Before, the panels showed only the first term with the sides swapped: rule 110 read 0.25 / 0.75, now 0.75 / 0.625 as DDLab prints it; rule 30 now reads 0.5 / 1. For more than two colours the same count is generalised. The passport's "left-permutive" and "ignores its leftmost cell" come from a separate outer-cell sensitivity (`edgeSensitivity` in `utils/ca03/inverse.ts`) and no longer cite Z. Tests: `tests/ca03/inverse.test.ts` (30, 45, 90, 110, 102, 240 by hand).
- Downloads from the Ensemble, Basins and Golly exchange panels no longer leak their object URL when the browser refuses the download.
- Rules saved in two tabs in the same millisecond no longer get the same id.
- A plain-text snapshot is no longer accepted as a saved rule.
- A corrected request no longer shows the error of the previous input while it is pending; cancelling a background task that has not started yet now works.
- Agent analysis: an error while applying a rule no longer leaves the analysis stuck in "running", and the previous run's code is cleared.
- Agent evolution: an empty field for generations, height, height growth or survivor share falls back to its default instead of breaking the run with NaN.
- Rule tags: switching an analysis class on by hand replaces the rule's previous class, as automatic tagging does; imported tag names are trimmed and empty ones dropped.
- When the browser blocks storage (rather than running out of it), the warning now says storage is unavailable instead of "storage is full".

### Known issues
Edge cases that are covered by skipped tests and left for a later release: the sum-mode rule signature
keeps an inactive fixed output (the fix needs a tag migration); the agent tree search reports no remaining
health for a rule the agent died on and may take one more measurement after being stopped; without a Worker
a formula edited right after it is submitted compiles as the new text; RLE import of an unsupported rule
and CSV/JSON round trips through the exchange entry point; agent evolution recalibrates the height when breeding
runs out of rules and no elites are kept. The class test cannot tell class 4 from chaos confined between
walls (both read as `Complex`) and calls rules with domains of different periods `Complex` while their
transient lasts (elementary 61, 62, 109); the glider test counts the edges of large nested triangles as
gliders (elementary 18, 146, 182, 3-colour 69, 357, 1565).
In the batch analyses (rule range, all states, chaos), an exception inside a step leaves the scan running
until *stop* is pressed, a restart from inside `apply` also finishes the old range, and frames already
scheduled are not all cancelled by *stop* or when the panel closes. The theme choice is not saved again after
browser storage frees up.

## 0.2.0 — 2026-11-09

### Added
- Link to a rule: the rule and initial conditions live in the URL hash (`#v=1&s=2&m=local&r=110&n=3&d=1&init=single&w=401&h=220`), applied on load and on back/forward, updated with `history.replaceState` (debounced) as the rule changes; **copy link** button in Rule Controls (clipboard, or a selected text field as a fallback). Huge template rules go as `rule=<digits>` instead of a code; malformed, out-of-range or unknown-version links are ignored with a console warning and a short note under the rule buttons. Encoding/parsing: `utils/caShareLink.ts`, tests in `tests/shareLink.test.ts`.
- Particle conservation panel (Tags & analysis tab): checks whether the current totalistic or template rule conserves the number of cells in a chosen state k, shows a template that breaks the balance, and "make it conserve k" replaces the rule with a conserving one (one-step undo). Uses `utils/caConservation.ts`; rules that read several previous rows or have too large a table are not checked.
- "Famous rules" side tab: a gallery of 15 well-known rules (elementary rules 30, 45, 90, 150, 18, 22, 126, 110, 54, 184, 73, 232, 254 and the 3-colour totalistic codes 1599 and 588), each with a one-line note, Wolfram's class (filterable) and a small preview drawn when the tab is first opened. Clicking a card makes it the current rule the same way a tagged rule is opened; initial conditions are kept. Data: `src/constants/famousRules.ts`; tests: `tests/famousRules.test.ts` (Wolfram numbers match the app's codes, known pictures and formulas, applying through the explorer).
- CD: CI job `deploy-site` publishes the build of a pushed `v*` tag into `Kypaku/kypaku.github.io` (`pages/ca2026`, branch `main`) and pushes it, so GitHub Pages deploys it. It runs only when the repo secret `SITE_DEPLOY_TOKEN` is set; without it the job prints a notice and succeeds. Setup: RELEASE.md, *Automatic site deploy*.
- `release.ps1 -SkipSite`: release without touching the site repo (for when `deploy-site` publishes the site); the default behaviour is unchanged.
- `tests/caRuleJson.test.ts`: the JSON view of local rules (build/parse round trips, wildcards, row separators, options, truncation).
- `tests/release.test.mjs`: `npm run release` with an absolute `--target` outside `../` (POSIX and Windows paths), sync into a temp folder keeps `google*.html`/`CNAME`/`.nojekyll` and prunes empty folders.
- Tests: 1692 (were 160) — every module in `src/utils` and `src/composables`, the batch-analysis detectors, PNG export, and seeded round-trip properties for links, rule JSON, saved rules and tags (`tests/cx021RoundTrip.test.ts`).
- Groundwork for the next version: pure modules in `src/utils/ca03` with their tests. Nothing in the interface uses them yet, so the app does not change. They cover rule metrics (Langton's λ, entropies, damage spreading, mirror and complement rules), inverse dynamics (preimages, Garden of Eden rows, surjective and injective rules), attractor basins on a ring, exchange with Golly (RLE, rule names, `.rule` text), reproducible seeds with CSV and JSON export, and rules written as a formula.

### Changed
- Keyboard and screen readers: the analysis panel titles and the legend cells are real buttons now. Enter or Space opens a panel or moves a legend cell to the next state, Shift+Enter moves the cell back like a right-click, and keyboard focus shows a clear outline. Legend cells, tag buttons and fields have names for screen readers (e.g. "Template 001, state 1"). Closing the pattern view or a tag's rule list returns focus to the button that opened it. With a mouse, panels and cells look and work as before.
- Contrast: the storage warning, render warnings in the dark theme and the captions on Famous rules cards reach 4.5:1.

### Fixed
- Explorer: with a local rule table past 2^53 (e.g. 4 states, 7 cells, 2 previous rows) every refresh padded the rule to its full `states^(cells*depth)` length to compute a code that is never shown; the tab froze and ran out of memory.
- Explorer: "Random" in local mode drew the full `states^(cells*depth)` table, ignoring the materialize limit (a 4.8M-digit rule for 3 states, 7 cells, 2 previous rows; out of memory for 4 states). It now draws at most 200000 digits, like the analysis scans.
- Explorer: clicking a legend square of a local rule too large to materialize expanded the whole table (same freeze / out of memory); only the digits up to the edited one are filled now.
- Totalistic rules with a code past 2^53 (e.g. 2 states, 7 cells, 8 previous rows; 3 states, 7 cells, 4 rows; 10+ states) lost the low digits of the code: "Random" and random scans always gave state 0 for the smallest neighbor sums, and the code field showed `1.57e+27`, which read back as rule 1. Such rules are now kept as a digit table (`totalisticRule` in saved rules), the code field shows and accepts the exact decimal code, tag signatures use the exact code, and a link to such a rule carries its digit table as `rule=<digits>` (an exact decimal `r=` is read too). Rules whose code fits are stored as before.
- Analysis panels: with a rule space past 2^53 (same shapes, also big template rules) "code from"/"code to" showed `1.57e+27` and in-order scans walked rounded codes. The bounds are now exact integer text capped at 2^53 - 1 (`9007199254740991`), with a note that in-order scans stop there; in "random, N rules" they are hidden, since such scans draw from the whole rule space. Clamping: `clampRangeCode` in `utils/caMath.ts`, tests in `tests/analysisRange.test.ts`.
- Link to a rule: links that would hang the page or not read back are refused with the usual note: diagrams over 2M cells (`w` × `h`), a decimal code longer than the largest code of the rule space, a random-template index past 2^53, a local `rule` longer than its table.
- CI `deploy-site`: the site token was saved in `.git/config` of the checkout, where install scripts and build plugins could read it. Checkouts no longer keep credentials; only the push step gets the token.
- Tree search: after a height raise the re-measured rules were added to the best list again, so it showed the same rule several times and "tag best N" tagged fewer than N distinct rules.
- Custom search, "load set": a JSON file with no templates, or a broken one, gets a refusal message and the drawn templates stay (a foreign file used to wipe them, a broken one was ignored in silence).
- Tags import: a JSON file that is not a tags/rules library, or cannot be read, now gets a refusal message and the library stays as it was (a foreign file used to wipe it). If two files are picked in quick succession, the last one picked wins.
- Tags: a rule with random outputs and a plain rule with the same digits are two rules now (they used to overwrite each other); libraries saved earlier are matched the new way. A "test current rule for tags" result can no longer be applied after the rule has changed; the list is cleared instead.
- Browser storage: blocked storage no longer breaks the page on load, and the theme toggle works with blocked or full storage (the choice lasts for the session). The "storage is full" warning stays until the data that failed is saved, and it now also covers complex conditions.
- Complex conditions: overlapping conditions can be switched off or edited in any order and the rule comes back correctly; switching one off after loading another rule no longer writes the old digits into it; a saved file keeps the order the conditions were switched on in.
- Particle conservation: when "make it conserve" draws the same rule, nothing changes and it offers no undo of its own; undo still returns the rule from before the last real change. On a rule that already conserves the state the button can still draw another conserving rule.
- Particle conservation: the report of the last "make it conserve" ("Applied: 5 of 8 templates changed.") no longer stays on screen next to the verdict for another rule or state.
- PNG export: a descendants rule with the energy view on evolves the same way as on screen (the file used to ignore energy).
- Tree search: raising the height no longer goes past the limit on the number of rules.
- Code field: a value past the maximum, or text that is not a code, no longer stays in the field after you leave it while the rule keeps another code; `1e20` in the number field gives the maximum, not rule 1.
- Exact codes at 2^53 and above: a code exactly representable as a number gives the right digits for totalistic and local rules, and a link gives the same rule for its exponent and decimal spellings. A link with a code just past the maximum is refused (it used to read as rule 0).
- Saved rules: an emptied template or descendants rule came back as the rule derived from the old code (126 / `111`); a stored totalistic code was not clamped to the new maximum after changing states and then cells/rows; a link with another number of states cut the previous seed to the link's width.
- Rule JSON: the all-zero rule is written as `"000": 0` (empty braces did not read back); a list that repeats states as weights (`[0, 0, 1]`) now survives a link.
- Links: an empty custom seed is kept.
- Legend: editing a cell after loading a JSON with random outputs no longer brings the old random outputs back; probability cells with states removed by a smaller number of states are dropped.
- Analyses: starting an analysis that is already running no longer wipes its undo history; non-numeric range bounds no longer loop forever; Stop inside a batch stops at once; the classifier window never exceeds the diagram height; the tag test skips unusable templates.
- Tags: the current rule's tag accounts for descendants mode, cells per row and previous rows; navigation after removing a tag and the tag counter; an empty target tag counts the fallback tag the run actually uses.
- Complex conditions: two import/export bugs.
- Complex conditions import: a JSON file that merely has a `rule` field, or a saved file with another `type`, is refused (it used to replace the rule and wipe the conditions, or say "saved for undefined states"); unusable random outputs in a hand-edited file are dropped (a non-text value froze the page).
- Descendants: an empty emission rule is no longer replaced by the default one.
- Diagram continuation: the history when H < depth (with several previous rows and a short diagram the oldest row is no longer lost), and the energy grid is cleared.
- Panels: agent-evolution width is limited to 16–1000 (a larger one threw and left the run stuck); the agent analysis keeps its page while results arrive; the PNG size label shows the size of the file actually made; the custom seed accepts the full width.
- Tree search: `jitterGenome` changes exactly `count` distinct genes.
- Texts: README, CONTRIBUTING, RELEASE and in-app hints now match the code (random start, what a link restores, Fields/Gliders/NoLines/agent conditions, CI jobs); the highest state is named by its symbol (`0-b`), not its number (`0-11`).

## 0.1.1 — 2026-10-30

### Added
- `npm run demo-gif`: renders a rule's space-time diagram into an animated GIF without a browser (`scripts/demo-gif.ts`); `images/demo.gif` in the README is made with it.
- README: animated demo, a "For researchers" section (exact rule encodings, classifier thresholds, how to reproduce results headless), links to `CONTRIBUTING.md` and `CITATION.cff`.
- `CITATION.cff` (CFF 1.2.0) and `CONTRIBUTING.md`.
- `public/sitemap.xml`, published as `/pages/ca2026/sitemap.xml`; the site's `robots.txt` (in the kypaku.github.io repo root) points to it.
- Open Graph / Twitter: image size, type and alt text, `og:locale`.
- JSON-LD: `softwareVersion` (filled from `package.json` at build time), `featureList`, `screenshot`, `license`, link to the source repo.
- `tests/seo.test.mjs`: canonical URL, `og:url`, JSON-LD and sitemap agree; the preview image exists and its declared size is real.

## 0.1.0 — 2026-10-23

First versioned release (the version was 0.0.0 before). Release steps: [RELEASE.md](RELEASE.md).

### Fixed
- Rule classifier: descendants rules are now classified by their own emission rule (they used to be reported as Dead).
- Rule classifier: cycle detection uses the whole `depth` window of rows, not only the last row, so depth > 1 rules no longer get false Fixed/Periodic tags.
- Rule classifier: with random collisions a repeated window counts as a cycle only if no random number was drawn in between.
- Rule classifier: with depth > 1 an empty or uniform row is reported as Dead only when the whole `depth` window is empty/uniform (an older row can revive the field; such rules used to get a false Dead).
- Analysis evolver: local rules whose table is too large to materialize (e.g. 5 states, 7 cells, depth 2) are no longer padded to the full `states^(cells*depth)` length, which ran out of memory; unfilled neighbourhoods read as 0, as in the interactive renderer.
- `npm run type-check` (also run by CI) checked nothing: `vue-tsc --noEmit` on the solution `tsconfig.json` (`"files": []`) has no input. It now checks `tsconfig.app.json` (src + tests) and `tsconfig.node.json`.
- Large descendants rule spaces (8+ states) are sampled as full emission strings instead of numeric codes that lose their low digits.
- Theme toggle: buttons were unreadable when the chosen theme differed from the OS one (black text on dark buttons in the dark theme on a light OS, white on light buttons in the light theme on a dark OS). `html.dark` / `html.light` now also set `color-scheme`.
- `npm run release` builds with `NODE_ENV=production`: a `NODE_ENV=development` inherited from the shell made Vite bundle Vue's development build (392 kB instead of 328 kB, dev warnings). A `dist/` that is a development build is refused for publishing (`--skip-build`) and reported in `--dry-run`.

### Changed
- The classifier and the evolution core share one step implementation (`createEvolver`), so analysis matches the interactive renderer.

### Added
- `npm run release` (`--dry-run`, `--skip-build`, `--target`) to sync `dist/` into the site folder.
- GitHub Actions CI (type-check, tests, build) and a release build artifact on `v*` tags.
- Unit tests for rule codes, evolution and classification (`npm test`).
- `RELEASE.md`: release checklist (checks, commands, manual steps for the owner).
