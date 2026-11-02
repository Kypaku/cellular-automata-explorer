// tests/caLargeRender.test.ts
import { inflateSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { statePalette } from '../src/constants/ca'
import type { CaConfig } from '../src/types/ca'
import { MAX_PREVIEW_SIDE, outputSize, renderDiagramToPngBlob } from '../src/utils/caLargeRender'
import type { PngDiagramParams } from '../src/utils/caLargeRender'

const cfg = (overrides: Partial<CaConfig> = {}): CaConfig => ({
  states: 2,
  maxDigit: 1,
  totalisticDigits: 4,
  totalisticMax: 3,
  localDigits: 8,
  neighborhood: 3,
  radius: 1,
  depth: 1,
  taps: 3,
  ...overrides,
})

const row = (...cells: number[]): Uint8Array => Uint8Array.from(cells)
const elementaryRule = (rule: number): string =>
  Array.from({ length: 8 }, (_, i) => String((rule >> i) & 1)).join('')

const params = (overrides: Partial<PngDiagramParams> = {}): PngDiagramParams => ({
  width: 5,
  height: 4,
  config: cfg(),
  mode: 'local',
  sums: null,
  explicitRule: elementaryRule(90),
  noiseP: 0,
  initialRow: row(0, 0, 1, 0, 0),
  cellSize: 1,
  downscale: false,
  ...overrides,
})

// Independent bit-by-bit CRC check, without the exporter's lookup table.
function checksum(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Read the actual PNG, validating its structure and inflating IDAT with Node zlib. */
async function decodePng(blob: Blob) {
  expect(blob).toBeInstanceOf(Blob)
  expect(blob.type).toBe('image/png')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  expect(Array.from(bytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  const view = new DataView(bytes.buffer)
  const chunks: { type: string; data: Uint8Array }[] = []
  let offset = 8
  while (offset < bytes.length) {
    expect(offset + 12).toBeLessThanOrEqual(bytes.length)
    const length = view.getUint32(offset)
    const end = offset + 8 + length
    expect(end + 4).toBeLessThanOrEqual(bytes.length)
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8))
    expect(view.getUint32(end)).toBe(checksum(bytes.subarray(offset + 4, end)))
    chunks.push({ type, data: bytes.subarray(offset + 8, end) })
    offset = end + 4
  }
  expect(offset).toBe(bytes.length)
  expect(chunks.map((chunk) => chunk.type)).toEqual(['IHDR', 'IDAT', 'IEND'])
  expect(chunks[0].data).toHaveLength(13)
  expect(Array.from(chunks[0].data.subarray(8))).toEqual([8, 2, 0, 0, 0])
  expect(chunks[2].data).toHaveLength(0)

  const header = new DataView(chunks[0].data.buffer, chunks[0].data.byteOffset, 13)
  const width = header.getUint32(0)
  const height = header.getUint32(4)
  const scanlines = inflateSync(chunks[1].data)
  const stride = 1 + width * 3
  expect(scanlines).toHaveLength(height * stride)
  const pixels: number[][][] = []
  for (let y = 0; y < height; y++) {
    expect(scanlines[y * stride]).toBe(0) // PNG filter: none
    const line: number[][] = []
    for (let x = 0; x < width; x++) {
      const start = y * stride + 1 + x * 3
      line.push(Array.from(scanlines.subarray(start, start + 3)))
    }
    pixels.push(line)
  }
  return { width, height, pixels }
}

function expectStates(png: Awaited<ReturnType<typeof decodePng>>, states: number[][], count = 2): void {
  const palette = statePalette(count).map((hex) =>
    [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16))
  )
  expect(png.width).toBe(states[0].length)
  expect(png.height).toBe(states.length)
  expect(png.pixels).toEqual(states.map((line) => line.map((state) => palette[state])))
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('outputSize', () => {
  it.each([
    { name: 'ordinary size at 1:1', width: 401, height: 200, scale: 1, down: false, expected: [401, 200] },
    { name: 'upscale both axes', width: 7, height: 3, scale: 3, down: false, expected: [21, 9] },
    { name: 'downscale exact multiples', width: 12, height: 6, scale: 3, down: true, expected: [4, 2] },
    { name: 'keep partial final blocks', width: 7, height: 5, scale: 3, down: true, expected: [3, 2] },
    { name: '1x1 unchanged', width: 1, height: 1, scale: 1, down: false, expected: [1, 1] },
    { name: '1x1 enlarged', width: 1, height: 1, scale: 4, down: false, expected: [4, 4] },
    { name: '1x1 never shrinks to zero', width: 1, height: 1, scale: 4, down: true, expected: [1, 1] },
    { name: 'factor larger than both dimensions', width: 7, height: 3, scale: 20, down: true, expected: [1, 1] },
    { name: 'floor fractional upscale', width: 7, height: 5, scale: 2.9, down: false, expected: [14, 10] },
    { name: 'floor fractional downscale', width: 7, height: 5, scale: 2.9, down: true, expected: [4, 3] },
  ])('$name', ({ width, height, scale, down, expected }) => {
    expect(outputSize(width, height, scale, down)).toEqual({ outWidth: expected[0], outHeight: expected[1] })
  })

  it.each([-3, 0, 0.9])('clamps scale %s to one in both modes', (scale) => {
    for (const downscale of [false, true]) {
      expect(outputSize(7, 5, scale, downscale)).toEqual({ outWidth: 7, outHeight: 5 })
    }
  })

  it('preserves sizes at and beyond MAX_PREVIEW_SIDE without cropping', () => {
    expect(MAX_PREVIEW_SIDE).toBe(16384)
    expect(outputSize(MAX_PREVIEW_SIDE, MAX_PREVIEW_SIDE, 1, false)).toEqual({
      outWidth: MAX_PREVIEW_SIDE, outHeight: MAX_PREVIEW_SIDE,
    })
    expect(outputSize(MAX_PREVIEW_SIDE + 1, 2, 2, false)).toEqual({
      outWidth: 2 * (MAX_PREVIEW_SIDE + 1), outHeight: 4,
    })
    expect(outputSize(2, MAX_PREVIEW_SIDE + 1, 2, false)).toEqual({
      outWidth: 4, outHeight: 2 * (MAX_PREVIEW_SIDE + 1),
    })
    expect(outputSize(2 * MAX_PREVIEW_SIDE + 1, 3, 2, true)).toEqual({
      outWidth: MAX_PREVIEW_SIDE + 1, outHeight: 2,
    })
  })
})

describe('renderDiagramToPngBlob', () => {
  it.each([false, true])('writes a valid 1x1 RGB PNG (downscale=%s)', async (downscale) => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 1, height: 1, initialRow: row(1), downscale,
    })))
    expectStates(png, [[1]])
    expect(png.pixels).toEqual([[[123, 169, 192]]])
  })

  it('exports distinct generations of rule 90 with cyclic boundaries', async () => {
    const initialRow = row(0, 0, 1, 0, 0)
    const png = await decodePng(await renderDiagramToPngBlob(params({ initialRow })))
    expectStates(png, [
      [0, 0, 1, 0, 0],
      [0, 1, 0, 1, 0],
      [1, 0, 0, 0, 1],
      [1, 1, 0, 1, 1],
    ])
    expect(Array.from(initialRow)).toEqual([0, 0, 1, 0, 0])
  })

  it('repeats pixels and scanlines when enlarging, flooring the scale', async () => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 2, initialRow: row(0, 1, 0), cellSize: 2.9,
    })))
    expectStates(png, [
      [0, 0, 1, 1, 0, 0],
      [0, 0, 1, 1, 0, 0],
      [1, 1, 0, 0, 1, 1],
      [1, 1, 0, 0, 1, 1],
    ])
  })

  it('samples the top-left of each block, evolving skipped rows and retaining edge blocks', async () => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      height: 5, cellSize: 2.9, downscale: true,
    })))
    // Rule 90: rows 0, 2, 4 at columns 0, 2, 4. Row 4 is [0,1,0,1,0].
    expectStates(png, [[0, 1, 0], [1, 0, 1], [0, 0, 0]])
  })

  it('keeps one pixel when the downscale factor exceeds both dimensions', async () => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 2, initialRow: row(1, 0, 0), cellSize: 10, downscale: true,
    })))
    expectStates(png, [[1]])
  })

  it.each([false, true])('normalizes a sub-unit scale during export (downscale=%s)', async (downscale) => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 2, initialRow: row(0, 1, 0), cellSize: 0.5, downscale,
    })))
    expectStates(png, [[0, 1, 0], [1, 0, 1]])
  })

  it('exports a row beyond the preview limit without a canvas', async () => {
    vi.stubGlobal('document', undefined)
    vi.stubGlobal('OffscreenCanvas', undefined)
    const width = MAX_PREVIEW_SIDE + 1
    const initialRow = new Uint8Array(width)
    initialRow[width - 1] = 1
    const png = await decodePng(await renderDiagramToPngBlob(params({ width, height: 1, initialRow })))
    expectStates(png, [Array.from(initialRow)])
  })

  it('uses the palette for every state and falls back to background for invalid states', async () => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 8, height: 1, config: cfg({ states: 6 }), initialRow: row(0, 1, 2, 3, 4, 5, 6, 255),
    })))
    expectStates(png, [[0, 1, 2, 3, 4, 5, 0, 0]], 6)
  })

  it('passes the totalistic sum table to evolution', async () => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 3, initialRow: row(0, 1, 0), mode: 'totalistic',
      sums: [0, 1, 0, 0], explicitRule: '',
    })))
    expectStates(png, [[0, 1, 0], [1, 1, 1], [0, 0, 0]])
  })

  it('passes directional descendants emission to evolution', async () => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 3, initialRow: row(0, 0, 1), mode: 'descendants',
      emission: [0, 0, 1], explicitRule: '',
    })))
    expectStates(png, [[0, 0, 1], [1, 0, 0], [0, 1, 0]])
  })

  it('passes descendants collision mode and fixed state to evolution', async () => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 2, initialRow: row(1, 0, 1), config: cfg({ states: 3 }),
      mode: 'descendants', emission: [1, 1, 1, 0, 0, 0], explicitRule: '',
      collisionMode: 'fixed', collisionFixed: 2,
    })))
    expectStates(png, [[1, 0, 1], [2, 2, 2]], 3)
  })

  it('passes stochastic choices to evolution', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.75)
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 2, initialRow: row(0, 0, 0), explicitRule: elementaryRule(0),
      stochastic: new Map([[0, '01']]),
    })))
    expectStates(png, [[0, 0, 0], [1, 1, 1]])
  })

  it('passes noise probability to evolution', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 2, initialRow: row(0, 0, 0), explicitRule: elementaryRule(0), noiseP: 1,
    })))
    expectStates(png, [[0, 0, 0], [1, 1, 1]])
  })

  it('keeps prehistory oldest-to-newest and advances the rolling window without mutating inputs', async () => {
    const priorRows = [row(1, 0, 0), row(0, 1, 0)]
    const initialRow = row(0, 0, 1)
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 4, initialRow, priorRows,
      config: cfg({ depth: 3, taps: 9, localDigits: 512 }),
      // Next state is the center of the oldest row (bit 7 of nine input bits).
      explicitRule: Array.from({ length: 512 }, (_, i) => String((i >> 7) & 1)).join(''),
    })))
    expectStates(png, [[0, 0, 1], [1, 0, 0], [0, 1, 0], [0, 0, 1]])
    expect(priorRows.map((line) => Array.from(line))).toEqual([[1, 0, 0], [0, 1, 0]])
    expect(Array.from(initialRow)).toEqual([0, 0, 1])
  })

  it.each([undefined, [row(1, 0, 0)]])('fills missing prehistory rows with zeros (%j)', async (priorRows) => {
    const png = await decodePng(await renderDiagramToPngBlob(params({
      width: 3, height: 4, initialRow: row(0, 0, 1), priorRows,
      config: cfg({ depth: 3, taps: 9, localDigits: 512 }),
      explicitRule: Array.from({ length: 512 }, (_, i) => String((i >> 7) & 1)).join(''),
    })))
    expectStates(png, [[0, 0, 1], priorRows ? [1, 0, 0] : [0, 0, 0], [0, 0, 0], [0, 0, 1]])
  })

  it('rejects with a clear error when CompressionStream is unavailable', async () => {
    vi.stubGlobal('CompressionStream', undefined)
    await expect(renderDiagramToPngBlob(params())).rejects.toThrow(
      'this browser lacks CompressionStream (needed for direct PNG export)'
    )
  })
})
