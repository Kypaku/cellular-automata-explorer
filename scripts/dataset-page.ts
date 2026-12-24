// Writes public/dataset.html: the table of counts of data/rule-verdicts/ in which every number opens
// the rules behind it. Counts and verdicts come from the CSV files; the pictures are drawn in the
// browser by scripts/dataset-page-client.js, which this script puts into the page together with
// equivalents.mjs.
//
//   npm run dataset-page        # after npm run dataset
//
// tests/dataset-page.test.mjs checks the page against the data.
import { readFileSync, writeFileSync } from 'node:fs'
import { CA_COLORS, GLIDERS_DEFAULTS } from '../src/constants/ca'
import type { AnalysisInitMode } from '../src/types/ca'
import { detectGliders } from '../src/utils/analysis/gliders'
import { codeToLocalRule } from '../src/utils/caMath'
import { CLASSES, GROUPS, select } from './dataset-page-client.js'
import { representative } from './equivalents.mjs'

const PAGE = 'https://kypaku.github.io/pages/ca2026/'
const URL_ = `${PAGE}dataset.html`
const TITLE = 'Which cellular automaton rules are complex, chaotic or have gliders'
const DESCRIPTION =
  'Behavior classes and gliders of all 256 elementary, 2,187 three-color totalistic and 64 five-cell totalistic cellular automata. Select a number to see every rule behind it, with its picture and a link to run it.'

const SPACES = [
  { key: 'elementary', name: 'Elementary rules, random start', head: 'Elementary, random start', same: 'a mirror image or a swap of the two colors', file: 'elementary', init: 'random', states: 2, cells: 3, local: true },
  { key: 'elementary-single', name: 'Elementary rules, single-cell start', head: 'Elementary, single cell', same: 'a mirror image', file: 'elementary', init: 'single', states: 2, cells: 3, local: true },
  { key: '3-color', name: '3-color totalistic rules', head: '3-color totalistic', same: 'a swap of colors 0 and 2', file: 'totalistic-3color', init: 'random', states: 3, cells: 3, local: false },
  { key: '2-color-5-cell', name: '2-color totalistic rules with 5 cells', head: '2-color totalistic, 5 cells', same: 'a swap of the two colors', file: 'totalistic-2color-5cell', init: 'random', states: 2, cells: 5, local: false },
]

const PICTURE = 'Time runs down. Select a picture to run it in the simulator.'
const ABOUT = {
  Dead: 'The whole row ends up in one color.',
  Fixed: 'The row stops changing.',
  Periodic: 'The row repeats after some steps, possibly shifted sideways, or splits into parts that each repeat.',
  Stable: 'The row does not repeat within the test, but the number of cells of each color no longer changes.',
  Chaotic: 'Irregular activity fills nearly the whole row.',
  Complex: 'Activity goes on, but stays localized or sparse. Besides true class 4 candidates this holds rules that are only slow to settle and chaos shut in between walls.',
  Undefined: 'Activity goes on, and none of the other descriptions fits.',
  Gliders: 'A narrow structure, or the wall between two different areas, moves sideways for at least 20 steps and at least as far as it is wide. It had to show up in 3 of at most 5 random starts.',
  GlidersSingle: 'A narrow structure moves sideways for at least 20 steps and at least as far as it is wide. From a single cell, one moving line or the edge of a growing pattern is enough.',
  long: 'These take more than 1,000 steps on average to start repeating, and are the candidates for class 4. <a href="./class-4-candidates.html">See them in detail</a>.',
  short: 'These settle within 1,000 steps on average on a ring of 400 cells. The class test, which stops after 160, saw them before that.',
  steep: 'The time to settle shoots up with the size of the ring, as it does for chaotic rules.',
  unresolved: 'Too many runs did not settle within a million steps to tell which group these belong to.',
  random: {
    class: `Each picture shows the first random start of the test, 201 cells wide, steps 0 to 159. The class is a vote over several starts, so one picture can look different from its class. ${PICTURE}`,
    gliders: `Each picture shows 160 steps of a random start on 201 cells, and the red ring marks where a glider begins. ${PICTURE}`,
  },
  single: {
    class: `Each picture shows steps 0 to 159 on a ring of 201 cells. ${PICTURE}`,
    gliders: `Each picture shows 160 steps on a ring of 201 cells, and the red ring marks where a glider begins. ${PICTURE}`,
  },
}

