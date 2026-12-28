// Writes public/class-4-candidates.html and its pictures (public/class-4/): the 3-color
// totalistic rules of the group `long` in data/rule-verdicts/totalistic-3color.csv, that is the
// Complex rules whose structures keep meeting the longest. Rules and numbers come from that file,
// the texts are written here.
//
//   npm run class4-page
//
// Every picture is one random start on the ring the transients were measured on: steps 0-299, and
// steps 1000-1299 of the same run. The links carry the first row of the picture, so the simulator
// draws exactly what the page shows. tests/class4-page.test.mjs checks the page against the data.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { CA_COLORS } from '../src/constants/ca'
import { createEvolver } from '../src/utils/analysis/evolve'
import { indexedPng, png } from './png'

const WIDTH = 400
const HEIGHT = 300
const LATE = 1000
const PAGE = 'https://kypaku.github.io/pages/ca2026/'
const URL_ = `${PAGE}class-4-candidates.html`
const TITLE = 'Class 4 candidates among the 3-color totalistic cellular automata'
const DESCRIPTION =
  'All 2,187 nearest-neighbor, 3-color totalistic cellular automata, narrowed down to 24 rules whose structures keep interacting for thousands of steps. Pictures, codes and a link to run each one.'

// The rule drawn for each pair (the other one is the same picture with states 0 and 2 swapped).
const TEXTS: Record<number, string> = {
  1599: `Tangles of triangles grow and die back on an empty background and leave narrow pulsing
    columns behind. A tangle that reaches a column can swallow it again. Code 1599 is also known for its growth
    from a single cell, which settles only <a href="https://www.wolframscience.com/nks/p70--more-cellular-automata/">after 8,282 steps</a>.`,
  2007: `Pairs of cells in state 1 never change on their own: they are the straight vertical lines.
    Between them triangles branch, run into the lines and leave new ones in other places.`,
  379: `Trails of short dashes run diagonally over a fine background that repeats every two steps,
    and dense patches grow and shrink between them. The rule table differs from 136 and 622 only in the
    output for sum 5.`,
  622: `The same background as 136 and 379, since the three tables differ only in the output for
    sum 5. Here early disorder also leaves a few winding threads, which are gone after some hundred steps.`,
  136: `Patches of two different textures grow, shrink and send out diagonal trails over a background
    that repeats every two steps. Compare it with 379 and 622.`,
  394: `Dashes travel diagonally both ways over a background of vertical stripes. Where streams of
    them meet, they form patches that last for hundreds of steps.`,
  148: `Away from the structures the whole row goes through the states 1, 2, 0 in step, which gives the
    flat stripes. Tilted bands move through them in both directions. Some cross each other unharmed, others
    break up into disorder.`,
  1273: `Straight walls cut the row into compartments, each with a rhythm of its own. Regions of
    irregular triangles knock walls down and put up new ones until everything falls into step.`,
  964: `The background itself is made of slanted stripes. They form chevrons around structures
    that stay in place, and thin signals run from one of these to another.`,
  1815: `Two kinds of survivors are left on an empty background: columns that pulse in place, and
    thin structures that drift sideways until they hit something and start a new tangle.`,
  65: `The row splits into blocks that blink every other step, with thin lines between them. Branches of
    disorder wander through the blocks and redraw them until the last branch dies.`,
  629: `Blinking blocks as in 65, but with ragged borders, and the disorder between them is made of
    large mixed triangles.`,
}

const [head, ...lines] = readFileSync('data/rule-verdicts/totalistic-3color.csv', 'utf8').trim().split(/\r?\n/)
const columns = head.split(',')
const rules = new Map(
  lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [columns[i], v])) as Record<string, string>)
    .filter((r) => r.transient_group === 'long').map((r) => [Number(r.code), r]),
)

const num = (n: number) => Math.round(n).toLocaleString('en-US')
const swapDigits = (digits: string) => digits.replace(/[02]/g, (d) => (d === '0' ? '2' : '0'))
// Swapping the colors turns the sum s into 6 - s, so the table is also read backwards.
const twin = (code: number) => parseInt(swapDigits([...code.toString(3).padStart(7, '0')].reverse().join('')), 3)
const link = (code: number, seed: string) =>
  `./#v=1&amp;s=3&amp;m=totalistic&amp;r=${code}&amp;n=3&amp;d=1&amp;init=custom&amp;seed=${seed}&amp;w=${WIDTH}&amp;h=${HEIGHT}`

// The first random start whose row enters its final cycle only below the second picture.
function run(code: number): { early: Uint8Array[]; late: Uint8Array[] } {
  for (let start = 0; ; start++) {
    const evolver = createEvolver({ stateCount: 3, mode: 'totalistic', code, localRule: '' }, { width: WIDTH, init: 'random', start })
    const rows: Uint8Array[] = []
    const seen = new Map<string, number>()
    let settled: number | undefined
    for (let y = 0; settled === undefined && y < 200000; y++) {
      const row = evolver.current.slice()
      const key = Buffer.from(row).toString('latin1')
      settled = seen.get(key)
      seen.set(key, y)
      if (y < LATE + HEIGHT) rows.push(row)
      evolver.step()
    }
    if (settled !== undefined && settled >= LATE + HEIGHT) {
      console.log(`code ${code}: start ${start}, settles at step ${settled}`)
      return { early: rows.slice(0, HEIGHT), late: rows.slice(LATE) }
    }
  }
}

