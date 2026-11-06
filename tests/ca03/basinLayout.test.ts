import { describe, expect, it } from 'vitest'
import {
  packBasins,
  basins, formatRingState, layoutBasins, layoutRuleBasins, ringGraph, ringStateToRow, stepIndex, toSVG,
} from '../../src/utils/ca03'

const eca = (c: number) => ({ k: 2, n: 3, table: Array.from({ length: 8 }, (_, p) => (c >> p) & 1) })
// Brute force with a centered ring window; the left cell is the most significant bit of the table index.
const ecaNext = (c: number, L: number) => Int32Array.from({ length: 1 << L }, (_, s) => {
  let o = 0
  for (let j = 0; j < L; j++) {
    const a = (s >> ((j + L - 1) % L)) & 1, b = (s >> j) & 1, d = (s >> ((j + 1) % L)) & 1
    o |= ((c >> (4 * a + 2 * b + d)) & 1) << j
  }
  return o
})
const depthOf = (next: Int32Array) => { // distance to the cycle by brute force
  const N = next.length, onCyc = new Uint8Array(N)
  for (let s = 0; s < N; s++) { let u = s; for (let i = 0; i < N; i++) u = next[u]; onCyc[u] = 1 }
  for (let s = 0; s < N; s++) if (onCyc[s]) { let u = next[s]; while (u !== s) { onCyc[u] = 1; u = next[u] } }
  return Int32Array.from({ length: N }, (_, s) => { let d = 0, u = s; while (!onCyc[u]) { u = next[u]; d++ } return d })
}

describe('basinLayout', () => {
  for (const c of [110, 30, 54, 90, 184]) it(`rule ${c}, L = 8: cover, edges, depths, bounds, order`, () => {
    const next = ecaNext(c, 8), dep = depthOf(next), bs = layoutBasins(next, { maxBasins: 1000, nodeGap: 10 })
    const seen = new Set<number>()
    for (const b of bs) {
      expect(b.edges.length).toBe(b.nodes.length)
      for (const [v, w] of b.edges) expect(next[v]).toBe(w)
      for (const nd of b.nodes) {
        expect(seen.has(nd.id)).toBe(false); seen.add(nd.id)
        expect(nd.depth).toBe(dep[nd.id])
        expect(Number.isFinite(nd.x) && Number.isFinite(nd.y)).toBe(true)
        expect(nd.x).toBeGreaterThanOrEqual(-1e-9); expect(nd.y).toBeGreaterThanOrEqual(-1e-9)
        expect(nd.x).toBeLessThanOrEqual(b.width + 1e-9); expect(nd.y).toBeLessThanOrEqual(b.height + 1e-9)
      }
      expect(Math.min(...b.nodes.map((n) => n.x))).toBeCloseTo(0); expect(Math.min(...b.nodes.map((n) => n.y))).toBeCloseTo(0)
      for (let i = 0; i < b.cycle.length; i++) expect(next[b.cycle[i]]).toBe(b.cycle[(i + 1) % b.cycle.length])
      if (b.cycle.length >= 2) { // the centre is the centroid of the regular cycle polygon
        const pos = new Map(b.nodes.map((n) => [n.id, n]))
        const cx = b.cycle.reduce((s, v) => s + pos.get(v)!.x, 0) / b.cycle.length, cy = b.cycle.reduce((s, v) => s + pos.get(v)!.y, 0) / b.cycle.length
        const R = Math.max(1, b.cycle.length) * 10 / (2 * Math.PI)
        for (const nd of b.nodes) expect(Math.hypot(nd.x - cx, nd.y - cy)).toBeCloseTo(R + nd.depth * 10, 5)
      }
    }
    expect(seen.size).toBe(256)
    for (let i = 1; i < bs.length; i++) expect(bs[i - 1].nodes.length).toBeGreaterThanOrEqual(bs[i].nodes.length)
  })

  it('agrees with basins(): same cycles, sizes and order on the centered ring', () => {
    for (const c of [30, 54, 90, 110, 150, 170, 184, 204]) for (const L of [3, 6, 9]) {
      const rule = eca(c)
      expect(Array.from(ringGraph(rule, L))).toEqual(Array.from(ecaNext(c, L)))
      const expected = basins(rule, L)
      const got = layoutRuleBasins(rule, L, { maxBasins: 10000 })
      expect(got.map((b) => b.cycle)).toEqual(expected.map((b) => b.cycle))
      expect(got.map((b) => b.nodes.length)).toEqual(expected.map((b) => b.size))
      expect(got.map((b) => Math.max(...b.nodes.map((n) => n.depth)))).toEqual(expected.map((b) => b.maxTransient))
    }
  })

  it('centered window: 204 is the identity, 170 copies the right neighbour', () => {
    const fixed = layoutRuleBasins(eca(204), 5, { maxBasins: 100 })
    expect(fixed.length).toBe(32)
    expect(fixed.every((b) => b.cycle.length === 1)).toBe(true)
    const row = ringStateToRow(stepIndex(eca(170), 5, 0b00010), 2, 5) // cell 1 set
    expect(Array.from(row)).toEqual([1, 0, 0, 0, 0])
  })

  it('ring states read with cell 0 on the left', () => {
    expect(formatRingState(0b00011, 2, 5)).toBe('11000')
    expect(formatRingState(5, 3, 3)).toBe('210')
    expect(formatRingState(35, 36, 2)).toBe('z0')
  })

  it('maxBasins default 16 and limit', () => {
    const next = Int32Array.from({ length: 40 }, (_, i) => i) // 40 fixed points
    expect(layoutBasins(next).length).toBe(16); expect(layoutBasins(next, { maxBasins: 3 }).length).toBe(3)
    expect(layoutBasins(next, { maxBasins: 3 }).map((b) => b.cycle[0])).toEqual([0, 1, 2])
  })

  it('refuses malformed and oversized graphs', () => {
    expect(() => layoutBasins(Int32Array.from([0, 5]))).toThrow(RangeError)
    expect(() => layoutBasins(new Int32Array((1 << 16) + 1))).toThrow(/2\^16/)
    expect(() => layoutRuleBasins(eca(110), 17)).toThrow(/2\^16/)
  })

  it('long chain 65536 without stack overflow, fast', () => {
    const N = 1 << 16, next = Int32Array.from({ length: N }, (_, i) => (i === 0 ? 0 : i - 1))
    const t = Date.now(), [b] = layoutBasins(next, { nodeGap: 1 })
    expect(Date.now() - t).toBeLessThan(3000)
    expect(b.nodes.length).toBe(N); expect(b.nodes[N - 1].depth).toBe(N - 1)
  })

  it('random functional graph 65536', () => {
    let seed = 1; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648)
    const N = 1 << 16, next = Int32Array.from({ length: N }, () => rnd() % N)
    const bs = layoutBasins(next, { maxBasins: 100000 })
    expect(bs.reduce((s, b) => s + b.nodes.length, 0)).toBe(N)
  })

  it('SVG: one circle per node, escaped labels, rounded numbers', () => {
    const bs = layoutBasins(ecaNext(110, 6), { maxBasins: 50 })
    const svg = toSVG(bs, { label: (id) => `<s"${id}"&>` })
    expect(svg.startsWith('<svg')).toBe(true); expect(svg.trim().endsWith('</svg>')).toBe(true)
    expect((svg.match(/<circle/g) ?? []).length).toBe(bs.reduce((s, b) => s + b.nodes.length, 0))
    expect(svg).not.toMatch(/<s"/); expect(svg).toContain('&lt;s&quot;')
    expect(svg).not.toMatch(/\d\.\d\d/)
    expect(svg).toContain('currentColor')
  })
})

