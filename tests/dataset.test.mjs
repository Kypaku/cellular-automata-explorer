// data/rule-verdicts/: the hand-written README must quote the counts the CSV files hold,
// and scripts/zenodo-dataset.mjs must describe them correctly. The files themselves are
// written by `npm run dataset` (deterministic, ~10 s, not run here).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TITLE, countClasses, datasetMetadata } from '../scripts/zenodo-dataset.mjs'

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
    })
    expect(m).toMatchObject({ upload_type: 'dataset', title: TITLE, license: 'cc-by-4.0', version: '0.4.0' })
    expect(m.related_identifiers).toEqual([
      { identifier: '10.5281/zenodo.1', relation: 'isDerivedFrom', resource_type: 'software', scheme: 'doi' },
      { identifier: 'https://github.com/x/y/tree/abcdef1234567890/data/rule-verdicts', relation: 'isSupplementTo', resource_type: 'dataset', scheme: 'url' },
    ])
    expect(m.description).toContain('<td>3-colour totalistic (3 cells), random</td><td>2187</td>')
    expect(m.description).toContain('/tree/abcdef1234567890">abcdef1</a>')
  })
})