const letter = (names: Record<string, string>, name: string) => {
  const found = Object.keys(names).find((k) => names[k] === name)
  if (!found) throw Error(`unknown name in the dataset: ${name}`)
  return found
}

// Where the glider test finds the glider that moves farthest: start, row and cell.
function gliderPlace(space: (typeof SPACES)[number], code: number): number[] {
  const { states, cells, local, init } = space
  const parts = { stateCount: states, mode: local ? 'local' as const : 'totalistic' as const, code, localRule: local ? codeToLocalRule(code, states) : '', neighborhood: cells }
  const { hasGliders, foundAt } = detectGliders(parts, { ...GLIDERS_DEFAULTS, init: init as AnalysisInitMode })
  if (!hasGliders || !foundAt) throw Error(`${space.key} ${code}: the dataset has gliders, the test finds none`)
  return [foundAt.start, foundAt.row, foundAt.cell]
}

const columns = Object.fromEntries(SPACES.map((space) => {
  const { key, name, same, file, init, states, cells, local } = space
  const [head, ...lines] = readFileSync(`data/rule-verdicts/${file}.csv`, 'utf8').trim().split(/\r?\n/)
  const names = head.split(',')
  const rules = lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [names[i], v])) as Record<string, string>).filter((r) => r.init === init)
  if (rules.some((r, i) => Number(r.code) !== i)) throw Error(`${file}: codes are not in order`)
  return [key, {
    name, same, init, states, cells, local,
    classes: rules.map((r) => letter(CLASSES, r.class)).join(''),
    gliders: Object.fromEntries(rules.flatMap((r, code) => (r.gliders === '1' ? [[code, representative(space, code) === code ? gliderPlace(space, code) : 0]] : []))),
    ...(names.includes('transient_group') ? { groups: rules.map((r) => (r.transient_group ? letter(GROUPS, r.transient_group) : '.')).join('') } : {}),
  }]
}))

const num = (n: number) => n.toLocaleString('en-US')
const tableRows = [...Object.values(CLASSES), 'Gliders'].map((row) => {
  const cells = SPACES.map(({ key }) => {
    const count = select(columns[key], row).length
    return count ? `<td><a href="#${key}/${row.toLowerCase()}">${num(count)}</a></td>` : '<td>0</td>'
  })
  return `            <tr${row === 'Gliders' ? ' class="gliders"' : ''}><th scope="row">${row}</th>${cells.join('')}</tr>`
})

const source = (file: string) => readFileSync(`scripts/${file}`, 'utf8').replace(/\r\n/g, '\n')
const client = source('dataset-page-client.js').replace(/import .* from '.\/equivalents.mjs'\n/, () => source('equivalents.mjs'))
const data = JSON.stringify({ columns, about: ABOUT, colors: CA_COLORS.slice(0, 3) }).replace(/</g, '\\u003c')
const version = JSON.parse(readFileSync('data/rule-verdicts/parameters.json', 'utf8')).generator.match(/CA2026 ([\d.]+)/)[1]

