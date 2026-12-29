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
import { SUMMARIES } from './paper-summaries'
import { indexedPng, png } from './png'
import { JOURNALS, QUESTIONS, type FirstRow, type Run } from './papers-data'
import { siteNav } from './site-nav'

const WIDTH = 400
const HEIGHT = 200
const PAGE = 'https://kypaku.github.io/pages/ca2026/'
const URL_ = `${PAGE}papers.html`
const TITLE = 'Papers on one-dimensional cellular automata'
const DESCRIPTION = 'Twenty papers on one-dimensional cellular automata, grouped by question, with plain descriptions, free full texts and runs in the CA2026 simulator.'

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function paperLabel({ authors, year }: { authors: string; year: number }): string {
  const surnames = authors.split(', ').map((author) => {
    const words = author.split(' ')
    return /^(II|III|IV|V|Jr|Sr)\.?$/.test(words.at(-1) ?? '') ? words.at(-2)! : words.at(-1)!
  })
  const by = surnames.length > 2 ? `${surnames[0]} et al.` : surnames.join(' & ')
  return `${by} ${year}`
}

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
const paperIds = new Set(QUESTIONS.flatMap((question) => question.papers.map((paper) => paper.id)))
for (const id of Object.keys(SUMMARIES)) {
  if (!paperIds.has(id)) throw new Error(`summary ${id}: no paper with that id`)
}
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
    const summary = SUMMARIES[paper.id]
      ? `            <details class="paper-summary">
              <summary>Summary</summary>
              <p><strong>Question.</strong> ${escapeHtml(SUMMARIES[paper.id].question)}</p>
              <p><strong>Method.</strong> ${escapeHtml(SUMMARIES[paper.id].method)}</p>
              <p><strong>Result.</strong> ${escapeHtml(SUMMARIES[paper.id].result)}</p>
              <p><strong>Not settled.</strong> ${escapeHtml(SUMMARIES[paper.id].open)}</p>
              <p class="summary-note">Our summary, not the authors’ text.</p>
            </details>`
      : ''
    const picture = illustrated
      ? `          <figure>
            <a href="${runLink(illustrated.state)}"><img src="papers/${paper.id}.png" width="${WIDTH}" height="${HEIGHT}" loading="lazy" alt="${escapeHtml(illustrated.run.alt!)}"></a>
            <figcaption>${escapeHtml(illustrated.run.caption!)}</figcaption>
          </figure>`
      : ''
    const classes = [picture ? 'with-picture' : '', picture && SUMMARIES[paper.id] ? 'with-summary' : ''].filter(Boolean).join(' ')
    return `        <article id="${paper.id}"${classes ? ` class="${classes}"` : ''}>
          <div>
            <h3>${escapeHtml(paper.title)}</h3>
            <p class="citation">${escapeHtml(paper.authors)} · ${paper.year} · <cite>${escapeHtml(paper.where)}</cite></p>
            <p>${paper.text.replace(/\n\s+/g, '\n              ')}</p>
${summary}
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

const contents = QUESTIONS.map((question) => `            <li>
              <a href="#${question.id}">${escapeHtml(question.title)}</a>
              <ul>
