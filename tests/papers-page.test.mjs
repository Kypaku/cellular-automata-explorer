// public/papers.html and its PNGs are generated from scripts/papers-data.ts. This test
// recomputes first rows and diagrams without using the generator or evolution module.
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { JOURNALS, QUESTIONS } from '../scripts/papers-data'
import { SUMMARIES } from '../scripts/paper-summaries'
import { codeToLocalRule, totalisticTable } from '../src/utils/caMath'
import { parseShareLink } from '../src/utils/caShareLink'

const read = (file, encoding = 'utf8') => readFileSync(new URL(`../${file}`, import.meta.url), encoding)
const html = read('public/papers.html').replaceAll('\r\n', '\n')
const WIDTH = 400
const HEIGHT = 200
const papers = QUESTIONS.flatMap((question) => question.papers)

function article(id) {
  const match = html.match(new RegExp(`<article id="${id}"([\\s\\S]*?)<\\/article>`))
  if (!match) throw new Error(`missing article ${id}`)
  return match[1]
}

function randomRow(seed, states) {
  let a = seed >>> 0
  return Array.from({ length: WIDTH }, () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let value = Math.imul(a ^ (a >>> 15), 1 | a)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return String(Math.floor((((value ^ (value >>> 14)) >>> 0) / 4294967296) * states))
  }).join('')
}

function expectedRow(run) {
  if ('random' in run.row) return randomRow(run.row.random, run.states)
  const row = run.row.background.repeat(Math.ceil(WIDTH / run.row.background.length)).slice(0, WIDTH).split('')
  const start = Math.floor((WIDTH - run.row.core.length) / (2 * run.row.background.length)) * run.row.background.length
  row.splice(start, run.row.core.length, ...run.row.core)
  return row.join('')
}

function state(href) {
  const parsed = parseShareLink(new URL(href.replaceAll('&amp;', '&'), 'https://x/').hash)
  expect(parsed.kind).toBe('ok')
  return parsed.state
}

function pixels(file) {
  const buffer = read(file, null)
  expect([buffer.readUInt32BE(16), buffer.readUInt32BE(20)]).toEqual([WIDTH, HEIGHT])
  const at = buffer.indexOf('IDAT')
  const raw = inflateSync(buffer.subarray(at + 4, at + 4 + buffer.readUInt32BE(at - 4)))
  const stride = Math.ceil(WIDTH / 4) + 1
  return Array.from({ length: HEIGHT }, (_, y) =>
    Array.from({ length: WIDTH }, (_, x) => (raw[y * stride + 1 + (x >> 2)] >> (6 - 2 * (x & 3))) & 3).join(''))
}

function evolve(linkState) {
  const rows = [linkState.seed]
  const sumTable = linkState.mode === 'totalistic'
    ? totalisticTable(linkState.code, linkState.stateCount, linkState.neighborhood, linkState.depth, linkState.totalisticRule)
    : null
  const radius = (linkState.neighborhood - 1) / 2
  while (rows.length < HEIGHT) {
    const previous = rows.at(-1)
    let next = ''
    for (let x = 0; x < WIDTH; x++) {
      const cells = Array.from({ length: linkState.neighborhood }, (_, i) => +previous[(x - radius + i + WIDTH) % WIDTH])
      next += sumTable
        ? sumTable[cells.reduce((sum, cell) => sum + cell, 0)]
        : linkState.localRule[parseInt(cells.join(''), linkState.stateCount)]
    }
    rows.push(next)
  }
  return rows
}

