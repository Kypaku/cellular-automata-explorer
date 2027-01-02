// Pure helpers for drawing the initial row with the pointer on the diagram:
// pointer position -> cell, a stroke applied to a row, and the row written
// back as the "custom field" seed string (the same `seed` the text field and
// the share link use). No Vue, no DOM.
import { stateChar, stateDigitAt } from './caMath'
import { expandSeed } from './caSeedPattern'

/** The part of DOMRect these helpers read (the canvas box in client coordinates). */
export interface CanvasBox {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Height in CSS pixels of the strip at the top of the diagram where a stroke
 * may start. A row is only a few pixels tall, so the strip is taller than the
 * initial row itself.
 */
export const SEED_DRAW_BAND_PX = 24

/**
 * Column (0..columns-1) under `clientX`. A pointer outside the box maps to the
 * nearest edge cell, so a drag that leaves the canvas keeps drawing along the
 * edge. Returns -1 when the box or the column count is empty.
 */
export function pointerToColumn(clientX: number, box: CanvasBox, columns: number): number {
  if (!(box.width > 0) || !(columns >= 1) || !Number.isFinite(clientX)) {
    return -1
  }
  const col = Math.floor(((clientX - box.left) / box.width) * columns)
  return Math.max(0, Math.min(Math.floor(columns) - 1, col))
}

/**
 * Whether a press at (`clientX`, `clientY`) starts a stroke: inside the canvas
 * horizontally and within the top strip (the initial row, or SEED_DRAW_BAND_PX
 * when the row is thinner than that).
 */
export function isInSeedDrawBand(clientX: number, clientY: number, box: CanvasBox, rows: number, bandPx = SEED_DRAW_BAND_PX): boolean {
  if (!(box.width > 0) || !(box.height > 0) || !(rows >= 1)) {
    return false
  }
  const x = clientX - box.left
  const y = clientY - box.top
  const band = Math.min(box.height, Math.max(box.height / rows, bandPx))
  return x >= 0 && x < box.width && y >= 0 && y < band
}

/**
 * Returns a copy of `row` with every cell from `fromCol` to `toCol` (inclusive,
 * in either order, clipped to the row) set to `state`. A state outside
 * 0..stateCount-1 or a column that is not a number leaves the row unchanged.
 */
export function applySeedStroke(row: Uint8Array, fromCol: number, toCol: number, state: number, stateCount: number): Uint8Array {
  const next = row.slice()
  if (!Number.isInteger(state) || state < 0 || state >= stateCount || !Number.isFinite(fromCol) || !Number.isFinite(toCol)) {
    return next
  }
  const start = Math.max(0, Math.floor(Math.min(fromCol, toCol)))
  const end = Math.min(row.length - 1, Math.floor(Math.max(fromCol, toCol)))
  for (let col = start; col <= end; col++) {
    next[col] = state
  }
  return next
}

/**
 * Writes a full-width row as a seed string. The seed is shown centered
 * (buildInitialRow), so the same number of background cells is dropped from
 * both ends: the row reads back exactly, and the link stays short. An empty
 * row keeps one '0' (two for an even width), because an empty seed means
 * "single central cell".
 */
export function rowToSeed(row: ArrayLike<number>): string {
  const width = row.length
  let lead = 0
  while (lead < width && row[lead] === 0) {
    lead++
  }
  let trail = 0
  while (trail < width && row[width - 1 - trail] === 0) {
    trail++
  }
  const trim = Math.max(0, Math.min(lead, trail, Math.floor((width - 1) / 2)))
  let seed = ''
  for (let i = trim; i < width - trim; i++) {
    seed += stateChar(row[i])
  }
  return seed
}

/** The row a seed string stands for: centered, background around it (all background for an empty seed). */
export function seedToRow(seed: string, width: number, stateCount: number): Uint8Array {
  const row = new Uint8Array(Math.max(0, width))
  const clean = expandSeed(seed, width, stateCount)
  const offset = Math.max(0, Math.floor((width - clean.length) / 2))
  for (let i = 0; i < clean.length; i++) {
    row[offset + i] = stateDigitAt(clean, i)
  }
  return row
}

/** Seed of an all-background row of `width` cells (the "clear" button). */
export function clearedSeed(width: number): string {
  return rowToSeed(new Uint8Array(Math.max(1, width)))
}