${question.papers.map((paper) => `                <li><a href="#${paper.id}">${escapeHtml(paperLabel(paper))}</a></li>`).join('\n')}
              </ul>
            </li>`).join('\n')
const journalContents = JOURNALS.map((journal) => `                <li><a href="#${journal.id}">${escapeHtml(journal.title)}</a></li>`).join('\n')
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
      body { max-width: 100rem; margin: auto; padding: 1.5rem clamp(1rem, 4vw, 3rem) 3rem; }
      a { text-underline-offset: .2em; overflow-wrap: anywhere; }
      nav { display: flex; flex-wrap: wrap; gap: .35rem 1.2rem; }
      h1, h2, h3 { line-height: 1.18; text-wrap: balance; }
      h1 { font-size: clamp(1.8rem, 4vw, 2.5rem); margin: 1.5rem 0 .6rem; }
      h2 { font-size: 1.55rem; margin: 0; }
      h3 { font-size: 1.2rem; margin: 0; }
      p { max-width: 72ch; margin: .6rem 0; }
      header p { max-width: 82ch; }
      .page-layout { display: grid; grid-template-columns: 16rem minmax(0, 1fr); gap: 2.5rem; align-items: start; }
      .contents { position: sticky; top: 1rem; margin-top: 1.5rem; min-width: 0; }
      .contents-panel { box-sizing: border-box; display: block; max-height: calc(100vh - 2rem); overflow-y: auto; padding: 0 .35rem 0 0; border-right: 1px solid var(--line); scrollbar-gutter: stable; }
      .contents-panel h2 { margin: 0 0 .7rem; font-size: 1rem; }
      .contents-panel ol, .contents-panel ul { margin: 0; padding-left: 1.15rem; }
      .contents-panel ol { padding-left: 0; list-style: none; }
      .contents-panel li + li { margin-top: .35rem; }
      .contents-panel ul { margin-top: .3rem; }
      .contents-panel a { display: block; padding: .08rem .25rem; }
      .contents-panel a[aria-current] { background: color-mix(in srgb, currentColor 16%, transparent); font-weight: 700; }
      .contents-panel a:focus-visible { outline: 2px solid; outline-offset: 1px; }
      .contents-toggle { display: none; }
      .contents-panel > ol > li > a { font-weight: 600; }
      .contents-panel ul { padding-left: 1rem; list-style: none; }
      .contents-panel ul > li { list-style: none; }
      .contents-panel a { text-decoration: none; }
      .contents-panel a:hover, .contents-panel a:focus-visible { text-decoration: underline; }
      main { min-width: 0; max-width: 70rem; }
      section { padding-top: 2.25rem; scroll-margin-top: 1rem; }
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
      .paper-summary { margin: .85rem 0 1rem; max-width: 72ch; }
      .paper-summary summary { width: fit-content; font-weight: 600; cursor: pointer; text-decoration: underline; text-underline-offset: .2em; }
      .paper-summary summary:focus-visible { outline: 2px solid; outline-offset: 2px; }
      .paper-summary p { margin: .65rem 0; }
      .summary-note { font-size: .875rem; }
      .notes { border-top: 1px solid var(--line); margin-top: 2.5rem; padding-top: 1.5rem; }
      .notes h2 { margin: 0 0 .4rem; padding: 0; border: 0; font-size: 1.35rem; }
      footer { margin-top: 2rem; }
      @media (max-width: 68.749rem) {
        body { padding-top: 1rem; }
        .js body { padding-top: 3.75rem; }
        .page-layout { display: block; }
        .js .contents { position: fixed; z-index: 10; inset: 0 0 auto; margin: 0; }
        .contents-toggle { display: none; }
        .js .contents-toggle {
          display: flex;
          align-items: center;
          gap: .75rem;
          width: 100%;
          min-height: 2.75rem;
          padding: .45rem clamp(1rem, 4vw, 3rem);
          overflow: hidden;
          border: 0;
          border-bottom: 1px solid var(--line);
          border-radius: 0;
          color: inherit;
          background: Canvas;
          font: inherit;
          text-align: left;
          white-space: nowrap;
        }
        .contents-toggle-name { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
        .contents-toggle-action { flex: none; }
        .contents-toggle-action::after { content: " ▼"; font-size: .75em; }
        .contents-toggle[aria-expanded="true"] .contents-toggle-action::after { content: " ▲"; }
        .contents-toggle:focus-visible { outline: 2px solid; outline-offset: -3px; }
        .contents-panel { margin-top: 1.5rem; padding: 0 0 1rem; max-height: none; overflow: visible; border-right: 0; }
        .contents-panel h2 { font-size: 1.2rem; }
        .js .contents-panel {
          position: fixed;
          inset: 2.75rem 0 auto;
          margin: 0;
          max-height: calc(100dvh - 5rem);
          padding: 1rem clamp(1rem, 4vw, 3rem);
          overflow-y: auto;
          overscroll-behavior: contain;
          border-bottom: 1px solid var(--line);
          background: Canvas;
        }
        .js .contents:not([data-open]) .contents-panel { display: none; }
        .js main, .js body > footer { scroll-margin-top: 3.25rem; }
        .js section, .js article { scroll-margin-top: 3.25rem; }
      }
      @media (max-width: 48rem) {
        article.with-picture { grid-template-columns: minmax(0, 1fr); }
        article figure { max-width: 400px; }
        article.with-summary figure { grid-row: 1; }
        article.with-summary > div { grid-row: 2; }
      }
      @media print {
        body { max-width: none; padding: 0; }
        .page-layout { display: block; }
        .js .contents, .contents { position: static; margin: 0 0 1.5rem; }
        .js .contents-toggle, .contents-toggle { display: none; }
        .js .contents-panel, .contents-panel { position: static; display: block !important; max-height: none; overflow: visible; border: 0; background: transparent; }
      }
    </style>
  </head>
  <body>
    ${siteNav('papers.html')}
    <div class="page-layout">
      <aside class="contents" id="contents">
        <button class="contents-toggle" type="button" aria-expanded="false" aria-controls="contents-list" aria-label="Open contents: What are the classes?"><span class="contents-toggle-name">What are the classes?</span><span class="contents-toggle-action">Contents</span></button>
        <nav class="contents-panel" id="contents-list" aria-label="Contents">
          <h2>Contents</h2>
          <ol>
${contents}
            <li>
              <a href="#journals">Journals</a>
              <ul>
${journalContents}
              </ul>
            </li>
          </ol>
        </nav>
      </aside>
      <main>
        <header>
          <h1>${TITLE}</h1>
          <p>These ${paperCount} papers are grouped by question. Each description says what the paper shows. Where a paper studies a rule that the simulator can run, a link opens it; free full texts are linked where we found one.</p>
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
    </div>
    <footer><a href="./CITATION.cff" download>Cite CA2026 (CITATION.cff)</a></footer>
    <script>
      (() => {
        const contents = document.querySelector('#contents')
        const panel = document.querySelector('#contents-list')
        const toggle = document.querySelector('.contents-toggle')
        const links = [...panel.querySelectorAll('a')]
        const narrow = matchMedia('(max-width: 68.749rem)')
        const groups = [...document.querySelectorAll('main > section[id]')].map((section) => ({
          id: section.id,
          title: section.querySelector('h2').textContent,
          targets: [section, ...section.querySelectorAll('article[id]')],
        }))
        let active = ''
        let queued = false
        let pinned = ''
        document.documentElement.classList.add('js')

        const linkFor = (id) => links.find((link) => link.hash === '#' + id)
        const groupFor = (target) => groups.find((group) => group.targets.includes(target))
        const isOpen = () => contents.hasAttribute('data-open')

        function labelToggle(groupTitle) {
          const verb = isOpen() ? 'Close' : 'Open'
          toggle.setAttribute('aria-label', verb + ' contents: ' + groupTitle)
        }

        function syncInert() {
          if (narrow.matches && !contents.hasAttribute('data-open')) panel.inert = true
          else panel.inert = false
        }

        function close(returnFocus = false) {
          contents.removeAttribute('data-open')
          toggle.setAttribute('aria-expanded', 'false')
          labelToggle(toggle.querySelector('.contents-toggle-name').textContent)
          syncInert()
          if (returnFocus) toggle.focus()
        }

        function reveal(link) {
          const panelBox = panel.getBoundingClientRect()
          const linkBox = link.getBoundingClientRect()
          const breathingRoom = linkBox.height * 2.5
          if (linkBox.top < panelBox.top + breathingRoom) {
            panel.scrollTop += linkBox.top - panelBox.top - breathingRoom
          } else if (linkBox.bottom > panelBox.bottom - breathingRoom) {
            panel.scrollTop += linkBox.bottom - panelBox.bottom + breathingRoom
          }
        }

        function mark(target, exact = false) {
          const group = groupFor(target)
          if (!group) return
          const ids = exact || target === group.targets[0] ? [target.id] : [group.id, target.id]
          active = target.id
          for (const link of links) {
            if (ids.includes(link.hash.slice(1))) link.setAttribute('aria-current', 'location')
            else link.removeAttribute('aria-current')
          }
          toggle.querySelector('.contents-toggle-name').textContent = group.title
          labelToggle(group.title)
          reveal(linkFor(target.id) ?? linkFor(group.id))
        }

        function update() {
          queued = false
          if (pinned) {
            const target = document.getElementById(pinned)
            if (target) mark(target, true)
            return
          }
          const line = narrow.matches ? 80 : Math.min(180, innerHeight * .25)
          let target = groups[0].targets[0]
          if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) {
            target = groups.at(-1).targets.at(-1)
          } else {
            for (const group of groups) {
              for (const candidate of group.targets) {
                if (candidate.getBoundingClientRect().top <= line) target = candidate
              }
            }
          }
          if (target.id !== active) mark(target)
        }

        toggle.addEventListener('click', () => {
          if (isOpen()) close()
          else {
            contents.setAttribute('data-open', '')
            toggle.setAttribute('aria-expanded', 'true')
            labelToggle(toggle.querySelector('.contents-toggle-name').textContent)
            syncInert()
            reveal(linkFor(active) ?? links[0])
          }
        })
        panel.addEventListener('click', (event) => {
          const link = event.target.closest('a')
          if (!link) return
          const target = document.querySelector(link.hash)
          if (target) {
            pinned = target.id
            mark(target, true)
          }
          if (narrow.matches) close()
        })
        for (const summary of document.querySelectorAll('.paper-summary summary')) {
          summary.addEventListener('click', () => {
            const article = summary.closest('article')
            if (article) {
              pinned = article.id
              mark(article, true)
            }
          })
        }
        document.addEventListener('click', (event) => {
          if (contents.hasAttribute('data-open') && !contents.contains(event.target)) close()
        })
        document.addEventListener('keydown', (event) => {
          if (event.key === 'Escape' && contents.hasAttribute('data-open')) close(true)
        })
        addEventListener('scroll', () => {
          if (!queued) {
            queued = true
            requestAnimationFrame(update)
          }
        }, { passive: true })
        function releasePinned() {
          pinned = ''
        }
        addEventListener('wheel', releasePinned, { passive: true })
        addEventListener('touchmove', releasePinned, { passive: true })
        addEventListener('pointerdown', (event) => {
          if (event.target === document.documentElement) releasePinned()
        }, { passive: true })
        addEventListener('keydown', (event) => {
          if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) releasePinned()
        })
        addEventListener('resize', update)
        addEventListener('hashchange', () => {
          const target = document.getElementById(location.hash.slice(1))
          if (target) {
            pinned = target.id
            mark(target, true)
          }
        })
        narrow.addEventListener('change', () => {
          close()
          update()
        })
        syncInert()
        const initial = document.getElementById(location.hash.slice(1))
        if (initial) {
          pinned = initial.id
          mark(initial, true)
        } else update()
        addEventListener('load', update, { once: true })
      })()
    </script>
  </body>
</html>
`)
console.log(`${paperCount} papers: public/papers.html and ${QUESTIONS.flatMap((q) => q.papers).filter((p) => p.runs?.some((run) => run.picture)).length + 1} pictures`)
