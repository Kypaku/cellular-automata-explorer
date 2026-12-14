// Minimal PNG writers for the scripts that draw rule pictures (no image library needed).
import { deflateSync } from 'node:zlib'

function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    let c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function file(w: number, h: number, bitDepth: number, colorType: number, chunks: Buffer[], raw: Buffer): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = bitDepth
  ihdr[9] = colorType
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), ...chunks, pngChunk('IDAT', deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))])
}

/** `rgb` holds three bytes per pixel, row by row. */
export function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1)
  return file(w, h, 8, 2, [], raw)
}

/** Rows of palette indices 0..3, two bits a pixel: a third of the size of `png`. `palette` is `#rrggbb` strings. */
export function indexedPng(rows: Uint8Array[], palette: string[]): Buffer {
  const w = rows[0].length
  const stride = Math.ceil(w / 4) + 1
  const raw = Buffer.alloc(stride * rows.length)
  rows.forEach((row, y) => row.forEach((v, x) => { raw[y * stride + 1 + (x >> 2)] |= v << (6 - 2 * (x & 3)) }))
  const plte = Buffer.from(palette.slice(0, 4).map((hex) => hex.slice(1)).join(''), 'hex')
  return file(w, rows.length, 2, 3, [pngChunk('PLTE', plte)], raw)
}
