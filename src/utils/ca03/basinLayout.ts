// Basin field layout of a functional graph (after Wuensche's DDLab): the cycle sits
// evenly on a circle, preimage trees fan outwards. Pure math and strings, no DOM.
// Ring index = sum(x_j*k^j), the same as in basins.ts: cell 0 is the LEAST significant.

import { ringGraph } from './basins'
import type { CARule } from './rule'

export interface BasinNode {
  id: number
  x: number
  y: number
  depth: number
}

export interface BasinLayout {
  /** Cycle states in traversal order, starting from the smallest index (as in basins). */
  cycle: number[]
  nodes: BasinNode[]
  edges: Array<[number, number]>
  width: number
  height: number
}

export interface BasinLayoutOptions {
  maxBasins?: number
  nodeGap?: number
}

/** Above this many states the fan layout stops being useful and costs too much. */
export const BASIN_LAYOUT_MAX_STATES = 1 << 16

const TAU = 2 * Math.PI

/** Lays out the largest basins of `next`; ordered like basins(): size, then smallest cycle state. */
export function layoutBasins(next: Int32Array, opts?: BasinLayoutOptions): BasinLayout[] {
  const N = next.length
  if (N > BASIN_LAYOUT_MAX_STATES) throw new RangeError(`layoutBasins: ${N} states exceed 2^16`)
  for (let v = 0; v < N; v++) {
    if (next[v] < 0 || next[v] >= N) throw new RangeError(`layoutBasins: next[${v}] is out of range`)
  }
  const gap = opts?.nodeGap ?? 24
  const maxB = opts?.maxBasins ?? 16

  // CSR inversion: adj[off[v]..off[v+1]) are the preimages of v.
  const off = new Int32Array(N + 1)
  for (let v = 0; v < N; v++) off[next[v] + 1]++
  for (let v = 0; v < N; v++) off[v + 1] += off[v]
  const adj = new Int32Array(N)
  const cur = off.slice(0, N)
  for (let v = 0; v < N; v++) adj[cur[next[v]]++] = v

  // Follow paths to a grey vertex (new cycle) or a black one (known basin).
  const color = new Uint8Array(N)
  const bid = new Int32Array(N).fill(-1)
  const cycles: number[][] = []
  const path: number[] = []
  for (let s = 0; s < N; s++) {
    if (color[s]) continue
    path.length = 0
    let v = s
    while (!color[v]) { color[v] = 1; path.push(v); v = next[v] }
    let b = bid[v]
    if (color[v] === 1) {
      const cyc = path.slice(path.indexOf(v))
      let m = 0 // rotate to the smallest index, like basins()
      for (let i = 1; i < cyc.length; i++) if (cyc[i] < cyc[m]) m = i
      b = cycles.push(cyc.slice(m).concat(cyc.slice(0, m))) - 1
    }
    for (const u of path) { color[u] = 2; bid[u] = b }
  }

  const size = new Int32Array(cycles.length)
  for (let v = 0; v < N; v++) size[bid[v]]++
  const keep = cycles
    .map((_, i) => i)
    .sort((a, b) => size[b] - size[a] || cycles[a][0] - cycles[b][0])
    .slice(0, maxB)

  const depth = new Int32Array(N).fill(-1)
  const leaf = new Int32Array(N)
  const a0 = new Float64Array(N), a1 = new Float64Array(N)
  const px = new Float64Array(N), py = new Float64Array(N)

  const out: BasinLayout[] = []
  for (const b of keep) {
    const cycle = cycles[b]
    const L = cycle.length
    const R = Math.max(1, L) * gap / TAU

    // BFS from the cycle outwards: order is by non-decreasing depth.
    const order = cycle.slice()
    for (const c of cycle) depth[c] = 0
    for (let i = 0; i < order.length; i++) {
      const v = order[i]
      for (let e = off[v]; e < off[v + 1]; e++) {
        const u = adj[e]
        if (depth[u] < 0) { depth[u] = depth[v] + 1; order.push(u) }
      }
    }

    // Bottom-up: leaf[v] = leaves in the subtree of v.
    for (let i = order.length - 1; i >= 0; i--) {
      const v = order[i]
      if (leaf[v] === 0) leaf[v] = 1
      if (depth[v] > 0) leaf[next[v]] += leaf[v]
    }

    // Top-down: a parent's sector is shared among children by their leaf counts.
    for (let i = 0; i < L; i++) {
      const th = TAU * i / L
      a0[cycle[i]] = th - Math.PI / L; a1[cycle[i]] = th + Math.PI / L
    }
    for (const v of order) {
      let kids = 0
      for (let e = off[v]; e < off[v + 1]; e++) if (depth[adj[e]] === depth[v] + 1) kids += leaf[adj[e]]
      if (kids === 0) continue
      let a = a0[v]
      const w = (a1[v] - a0[v]) / kids
      for (let e = off[v]; e < off[v + 1]; e++) {
        const u = adj[e]
        if (depth[u] !== depth[v] + 1) continue
        a0[u] = a; a += w * leaf[u]; a1[u] = a
      }
    }

    // Polar to cartesian, shifted so that min x = min y = 0.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const v of order) {
      const r = R + depth[v] * gap, th = (a0[v] + a1[v]) / 2
      px[v] = r * Math.cos(th); py[v] = r * Math.sin(th)
      if (px[v] < minX) minX = px[v]
      if (py[v] < minY) minY = py[v]
      if (px[v] > maxX) maxX = px[v]
      if (py[v] > maxY) maxY = py[v]
    }
    out.push({
      cycle,
      nodes: order.map((v) => ({ id: v, x: px[v] - minX, y: py[v] - minY, depth: depth[v] })),
      edges: order.map((v) => [v, next[v]] as [number, number]),
      width: maxX - minX,
      height: maxY - minY,
    })
    for (const v of order) { depth[v] = -1; leaf[v] = 0 } // ready for the next basin
  }
  return out
}

