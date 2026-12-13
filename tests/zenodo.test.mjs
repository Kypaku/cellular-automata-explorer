// scripts/zenodo.mjs: Zenodo metadata comes from CITATION.cff, read without a YAML library.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { clearDraft, conceptId, isDraft, parseCitation, zenodoMetadata } from '../scripts/zenodo.mjs'

const sample = `cff-version: 1.2.0
title: "My Tool"
abstract: >-
  First line
  second line.
authors:
  - given-names: Ann
    family-names: Lee
  - given-names: Bo
    family-names: Kim
version: 1.2.3
date-released: "2026-01-02"
license: MIT
repository-code: "https://github.com/x/y"
keywords:
  - one
  - two words
doi: 10.5281/zenodo.123
`

describe('CITATION.cff for Zenodo', () => {
  it('reads scalars, the folded abstract and both kinds of lists', () => {
    const cff = parseCitation(sample)
    expect(cff.title).toBe('My Tool')
    expect(cff.abstract).toBe('First line second line.')
    expect(cff.authors).toEqual([
      { 'given-names': 'Ann', 'family-names': 'Lee' },
      { 'given-names': 'Bo', 'family-names': 'Kim' },
    ])
    expect(cff.keywords).toEqual(['one', 'two words'])
    expect(cff['date-released']).toBe('2026-01-02')
    expect(conceptId(cff)).toBe('123')
    expect(conceptId({})).toBe(null)
  })

  it('maps it to deposit metadata', () => {
    const m = zenodoMetadata(parseCitation(sample), '1.2.3', '2026-01-02')
    expect(m).toMatchObject({
      upload_type: 'software',
      title: 'My Tool',
      creators: [{ name: 'Lee, Ann' }, { name: 'Kim, Bo' }],
      version: '1.2.3',
      publication_date: '2026-01-02',
      license: 'mit',
      keywords: ['one', 'two words'],
    })
    expect(m.related_identifiers[0].identifier).toBe('https://github.com/x/y/tree/v1.2.3')
  })

  it("reads this repository's CITATION.cff", () => {
    const cff = parseCitation(readFileSync(new URL('../CITATION.cff', import.meta.url), 'utf8'))
    expect(cff.title).toMatch(/CA2026/)
    expect(cff.authors.length).toBeGreaterThan(0)
    expect(cff.authors[0]['family-names']).toBeTruthy()
    expect(cff.keywords.length).toBeGreaterThan(0)
  })
})

describe('drafts', () => {
  const files = [{ id: 'a' }, { id: 'b' }]

  it('empties a draft', async () => {
    const calls = []
    await clearDraft(async (...a) => calls.push(a), { id: 7, state: 'unsubmitted', submitted: false, files })
    expect(calls).toEqual([
      ['DELETE', '/deposit/depositions/7/files/a'],
      ['DELETE', '/deposit/depositions/7/files/b'],
    ])
  })

  it('never touches the files of a published record', async () => {
    const published = { id: 8, state: 'done', submitted: true, files }
    const calls = []
    expect(isDraft(published)).toBe(false)
    await expect(clearDraft(async (...a) => calls.push(a), published)).rejects.toThrow(/published record/)
    expect(calls).toEqual([])
  })
})
