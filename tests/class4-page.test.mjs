// public/class-4-candidates.html is written by scripts/class4-page.ts and committed. It must agree with the
// dataset it quotes, and its links must open exactly the pictures it shows.
import { readFileSync, readdirSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { parseShareLink } from '../src/utils/caShareLink'

const read = (f, enc = 'utf8') => readFileSync(new URL(`../${f}`, import.meta.url), enc)
const html = read('public/class-4-candidates.html')
const [head, ...lines] = read('data/rule-verdicts/totalistic-3color.csv').trim().split(/\r?\n/)
const cols = head.split(',')
const data = lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v])))
const long = data.filter((r) => r.transient_group === 'long')
const rule = (code) => data[code]
const num = (v) => Math.round(Number(v)).toLocaleString('en-US')
const state = (href) => {
  const parsed = parseShareLink(new URL(href.replaceAll('&amp;', '&'), 'https://x/').hash)
  expect(parsed.kind).toBe('ok')
  return parsed.state
}

/** Rows of a 2-bit palette PNG written by scripts/png.ts. */
function pixels(file) {
  const buf = read(file, null)
  const [w, h] = [buf.readUInt32BE(16), buf.readUInt32BE(20)]
  const at = buf.indexOf('IDAT')
  const raw = inflateSync(buf.subarray(at + 4, at + 4 + buf.readUInt32BE(at - 4)))
  const stride = Math.ceil(w / 4) + 1
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (raw[y * stride + 1 + (x >> 2)] >> (6 - 2 * (x & 3))) & 3).join(''))
}

function evolve({ code, seed, height }) {
  const out = [seed]
  while (out.length < height) {
    const r = out.at(-1)
    out.push([...r].map((c, i) => Math.floor(code / 3 ** (+c + +r.at(i - 1) + +r[(i + 1) % r.length])) % 3).join(''))
  }
  return out
}

describe('class 4 candidates page', () => {
  it('lists the long rules of the dataset with their tables and times', () => {
    const rows = [...html.matchAll(/<tr><th scope="row">(\d+)<\/th><td>(\d+)<\/td><td>([\d,]+)<\/td>/g)]
    expect(rows.map((m) => +m[1]).sort((a, b) => a - b)).toEqual(long.map((r) => +r.code))
    for (const [, code, table, steps] of rows) {
      expect([table, steps]).toEqual([rule(code).table, num(rule(code).transient)])
      expect(html).toContain(`<span id="code-${code}">${code}</span>`)
    }
    const index = [...html.matchAll(/<a href="#code-(\d+)">\1<\/a>/g)].map((m) => +m[1])
    expect(index).toEqual(long.map((r) => +r.code))
  })

  it('every rule has a link that runs it, twins from the color-swapped row', () => {
    const runs = [...html.matchAll(/<a href="([^"]+)">Run code (\d+)<\/a>/g)]
    expect(runs.map((m) => +m[2]).sort((a, b) => a - b)).toEqual(long.map((r) => +r.code))
    for (const [, href, code] of runs) expect(state(href)).toMatchObject({ stateCount: 3, mode: 'totalistic', code: +code, init: 'custom', width: 400, height: 300, depth: 1, neighborhood: 3 })
  })

  it('the pictures are what their links open, and the second continues the first', () => {
    const shown = [...html.matchAll(/<a href="([^"]+)"><img src="(class-4\/code-(\d+)-[^"]+)"/g)]
    expect(shown).toHaveLength(24)
    expect(readdirSync(new URL('../public/class-4/', import.meta.url)).filter((f) => f.startsWith('code-')).sort()).toEqual(shown.map((m) => m[2].slice(8)).sort())
    for (let i = 0; i < shown.length; i += 2) {
      const [early, late] = [state(shown[i][1]), state(shown[i + 1][1])]
      expect([early.code, late.code]).toEqual([+shown[i][3], +shown[i][3]])
      expect(pixels(`public/${shown[i][2]}`)).toEqual(evolve(early))
      expect(pixels(`public/${shown[i + 1][2]}`)).toEqual(evolve(late))
      const run = evolve({ ...early, height: 1301 })
      expect(run[1000]).toBe(late.seed)
      expect(new Set(run).size).toBe(run.length)
    }
  })

  it('what it says about Wolfram’s examples follows from the dataset', () => {
    const codes = (re) => html.match(re)[1].match(/\d+/g).map(Number)
    const here = codes(/Four of them are here: ([^.]*)\./)
    const short = codes(/<li>([^<]*) were called complex/)
    const steep = codes(/<li>(\d+) was called complex/)
    const other = codes(/<li>([^<]*) did not pass/)
    expect([...here, ...short, ...steep, ...other].sort((a, b) => a - b)).toEqual([357, 438, 600, 792, 924, 1038, 1041, 1086, 1329, 1572, 1599, 1635, 1662, 1815, 2007, 2049])
    for (const c of here) expect(rule(c).transient_group).toBe('long')
    for (const c of short) {
      expect(rule(c).transient_group).toBe('short')
      expect(+rule(c).transient).toBeGreaterThan(200)
      expect(+rule(c).transient).toBeLessThan(630)
    }
    for (const c of steep) expect(rule(c).transient_group).toBe('steep')
    for (const c of other) expect(rule(c).class).not.toBe('Complex')
    expect(html).toContain(`called ${data.filter((r) => r.class === 'Complex').length} of them complex`)
  })
})
