// scripts/equivalents.mjs: rules that are the same up to a mirror image or a swap of colours, and the
// dataset that tests one of each family.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { equivalents, representative } from '../scripts/equivalents.mjs'
import { turned } from '../scripts/dataset-page-client.js'
import { createEvolver } from '../src/utils/analysis/evolve'

const SPACES = [
  { file: 'elementary', init: 'random', states: 2, cells: 3, local: true, count: 256, families: 88 },
  { file: 'elementary', init: 'single', states: 2, cells: 3, local: true, count: 256, families: 160 },
  { file: 'totalistic-3color', init: 'random', states: 3, cells: 3, local: false, count: 2187, families: 1107 },
  { file: 'totalistic-2color-5cell', init: 'random', states: 2, cells: 5, local: false, count: 64, families: 36 },
]
const [ELEMENTARY, SINGLE, TOTALISTIC3, TOTALISTIC5] = SPACES
const codes = (space, code) => equivalents(space, code).map((e) => e.code)
const all = (space) => Array.from({ length: space.count }, (_, code) => code)

/** One step of the rule on a ring, straight from the definition of the code. */
function step({ states, cells, local }, code, row) {
  const reach = cells >> 1
  return row.map((_, x) => {
    let index = 0
    for (let d = -reach; d <= reach; d++) index = index * (local ? states : 1) + row[(x + d + row.length) % row.length]
    return Math.floor(code / states ** index) % states
  })
}

describe('equivalent rules', () => {
  it('knows the families of rule 110 and of code 1599', () => {
    expect(equivalents(ELEMENTARY, 110)).toEqual([
      { code: 124, mirrored: true, swapped: false },
      { code: 137, mirrored: false, swapped: true },
      { code: 193, mirrored: true, swapped: true },
    ])
    expect(codes(SINGLE, 110)).toEqual([124])
    expect(equivalents(TOTALISTIC3, 1599)).toEqual([{ code: 1635, mirrored: false, swapped: true }])
    expect(codes(ELEMENTARY, 204)).toEqual([])
  })

  it.each(SPACES)('$file, $init start: $families families, the same from each of their codes', (space) => {
    expect(all(space).filter((c) => representative(space, c) === c)).toHaveLength(space.families)
    for (const code of all(space)) {
      const family = [code, ...codes(space, code)].sort((a, b) => a - b)
      for (const other of family) expect([other, ...codes(space, other)].sort((a, b) => a - b)).toEqual(family)
    }
  })

  it.each(SPACES)('$file, $init start: a twin runs as the turned picture', (space) => {
    const evolver = createEvolver({ stateCount: space.states, mode: 'totalistic', code: 1, localRule: '', neighborhood: 3 }, { width: 41, init: 'random' })
    const row = Array.from(evolver.current)
    for (const code of all(space)) {
      const next = step(space, code, step(space, code, row))
      for (const turn of equivalents(space, code)) {
        const twin = step(space, turn.code, step(space, turn.code, turned(space, row, turn)))
        expect(twin).toEqual(turned(space, next, turn))
      }
    }
  })

  it.each(SPACES)('$file, $init start: the dataset gives a family one verdict', (space) => {
    const [head, ...lines] = readFileSync(new URL(`../data/rule-verdicts/${space.file}.csv`, import.meta.url), 'utf8').trim().split(/\r?\n/)
    const cols = head.split(',')
    const rows = lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v]))).filter((r) => r.init === space.init)
    const own = ['code', 'table', 'tested_code', 'symmetry', 'background_shift', 'glider_speed', 'url']
    rows.forEach((row, code) => {
      const main = rows[representative(space, code)]
      const turn = equivalents(space, +main.code).find((e) => e.code === code)
      expect([row.tested_code, row.symmetry]).toEqual([main.code, turn ? [turn.mirrored && 'mirror', turn.swapped && 'swap'].filter(Boolean).join('+') : ''])
      for (const c of cols) if (!own.includes(c)) expect([code, c, row[c]]).toEqual([code, c, main[c]])
      for (const c of ['background_shift', 'glider_speed']) expect(Number(row[c])).toBeCloseTo(turn?.mirrored ? -Number(main[c]) : Number(main[c]))
    })
  })
})
