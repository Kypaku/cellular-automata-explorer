// Exact geometry and SVG output of the basin field. The expected angles are worked out by hand
// from the rule in basinLayout.ts: a parent's sector is shared among children by their leaf counts.
import { describe, expect, it } from 'vitest'
import {
  BASIN_LAYOUT_MAX_STATES, layoutBasins, layoutRuleBasins, packBasins, ringStateToRow, toSVG, type BasinLayout,
} from '../../src/utils/ca03'

const GAP = 10
const PI = Math.PI

/** Asserts each state sits at its expected polar position around the basin's centre. */
function expectPolar(layout: BasinLayout, expected: Record<number, { angle: number; depth: number }>): void {
  const L = layout.cycle.length
  const R = (L * GAP) / (2 * PI)
  const byId = new Map(layout.nodes.map((node) => [node.id, node]))
  // The first cycle state lies at angle 0, which fixes the centre.
  const first = byId.get(layout.cycle[0])!
  const cx = first.x - R
  const cy = first.y
  for (const [id, { angle, depth }] of Object.entries(expected)) {
    const node = byId.get(+id)!
    const radius = R + depth * GAP
    expect(node.depth, `state ${id} depth`).toBe(depth)
    expect(node.x, `state ${id} x`).toBeCloseTo(cx + radius * Math.cos(angle), 9)
    expect(node.y, `state ${id} y`).toBeCloseTo(cy + radius * Math.sin(angle), 9)
  }
  expect(layout.nodes).toHaveLength(Object.keys(expected).length)
}

describe('layoutBasins geometry', () => {
  it('shares a sector by leaf count, not by the number of children', () => {
    // 0 is a fixed point; 1 carries three leaves and 2 carries one.
    const [layout] = layoutBasins(Int32Array.from([0, 0, 0, 1, 1, 1, 2]), { nodeGap: GAP })
    expectPolar(layout, {
      0: { angle: 0, depth: 0 },
      1: { angle: -PI / 4, depth: 1 },
      2: { angle: (3 * PI) / 4, depth: 1 },
      3: { angle: (-3 * PI) / 4, depth: 2 },
      4: { angle: -PI / 4, depth: 2 },
      5: { angle: PI / 4, depth: 2 },
      6: { angle: (3 * PI) / 4, depth: 2 },
    })
  })

  it('counts leaves through several levels, whatever the numbering of parents', () => {
    // Walking outwards visits 3, 5, 4, so the children of 5 are placed before those of 4.
    const [layout] = layoutBasins(Int32Array.from([0, 0, 0, 1, 2, 1, 5, 4]), { nodeGap: GAP })
    expectPolar(layout, {
      0: { angle: 0, depth: 0 },
      1: { angle: -PI / 3, depth: 1 },
      2: { angle: (2 * PI) / 3, depth: 1 },
      3: { angle: (-2 * PI) / 3, depth: 2 },
      5: { angle: 0, depth: 2 },
      4: { angle: (2 * PI) / 3, depth: 2 },
      6: { angle: 0, depth: 3 },
      7: { angle: (2 * PI) / 3, depth: 3 },
    })
  })

  it('spaces a cycle evenly and gives each state its own sector', () => {
    // Cycle 0 -> 1 -> 2 -> 0 with two children on 0 and one on 1.
    const [layout] = layoutBasins(Int32Array.from([1, 2, 0, 0, 0, 1]), { nodeGap: GAP })
    expect(layout.cycle).toEqual([0, 1, 2])
    expectPolar(layout, {
      0: { angle: 0, depth: 0 },
      1: { angle: (2 * PI) / 3, depth: 0 },
      2: { angle: (4 * PI) / 3, depth: 0 },
      3: { angle: -PI / 6, depth: 1 },
      4: { angle: PI / 6, depth: 1 },
      5: { angle: (2 * PI) / 3, depth: 1 },
    })
  })

  it('starts a cycle reached from a tree at its smallest state', () => {
    const layouts = layoutBasins(Int32Array.from([3, 2, 1, 2]))
    expect(layouts[0].cycle).toEqual([1, 2])
  })

  it('reports the exact extent of the basin', () => {
    const [layout] = layoutBasins(Int32Array.from([1, 0]), { nodeGap: GAP })
    const R = (2 * GAP) / (2 * PI)
    expect(layout.width).toBeCloseTo(2 * R, 9)
    expect(layout.height).toBeCloseTo(0, 9)
  })
})

