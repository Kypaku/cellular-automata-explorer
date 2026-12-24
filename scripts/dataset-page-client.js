// The script of public/dataset.html. scripts/dataset-page.ts puts it into the page as it is, and
// tests/dataset-page.test.mjs imports the functions without a document. The page data (#data) holds
// one letter per rule for the class, and the place of a glider for the rules that have some, see
// dataset-page.ts, which also puts equivalents.mjs in place of the import below.
import { equivalents, representative } from './equivalents.mjs'

export const CLASSES = { D: 'Dead', F: 'Fixed', P: 'Periodic', S: 'Stable', C: 'Chaotic', X: 'Complex', U: 'Undefined' }
export const GROUPS = { l: 'long', s: 'short', t: 'steep', u: 'unresolved' }
export const WIDTH = 201
export const HEIGHT = 160
/** Rows of a run of the glider test, and how many of them a picture shows above its glider. */
export const GLIDERS_ROWS = 600
export const ABOVE = 20

const className = (column, code) => CLASSES[column.classes[code]]
/** `gliders` holds [start, row, cell] of a glider by the code of the rule, or 0 for a rule that is drawn as its twin. */
const hasGliders = (column, code) => Object.hasOwn(column.gliders, code)
const groupName = (column, code) => GROUPS[column.groups?.[code]]

/** Codes behind one number of the table: `row` is a class or `Gliders`, `filter` one of `filters()`. */
export function select(column, row, filter) {
  const out = []
  for (let code = 0; code < column.classes.length; code++) {
    const glider = hasGliders(column, code)
    if (row === 'Gliders' ? !glider : className(column, code) !== row) continue
    if (filter && !(filter === 'gliders' ? glider : filter === groupName(column, code) || filter === className(column, code))) continue
    out.push(code)
  }
  return out
}

/** What the rules of one number can be narrowed down to, with the counts. */
export function filters(column, row) {
  const names = row === 'Gliders' ? Object.values(CLASSES) : row === 'Complex' ? [...Object.values(GROUPS), 'gliders'] : ['gliders']
  return names.map((name) => ({ name, count: select(column, row, name).length })).filter((f) => f.count)
}