describe('papers page', () => {
  it('contains every question and paper once, with unique ids and source text', () => {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])
    expect(new Set(ids).size).toBe(ids.length)
    expect(html).toContain(`These ${papers.length} papers`)
    for (const question of QUESTIONS) {
      expect(html).toContain(`<section id="${question.id}">`)
      expect(html).toContain(`<h2>${question.title}</h2>`)
      expect(article(question.papers[0].id)).toBeTruthy()
      for (const paper of question.papers) {
        const body = article(paper.id)
        expect(body).toContain(`<h3>${paper.title}</h3>`)
        expect(body).toContain(paper.authors)
        expect(body).toContain(String(paper.year))
        expect(body).toContain(paper.where)
        expect(body).toContain(paper.text.replace(/\n\s+/g, '\n              '))
        if (paper.free) expect(body).toContain(`href="${paper.free}"`)
        if (paper.doi) expect(body).toContain(`https://doi.org/${encodeURIComponent(paper.doi)}`)
      }
    }
  })

  it('has one contents entry for every question, paper and journal in page order', () => {
    const contents = html.match(/<nav class="contents-panel"[\s\S]*?<\/nav>/)?.[0]
    expect(contents).toBeTruthy()
    const entries = [...contents.matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)]
      .map(([, id, label]) => ({ id, label: label.replaceAll('&amp;', '&') }))
    const expected = QUESTIONS.flatMap((question) => [
      { id: question.id, label: question.title },
      ...question.papers.map(({ id }) => ({ id, label: {
        'wolfram-1984': 'Wolfram 1984',
        'culik-yu-1988': 'Culik & Yu 1988',
        'li-packard-1990': 'Li & Packard 1990',
        'martinez-2013': 'Martínez 2013',
        'vispoel-2022': 'Vispoel et al. 2022',
        'wuensche-1999': 'Wuensche 1999',
        'zenil-2013': 'Zenil 2013',
        'vispoel-2023': 'Vispoel et al. 2023',
        'rollier-2025': 'Rollier et al. 2025',
        'boccara-1991': 'Boccara et al. 1991',
        'hanson-crutchfield-1997': 'Hanson & Crutchfield 1997',
        'martinez-2012': 'Martínez et al. 2012',
        'sabrie-torma-2026': 'Sabrié & Törmä 2026',
        'langton-1990': 'Langton 1990',
        'hudcova-mikolov-2021': 'Hudcová & Mikolov 2021',
        'lei-2016': 'Lei 2016',
        'lindgren-nordahl-1990': 'Lindgren & Nordahl 1990',
        'cook-2004': 'Cook 2004',
        'neary-woods-2006': 'Neary & Woods 2006',
        'ollinger-richard-2009': 'Ollinger & Richard 2009',
      }[id] })),
    ]).concat(
      { id: 'journals', label: 'Journals' },
      ...JOURNALS.map(({ id, title }) => ({ id, label: title })),
    )
    expect(entries).toEqual(expected)
    expect(new Set(entries.map(({ label }) => label)).size).toBe(entries.length)
    expect(new Set(entries.map(({ id }) => id)).size).toBe(entries.length)
    for (const { id } of entries) expect(html).toContain(` id="${id}"`)
  })

  it('puts the checked summaries in closed blocks in the right papers', () => {
    const withSummaries = papers
      .filter(({ id }) => article(id).includes('<details class="paper-summary">'))
      .map(({ id }) => id)
    expect([...withSummaries].sort()).toEqual(Object.keys(SUMMARIES).sort())
    for (const [id, summary] of Object.entries(SUMMARIES)) {
      const body = article(id)
      expect(body).toContain('<details class="paper-summary">')
      expect(body).not.toContain('<details open')
      expect(body).toContain('<summary>Summary</summary>')
      expect(body).toContain(`<strong>Question.</strong> ${summary.question}`)
      expect(body).toContain(`<strong>Method.</strong> ${summary.method}`)
      expect(body).toContain(`<strong>Result.</strong> ${summary.result}`)
      expect(body).toContain(`<strong>Not settled.</strong> ${summary.open}`)
      expect(body).toContain('Our summary, not the authors’ text.')
    }
    expect(html.match(/<details class="paper-summary">/g)).toHaveLength(Object.keys(SUMMARIES).length)
  })

  it('describes the journals and lists their papers from this page', () => {
    expect(html).toContain('<a href="#journals">Journals</a>')
    const listed = Object.fromEntries(JOURNALS.map((journal) => {
      const body = article(journal.id)
      expect(body).toContain(`<h3>${journal.title}</h3>`)
      expect(body).toContain(journal.text.replace(/\n\s+/g, '\n            '))
      for (const { label, href } of journal.links) expect(body).toContain(`<a href="${href}">${label}</a>`)
      return [journal.id, [...body.matchAll(/href="#([^"]+)"/g)].map((match) => match[1])]
    }))
    expect(listed).toEqual({
      'complex-systems': ['culik-yu-1988', 'li-packard-1990', 'martinez-2012', 'lei-2016', 'lindgren-nordahl-1990', 'cook-2004'],
      'journal-of-cellular-automata': ['martinez-2013'],
    })
  })

  it('every run opens the stated rule, neighborhood and deterministic first row', () => {
    for (const paper of papers) {
      const body = article(paper.id)
      for (const run of paper.runs ?? []) {
        const link = body.match(new RegExp(`<a href="([^"]+)">${run.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<\\/a>`))
        expect(link, `${paper.id}: ${run.label}`).not.toBeNull()
        const parsed = state(link[1])
        expect(parsed).toMatchObject({
          stateCount: run.states,
          mode: run.mode,
          neighborhood: run.neighborhood ?? 3,
          depth: 1,
          init: 'custom',
          width: WIDTH,
          height: HEIGHT,
          seed: expectedRow(run),
          noise: 0,
        })
        if (run.mode === 'local') {
          const expected = typeof run.rule === 'number'
            ? codeToLocalRule(run.rule, run.states, run.neighborhood)
            : run.rule.padEnd(run.states ** (run.neighborhood ?? 3), '0')
          expect(parsed.localRule).toBe(expected)
        } else {
          expect(parsed.code).toBe(run.rule)
        }
      }
    }
  })

  it('every picture is exactly the evolution opened by its link', () => {
    const shown = [...html.matchAll(/<a href="([^"]+)"><img src="(papers\/[^"]+\.png)"[^>]*alt="([^"]+)">/g)]
    const pictures = papers.filter((paper) => paper.runs?.some((run) => run.picture))
    expect(shown).toHaveLength(pictures.length)
    for (const [, href, file, alt] of shown) {
      const parsed = state(href)
      const run = papers.flatMap((paper) => paper.runs ?? []).find((candidate) => candidate.picture && candidate.alt === alt)
      expect(run).toBeTruthy()
      expect(file).toMatch(/^papers\/[^/]+\.png$/)
      expect(pixels(`public/${file}`)).toEqual(evolve(parsed))
    }
    const preview = read('public/papers/preview.png', null)
    expect([preview.readUInt32BE(16), preview.readUInt32BE(20)]).toEqual([1200, 630])
  })
})