describe('limits', () => {
  it('refuses a successor equal to the number of states, or below zero', () => {
    expect(() => layoutBasins(Int32Array.from([0, 2]))).toThrow(/next\[1\]/)
    expect(() => layoutBasins(Int32Array.from([-1, 0]))).toThrow(/next\[0\]/)
  })

  it('allows exactly 2^16 states', () => {
    expect(BASIN_LAYOUT_MAX_STATES).toBe(65536)
    expect(layoutBasins(new Int32Array(65536))).toHaveLength(1)
    const rule = { k: 2, n: 3, table: new Array<number>(8).fill(0) }
    expect(layoutRuleBasins(rule, 16)).toHaveLength(1)
    expect(() => layoutRuleBasins(rule, 17)).toThrow(/2\^16/)
  })

  it('converts ring states with cell 0 first', () => {
    expect(Array.from(ringStateToRow(5, 3, 3))).toEqual([2, 1, 0])
  })
})

describe('toSVG', () => {
  const box = (id: number, width = 20, height = 10): BasinLayout => ({
    cycle: [id],
    nodes: [{ id, x: 4.04, y: 6.06, depth: 0 }, { id: id + 1, x: 12.36, y: 2, depth: 1 }],
    edges: [[id + 1, id]],
    width,
    height,
  })

  it('writes exact coordinates, with cells sized by the largest basin', () => {
    const svg = toSVG([box(0), box(10, 8, 30), box(20)], { cols: 2, pad: 5, r: 2 })
    // A cell is (20 + 10) by (30 + 10); three layouts in two columns take two rows.
    expect(svg.split('\n')[0]).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80">')
    expect(svg).toContain('<line x1="17.4" y1="7" x2="9" y2="11.1" stroke="currentColor" stroke-opacity="0.5"/>')
    expect(svg).toContain('<circle cx="9" cy="11.1" r="3.6" fill="currentColor" opacity="1"></circle>')
    expect(svg).toContain('<circle cx="17.4" cy="7" r="2" fill="currentColor" opacity="0.9"></circle>')
    // The second layout starts one cell right, the third one cell down.
    expect(svg).toContain('<circle cx="39" cy="11.1" r="3.6"')
    expect(svg).toContain('<circle cx="9" cy="51.1" r="3.6"')
    expect(svg.split('\n').at(-1)).toBe('</svg>')
  })

  it('fades with depth, down to a floor', () => {
    const layout = (depth: number): BasinLayout => ({
      cycle: [0], nodes: [{ id: 0, x: 0, y: 0, depth }], edges: [], width: 0, height: 0,
    })
    const opacity = (depth: number) => /opacity="([\d.]+)"/.exec(toSVG([layout(depth)]))![1]
    expect(opacity(1)).toBe('0.9')
    expect(opacity(3)).toBe('0.6')
    expect(opacity(5)).toBe('0.4')
    expect(opacity(50)).toBe('0.3')
  })

  it('keeps a usable canvas for empty and zero-sized input', () => {
    expect(toSVG([], { cols: 2, pad: 5 }).split('\n')[0]).toContain('viewBox="0 0 22 11"')
    const point: BasinLayout = { cycle: [0], nodes: [{ id: 0, x: 0, y: 0, depth: 0 }], edges: [], width: 0, height: 0 }
    expect(toSVG([point], { cols: 1, pad: 5 }).split('\n')[0]).toContain('viewBox="0 0 11 11"')
  })

  it('uses the given colours and the default layout options', () => {
    const svg = toSVG([box(0)], { color: (depth) => `c${depth}` })
    expect(svg).toContain('stroke="c0"')
    expect(svg).toContain('fill="c1"')
    expect(svg.split('\n')[0]).toContain('viewBox="0 0 160 30"') // 4 columns of 20 + 2*10
  })
})

describe('packBasins limits', () => {
  it('does not let a box into a row without room for the gap', () => {
    const packed = packBasins([{ width: 100, height: 100 }, { width: 5, height: 5 }], 100, 1000, 10)
    expect(packed).toMatchObject({ width: 100, height: 115 })
    expect(packed.positions[1]).toEqual({ x: 0, y: 110 })
  })

  it('centres a shorter box in its row', () => {
    const packed = packBasins([{ width: 100, height: 100 }, { width: 20, height: 40 }], 1000, 100, 10)
    expect(packed.positions).toEqual([{ x: 0, y: 0 }, { x: 110, y: 30 }])
  })

  it('keeps the first arrangement when two reach the same scale', () => {
    const boxes = [{ width: 100, height: 100 }, { width: 100, height: 100 }]
    expect(packBasins(boxes, 1000, 1000, 10)).toMatchObject({ width: 100, height: 210 })
  })
})
