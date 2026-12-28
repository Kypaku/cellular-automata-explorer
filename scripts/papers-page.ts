// Writes public/papers.html and its pictures (public/papers/) from scripts/papers-data.ts.
//
//   npm run papers-page
//
// Every illustrated link carries the first row of its picture, so the simulator draws exactly
// the same 400 by 200 diagram. tests/papers-page.test.mjs checks the page against the data.
import { mkdirSync, writeFileSync } from 'node:fs'
import { CA_COLORS } from '../src/constants/ca'
import { codeToLocalRule, stateDigitFromCharCode, totalisticTable } from '../src/utils/caMath'
import { mulberry32 } from '../src/utils/analysis/shared'
import { encodeShareLink, type ShareLinkState } from '../src/utils/caShareLink'
import { indexedPng, png } from './png'
import { JOURNALS, QUESTIONS, type FirstRow, type Run } from './papers-data'

const WIDTH = 400
const HEIGHT = 200
const PAGE = 'https://kypaku.github.io/pages/ca2026/'
const URL_ = `${PAGE}papers.html`
const TITLE = 'Papers on one-dimensional cellular automata'
const DESCRIPTION = 'Twenty papers on one-dimensional cellular automata, grouped by question, with plain descriptions, free full texts and runs in the CA2026 simulator.'

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function firstRow(row: FirstRow, states: number): string {
  let seed: string
  if ('random' in row) {
    const random = mulberry32(row.random)
    seed = Array.from({ length: WIDTH }, () => Math.floor(random() * states)).join('')
  } else {
    const repeated = row.background.repeat(Math.ceil(WIDTH / row.background.length)).slice(0, WIDTH).split('')
    const start = Math.floor((WIDTH - row.core.length) / (2 * row.background.length)) * row.background.length
    repeated.splice(start, row.core.length, ...row.core)
    seed = repeated.join('')
  }
  if (seed.length !== WIDTH || [...seed].some((cell) => stateDigitFromCharCode(cell.charCodeAt(0)) < 0 || stateDigitFromCharCode(cell.charCodeAt(0)) >= states)) {
    throw new Error(`invalid ${states}-state first row`)
  }
  return seed
}

function shareState(run: Run): ShareLinkState {
  const neighborhood = run.neighborhood ?? 3
  const numeric = typeof run.rule === 'number'
  return {
    stateCount: run.states,
    mode: run.mode,
    neighborhood,
    depth: 1,
    code: numeric ? run.rule : 0,
    totalisticRule: run.mode === 'totalistic' && !numeric ? run.rule : '',
    localRule: run.mode === 'local' ? numeric ? codeToLocalRule(run.rule, run.states, neighborhood) : run.rule : '',
    stochastic: null,
    emissionRule: '',
    collisionMode: 'sum',
    collisionFixed: 0,
    energy: null,
    init: 'custom',
    seed: firstRow(run.row, run.states),
    width: WIDTH,
    height: HEIGHT,
    noise: 0,
  }
}

function runLink(state: ShareLinkState): string {
  return `./#${encodeShareLink(state).replace(/&/g, '&amp;')}`
}

function evolve(state: ShareLinkState): Uint8Array[] {
  const rows = [Uint8Array.from(state.seed, (cell) => stateDigitFromCharCode(cell.charCodeAt(0)))]
  const sums = state.mode === 'totalistic'
    ? totalisticTable(state.code, state.stateCount, state.neighborhood, state.depth, state.totalisticRule)
    : null
  const radius = (state.neighborhood - 1) / 2
  while (rows.length < HEIGHT) {
    const previous = rows[rows.length - 1]
    const next = new Uint8Array(WIDTH)
    for (let x = 0; x < WIDTH; x++) {
      let index = 0
      let sum = 0
      for (let offset = -radius; offset <= radius; offset++) {
        const cell = previous[(x + offset + WIDTH) % WIDTH]
        index = index * state.stateCount + cell
        sum += cell
      }
      next[x] = sums
        ? sums[sum]
        : stateDigitFromCharCode(state.localRule.charCodeAt(index))
    }
    rows.push(next)
  }
  return rows
}