writeFileSync('public/dataset.html', `<!doctype html>
<!-- Written by scripts/dataset-page.ts: edit that file, not this one. -->
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${TITLE} | CA2026</title>
    <meta name="description" content="${DESCRIPTION}">
    <link rel="canonical" href="${URL_}">
    <link rel="icon" type="image/svg+xml" href="./favicon.svg">
    <meta property="og:type" content="article">
    <meta property="og:url" content="${URL_}">
    <meta property="og:title" content="${TITLE}">
    <meta property="og:description" content="${DESCRIPTION}">
    <meta property="og:image" content="${PAGE}class-4/preview.png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="Space-time diagram of code 1599: tangles of triangles between narrow pulsing columns">
    <meta name="twitter:card" content="summary_large_image">
    <style>
      :root { color-scheme: light dark; font: 100%/1.55 system-ui, sans-serif; --line: color-mix(in srgb, currentColor 20%, transparent); }
      body { max-width: 88rem; margin: auto; padding: 1.5rem clamp(1rem, 4vw, 3rem) 3rem; }
      a { text-underline-offset: .2em; }
      nav a { margin-right: 1.2rem; }
      h1, h2 { line-height: 1.18; text-wrap: balance; }
      h1 { font-size: clamp(1.8rem, 4vw, 2.5rem); margin: 1.5rem 0 .6rem; }
      h2 { font-size: 1.35rem; margin: 0 0 .4rem; }
      p { max-width: 75ch; margin: .6rem 0; }
      .browser { display: grid; grid-template-columns: 27rem minmax(0, 1fr); gap: 1.5rem 3rem; align-items: start; margin-top: 1.5rem; }
      .counts { position: sticky; top: 1rem; }
      table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
      th, td { border-bottom: 1px solid var(--line); padding: .35rem .5rem; text-align: right; font-weight: 400; }
      th:first-child { text-align: left; padding-left: 0; }
      thead th { font-size: .8125rem; line-height: 1.3; vertical-align: bottom; }
      td:has(a) { padding: 0; }
      td a { display: block; padding: .35rem .5rem; }
      td a:hover, .filters a:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
      [aria-current] { background: color-mix(in srgb, currentColor 18%, transparent); font-weight: 700; }
      .gliders > * { border-top: 2px solid var(--line); }
      tfoot { font-size: .875rem; }
      tfoot > tr > * { border: 0; }
      #results { min-height: 100vh; scroll-margin-top: 1rem; }
      .filters { display: flex; flex-wrap: wrap; gap: .4rem; max-width: none; }
      .filters a { border: 1px solid var(--line); border-radius: .3rem; padding: .15rem .6rem; text-decoration: none; }
      .hint { font-size: .875rem; }
      .tiles { list-style: none; margin: 1.2rem 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, 201px); gap: 1.25rem 1rem; }
      .tiles canvas { display: block; width: 100%; aspect-ratio: 201 / 160; background: #f4f7f8; margin-bottom: .25rem; }
      .tiles li { font-size: .875rem; line-height: 1.4; }
      .tiles li > a, .tiles li > span { display: block; }
      .notes { border-top: 1px solid var(--line); margin-top: 2.5rem; padding-top: 1.5rem; }
      @media (max-width: 62rem) {
        .browser { grid-template-columns: minmax(0, 1fr); }
        .counts { position: static; max-width: 32rem; }
      }
      @media (max-width: 30rem) {
        .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem .75rem; }
        th, td, td a { padding-left: .25rem; padding-right: .25rem; }
        thead th { font-size: .75rem; }
      }
    </style>
  </head>
  <body>
    <nav aria-label="Site"><a href="./">CA2026 simulator</a><a href="./examples.html">Rule examples</a><a href="./class-4-candidates.html">Class 4 candidates</a></nav>
    <main>
      <header>
        <h1>${TITLE}</h1>
        <p>A program ran every rule of three families of one-dimensional cellular automata, sorted it by what it does and
          looked for gliders. Select a number to see all the rules behind it.</p>
      </header>
      <div class="browser">
        <div class="counts">
          <table>
            <thead><tr><th scope="col">Behavior</th>${SPACES.map((s) => `<th scope="col">${s.head}</th>`).join('')}</tr></thead>
            <tbody>
${tableRows.join('\n')}
            </tbody>
            <tfoot><tr><th scope="row">Rules in all</th>${SPACES.map((s) => `<td>${num(columns[s.key].classes.length)}</td>`).join('')}</tr></tfoot>
          </table>
        </div>
        <section id="results" aria-label="Rules behind the selected number">
          <noscript><p>The lists of rules need JavaScript. The same verdicts are in the CSV files of the
            <a href="https://doi.org/10.5281/zenodo.25056543">dataset</a>.</p></noscript>
        </section>
      </div>
      <div class="notes">
        <h2>Data and limits</h2>
        <p>These are the verdicts of the open dataset
          <a href="https://doi.org/10.5281/zenodo.25056543">doi.org/10.5281/zenodo.25056543</a>, version ${version}. They come
          from fixed tests with fixed thresholds, so take them as a way to find candidates, not as proof. The
          <a href="https://github.com/kypaku/cellular-automata-explorer/tree/master/data/rule-verdicts#readme">description of the dataset</a>
          gives the method and the known errors.</p>
        <p>If a rule is in the wrong place, please
          <a href="https://github.com/kypaku/cellular-automata-explorer/issues">open an issue</a>.</p>
      </div>
    </main>
    <footer><p><a href="./CITATION.cff" download>Cite CA2026 (CITATION.cff)</a></p></footer>
    <script type="application/json" id="data">${data}</script>
    <script type="module">
${client}</script>
  </body>
</html>
`)
console.log(SPACES.map(({ key }) => `${key}: ${columns[key].classes.length} rules`).join(', '))
