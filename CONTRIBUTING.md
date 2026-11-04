# Contributing

Bug reports, rule findings and pull requests are welcome. For a bug, please include the rule
(mode, number of states, neighborhood, depth, code or digit string), the start (single / random)
and the diagram size, so it can be reproduced.

## Setup

Node.js 18 or newer (CI uses the current LTS).

```bash
npm install
npm run dev          # local dev server (Vite)
```

## Before you open a pull request

CI (`.github/workflows/ci.yml`) runs these on pushes to `master`, on `v*` tags and on every pull request; please run them
locally first:

```bash
npm run type-check   # vue-tsc on src/, tests/ and vite.config.ts
npm test             # unit tests (vitest, tests/*.test.ts / *.test.mjs)
npm run build        # type-check + production build into dist/
```

- A change to the automaton core (`src/utils`) or an analysis should come with a test in `tests/`.
- If you change the evolution step or the palette, re-render the README GIF with
  `npm run demo-gif` and commit `images/demo.gif`.
- Do not commit `dist/`; publishing to the site (`npm run release`, `release.ps1`) is done by the
  maintainer, see [RELEASE.md](RELEASE.md).

## Code layout

A new analysis usually follows the existing pattern: a pure function in
`src/utils/analysis/*.ts`, a `useRule*Analysis.ts` composable in `src/composables/`, a
`ca/*Panel.vue` panel, wired into `CellularAutomatonExplorer.vue`; shared types go to
`src/types/ca.ts`, default parameters to `src/constants/ca.ts`.

## Commits

One logical change per commit. Subject: a short imperative sentence (e.g. "Classify: detect
cycles over the whole depth window"); the body says why, and how it was tested. User-visible
changes also go to [CHANGELOG.md](CHANGELOG.md).

By contributing you agree that your contribution is licensed under the MIT License of this
project.
