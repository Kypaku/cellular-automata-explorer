// Search and link-preview metadata of the published page (index.html, public/).
// The page lives at https://kypaku.github.io/pages/ca2026/ and the same URL is
// written in several places: canonical link, og:url, JSON-LD "url" and the
// sitemap. These tests keep them in agreement and make sure the files that
// `npm run release` publishes next to index.html are really in public/.
//
// robots.txt is not here: crawlers read it only at the site root, so it lives
// in the kypaku.github.io repo and points to pages/ca2026/sitemap.xml.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseShareLink } from '../src/utils/caShareLink'
import { codeToLocalRule } from '../src/utils/caMath'

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')
const html = read('index.html')
const pkg = JSON.parse(read('package.json'))
const PAGE = 'https://kypaku.github.io/pages/ca2026/'
const EXAMPLES = new URL('examples.html', PAGE)
const examplesHtml = read('public/examples.html')
const LIBRARY = new URL('library.html', PAGE)
const CLASS4 = new URL('class-4-candidates.html', PAGE)
const DATASET = new URL('dataset.html', PAGE)
const PAPERS = new URL('papers.html', PAGE)
const SOFTWARE = new URL('software.html', PAGE)

/** content="..." of the first <meta> with the given property/name. */
function meta(key) {
  const re = new RegExp(`<meta\\s+(?:property|name)="${key}"\\s+content="([^"]*)"`)
  const m = html.match(re)
  if (!m) throw new Error(`no <meta ${key}> in index.html`)
  return m[1]
}

function jsonLd() {
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
  if (!m) throw new Error('no JSON-LD block in index.html')
  return JSON.parse(m[1])
}

/** Path inside public/ for an absolute URL under the page, e.g. .../screen1.jpg -> screen1.jpg */
function publicFile(url) {
  expect(url.startsWith(PAGE)).toBe(true)
  return `public/${url.slice(PAGE.length)}`
}