function preview(rows: Uint8Array[]): Buffer {
  const width = 1200
  const height = 630
  const rgb = new Uint8Array(width * height * 3)
  const palette = CA_COLORS.map((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)))
  for (let y = 0; y < height; y++) {
    const row = rows[Math.floor(y * HEIGHT / height)]
    for (let x = 0; x < width; x++) {
      rgb.set(palette[row[Math.floor(x * WIDTH / width)]], (y * width + x) * 3)
    }
  }
  return png(width, height, rgb)
}

mkdirSync('public/papers', { recursive: true })

const paperCount = QUESTIONS.reduce((count, question) => count + question.papers.length, 0)
let previewRows: Uint8Array[] | undefined
const sections = QUESTIONS.map((question) => {
  const papers = question.papers.map((paper) => {
    const runs = (paper.runs ?? []).map((run) => ({ run, state: shareState(run) }))
    const illustrated = runs.find(({ run }) => run.picture)
    if (paper.id === 'lei-2016') previewRows = evolve(runs[0].state)
    if (illustrated) {
      if (!illustrated.run.alt || !illustrated.run.caption) throw new Error(`${paper.id}: a picture needs alt and caption`)
      writeFileSync(`public/papers/${paper.id}.png`, indexedPng(evolve(illustrated.state), CA_COLORS))
    }
    const citations = [
      paper.free ? `<a href="${escapeHtml(paper.free)}">Free full text</a>` : '',
      paper.doi ? `<a href="https://doi.org/${encodeURIComponent(paper.doi)}">Journal page</a>` : '',
    ].filter(Boolean)
    const runLinks = runs.map(({ run, state }) => `<a href="${runLink(state)}">${escapeHtml(run.label)}</a>`)
    const picture = illustrated
      ? `          <figure>
            <a href="${runLink(illustrated.state)}"><img src="papers/${paper.id}.png" width="${WIDTH}" height="${HEIGHT}" loading="lazy" alt="${escapeHtml(illustrated.run.alt!)}"></a>
            <figcaption>${escapeHtml(illustrated.run.caption!)}</figcaption>
          </figure>`
      : ''
    return `        <article id="${paper.id}"${picture ? ' class="with-picture"' : ''}>
          <div>
            <h3>${escapeHtml(paper.title)}</h3>
            <p class="citation">${escapeHtml(paper.authors)} · ${paper.year} · <cite>${escapeHtml(paper.where)}</cite></p>
            <p>${paper.text.replace(/\n\s+/g, '\n              ')}</p>
${citations.length ? `            <p class="links">${citations.join('\n              ')}</p>` : ''}
${runLinks.length ? `            <p class="run">${runLinks.join('\n              ')}</p>` : ''}
          </div>
${picture}
        </article>`
  })
  return `      <section id="${question.id}">
        <h2>${escapeHtml(question.title)}</h2>
        <p class="question-intro">${escapeHtml(question.intro)}</p>
${papers.join('\n')}
      </section>`
})

