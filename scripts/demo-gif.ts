// Renders a rule's space-time diagram into an animated GIF without a browser:
// the rows come from the same evolver the batch analyses use
// (src/utils/analysis/evolve.ts), the colours from the explorer's palette.
// The diagram grows from top to bottom, then the last frame holds for a while.
//
//   npm run demo-gif                                   # images/demo.gif (3-state totalistic code 1599, single cell)
//   npm run demo-gif -- --mode local --states 2 --code 110 --init random --out rule110.gif
//
// Options: --mode totalistic|local  --states N  --code N  --rule DIGITS (local table, overrides --code)
//          --neighborhood 3|5|7  --depth N  --init single|random  --width CELLS  --height ROWS
//          --scale PX  --rows-per-frame N  --delay CS  --hold CS  --out FILE
// Random init is seeded from the rule, so the same options give the same GIF.
import { writeFileSync } from 'node:fs'
import { codeToLocalRule, normalizeStateCount } from '../src/utils/caMath'
import { createEvolver } from '../src/utils/analysis/evolve'
import { statePalette } from '../src/constants/ca'
import type { RuleParts } from '../src/types/ca'

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) {
        out[a.slice(2)] = 'true'
      } else {
        out[a.slice(2)] = next
        i++
      }
    }
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
const num = (key: string, def: number): number => {
  const v = Number(args[key])
  return Number.isFinite(v) && args[key] !== undefined ? v : def
}

const mode = args.mode === 'local' ? 'local' : 'totalistic'
const states = normalizeStateCount(num('states', 3))
const code = num('code', 1599)
const neighborhood = num('neighborhood', 3)
const depth = num('depth', 1)
const init = args.init === 'random' ? 'random' : 'single'
const width = Math.max(8, Math.floor(num('width', 300)))
const height = Math.max(2, Math.floor(num('height', 200)))
const scale = Math.max(1, Math.floor(num('scale', 2)))
const rowsPerFrame = Math.max(1, Math.floor(num('rows-per-frame', 2)))
const delay = Math.max(2, Math.floor(num('delay', 4)))
const hold = Math.max(0, Math.floor(num('hold', 300)))
const outFile = args.out || 'images/demo.gif'

const parts: RuleParts =
  mode === 'totalistic'
    ? { stateCount: states, mode, code, localRule: '', neighborhood, depth }
    : { stateCount: states, mode, code: 0, localRule: args.rule || codeToLocalRule(code, states, neighborhood, depth), neighborhood, depth }

// ---- evolve -----------------------------------------------------------------
const evolver = createEvolver(parts, { width, init })
const rows: Uint8Array[] = [evolver.current.slice()]
while (rows.length < height) {
  rows.push(evolver.step().slice())
}

// ---- GIF encoding (GIF89a, global palette, LZW) -----------------------------
const palette = statePalette(evolver.states).map((hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
])
let colorBits = 1
while (1 << colorBits < palette.length) colorBits++
const tableSize = 1 << colorBits

const bytes: number[] = []
const u8 = (b: number): void => {
  bytes.push(b & 0xff)
}
const u16 = (v: number): void => {
  u8(v)
  u8(v >> 8)
}
const ascii = (s: string): void => {
  for (let i = 0; i < s.length; i++) u8(s.charCodeAt(i))
}

/** Standard GIF LZW: variable code size, clear code reset at 4096 entries. */
function lzw(indices: Uint8Array, minCodeSize: number): number[] {
  const clear = 1 << minCodeSize
  const eoi = clear + 1
  const out: number[] = []
  let bitBuf = 0
  let bitLen = 0
  let codeSize = minCodeSize + 1
  const emit = (c: number): void => {
    bitBuf |= c << bitLen
    bitLen += codeSize
    while (bitLen >= 8) {
      out.push(bitBuf & 0xff)
      bitBuf >>>= 8
      bitLen -= 8
    }
  }
  let dict = new Map<number, number>()
  let next = eoi + 1
  emit(clear)
  let prefix = indices[0]
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]
    const key = (prefix << 8) | k
    const found = dict.get(key)
    if (found !== undefined) {
      prefix = found
      continue
    }
    emit(prefix)
    if (next < 4096) {
      dict.set(key, next++)
      if (next > 1 << codeSize && codeSize < 12) codeSize++
    } else {
      emit(clear)
      dict = new Map()
      next = eoi + 1
      codeSize = minCodeSize + 1
    }
    prefix = k
  }
  emit(prefix)
  emit(eoi)
  if (bitLen > 0) out.push(bitBuf & 0xff)
  return out
}

/** One image block covering rows [y0, y1) of the diagram, scaled. */
function frame(y0: number, y1: number, delayCs: number): void {
  const w = width * scale
  const h = (y1 - y0) * scale
  // Graphic Control Extension: disposal 1 (keep), so each frame only adds rows.
  u8(0x21)
  u8(0xf9)
  u8(4)
  u8(1 << 2)
  u16(delayCs)
  u8(0)
  u8(0)
  // Image Descriptor
  u8(0x2c)
  u16(0)
  u16(y0 * scale)
  u16(w)
  u16(h)
  u8(0)
  const pixels = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = rows[y0 + Math.floor(y / scale)]
    for (let x = 0; x < w; x++) pixels[y * w + x] = row[Math.floor(x / scale)]
  }
  const minCodeSize = Math.max(2, colorBits)
  u8(minCodeSize)
  const data = lzw(pixels, minCodeSize)
  for (let i = 0; i < data.length; i += 255) {
    const chunk = data.slice(i, i + 255)
    u8(chunk.length)
    for (const b of chunk) u8(b)
  }
  u8(0)
}

ascii('GIF89a')
u16(width * scale)
u16(height * scale)
u8(0x80 | ((colorBits - 1) << 4) | (colorBits - 1)) // global table, 8-bit colour resolution field, size
u8(0) // background colour index (state 0)
u8(0)
for (let i = 0; i < tableSize; i++) {
  const [r, g, b] = palette[i] || [0, 0, 0]
  u8(r)
  u8(g)
  u8(b)
}
// Netscape loop extension: loop forever.
u8(0x21)
u8(0xff)
u8(11)
ascii('NETSCAPE2.0')
u8(3)
u8(1)
u16(0)
u8(0)

// The first frame paints the whole canvas with state 0 (clears the previous loop),
// then every frame adds `rowsPerFrame` rows; the last one holds.
const saved = rows.slice()
rows.fill(new Uint8Array(width))
frame(0, height, delay)
rows.splice(0, rows.length, ...saved)
for (let y = 0; y < height; y += rowsPerFrame) {
  const y1 = Math.min(height, y + rowsPerFrame)
  frame(y, y1, y1 === height ? hold : delay)
}
u8(0x3b)

writeFileSync(outFile, Uint8Array.from(bytes))
console.log(
  `${outFile}: ${mode} ${states} states, ${mode === 'totalistic' ? `code ${code}` : `rule ${parts.localRule}`}, ` +
    `${init} init, ${width}×${height} cells, ${width * scale}×${height * scale} px, ${(bytes.length / 1024).toFixed(0)} KB`
)
