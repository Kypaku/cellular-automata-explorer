// public/dataset.html is written by scripts/dataset-page.ts and committed. Its lists must hold exactly the
// rules of the dataset, and its pictures must be the starts that the tests of the dataset ran.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ABOVE, CLASSES, GLIDERS_ROWS, GROUPS, HEIGHT, WIDTH, filters, link, parseHash, picture, select } from '../scripts/dataset-page-client.js'
import { equivalents, representative } from '../scripts/equivalents.mjs'
import { ANALYSIS_DEFAULTS, GLIDERS_DEFAULTS } from '../src/constants/ca'
import { createEvolver, evolveRows } from '../src/utils/analysis/evolve'
import { detectGliders } from '../src/utils/analysis/gliders'
import { codeToLocalRule } from '../src/utils/caMath'
import { parseShareLink } from '../src/utils/caShareLink'

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const html = read('public/dataset.html')
const { columns, about } = JSON.parse(html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
const rows = (file) => {
  const [head, ...lines] = read(`data/rule-verdicts/${file}.csv`).trim().split('\n')
  const cols = head.split(',')
  return lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v])))
}
const DATA = {
  elementary: rows('elementary'),
  '3-color': rows('totalistic-3color'),
  '2-color-5-cell': rows('totalistic-2color-5cell'),
}
const text = (rows) => rows.map((r) => r.join(''))
const codes = (list) => list.map((r) => +r.code)
const parts = (c, code) => ({ stateCount: c.states, mode: c.local ? 'local' : 'totalistic', code, localRule: c.local ? codeToLocalRule(code, 2) : '', neighborhood: c.cells })

