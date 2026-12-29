// Writes public/library.html, the list of all pages next to the simulator, from scripts/site-nav.ts.
//
//   npm run library-page
//
// A new page needs an entry in LIBRARY, then all pages written by scripts/*-page.ts have to be written again;
// public/examples.html is edited by hand. tests/seo.test.mjs checks the links.
import { writeFileSync } from 'node:fs'
import { LIBRARY } from './site-nav'

const PAGE = 'https://kypaku.github.io/pages/ca2026/'
const URL_ = `${PAGE}library.html`
const TITLE = 'Library of one-dimensional cellular automata'
const DESCRIPTION = 'Everything next to the CA2026 simulator: explained rule examples, class 4 candidates, a table of rule classes and gliders, papers, journals and other programs.'

const groups = LIBRARY.map((group) => `      <section>
        <h2>${group.title}</h2>
        <ul>
${group.pages.map((page) => `          <li>
            <h3><a href="./${page.file}">${page.label}</a></h3>
            <p>${page.about}</p>
          </li>`).join('\n')}
        </ul>
      </section>`)

writeFileSync('public/library.html', `<!doctype html>
<!-- Written by scripts/library-page.ts: edit that file, not this one. -->
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${TITLE} | CA2026</title>
    <meta name="description" content="${DESCRIPTION}">
    <link rel="canonical" href="${URL_}">
    <link rel="icon" type="image/svg+xml" href="./favicon.svg">
    <meta property="og:type" content="website">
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
      body { max-width: 72rem; margin: auto; padding: 1.5rem clamp(1rem, 4vw, 3rem) 3rem; }
      a { text-underline-offset: .2em; }
      h1, h2, h3 { line-height: 1.18; text-wrap: balance; }
      h1 { font-size: clamp(1.8rem, 4vw, 2.5rem); margin: 1.5rem 0 .6rem; }
      h2 { font-size: 1.35rem; margin: 0 0 1rem; }
      h3 { font-size: 1.1rem; margin: 0; }
      p { max-width: 68ch; margin: .4rem 0 0; }
      section { border-top: 1px solid var(--line); margin-top: 2rem; padding-top: 1.6rem; }
      ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr)); gap: 1.6rem 2.5rem; list-style: none; margin: 0; padding: 0; }
      footer { margin-top: 2.5rem; }
    </style>
  </head>
  <body>
    <nav aria-label="Site"><a href="./">CA2026 simulator</a></nav>
    <main>
      <header>
        <h1>${TITLE}</h1>
        <p>Rules to look at, research to read and other programs to try. Most rules shown here open in the simulator with one click.</p>
      </header>
${groups.join('\n')}
    </main>
    <footer><a href="./CITATION.cff" download>Cite CA2026 (CITATION.cff)</a></footer>
  </body>
</html>
`)
console.log(`${LIBRARY.flatMap((group) => group.pages).length} pages: public/library.html`)