/** Layout of a centered depth-1 rule on a ring of length L. */
export function layoutRuleBasins(rule: CARule, L: number, opts?: BasinLayoutOptions): BasinLayout[] {
  if (Math.pow(rule.k, L) > BASIN_LAYOUT_MAX_STATES) {
    throw new RangeError(`layoutRuleBasins: k^L = ${Math.pow(rule.k, L)} exceeds 2^16`)
  }
  return layoutBasins(ringGraph(rule, L), opts)
}

/** Cells of a ring state, cell 0 first (the inverse of the ring index). */
export function ringStateToRow(id: number, k: number, L: number): Uint8Array {
  const row = new Uint8Array(L)
  let s = id
  for (let j = 0; j < L; j++) { row[j] = s % k; s = Math.floor(s / k) }
  return row
}

/** Ring state as the row reads on screen: cell 0 on the left. */
export function formatRingState(id: number, k: number, L: number): string {
  return Array.from(ringStateToRow(id, k, L), (v) => v.toString(36)).join('')
}

export function toSVG(
  layouts: BasinLayout[],
  opts?: {
    cols?: number; pad?: number; r?: number
    color?: (depth: number) => string; label?: (id: number) => string
  },
): string {
  const cols = opts?.cols ?? 4
  const pad = opts?.pad ?? 10
  const r = opts?.r ?? 3
  const colorOf = opts?.color
  const labelOf = opts?.label
  const f = (n: number) => String(Math.round(n * 10) / 10)
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const op = (d: number) => f(Math.max(0.3, 1 - 0.12 * d)) // fade with depth

  const cw = Math.max(1, ...layouts.map((l) => l.width)) + 2 * pad
  const ch = Math.max(1, ...layouts.map((l) => l.height)) + 2 * pad
  const rows = Math.max(1, Math.ceil(layouts.length / cols))
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(cols * cw)} ${f(rows * ch)}">`]
  layouts.forEach((L, i) => {
    const ox = (i % cols) * cw + pad
    const oy = Math.floor(i / cols) * ch + pad
    const xy = new Map<number, [number, number]>()
    for (const n of L.nodes) xy.set(n.id, [ox + n.x, oy + n.y])
    const stroke = colorOf ? colorOf(0) : 'currentColor'
    for (const [a, b] of L.edges) {
      const p = xy.get(a)!, q = xy.get(b)!
      s.push(`<line x1="${f(p[0])}" y1="${f(p[1])}" x2="${f(q[0])}" y2="${f(q[1])}" stroke="${stroke}" stroke-opacity="0.5"/>`)
    }
    for (const n of L.nodes) {
      const [x, y] = xy.get(n.id)!
      const onCycle = n.depth === 0 // cycle states stand out
      const title = labelOf ? `<title>${esc(labelOf(n.id))}</title>` : ''
      s.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(onCycle ? r * 1.8 : r)}" fill="${colorOf ? colorOf(n.depth) : 'currentColor'}" opacity="${onCycle ? '1' : op(n.depth)}">${title}</circle>`)
    }
  })
  s.push('</svg>')
  return s.join('\n')
}

export interface BasinPacking {
  positions: Array<{ x: number; y: number }>
  width: number
  height: number
}

/**
 * Puts boxes of different sizes in rows, keeping their order, so that the result
 * fills a `boxW` x `boxH` window at the largest scale; a small basin takes
 * only its own room, not the room of the largest one.
 */
export function packBasins(
  boxes: Array<{ width: number; height: number }>,
  boxW: number,
  boxH: number,
  gap = 12,
): BasinPacking {
  const wrapAt = (limit: number): BasinPacking => {
    const positions: BasinPacking['positions'] = []
    let width = 0, y = 0, i = 0
    while (i < boxes.length) {
      let end = i + 1, used = boxes[i].width, rowH = boxes[i].height
      while (end < boxes.length && used + gap + boxes[end].width <= limit) {
        used += gap + boxes[end].width
        rowH = Math.max(rowH, boxes[end].height)
        end++
      }
      for (let x = 0; i < end; x += boxes[i].width + gap, i++) {
        positions.push({ x, y: y + (rowH - boxes[i].height) / 2 })
      }
      width = Math.max(width, used)
      y += rowH + gap
    }
    return { positions, width, height: Math.max(0, y - gap) }
  }

  let best = wrapAt(0)
  let bestScale = 0
  for (let i = 0, sum = 0; i < boxes.length; i++) {
    sum += boxes[i].width + (i ? gap : 0)
    const packed = wrapAt(sum)
    const scale = Math.min(boxW / Math.max(1, packed.width), boxH / Math.max(1, packed.height))
    if (scale > bestScale) { bestScale = scale; best = packed }
  }
  return best
}