describe('dataset page', () => {
  it('has the current script and dataset version', () => {
    const [before, after] = read('scripts/dataset-page-client.js').split("import { equivalents, representative } from './equivalents.mjs'\n")
    expect(html).toContain(before + read('scripts/equivalents.mjs') + after)
    expect(html).toContain(`version ${read('data/rule-verdicts/parameters.json').match(/CA2026 ([\d.]+)/)[1]}`)
  })

  it('every number of the table opens as many rules, the same as in the dataset', () => {
    expect(Object.keys(columns)).toEqual(Object.keys(DATA))
    const table = [...html.matchAll(/<tr[^>]*><th scope="row">([^<]*)<\/th>(.*?)<\/tr>/g)]
    expect(table.map((m) => m[1])).toEqual([...Object.values(CLASSES), 'Gliders', 'Rules in all'])
    for (const [, row, cells] of table.slice(0, -1)) {
      const numbers = [...cells.matchAll(/<td>(?:<a href="([^"]*)">)?([\d,]+)/g)]
      Object.keys(DATA).forEach((key, i) => {
        const expected = codes(DATA[key].filter((r) => (row === 'Gliders' ? r.gliders === '1' : r.class === row)))
        const [, href, count] = numbers[i]
        expect(select(columns[key], row)).toEqual(expected)
        expect(+count.replace(',', '')).toBe(expected.length)
        expect(parseHash(columns, href || `#${key}/${row.toLowerCase()}`)).toEqual(href ? { key, row, filter: '' } : null)
        expect(Boolean(href)).toBe(expected.length > 0)
      })
    }
  })

  it('narrows a list down by gliders, transient group or class', () => {
    const c = columns['3-color']
    const complex = DATA['3-color'].filter((r) => r.class === 'Complex')
    for (const group of Object.values(GROUPS)) expect(select(c, 'Complex', group)).toEqual(codes(complex.filter((r) => r.transient_group === group)))
    expect(select(c, 'Complex', 'gliders')).toEqual(codes(complex.filter((r) => r.gliders === '1')))
    expect(select(c, 'Gliders', 'Chaotic')).toEqual(codes(DATA['3-color'].filter((r) => r.gliders === '1' && r.class === 'Chaotic')))
    expect(filters(c, 'Gliders').reduce((n, f) => n + f.count, 0)).toBe(select(c, 'Gliders').length)
    // A rule in which gliders survive is not Dead; two pairs that mostly freeze have some on the way.
    expect(filters(c, 'Dead')).toEqual([])
    expect(select(c, 'Fixed', 'gliders')).toEqual([705, 1665, 1865, 1977])
    for (const name of [...Object.values(CLASSES), 'Gliders', ...Object.values(GROUPS)]) expect(about[name]).toBeTruthy()
  })

  it('reads addresses, also wrong ones', () => {
    expect(parseHash(columns, '#3-color/complex/long')).toEqual({ key: '3-color', row: 'Complex', filter: 'long' })
    expect(parseHash(columns, '#3-color/gliders/chaotic')).toEqual({ key: '3-color', row: 'Gliders', filter: 'Chaotic' })
    expect(parseHash(columns, '#3-color/complex/nonsense')).toEqual({ key: '3-color', row: 'Complex', filter: '' })
    for (const hash of ['', '#', '#elementary-single/dead', '#elementary/undefined', '#toString/dead', '#3-color', '#3-color/stable', '#3-color/nonsense']) expect(parseHash(columns, hash)).toBeNull()
  })

  it('draws the first start of the class test, and the place of a glider for the glider test', () => {
    expect([ANALYSIS_DEFAULTS.width, ANALYSIS_DEFAULTS.height]).toEqual([WIDTH, HEIGHT])
    expect([GLIDERS_DEFAULTS.width, GLIDERS_DEFAULTS.height]).toEqual([WIDTH, GLIDERS_ROWS])
    for (const c of Object.values(columns)) {
      for (let code = 0; code < c.classes.length; code += c.states === 3 ? 23 : 3) {
        const run = evolveRows(parts(c, code), { width: WIDTH, height: HEIGHT, init: 'random' }).rows
        expect(text(picture(c, code).rows)).toEqual(text(run))
      }
      const drawn = select(c, 'Gliders').filter((code) => representative(c, code) === code)
      expect(select(c, 'Gliders').filter((code) => c.gliders[code] === 0)).toEqual(select(c, 'Gliders').filter((code) => !drawn.includes(code)))
      drawn.filter((_, i) => i % 5 === 0).forEach((code) => {
        const { hasGliders, foundAt } = detectGliders(parts(c, code), { ...GLIDERS_DEFAULTS, init: 'random' })
        expect([hasGliders, c.gliders[code]]).toEqual([true, [foundAt.start, foundAt.row, foundAt.cell]])
        const { from, rows: shown, mark } = picture(c, code, true)
        expect([mark.x, from + mark.y]).toEqual([foundAt.cell, foundAt.row])
        expect(mark.y >= ABOVE && mark.y < HEIGHT).toBe(true)
        const evolver = createEvolver(parts(c, code), { width: WIDTH, init: 'random', start: foundAt.start })
        for (let y = 0; y < from; y++) evolver.step()
        const run = [evolver.current]
        while (run.length < HEIGHT) run.push(evolver.step())
        expect(text(shown)).toEqual(text(run))
      })
    }
  })

  it('draws a family once, in the list of its smallest code', () => {
    for (const c of Object.values(columns)) {
      for (const row of [...Object.values(CLASSES), 'Gliders']) {
        const list = select(c, row)
        const drawn = list.filter((code) => representative(c, code) === code)
        const shown = drawn.flatMap((code) => [code, ...equivalents(c, code).map((e) => e.code)])
        expect(shown.sort((a, b) => a - b)).toEqual(list)
      }
    }
  })

  it('links open the rule, from the first row of the picture once it is drawn', () => {
    for (const c of Object.values(columns)) {
      const code = c.classes.length - 2
      const expected = { stateCount: c.states, neighborhood: c.cells, depth: 1, mode: c.local ? 'local' : 'totalistic', ...(c.local ? { localRule: codeToLocalRule(code, 2) } : { code }) }
      const open = (href) => parseShareLink(new URL(href, 'https://x/').hash)
      expect(open(link(c, code))).toMatchObject({ kind: 'ok', state: { ...expected, init: 'random' } })
      const [first] = picture(c, code).rows
      expect(open(link(c, code, first))).toMatchObject({ kind: 'ok', state: { ...expected, init: 'custom', seed: first.join(''), width: WIDTH, height: 300 } })
    }
  })
})