mkdirSync('public/class-4', { recursive: true })
const families = Object.keys(TEXTS).map(Number).map((code) => ({ code, codes: [code, twin(code)].filter((c) => rules.has(c)).sort((a, b) => a - b) }))
  .sort((a, b) => Number(rules.get(b.code)!.transient) - Number(rules.get(a.code)!.transient))
const listed = families.flatMap((f) => f.codes)
if (listed.length !== rules.size || listed.some((c) => !rules.has(c))) throw Error(`texts cover ${listed.length} rules, the data has ${rules.size}`)

const sections = families.map(({ code, codes }, i) => {
  const { early, late } = run(code)
  writeFileSync(`public/class-4/code-${code}-start.png`, indexedPng(early, CA_COLORS))
  writeFileSync(`public/class-4/code-${code}-step-${LATE}.png`, indexedPng(late, CA_COLORS))
  const seed = early[0].join('')
  const lateSeed = late[0].join('')
  const lazy = i ? ' loading="lazy"' : ''
  const picture = (file: string, href: string, from: number, alt: string) => `          <figure>
            <a href="${href}"><img src="class-4/${file}" width="${WIDTH}" height="${HEIGHT}"${lazy} alt="${alt}"></a>
            <figcaption>Code ${code}, steps ${num(from)} to ${num(from + HEIGHT - 1)}</figcaption>
          </figure>`
  const facts = codes.map((c) => `              <tr><th scope="row">${c}</th><td>${rules.get(c)!.table}</td><td>${num(Number(rules.get(c)!.transient))}</td></tr>`)
  const runs = codes.map((c) => `<a href="${link(c, c === code ? seed : swapDigits(seed))}">Run code ${c}</a>`)
  return `        <section>
          <div>
            <h2>${codes.length > 1 ? 'Codes' : 'Code'} ${codes.map((c) => `<span id="code-${c}">${c}</span>`).join(' and ')}</h2>
            <p>${TEXTS[code].replace(/\n\s+/g, '\n              ')}</p>
            <table>
              <tr><th scope="col">Code</th><th scope="col">Base 3</th><th scope="col">Average steps to settle</th></tr>
${facts.join('\n')}
            </table>
            <p class="run">${runs.join('\n              ')}</p>
          </div>
${picture(`code-${code}-start.png`, link(code, seed), 0, `Space-time diagram of code ${code} from a random row`)}
${picture(`code-${code}-step-${LATE}.png`, link(code, lateSeed), LATE, `The same run of code ${code} a thousand steps later, not settled yet`)}
        </section>`
})

// Link preview: the late part of code 1599, three pixels a cell.
{
  const scale = 3
  const rows = run(1599).late
  const w = 1200
  const h = 630
  const rgb = new Uint8Array(w * h * 3)
  const palette = CA_COLORS.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgb.set(palette[rows[Math.floor(y / scale)][Math.floor(x / scale)]], (y * w + x) * 3)
  writeFileSync('public/class-4/preview.png', png(w, h, rgb))
}

