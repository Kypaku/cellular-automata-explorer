// data/rule-verdicts/: the hand-written README must quote the counts the CSV files hold,
// and scripts/zenodo-dataset.mjs must describe them correctly. The files themselves are
// written by `npm run dataset` (deterministic, ~4 min, not run here).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { elementaryRepresentatives, parseTransients, summarize } from '../scripts/transients.mjs'
import { TITLE, countClasses, countLong, datasetMetadata } from '../scripts/zenodo-dataset.mjs'

const dir = new URL('../data/rule-verdicts/', import.meta.url)
const read = (f) => readFileSync(new URL(f, dir), 'utf8')
const FILES = ['elementary.csv', 'totalistic-3color.csv', 'totalistic-2color-5cell.csv']
const counts = Object.fromEntries(FILES.map((f) => [f, countClasses(read(f))]))

describe('rule-verdicts dataset', () => {
  it('covers every rule of each space once per start', () => {
    expect(counts['elementary.csv'].random.rules).toBe(256)
    expect(counts['elementary.csv'].single.rules).toBe(256)
    expect(counts['totalistic-3color.csv'].random.rules).toBe(2187)
    expect(counts['totalistic-2color-5cell.csv'].random.rules).toBe(64)
    for (const f of FILES) {
      const keys = read(f).trim().split(/\r?\n/).slice(1).map((l) => l.split(',').slice(0, 2).join('/'))
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it('writes the code in base k with the highest entry first', () => {
    const row = (f, code, init = 'random') => read(f).split('\n').find((l) => l.startsWith(`${code},${init},`)).split(',')
    expect(row('elementary.csv', 110)[2]).toBe('01101110')
    expect(row('elementary.csv', 30)[2]).toBe('00011110')
    expect(row('totalistic-3color.csv', 1599)[2]).toBe('2012020')
    expect(row('totalistic-2color-5cell.csv', 63)[2]).toBe('111111')
    expect(row('elementary.csv', 110).at(-1)).toBe(
      'https://kypaku.github.io/pages/ca2026/#v=1&s=2&m=local&r=110&n=3&d=1&init=random',
    )
  })

  it('README quotes the counts of the CSV files', () => {
    const readme = read('README.md')
    const table = {
      'elementary, random': counts['elementary.csv'].random,
      'elementary, single cell': counts['elementary.csv'].single,
      '3-colour totalistic, random': counts['totalistic-3color.csv'].random,
      '2-colour 5-cell totalistic, random': counts['totalistic-2color-5cell.csv'].random,
    }
    for (const [label, c] of Object.entries(table)) {
      const cells = ['Dead', 'Fixed', 'Periodic', 'Stable', 'Chaotic', 'Complex', 'Undefined'].map((k) => c[k] || 0)
      expect(readme).toContain(`| ${label} | ${[...cells, c.gliders].join(' | ')} |`)
    }
    expect(readme).toContain(`all ${counts['totalistic-3color.csv'].random.Complex} 3-colour rules classed \`Complex\``)
  })

  it('every Complex 3-colour rule, and no other, carries the summary of its transients', () => {
    const measured = parseTransients(read('transients.csv'))
    const [head, ...lines] = read('totalistic-3color.csv').trim().split('\n')
    const cols = head.split(',')
    const groups = {}
    for (const line of lines) {
      const f = Object.fromEntries(line.split(',').map((v, i) => [cols[i], v]))
      const rows = measured[`totalistic-3color/${f.code}`]
      expect(Boolean(rows)).toBe(f.class === 'Complex')
      if (!rows) {
        expect([f.transient_cells, f.transient, f.transient_growth, f.transient_group]).toEqual(['', '', '', ''])
        continue
      }
      const s = summarize(rows)
      expect([Number(f.transient_cells), Number(f.transient), f.transient_group]).toEqual([s.cells, s.transient, s.group])
      ;(groups[s.group] ||= []).push(Number(f.code))
    }
    const readme = read('README.md')
    for (const [group, codes] of Object.entries(groups)) expect(readme).toContain(`| \`${group}\` | ${codes.length} |`)
    expect(countLong(read('totalistic-3color.csv'))).toBe(groups.long.length)
    // A colour swap is the same rule, so measured twins must land in one group.
    const twin = (c) => parseInt([...c.toString(3).padStart(7, '0')].reverse().map((d) => 2 - d).join(''), 3)
    const groupOf = Object.fromEntries(Object.entries(groups).flatMap(([g, codes]) => codes.map((c) => [c, g])))
    for (const c of Object.keys(groupOf).map(Number)) if (groupOf[twin(c)]) expect([c, groupOf[c]]).toEqual([c, groupOf[twin(c)]])
    const listed = readme.match(/The 22 `long` rules[^:]*: ([^.]*)\./)[1].match(/\d+/g).map(Number)
    expect(listed.sort((a, b) => a - b)).toEqual(groups.long)
  })

  it('transients of the elementary rules: 110 is the only long one', () => {
    const codes = elementaryRepresentatives()
    expect(codes).toHaveLength(88)
    const measured = parseTransients(read('transients.csv'))
    expect(codes.filter((c) => summarize(measured[`elementary/${c}`]).group === 'long')).toEqual([110])
  })

  it('groups transients by growth and length', () => {
    const rows = (f, sizes = [50, 100, 200, 400]) => sizes.map((cells) => ({ cells, starts: 400, unfinished: 0, transient: f(cells), se: 1 }))
    expect(summarize(rows((n) => n * 10))).toMatchObject({ cells: 400, transient: 4000, group: 'long' })
    expect(summarize(rows((n) => n * 10)).growth).toBeCloseTo(1)
    expect(summarize(rows((n) => n * 2)).group).toBe('short')
    expect(summarize(rows((n) => n ** 2)).group).toBe('steep')
    expect(summarize(rows((n) => n * 2, [50, 100, 200])).group).toBe('unresolved')
    expect(summarize(rows((n) => n * 100, [50])).group).toBe('steep')
    // A ring with more than 5 % of unfinished starts does not count.
    const cut = [...rows((n) => n * 10, [50, 100, 200, 300]), { cells: 400, starts: 100, unfinished: 6, transient: 9, se: 1 }]
    expect(summarize(cut)).toMatchObject({ cells: 300, group: 'unresolved' })
    expect(summarize([{ cells: 10, starts: 5, unfinished: 5, transient: null, se: null }])).toMatchObject({ cells: null, group: 'unresolved' })
  })

  it('builds Zenodo metadata for a dataset derived from the software version', () => {
    const m = datasetMetadata({
      version: '0.4.0',
      commit: 'abcdef1234567890',
      date: '2026-12-10',
      software: { creators: [{ name: 'Lee, Ann' }] },
      softwareVersionDoi: '10.5281/zenodo.1',
      repo: 'https://github.com/x/y',
      site: 'https://x.example/',
      counts,
      longCount: 22,
    })
    expect(m).toMatchObject({ upload_type: 'dataset', title: TITLE, license: 'cc-by-4.0', version: '0.4.0' })
    expect(m.related_identifiers).toEqual([
      { identifier: '10.5281/zenodo.1', relation: 'isDerivedFrom', resource_type: 'software', scheme: 'doi' },
      { identifier: 'https://github.com/x/y/tree/abcdef1234567890/data/rule-verdicts', relation: 'isSupplementTo', resource_type: 'dataset', scheme: 'url' },
      { identifier: 'https://x.example/dataset.html', relation: 'isSourceOf', resource_type: 'other', scheme: 'url' },
    ])
    expect(m.description).toContain('<td>3-colour totalistic (3 cells), random</td><td>2187</td>')
    expect(m.description).toContain('/tree/abcdef1234567890">abcdef1</a>')
  })
})