describe('packBasins', () => {
  const overlaps = (a: { x: number; y: number }, s: { width: number; height: number }, b: { x: number; y: number }, u: { width: number; height: number }) =>
    a.x < b.x + u.width && b.x < a.x + s.width && a.y < b.y + u.height && b.y < a.y + s.height

  it('keeps the order, leaves no overlap, stays inside its reported size', () => {
    const boxes = [
      { width: 400, height: 400 }, { width: 400, height: 400 }, { width: 120, height: 150 },
      { width: 60, height: 60 }, { width: 50, height: 30 }, { width: 50, height: 30 },
    ]
    for (const [w, h] of [[900, 400], [300, 700], [1600, 200]]) {
      const packed = packBasins(boxes, w, h, 10)
      expect(packed.positions).toHaveLength(boxes.length)
      packed.positions.forEach((p, i) => {
        expect(p.x + boxes[i].width).toBeLessThanOrEqual(packed.width)
        expect(p.y + boxes[i].height).toBeLessThanOrEqual(packed.height)
        for (let j = i + 1; j < boxes.length; j++) expect(overlaps(p, boxes[i], packed.positions[j], boxes[j])).toBe(false)
      })
    }
  })

  it('a small basin does not cost the room of the largest one', () => {
    const boxes = [{ width: 400, height: 400 }, { width: 20, height: 20 }, { width: 20, height: 20 }]
    const packed = packBasins(boxes, 800, 400, 10)
    expect(packed.height).toBe(400)
    expect(packed.width).toBe(460)
  })

  it('wraps into a tall window', () => {
    const boxes = [{ width: 100, height: 100 }, { width: 100, height: 100 }]
    expect(packBasins(boxes, 100, 400, 10)).toMatchObject({ width: 100, height: 210 })
    expect(packBasins(boxes, 400, 100, 10)).toMatchObject({ width: 210, height: 100 })
  })

  it('handles an empty list', () => {
    expect(packBasins([], 100, 100)).toEqual({ positions: [], width: 0, height: 0 })
  })
})