const index = [...listed].sort((a, b) => a - b).map((c) => `<a href="#code-${c}">${c}</a>`).join('\n          ')
writeFileSync('public/class-4-candidates.html', `<!doctype html>
<!-- Written by scripts/class4-page.ts: edit that file, not this one. -->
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
      :root { color-scheme: light dark; font: 100%/1.55 system-ui, sans-serif; }
      body { max-width: 74rem; margin: auto; padding: 1.5rem clamp(1rem, 4vw, 3rem) 3rem; }
      a { text-underline-offset: .2em; }
      nav a { margin-right: 1.2rem; }
      h1, h2 { line-height: 1.18; text-wrap: balance; }
      h1 { font-size: clamp(1.8rem, 4vw, 2.5rem); margin: 1.5rem 0 .6rem; }
      h1 span { white-space: nowrap; }
      h2 { font-size: 1.35rem; margin: 0; }
      header p, .notes p, .notes li { max-width: 68ch; }
      header p { max-width: 90ch; margin: .6rem 0; }
      .codes { display: flex; flex-wrap: wrap; gap: .3rem 1rem; margin-top: 1rem; font-variant-numeric: tabular-nums; }
      section { display: grid; grid-template-columns: minmax(0, 1fr) repeat(2, 400px); gap: 1.25rem; padding: 2.25rem 0; border-top: 1px solid color-mix(in srgb, currentColor 20%, transparent); }
      .rules { margin-top: 1.5rem; }
      section p { margin: .6rem 0 1rem; }
      figure { margin: 0; }
      figure img { display: block; width: 100%; height: auto; background: #f4f7f8; image-rendering: pixelated; }
      figcaption { font-size: .875rem; margin-top: .4rem; }
      table { border-collapse: collapse; font-size: .875rem; font-variant-numeric: tabular-nums; }
      th, td { text-align: left; padding: .15rem .8rem .15rem 0; }
      h2 span { scroll-margin-top: 2rem; }
      h2 span:target { outline: 2px solid; outline-offset: 3px; }
      .run { display: flex; flex-wrap: wrap; gap: .3rem 1.2rem; font-weight: 600; }
      .notes { border-top: 1px solid color-mix(in srgb, currentColor 20%, transparent); padding-top: 2rem; }
      .notes h2 { margin: 2rem 0 .4rem; }
      .notes h2:first-child { margin-top: 0; }
      footer { margin-top: 2.5rem; }
      @media (max-width: 74rem) {
        section { grid-template-columns: repeat(2, minmax(0, 400px)); }
        section > div { grid-column: 1 / -1; max-width: 68ch; }
      }
      @media (max-width: 40rem) { section { grid-template-columns: minmax(0, 400px); } }
    </style>
  </head>
  <body>
    <nav aria-label="Site"><a href="./">CA2026 simulator</a><a href="./examples.html">Rule examples</a><a href="./dataset.html">Rule table</a><a href="./papers.html">Papers</a><a href="./software.html">Other programs</a></nav>
    <main>
      <header>
        <h1>${TITLE.replace('3-color', '<span>3-color</span>')}</h1>
        <p>Class 4 is Wolfram’s name for cellular automata that are neither orderly nor random: localized
          structures appear, move and collide for a long time. There are 2,187 totalistic rules with three colors
          and nearest neighbors. These are the ${rules.size} in which an automatic search found the
          longest-lasting activity of this kind.</p>
        <p>They come in pairs that become the same rule when colors 0 and 2 are swapped, so there are ${families.length} different behaviors
          below, the slowest to settle first. It is a shortlist, not a proof: whether a rule belongs to class 4 is
          still judged by eye.</p>
        <p class="codes">
          ${index}
        </p>
      </header>
      <div class="rules">
        <p>Time runs down. State 0 is white, 1 blue and 2 orange. Each pair of pictures is one run on a ring of
          ${WIDTH} cells; only runs that had not settled by step ${num(LATE + HEIGHT - 1)} were picked. Where two codes
          are named, the pictures and the description show the one under the pictures. Select a picture to open exactly that
          run in the simulator.</p>
${sections.join('\n')}
      </div>
      <div class="notes">
        <h2>How the rules were found</h2>
        <p>First, a classifier looked at 160 steps of every rule from several random starts and called 179 of them complex.
          That is too short to tell a rule that stays complex from one that is merely slow to settle. So each of the 179 was
          run from many random starts until the whole row began to repeat, on rings of 10 to ${WIDTH} cells.
          How this time grows with the ring separates the kinds of behavior, as
          <a href="https://arxiv.org/abs/2108.01573">Hudcová and Mikolov</a> showed for elementary rules. They also
          tried it on the 3-color rules that Wolfram lists (see below): for most of them the time grows only like the
          logarithm of the ring size, but for some, such as code 1635, in proportion to the ring.</p>
        <p>The ${rules.size} rules on this page need more than 1,000 steps on average at ${WIDTH} cells, and the time does not
          shoot up with the size of the ring the way it does for chaotic rules. The table beside each picture gives that average.
          Of the 88 distinct elementary rules, the same test picks only one: rule 110.</p>
        <h2>Compared with Wolfram’s list</h2>
        <p><cite>A New Kind of Science</cite> <a href="https://www.wolframscience.com/nks/notes-6-2--class-4-cellular-automaton-rules/">names 16 class 4 rules</a>
          of this type as examples. Four of them are here: 1599, 1635, 1815 and 2007. The search left out the other twelve:</p>
        <ul>
          <li>357, 600, 1041, 1086, 1329, 1572 and 1662 were called complex, but settle after 200 to 630 steps on average.</li>
          <li>2049 was called complex, but its time to settle grows as fast as in chaotic rules.</li>
          <li>438, 792, 924 and 1038 did not pass the first test.</li>
        </ul>
        <p>So a rule that is missing here can still be class 4.</p>
        <h2>Data and code</h2>
        <p>The verdicts and measurements for all 2,187 rules are an open dataset:
          <a href="https://doi.org/10.5281/zenodo.25056543">doi.org/10.5281/zenodo.25056543</a>.
          The <a href="./dataset.html">rule table</a> shows them by class, with pictures.
          The programs that made them are in the
          <a href="https://github.com/kypaku/cellular-automata-explorer">source code of CA2026</a>.
          If you know one of these rules from the literature, or think one does not belong here, please
          <a href="https://github.com/kypaku/cellular-automata-explorer/issues">open an issue</a>.</p>
      </div>
    </main>
    <footer><a href="./CITATION.cff" download>Cite CA2026 (CITATION.cff)</a></footer>
  </body>
</html>
`)
console.log(`${rules.size} rules, ${families.length} behaviors:`, families.map((f) => f.codes.join('/')).join(', '))