describe('page URL', () => {
  it('canonical, og:url, JSON-LD url and sitemap agree', () => {
    expect(html).toContain(`<link rel="canonical" href="${PAGE}" />`)
    expect(meta('og:url')).toBe(PAGE)
    expect(jsonLd().url).toBe(PAGE)
    const locs = [...read('public/sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1])
    expect(locs).toEqual([PAGE, LIBRARY.href, EXAMPLES.href, CLASS4.href, DATASET.href, PAPERS.href, SOFTWARE.href])
    expect(examplesHtml).toContain(`<link rel="canonical" href="${EXAMPLES.href}">`)
    expect(read('public/library.html')).toContain(`<link rel="canonical" href="${LIBRARY.href}">`)
    expect(read('public/class-4-candidates.html')).toContain(`<link rel="canonical" href="${CLASS4.href}">`)
    expect(read('public/dataset.html')).toContain(`<link rel="canonical" href="${DATASET.href}">`)
    expect(read('public/papers.html')).toContain(`<link rel="canonical" href="${PAPERS.href}">`)
    expect(read('public/software.html')).toContain(`<link rel="canonical" href="${SOFTWARE.href}">`)
  })
})

describe('JSON-LD', () => {
  it('is a WebApplication with a version placeholder filled at build time', () => {
    const data = jsonLd()
    expect(data['@context']).toBe('https://schema.org')
    expect(data['@type']).toBe('WebApplication')
    expect(data.softwareVersion).toBe('__APP_VERSION__')
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('has no ratings or reviews (nothing to back them up)', () => {
    const data = jsonLd()
    expect(data.aggregateRating).toBeUndefined()
    expect(data.review).toBeUndefined()
  })

  it('screenshot and image are files from public/', () => {
    const data = jsonLd()
    for (const url of [data.screenshot, data.image]) expect(existsSync(new URL(`../${publicFile(url)}`, import.meta.url))).toBe(true)
  })
})

describe('Open Graph and Twitter cards', () => {
  it('og:image and twitter:image are the same existing file with its real size', () => {
    const url = meta('og:image')
    expect(meta('twitter:image')).toBe(url)
    const jpg = readFileSync(new URL(`../${publicFile(url)}`, import.meta.url))
    // JPEG: find the SOF0..SOF3 marker, it holds height and width.
    let size = null
    for (let i = 2; i + 9 < jpg.length; ) {
      if (jpg[i] !== 0xff) { i++; continue }
      const marker = jpg[i + 1]
      if (marker >= 0xc0 && marker <= 0xc3) {
        size = { height: jpg.readUInt16BE(i + 5), width: jpg.readUInt16BE(i + 7) }
        break
      }
      i += 2 + jpg.readUInt16BE(i + 2)
    }
    expect(size).not.toBeNull()
    expect(meta('og:image:width')).toBe(String(size.width))
    expect(meta('og:image:height')).toBe(String(size.height))
  })

  it('has title, description and a large-image card', () => {
    for (const key of ['og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description', 'twitter:image:alt']) {
      expect(meta(key).length).toBeGreaterThan(10)
    }
    expect(meta('twitter:card')).toBe('summary_large_image')
  })
})

describe('content without JavaScript', () => {
  it('index.html has the static description of the simulator', () => {
    for (const source of [html, read('src/App.vue')]) {
      expect(source).toContain('<h1>CA2026 — Cellular Automaton Simulator</h1>')
    }
    expect(html).toContain('About this simulator')
    expect(html).toContain('<noscript>')
  })

  it('links to the library before and after the simulator mounts', () => {
    for (const source of [html, read('src/App.vue')]) {
      expect(source).toContain('<a href="./library.html">Library</a>')
    }
  })

  it('the library lists every page, and each page links to the library and the other pages but not to itself', () => {
    const pages = [
      ['examples.html', 'Rule examples'],
      ['class-4-candidates.html', 'Class 4 candidates'],
      ['dataset.html', 'Rule table'],
      ['papers.html', 'Papers'],
      ['software.html', 'Other programs'],
    ]
    const library = read('public/library.html')
    const listed = [...library.matchAll(/<h3><a href="\.\/([^"]+)">([^<]+)<\/a><\/h3>/g)].map((m) => [m[1], m[2]])
    expect(listed).toEqual(pages)
    for (const [file, selfLabel] of pages) {
      const source = read(`public/${file}`)
      const nav = source.match(/<nav aria-label="Site">([\s\S]*?)<\/nav>/)[1]
      expect(nav).toContain('<a href="./">CA2026 simulator</a><a href="./library.html">Library</a>')
      for (const [other, label] of pages) {
        if (other === file) expect(nav).not.toContain(`>${label}</a>`)
        else expect(nav).toContain(`<a href="./${other}">${label}</a>`)
      }
    }
  })

  it('opens the three illustrated rules with their documented starting conditions', () => {
    const links = [...examplesHtml.matchAll(/<a href="([^"]+)">Run rule (\d+)<\/a>/g)]
    expect(links.map(([, , code]) => Number(code))).toEqual([30, 90, 1599])
    for (const [, href, code] of links) {
      const url = new URL(href.replaceAll('&amp;', '&'), EXAMPLES)
      const parsed = parseShareLink(url.hash)
      url.hash = ''
      expect(url.href).toBe(PAGE)
      expect(parsed.kind).toBe('ok')
      const totalistic = code === '1599'
      expect(parsed.state).toMatchObject({
        mode: totalistic ? 'totalistic' : 'local', stateCount: totalistic ? 3 : 2,
        ...(totalistic ? { code: 1599 } : { localRule: codeToLocalRule(Number(code), 2) }),
        init: 'single', width: totalistic ? 300 : 401, height: 200, depth: 1, neighborhood: 3, noise: 0,
      })
      const file = `rule-${code}.png`
      expect(examplesHtml).toContain(`src="examples/${file}"`)
      const png = readFileSync(new URL(`../public/examples/${file}`, import.meta.url))
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([parsed.state.width, parsed.state.height])
    }
  })
})

describe('tab icon', () => {
  it('is the project icon from public/, not the Vite template logo', () => {
    const m = html.match(/<link rel="icon" type="image\/svg\+xml" href="\/([^"]+)" \/>/)
    expect(m).not.toBeNull()
    expect(m[1]).not.toBe('vite.svg')
    expect(existsSync(new URL(`../public/${m[1]}`, import.meta.url))).toBe(true)
    expect(read(`public/${m[1]}`)).toMatch(/^<svg [^>]*viewBox="0 0 32 32"/)
  })
})
