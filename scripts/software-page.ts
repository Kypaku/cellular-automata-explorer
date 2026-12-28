// Writes public/software.html from scripts/software-data.ts.
//
//   npm run software-page
//
// tests/software-page.test.mjs checks the page against the data.
import { writeFileSync } from 'node:fs'
import { CHECKED, OURS, PROGRAMS, type Program } from './software-data'

const PAGE = 'https://kypaku.github.io/pages/ca2026/'
const URL_ = `${PAGE}software.html`
const TITLE = 'Programs for one-dimensional cellular automata'
const DESCRIPTION = 'A comparison of programs for one-dimensional cellular automata: supported rules, browser access, source code and what each one does better than CA2026.'

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const [year, month, day] = CHECKED.split('-').map(Number)
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const checked = `${day} ${months[month - 1]} ${year}`

type Comparison = Pick<Program, 'id' | 'name' | 'url' | 'rules' | 'browser' | 'where' | 'code' | 'codeUrl'> & { ours?: true }
const comparison: Comparison[] = [
  ...PROGRAMS,
  { id: 'ca2026', name: 'CA2026', url: './', rules: OURS.rules, browser: true, where: OURS.where, code: OURS.code, codeUrl: OURS.codeUrl, ours: true },
]

const tableRows = comparison.map((program) => `            <tr${program.ours ? ' class="ours"' : ''}>
              <th scope="row"><a href="${escapeHtml(program.url)}">${escapeHtml(program.name)}</a>${program.ours ? ' <span class="badge">this site</span>' : ''}</th>
              <td data-label="Rules">${escapeHtml(program.rules)}</td>
              <td data-label="Browser"><strong>${program.browser ? 'Yes' : 'No'}</strong>${program.where === 'Browser' ? '' : `<span>${escapeHtml(program.where)}</span>`}</td>
              <td data-label="Code">${program.codeUrl ? `<a href="${escapeHtml(program.codeUrl)}">${escapeHtml(program.code)}</a>` : escapeHtml(program.code)}</td>
            </tr>`)

function sourceText(source: string): string {
  const url = new URL(source)
  const parts = url.pathname.split('/').filter(Boolean)
  return parts.length ? `${url.host}: ${decodeURIComponent(parts.at(-1)!)}` : url.host
}

const programBlocks = PROGRAMS.map((program) => `      <section id="${program.id}">
        <h2><a href="${escapeHtml(program.url)}">${escapeHtml(program.name)}</a></h2>
        <p><strong>Strengths:</strong> ${program.better}</p>
        <p><strong>Choose it</strong> ${program.choose}</p>
        <p class="sources"><strong>Sources:</strong> ${program.source.map((url) => `<a href="${escapeHtml(url)}">${escapeHtml(sourceText(url))}</a>`).join(' · ')}</p>
      </section>`)

writeFileSync('public/software.html', `<!doctype html>
<!-- Written by scripts/software-page.ts: edit that file, not this one. -->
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
      body { max-width: 76rem; margin: auto; padding: 1.5rem clamp(1rem, 4vw, 3rem) 3rem; }
      a { text-underline-offset: .2em; overflow-wrap: anywhere; }
      nav { display: flex; flex-wrap: wrap; gap: .35rem 1.2rem; }
      h1, h2 { line-height: 1.18; text-wrap: balance; }
      h1 { font-size: clamp(1.8rem, 4vw, 2.5rem); margin: 1.5rem 0 .6rem; }
      h2 { font-size: 1.35rem; margin: 0; }
      p { max-width: 78ch; margin: .6rem 0; }
      header p { max-width: 82ch; }
      .comparison { margin: 2rem 0 2.5rem; }
      .comparison h2 { font-size: 1.35rem; margin: 0 0 .65rem; }
      table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: .9rem; }
      th, td { box-sizing: border-box; padding: .65rem .75rem; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; overflow-wrap: anywhere; }
      thead th { border-top: 1px solid var(--line); font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; }
      th:first-child { width: 22%; }
      td:nth-child(2), th:nth-child(2) { width: 42%; }
      td:nth-child(3), td:nth-child(4), th:nth-child(3), th:nth-child(4) { width: 18%; }
      td span { display: block; color: color-mix(in srgb, currentColor 78%, transparent); }
      .ours > * { border-top: 2px solid currentColor; background: color-mix(in srgb, currentColor 5%, transparent); }
      .badge { display: inline-block; border: 1px solid var(--line); border-radius: .25rem; padding: 0 .3rem; font-size: .75rem; white-space: nowrap; }
      section { border-top: 1px solid var(--line); padding: 1.6rem 0; scroll-margin-top: 1rem; }
      section:target { outline: 2px solid; outline-offset: .5rem; }
      .sources { max-width: 100%; font-size: .8rem; color: color-mix(in srgb, currentColor 78%, transparent); }
      .notes { margin-top: 1.5rem; }
      @media (max-width: 42rem) {
        body { padding-left: 1rem; padding-right: 1rem; }
        table, tbody, tr, th, td { display: block; width: 100%; }
        thead { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
        tbody tr { border: 1px solid var(--line); margin-bottom: 1rem; }
        tbody th, tbody td, tbody td:nth-child(2) { width: 100%; border: 0; border-bottom: 1px solid var(--line); padding: .55rem .7rem; }
        tbody tr > :last-child { border-bottom: 0; }
        tbody td::before { content: attr(data-label); display: block; font-size: .72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; margin-bottom: .2rem; }
        .ours > * { border-top: 0; }
      }
    </style>
  </head>
  <body>
    <nav aria-label="Site"><a href="./">CA2026 simulator</a><a href="./examples.html">Rule examples</a><a href="./class-4-candidates.html">Class 4 candidates</a><a href="./dataset.html">Rule table</a><a href="./papers.html">Papers</a></nav>
    <main>
      <header>
        <h1>${TITLE}</h1>
        <p>This page compares the one-dimensional rules, browser access and source availability of these programs. The facts were read from the programs’ own pages on ${checked}.</p>
        <p>CA2026 is our own program. Every program below does something it cannot do, so the useful choice depends on what you want to try.</p>
      </header>
      <div class="comparison">
        <h2 id="comparison-title">Programs at a glance</h2>
        <table aria-labelledby="comparison-title">
          <colgroup><col class="program"><col class="rules"><col class="browser"><col class="code"></colgroup>
          <thead><tr><th scope="col">Program</th><th scope="col">Rules</th><th scope="col">Browser</th><th scope="col">Code</th></tr></thead>
          <tbody>
${tableRows.join('\n')}
          </tbody>
        </table>
      </div>
${programBlocks.join('\n')}
      <section id="ca2026">
        <h2><a href="./">CA2026</a> <span class="badge">this site</span></h2>
        <p><strong>Strengths:</strong> ${OURS.strengths}</p>
        <p><strong>Limits:</strong> ${OURS.limits}</p>
      </section>
      <section class="notes">
        <h2>Correction or another program?</h2>
        <p>Authors and users: please report mistakes or missing programs by <a href="https://github.com/kypaku/cellular-automata-explorer/issues">opening an issue</a>.</p>
      </section>
    </main>
    <footer><a href="./CITATION.cff" download>Cite CA2026 (CITATION.cff)</a></footer>
  </body>
</html>
`)
console.log(`${PROGRAMS.length + 1} programs: public/software.html`)