/** `#3-color/complex/long` -> { key, row, filter }; null when there is no such number in the table. */
export function parseHash(columns, hash) {
  const [key, rowId, filterId] = hash.replace(/^#/, '').split('/')
  const column = Object.hasOwn(columns, key) ? columns[key] : null
  const row = [...Object.values(CLASSES), 'Gliders'].find((r) => r.toLowerCase() === rowId)
  if (!column || !row || !select(column, row).length) return null
  const filter = filters(column, row).find((f) => f.name.toLowerCase() === filterId)
  return { key, row, filter: filter ? filter.name : '' }
}

function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The rows that the class test looked at in its first start or, with `gliders`, the part of a run of the
 * glider test where a glider begins, `mark` being its place there. The same generator and seed as
 * src/utils/analysis (evolve.ts, shared.ts), so the same cells.
 */
export function picture(column, code, gliders) {
  const [start, row0, cell] = gliders ? column.gliders[code] : [0, 0, 0]
  const from = Math.max(0, Math.min(row0 - ABOVE, GLIDERS_ROWS - HEIGHT))
  const { states, cells, local, init } = column
  let row = new Uint8Array(WIDTH)
  if (init === 'single') row[WIDTH >> 1] = 1
  else {
    let seed = code
    if (local) {
      seed = 2166136261
      for (let i = 0; i < 8; i++) seed = Math.imul(seed ^ (48 + ((code >> i) & 1)), 16777619)
      seed >>>= 0
    }
    const rand = random(Math.imul(seed + 1, 2654435761) + Math.imul(start, 0x9e3779b9))
    row = row.map(() => Math.floor(rand() * states))
  }
  const output = Array.from({ length: local ? 8 : cells * (states - 1) + 1 }, (_, i) => Math.floor(code / states ** i) % states)
  const radius = cells >> 1
  const rows = []
  for (let y = 0; ; y++) {
    if (y >= from) rows.push(row)
    if (rows.length === HEIGHT) return { from, rows, mark: gliders ? { x: cell, y: row0 - from } : null }
    const next = new Uint8Array(WIDTH)
    for (let x = 0; x < WIDTH; x++) {
      let index = 0
      for (let d = -radius; d <= radius; d++) index = index * (local ? 2 : 1) + row[(x + d + WIDTH) % WIDTH]
      next[x] = output[index]
    }
    row = next
  }
}

/** A row as the twin of a rule has it, `turn` being an item of `equivalents()`. */
export function turned({ states }, row, turn) {
  const cells = turn.mirrored ? row.toReversed() : row
  return turn.swapped ? cells.map((v) => states - 1 - v) : cells
}

/** The simulator with this rule; with the first row of a picture it goes on from that row. */
export function link({ states, cells, local, init }, code, seed) {
  const start = seed ? `custom&seed=${seed.join('')}&w=${WIDTH}&h=300` : init
  return `./#v=1&s=${states}&m=${local ? 'local' : 'totalistic'}&r=${code}&n=${cells}&d=1&init=${start}`
}

function start() {
  const { columns, about, colors } = JSON.parse(document.getElementById('data').textContent)
  const palette = colors.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))
  const results = document.getElementById('results')
  const el = (tag, props, ...children) => {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children)
    return node
  }

  function draw(canvas, column, code, gliders) {
    const { rows, mark } = picture(column, code, gliders)
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const context = canvas.getContext('2d')
    const image = context.createImageData(WIDTH, HEIGHT)
    rows.forEach((row, y) => row.forEach((v, x) => image.data.set([...palette[v], 255], (y * WIDTH + x) * 4)))
    context.putImageData(image, 0, 0)
    if (mark) {
      for (const [lineWidth, strokeStyle] of [[5, '#fff'], [2.5, '#d6002f']]) {
        Object.assign(context, { lineWidth, strokeStyle })
        context.beginPath()
        context.arc(mark.x + 0.5, mark.y + 0.5, 11, 0, 7)
        context.stroke()
      }
    }
    canvas.parentNode.href = link(column, code, rows[0])
    const twins = canvas.closest('li').querySelectorAll('.twins a')
    equivalents(column, code).forEach((twin, i) => { twins[i].href = link(column, twin.code, turned(column, rows[0], twin)) })
  }

  const howTurned = ({ mirrored, swapped }) => (mirrored && swapped ? 'both' : mirrored ? 'mirrored' : 'colors swapped')
  function twins(column, code) {
    const links = equivalents(column, code).map((twin, i) => [i ? ', ' : 'Same as ', el('a', { href: link(column, twin.code), textContent: twin.code }), ` (${howTurned(twin)})`])
    return links.length ? [el('span', { className: 'twins' }, ...links.flat())] : []
  }

  // Up to a thousand pictures: only those near the screen are drawn, the others hold no pixels.
  let observer
  function show() {
    const { key, row, filter } = parseHash(columns, location.hash) || { key: 'elementary', row: 'Complex', filter: '' }
    const column = columns[key]
    const base = `#${key}/${row.toLowerCase()}`
    for (const a of document.querySelectorAll('.counts a')) {
      if (a.getAttribute('href') === base) a.setAttribute('aria-current', 'true')
      else a.removeAttribute('aria-current')
    }

    const all = select(column, row)
    const codes = filter ? select(column, row, filter) : all
    const options = filters(column, row)
    const chip = (name, count, href, on) => {
      const a = el('a', { href, textContent: `${name} ${count.toLocaleString('en-US')}` })
      if (on) a.setAttribute('aria-current', 'true')
      return a
    }
    const chips = el('p', { className: 'filters' }, chip('All', all.length, base, !filter),
      ...options.map((f) => chip(f.name === 'gliders' ? 'with gliders' : f.name, f.count, `${base}/${f.name.toLowerCase()}`, f.name === filter)))

    observer?.disconnect()
    const seen = observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) draw(target, column, code(target), row === 'Gliders')
        else target.width = target.height = 0
      }
    }, { rootMargin: '400px' })
    const code = (canvas) => Number(canvas.dataset.code)
    const drawn = codes.filter((c) => representative(column, c) === c)
    const tiles = drawn.map((c) => {
      const canvas = el('canvas', { width: 0, height: 0 })
      canvas.dataset.code = c
      canvas.setAttribute('aria-hidden', 'true')
      const notes = [row === 'Gliders' && className(column, c), groupName(column, c), row !== 'Gliders' && hasGliders(column, c) && 'gliders']
      seen.observe(canvas)
      return el('li', {}, el('a', { href: link(column, c) }, canvas, el('b', { textContent: `${column.local ? 'Rule' : 'Code'} ${c}` })),
        el('span', { textContent: notes.filter(Boolean).join(', ') }), ...twins(column, c))
    })

    const text = row === 'Gliders' && column.init === 'single' ? about.GlidersSingle : about[row]
    const pictures = column.init === 'single' ? about.single : about.random
    results.replaceChildren(
      el('h2', { textContent: `${column.name}: ${row === 'Gliders' ? 'with gliders' : row}` }),
      el('p', { textContent: text }),
      ...(options.length ? [chips] : []),
      ...(about[filter] ? [el('p', { innerHTML: about[filter] })] : []),
      ...(drawn.length < codes.length ? [el('p', { textContent: `${codes.length.toLocaleString('en-US')} rules, ${drawn.length.toLocaleString('en-US')} pictures: rules that are the same up to ${column.same} share one.` })] : []),
      el('p', { className: 'hint', textContent: row === 'Gliders' ? pictures.gliders : pictures.class }),
      el('ul', { className: 'tiles' }, ...tiles),
    )
  }

  addEventListener('hashchange', () => {
    show()
    // Beside the table the list is in view already, unless the page was scrolled down.
    const top = results.getBoundingClientRect().top
    if (top < 0 || top > innerHeight * 0.6) results.scrollIntoView()
  })
  show()
}

if (typeof document !== 'undefined') start()