const journals = JOURNALS.map((journal) => {
  const papers = QUESTIONS.flatMap((question) => question.papers).filter((paper) => new RegExp(`^${journal.title} \\d`).test(paper.where))
  const links = journal.links.map(({ label, href }) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`)
  const listed = papers.map((paper) => `<a href="#${paper.id}">${escapeHtml(paper.title)}</a> (${paper.year})`)
  return `        <article id="${journal.id}">
          <h3>${escapeHtml(journal.title)}</h3>
          <p>${journal.text.replace(/\n\s+/g, '\n            ')}</p>
          <p class="links">${links.join('\n            ')}</p>
${listed.length ? `          <p class="citation">On this page: ${listed.join(';\n            ')}.</p>` : ''}
        </article>`
}).join('\n')

if (!previewRows) throw new Error('lei-2016 did not supply the preview')
writeFileSync('public/papers/preview.png', preview(previewRows))

const questions = QUESTIONS.map((question) => `<a href="#${question.id}">${escapeHtml(question.title)}</a>`).concat('<a href="#journals">Journals</a>').join('\n          ')
writeFileSync('public/papers.html', `<!doctype html>
<!-- Written by scripts/papers-page.ts: edit that file, not this one. -->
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
    <meta property="og:image" content="${PAGE}papers/preview.png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="Nested triangles made by code 1599 on a striped background">
    <meta name="twitter:card" content="summary_large_image">
    <style>
      :root { color-scheme: light dark; font: 100%/1.55 system-ui, sans-serif; --line: color-mix(in srgb, currentColor 20%, transparent); }
      body { max-width: 76rem; margin: auto; padding: 1.5rem clamp(1rem, 4vw, 3rem) 3rem; }
      a { text-underline-offset: .2em; overflow-wrap: anywhere; }
      nav { display: flex; flex-wrap: wrap; gap: .35rem 1.2rem; }
      h1, h2, h3 { line-height: 1.18; text-wrap: balance; }
      h1 { font-size: clamp(1.8rem, 4vw, 2.5rem); margin: 1.5rem 0 .6rem; }
      h2 { font-size: 1.55rem; margin: 0; scroll-margin-top: 1rem; }
      h3 { font-size: 1.2rem; margin: 0; }
      p { max-width: 72ch; margin: .6rem 0; }
      header p { max-width: 82ch; }
      .questions { display: flex; flex-wrap: wrap; gap: .35rem 1.1rem; margin-top: 1rem; }
      section { padding-top: 2.25rem; }
      section > h2 { padding-top: 1rem; border-top: 1px solid var(--line); }
      .question-intro { margin-bottom: 1.5rem; }
      article { padding: 1.75rem 0; border-top: 1px solid var(--line); scroll-margin-top: 1rem; }
      article:target { outline: 2px solid; outline-offset: .5rem; }
      article.with-picture { display: grid; grid-template-columns: minmax(0, 1fr) minmax(18rem, 400px); gap: 1.5rem 2rem; align-items: start; }
      article figure { margin: 0; }
      figure img { display: block; width: 100%; height: auto; background: #f4f7f8; image-rendering: pixelated; }
      figcaption { font-size: .875rem; margin-top: .4rem; }
      .citation, .links, .run { font-size: .925rem; }
      .citation { margin-top: .35rem; }
      .links, .run { display: flex; flex-wrap: wrap; gap: .35rem 1rem; }
      .run { font-weight: 600; }
      .notes { border-top: 1px solid var(--line); margin-top: 2.5rem; padding-top: 1.5rem; }
      .notes h2 { margin: 0 0 .4rem; padding: 0; border: 0; font-size: 1.35rem; }
      footer { margin-top: 2rem; }
      @media (max-width: 48rem) {
        article.with-picture { grid-template-columns: minmax(0, 1fr); }
        article figure { max-width: 400px; }
      }
    </style>
  </head>
  <body>
    <nav aria-label="Site"><a href="./">CA2026 simulator</a><a href="./examples.html">Rule examples</a><a href="./class-4-candidates.html">Class 4 candidates</a><a href="./dataset.html">Rule table</a><a href="./software.html">Other programs</a></nav>
    <main>
      <header>
        <h1>${TITLE}</h1>
        <p>These ${paperCount} papers are grouped by question. Each description says what the paper shows. Where a paper studies a rule that the simulator can run, a link opens it; free full texts are linked where we found one.</p>
        <p class="questions">
          ${questions}
        </p>
      </header>
${sections.join('\n')}
      <section id="journals">
        <h2>Journals</h2>
        <p class="question-intro">Two journals that regularly publish work on cellular automata.</p>
${journals}
      </section>
      <section class="notes">
        <h2>Something missing?</h2>
        <p>Know a paper that belongs here? Please <a href="https://github.com/kypaku/cellular-automata-explorer/issues">open an issue</a>.</p>
        <p>See also the <a href="./examples.html">rule examples</a>, <a href="./class-4-candidates.html">class 4 candidates</a>, <a href="./dataset.html">rule table</a> and <a href="./software.html">other programs</a>.</p>
      </section>
    </main>
    <footer><a href="./CITATION.cff" download>Cite CA2026 (CITATION.cff)</a></footer>
  </body>
</html>
`)
console.log(`${paperCount} papers: public/papers.html and ${QUESTIONS.flatMap((q) => q.papers).filter((p) => p.runs?.some((run) => run.picture)).length + 1} pictures`)
