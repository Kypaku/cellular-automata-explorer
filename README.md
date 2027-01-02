# CA2026 — Cellular Automaton Explorer

An interactive explorer for one-dimensional cellular automata (CA), built with Vue 3 +
TypeScript + Vite. It lets you run automata with an arbitrary number of states, define a rule
(totalistic, local or "descendants"), visualize the space-time diagram, and batch-run various
automated analyses over many rules (behavior classification, field/glider/custom-pattern/line/chaos
detection, and more), tagging rules along the way.

### Demo

**Live:** [kypaku.github.io/pages/ca2026](https://kypaku.github.io/pages/ca2026/) — runs in the
browser, nothing to install.

[<img src="images/demo.gif" width="600" alt="Run the animated example of three-state rule 1599 growing from a single cell">][demo-1599]

[Run this example in the simulator][demo-1599] to see how three-state totalistic rule 1599 evolves
from one live cell over 200 rows on a ring of 300 cells. The GIF is rendered
headless from the same evolution core the analyses use: `npm run demo-gif` (see
[For researchers](#for-researchers)).

Try the same single-cell start with two states. [Rule 30][demo-30] grows an irregular pattern,
while [Rule 90][demo-90] draws the repeating triangles of the Sierpiński triangle.
The [library](https://kypaku.github.io/pages/ca2026/library.html) lists all pages next to the simulator.
The [illustrated examples](https://kypaku.github.io/pages/ca2026/examples.html) show the three
diagrams together with their starting conditions and links to the corresponding Wolfram Atlas entries.
[Class 4 candidates](https://kypaku.github.io/pages/ca2026/class-4-candidates.html) shows the 24 of all
2187 such three-color rules whose structures keep interacting the longest, each ready to run.
The [rule table](https://kypaku.github.io/pages/ca2026/dataset.html) counts the rules of three complete rule spaces by
class and gliders; select a number to see every rule behind it. The [papers page](https://kypaku.github.io/pages/ca2026/papers.html)
groups research by question, and the [programs page](https://kypaku.github.io/pages/ca2026/software.html) compares other
one-dimensional cellular automaton software with CA2026.

[demo-1599]: https://kypaku.github.io/pages/ca2026/#v=1&s=3&m=totalistic&r=1599&n=3&d=1&init=single&w=300&h=200
[demo-30]: https://kypaku.github.io/pages/ca2026/#v=1&s=2&m=local&r=30&n=3&d=1&init=single&w=401&h=200
[demo-90]: https://kypaku.github.io/pages/ca2026/#v=1&s=2&m=local&r=90&n=3&d=1&init=single&w=401&h=200

<img src="images/screen1.jpg" width="500" alt="Space-time diagram of a 3-state totalistic cellular automata rule showing gliders on a periodic background">
<img src="images/screen2.jpg" width="500" alt="Space-time diagram of a 3-state totalistic cellular automata rule showing gliders on a periodic background">

## Features

### Core automaton
- Configurable number of cell states, with a color per state: 2–5 by default, up to 36 as an
  experimental option.
- Three ways to define a rule:
  - **Totalistic** — transition table keyed by the sum of neighbor states.
  - **Local** — full transition table for a specific neighbor triple (or wider window),
    encoded as a single rule code; it can also be edited as a JSON dictionary of templates.
  - **Descendants** — every live cell emits children to the left, center and right; colliding
    children are merged by sum, at random or into a fixed state.
- Totalistic and local rules can read 3, 5 or 7 cells per row and up to 8 previous rows.
- Configurable diagram width/height, initial state (single center cell, a random
  row with every state equally likely, or a custom seed, where `(01)` repeats a pattern to fill the row and `(01*10)` repeats it 10 times), random rule generation, manual code/seed entry.
- Link to a rule: the URL hash holds the rule and initial conditions, kept up to date as you
  edit (no reload, no new history entries); **copy link** next to the rule buttons copies it.
  Opening the link restores the same rule and settings (a random initial row is drawn anew), e.g. elementary rule 110:
  [`…/pages/ca2026/#v=1&s=2&m=local&r=110&n=3&d=1&init=single&w=401&h=220`](https://kypaku.github.io/pages/ca2026/#v=1&s=2&m=local&r=110&n=3&d=1&init=single&w=401&h=220).
  Keys: `s` states, `m` mode, `r` code (or `rule` digits for huge template tables and totalistic codes past 2^53), `n`/`d`
  neighborhood and previous rows, `e`/`c`/`f`/`energy` for descendants, `init`/`seed`, `w`/`h`,
  `noise`; a broken or unknown-version link is ignored with a short note (`src/utils/caShareLink.ts`).
- Particle conservation: checks from the rule table alone whether the current rule keeps the
  number of cells in a chosen state constant (like rule 184), shows a template that breaks it, and
  can turn the rule into a nearby conserving one (single previous row only).
- **Famous rules** tab: a gallery of well-known rules (elementary 30, 90, 110, 184, 150, 54, 73,
  45, 22, 126, 18 and more, plus 3-colour totalistic codes) with a one-line note, Wolfram's
  class and a preview; a click makes the rule current.

### Automated rule analysis
Each analysis type is an independent panel that scans a range of rule codes (or a random
sample of them, or already-tagged rules) and tags the results:

| Analysis | Tag | What it does |
|---|---|---|
| Classification | `Dead`/`Fixed`/`Periodic`/`Chaotic`/`Complex`/`Undefined` | The automaton's base behavior class (mutually exclusive tags). |
| Fields | `Fields` | Tiles the diagram into blocks and looks for a repeating (possibly shifting) pattern: at least K% of the non-uniform blocks, and at least two matches (single-color blocks are not counted). |
| Gliders | `Gliders` | Marks the cells that differ from the best repeating (possibly moving) background and follows each narrow group of them row by row; one that lasts and moves sideways is a glider. Up to 5 random starts vote; if they find none, one start in which a lone structure circles the ring for ever is proof enough. Finds the gliders of rules 54 and 110, which move over a patterned background; the `all` condition also accepts groups that stay in place. |
| Custom search | `customSearch` | The user draws one or more templates (specific states, an "any" wildcard, and equality variables); a rule passes when none of the templates ever occur. |
| Absence of lines | `NoLines` | Checks for full-height vertical/diagonal (any slope) solid-pattern lines; the tag marks rules with fewer than N such lines in every direction (the **absence** of lines). |
| Chaos | `NoChaos` | Reduces the diagram to a pattern map; chaos is judged by whether the dominant pattern fails to stand out from the distribution; the tag marks the **absence** of chaos. |
| Chaos 2 | `NoChaos2` | Counts the share of distinct M×M blocks; the tag marks rules whose share stays at or below a threshold (**absence** of chaos). |
| All states | `AllStates` | Every state value appears in the bottom part (settled rows) of the diagram. |
| Agent survival | `AgentSurvives` | An observer in the middle column remembers a few short sequences of its own cell and loses health on each unknown one; the tag marks rules it survives (a field that dies out or freezes ends the test without the tag). |
| Evolutionary / tree search | `AgentHunted` / `AgentTracked` | Searches rule space (genetic population or a tree of mutants, each gene changing with a set probability) for rules the agent does not survive but that keep it alive as long as possible. |
| Sub-analysis | `LargeStructures` | An extra pass with its own parameters (width/range/K/N%/R%/etc.) over selected rules, with the ability to apply a found rule back to the main automaton. |
| Patterns: convert field | — | Reduces the rendered diagram to an M×M block map with a color legend of unique patterns. |
| Patterns: highlight | — | Colors every place of the chosen W×H patterns on the diagram itself; the patterns are picked from those found on it or drawn by hand (with an "any" wildcard). |

The batch analysis panels share one run-control component (`ca/AnalysisRunControls.vue`) with three
rule sources (evolutionary and tree search have their own controls):
- **code range** (from–to),
- **random sample** (N random codes from the range; when codes exceed 2^53, N random rules
  from the whole space instead),
- **already-tagged rules**.

### Tags
Found or manually saved rules can be tagged and browsed/filtered in the tags panel
(`ca/TagsPanel.vue`); data persists to `localStorage` and can be saved to / loaded from a JSON
file ("save tags and rules to file").

## For researchers

What the code actually computes, so results can be stated and reproduced exactly. Sources:
`src/utils/caMath.ts` (rule encoding), `src/utils/analysis/evolve.ts` (one generation step),
`src/utils/analysis/*.ts` (tests), defaults in `src/constants/ca.ts`.

### Model
- One-dimensional ring of `W` cells (periodic boundary), synchronous update, states
  `0..k-1`; state 0 is the background ("dead") state. `k` is 2–36; rule and seed strings use one
  character per cell, `0-9` then `a-z`.
- A totalistic or local rule reads `n ∈ {3, 5, 7}` cells centred on the cell in each of the last
  `d ∈ 1..8` rows (`n·d` inputs). With `d > 1` the rows "above" the first one are zeros for a
  single-cell start and random rows for a random start.
- **Totalistic:** the new state is `f(S)`, where `S` is the sum of all `n·d` inputs. The table has
  `n·d·(k-1)+1` entries and the code is `Σ f(S)·k^S`, so the entry for `S = 0` is the least
  significant digit, as in Wolfram's totalistic codes. For `k = 3, n = 3, d = 1` there are
  `3^7 = 2187` codes.
- **Local:** a table of `k^(n·d)` digits. Entry `v` is the output for the inputs that spell `v` in
  base `k`, read from the oldest row to the newest and left to right; the code is `Σ f(v)·k^v`.
  For `k = 2, n = 3` this is the elementary CA numbering: Rule 30 = `01111000`, Rule 110 =
  `01110110` (checked in `tests/caCore.test.ts`). Tables longer than 200 000 digits are not built
  in full; missing entries read as 0. The JSON view of a local rule maps templates to outputs:
  `#` matches any state, `/` separates rows, a list of states picks one at random each time.
- **Descendants:** the rule is `3·(k-1)` digits, a (left, centre, right) child for each live state
  `1..k-1`. Cell `x` of the next row gets the right child of cell `x-1`, the centre child of cell
  `x` and the left child of cell `x+1` (state 0 emits nothing). No live child gives 0, one passes
  through, two or more collide and are merged by the collision mode: `sum` → sum mod `k`,
  `random` → a random state, `fixed` → a chosen constant. An optional "energy" view splits each
  parent's energy among its children; the row total stays constant unless a live parent emits
  no children.
- Rule spaces whose numeric codes exceed 2^53 (large local tables, descendants with 8+ states)
  are sampled as random digit strings instead of codes.

### Behaviour classes
`classify.ts` loosely follows Wolfram's four classes. It evolves `W × H` cells (defaults
`W = 201`, `H = 160`, random start) and stops at the first exact repeat of the last `d` rows:
period 1 → `Fixed`, longer → `Periodic`; `d` empty or uniform rows in a row → `Dead`. Without a
repeat it looks at the last `H/3` rows: a row that repeats moved sideways with a constant number of cells of every colour (e.g. Rule 170) → `Periodic`; every
column repeating with a period of its own (≤ `H/3`, e.g. regions between walls) → `Periodic`; at
most 14 % of cells off the most common colour, with little change → `Complex`. When the mean share of cells changed per step is ≥ 0.12, the window is
compared with its best periodic background, possibly moving sideways (row `y` against row `y − p`
shifted by `s`, `p ≤ 8`): if the window repeats exactly with a shift (`p` up to `H/3`) →
`Periodic`; if the cells off that background fill space (within 4 cells of nearly every cell,
coverage ≥ 0.85) → `Chaotic`; if they are localized → `Complex` (random start only; from a
single cell the verdict stays `Chaotic`). Otherwise `Undefined`. So Rules 54 and 110 from a random
row are `Complex`, Rule 30 is `Chaotic` and shifting stripes such as Rule 15 are `Periodic`. These
are heuristics with tunable thresholds, not proofs: between class 3 and class 4 they are fuzzy
(chaos confined between walls also reads as `Complex`).

Near a threshold one random start is a coin toss, so by default up to 15 seeded starts vote: five
that agree from the beginning are enough, otherwise the most frequent class wins. `stats.votes` of
`stats.starts` shows how sure the verdict is. A rule that the vote finds `Dead` or `Fixed` is run again
from all 15 starts on 801 cells for 1600 steps, because on a short row rare gliders often do not survive
(3-colour 42): it is `Dead` only if every start dies, otherwise the others vote. No statistic treats a colour as special, so a rule and
its colour-swapped twin (3-colour 1599 and 1635) are judged alike; they still draw different random
rows, and 17 of the 1080 pairs of 3-colour totalistic twins end up in different classes. In the dataset below only one
rule of each pair is tested, and its twin gets the same verdict. The other tests and their parameters are
documented at the top of each file in `src/utils/analysis/`.

### Reproducing results
- Batch analyses are deterministic: random starting rows and random collisions use a seeded PRNG
  (mulberry32) whose seed comes from the rule itself (the totalistic code, or an FNV-1a hash of
  the local/emission string). The same rule with the same parameters gives the same verdict.
  The interactive diagram's "random" start and its noise option use `Math.random`, so they differ
  on every redraw; the analyses ignore the noise option.
- The core in `src/utils` has no Vue or DOM dependency and runs in Node via `vite-node`
  (installed with Vitest):

  ```ts
  // classify.ts — run with: npx vite-node classify.ts (from the repo root)
  import { classifyRule } from './src/utils/analysis/classify'
  import { codeToLocalRule } from './src/utils/caMath'
  import type { RuleParts } from './src/types/ca'

  const rule110: RuleParts = { stateCount: 2, mode: 'local', code: 0, localRule: codeToLocalRule(110, 2) }
  console.log(classifyRule(rule110, { width: 201, height: 160, init: 'random' }))
  ```

- `npm run demo-gif -- [options]` renders any totalistic or local rule into an animated GIF the
  same way, e.g. `npm run demo-gif -- --mode local --states 2 --code 110 --init random --out rule110.gif`
  (all options are listed at the top of `scripts/demo-gif.ts`).
- When reporting a rule, give the mode, `k`, `n`, `d`, the code or digit string (and the collision
  mode for descendants), the start (single / random) and `W × H`.
- To cite the software, use [CITATION.cff](CITATION.cff) (GitHub shows it as "Cite this
  repository").

### Dataset: verdicts for whole rule spaces
[`data/rule-verdicts/`](data/rule-verdicts/) holds the class and glider verdicts for every
elementary rule, every 3-colour totalistic rule (2187 codes) and
every 2-colour 5-cell totalistic rule, one CSV per space with the statistics behind each verdict
and a link to the rule in the explorer. For the 3-colour rules classed `Complex` it also tells how long they run
before they repeat, which leaves 24 candidates for class 4 out of 179. `npm run dataset` rewrites the files byte for byte; its
[README](data/rule-verdicts/README.md) gives the columns, the counts and the known false verdicts.
Archived on Zenodo: [10.5281/zenodo.25056543](https://doi.org/10.5281/zenodo.25056543).


## Stack

- [Vue 3](https://vuejs.org/) (`<script setup lang="ts">`, Composition API)
- TypeScript (strict mode, `noUnusedLocals`)
- [Vite](https://vitejs.dev/) 6 + `vue-tsc`
- [UnoCSS](https://unocss.dev/) (Tailwind v3 compatible utility classes)
- Diagram rendering on `<canvas>` (no third-party visualization libraries)

## Getting started

```bash
npm install
npm run dev        # local dev server (Vite)
npm run build      # type-check (vue-tsc -b) + production build
npm run preview    # preview the production build
npm run type-check # type-check only (vue-tsc --noEmit)
npm test           # unit tests (vitest): automaton core, release script, SEO, theme CSS
npm run demo-gif   # render images/demo.gif headless (options: see scripts/demo-gif.ts)
npm run release -- --dry-run   # show what would be published to ../kypaku.github.io/pages/ca2026
npm run release    # build + copy dist/ into the site folder (no commit/push; --target <dir> to override)
```

> On an older Node.js (e.g. 16.x), `npm run dev` / `npm run build` may fail with
> `crypto$2.getRandomValues is not a function` — this is a Vite 6 / old Node.js
> incompatibility, not an application code issue. Building/running dev requires a newer
> Node.js (18+). `npm run type-check` still works fine on Node 16 — use it as the source of
> truth when checking for type errors.


## Release

The demo is served from the GitHub Pages repo `kypaku.github.io`, folder `pages/ca2026`
(the build uses `base: '/pages/ca2026/'`). Publishing is a local, semi-manual step, or done
by CI on a `v*` tag once the `SITE_DEPLOY_TOKEN` secret is set (see *CI* below).
Step-by-step checklist for a release (version, checks, commands, manual steps): [RELEASE.md](RELEASE.md).

```bash
npm test                              # unit tests (vitest, tests/*.test.ts / *.test.mjs)
npm run type-check
npm run release -- --dry-run          # no build, no writes: diff of dist/ vs the site folder (+ add, ~ update, - delete, = same)
npm run release                       # npm run build, then sync dist/ into ../kypaku.github.io/pages/ca2026
```

- `--target <dir>` publishes into another folder, `--skip-build` reuses the existing `dist/`,
  `--keep <name>` protects an extra file from deletion.
- Files in the target that are not in the build are deleted, except `google*.html` (Search
  Console verification), `CNAME` and `.nojekyll`.
- The script never commits or pushes: it prints the `git commit` command for the site repo.
  Check the page locally, then commit and push the site repo yourself.

### CI

`.github/workflows/ci.yml` (GitHub Actions, Node LTS, npm cache):
- push to `master`, a pushed tag `v*` and every pull request: job `check` — `npm ci`,
  `npm run type-check`, `npm test`, `npm run build`;
- a pushed tag `v*` (e.g. `git tag v1.2.0 && git push origin v1.2.0`) additionally runs
  `release-build` (uploads `dist/` as the workflow artifact `ca2026-dist-<tag>`, kept 90 days)
  and `deploy-site` (publishes to kypaku.github.io/pages/ca2026 when the deploy token is set).

- a pushed tag `v*` also runs `deploy-site` (CD): it builds, syncs `dist/` into
  `Kypaku/kypaku.github.io` `pages/ca2026`, commits `ca2026: publish build <tag> <date> UTC` as
  `github-actions[bot]` and pushes to `main`, which deploys GitHub Pages. It needs the repo
  secret `SITE_DEPLOY_TOKEN` (a fine-grained token with *Contents: read and write* on
  `kypaku.github.io` only); without it the job prints a "Site deploy skipped" notice and the site
  is published by hand as before. Setup steps: [RELEASE.md](RELEASE.md), *Automatic site deploy*.
  With the secret set, release with `.\release.ps1 -SkipSite` (it then leaves the site repo alone).

## Project structure

```
index.html                      — page shell: meta/Open Graph/JSON-LD and a static (no-JS) first screen
vite.config.ts                  — base '/pages/ca2026/', Vue + UnoCSS plugins, app version into index.html
uno.config.ts                   — UnoCSS (Tailwind v3 compatible preset)
public/                         — copied into dist/ as is: sitemap.xml, vite.svg (favicon)
images/                         — README images: demo.gif, screen1.jpg, screen2.jpg
src/
  main.ts                       — entry point
  App.vue                       — root component
  style.css                     — global styles, light/dark theme
  assets/cellular-automaton.css — shared styles of the explorer panels
  components/
    CellularAutomatonExplorer.vue — main screen, wires composables and panels together
    ca/                          — panels and controls
      RuleControls.vue, InitControls.vue, LegendPanel.vue, ViewPanel.vue, RenderPanel.vue,
      RuleJsonPanel.vue, ComplexConditionsPanel.vue          — automaton, rule and view
      AnalysisPanel.vue, FieldsAnalysisPanel.vue, GlidersAnalysisPanel.vue,
      CustomSearchPanel.vue, LinesAnalysisPanel.vue, ChaosAnalysisPanel.vue,
      Chaos2AnalysisPanel.vue, AllStatesAnalysisPanel.vue, AgentAnalysisPanel.vue,
      AgentEvolutionPanel.vue, AgentTreeSearchPanel.vue, SubAnalysisPanel.vue — one per analysis
      AnalysisRunControls.vue, TagTargetSelector.vue, TagFoundActions.vue — shared by the analysis panels
      TagsPanel.vue                                           — tags and saved rules
      ConservationPanel.vue                                   — particle conservation of the current rule
      FamousRulesPanel.vue                                    — "Famous rules" gallery tab
  composables/                  — reactive logic
    useCellularAutomaton.ts     — automaton state; uses useCaCanvasRender, useCaStatusText,
                                  useCaSizeControls, useCaDescendantsRule
    useRule*Analysis.ts, useAgentEvolution.ts, useAgentTreeSearch.ts
                                — one per analysis
    useAnalysisRunners.ts       — shared run bookkeeping ("undo found" and the like)
    useRuleTags.ts (+ .helpers.ts), useTagInteractions.ts — tags and saved rules, localStorage
    useRuleConservation.ts      — conservation check / "make it conserve" for the current rule
    usePatternHighlight.ts      — chosen patterns coloured on the main diagram
    useCaShareLink.ts           — rule link in the URL hash (apply on load/hashchange, replaceState)
    useComplexConditions.ts, useTheme.ts, useStorageWarning.ts
  constants/ca.ts                — constants (palette, tags, analysis defaults)
  constants/famousRules.ts       — data of the "Famous rules" gallery
  types/ca.ts                    — shared TypeScript types
  utils/                        — pure code, no Vue or DOM dependency (runs in Node)
    caMath.ts                    — rule codes and tables, base-k strings
    caRender.ts, caRenderEnergy.ts — evolution and canvas drawing (classic and descendants "energy")
    caLargeRender.ts             — streaming PNG export of large diagrams (RenderPanel)
    caRuleJson.ts                — JSON (templates) view of a local rule
    famousRules.ts               — gallery entries as evolver parts / rule snapshots
    caConservation.ts            — check/build rules that conserve a state ("particle"); ConservationPanel
    caShareLink.ts               — encode/parse the rule link (URL hash, format v=1)
    caAnalysis.ts                — barrel re-exporting analysis/*
    analysis/                    — one file per test: classify, fields, gliders, customSearch,
                                   lines, chaos, chaos2, allStates, agentSurvival, evolution
                                   (genetic / tree search), subAnalysis, tagTest (all tests on
                                   one rule); helpers evolve, patternMap, patternHighlight,
                                   patches, shared
    ca03/                        — next version modules with their tests; not connected to the interface yet
scripts/
  demo-gif.ts                    — npm run demo-gif: headless animated GIF of a rule
  release.mjs                    — npm run release: build and sync dist/ into the site folder
  zenodo.mjs                     — npm run zenodo: archive a release tag on Zenodo
  export-dataset.ts              — npm run dataset: write data/rule-verdicts/
  equivalents.mjs                — mirror images and colour swaps of a rule, tested once in the dataset
  transients.c, transients.mjs   — how long the Complex rules run before they repeat (transients.csv)
  site-nav.ts                    — the pages of the library and the navigation line shared by them
  library-page.ts                — npm run library-page: write public/library.html
  class4-page.ts                 — npm run class4-page: write public/class-4-candidates.html and its pictures
  dataset-page.ts, dataset-page-client.js — npm run dataset-page: write public/dataset.html
  papers-page.ts, paper-summaries.ts — npm run papers-page: write public/papers.html and its pictures
  software-page.ts               — npm run software-page: write public/software.html
  zenodo-dataset.mjs             — npm run zenodo-dataset: upload data/rule-verdicts/ to Zenodo
  scan-rules.ts, compare-scans.mjs — verdicts of whole rule spaces before/after a detector change
release.ps1                     — one-run release on Windows (checks, release, tag, push), see RELEASE.md
tests/                          — vitest: caCore*.test.ts (automaton core), conservation.test.ts
                                  (conservation panel glue), famousRules.test.ts, shareLink.test.ts (rule link),
                                  release, seo and
                                  themeCss *.test.mjs
.github/workflows/ci.yml        — CI (see above)
```

## Development

- Each analysis type follows the same pattern: a pure function in `utils/analysis/*` + a
  `useRule*Analysis.ts` composable + a `ca/*Panel.vue` panel, wired into
  `CellularAutomatonExplorer.vue`. New analyses are typically added following this template.
- Shared types live in `src/types/ca.ts` (rule/init modes, analysis configs and results, rule
  snapshot, etc.).
- Run `npm run type-check` before committing.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Citing

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24893623.svg)](https://doi.org/10.5281/zenodo.24893623)

If you use CA2026 in research, please cite it — see [CITATION.cff](CITATION.cff). Releases that
change results are archived on Zenodo: [10.5281/zenodo.24893623](https://doi.org/10.5281/zenodo.24893623) always
points to the latest archived version, and each of them has its own DOI on that page.

The rule-verdict dataset (`data/rule-verdicts/`) is a separate Zenodo record under CC BY 4.0:
[10.5281/zenodo.25056543](https://doi.org/10.5281/zenodo.25056543) (always the latest
version). Do not use the classes of its versions 0.4.0 and 0.4.0-r2: they depended on how a rule was coloured.

## License

MIT — see [LICENSE](LICENSE).
