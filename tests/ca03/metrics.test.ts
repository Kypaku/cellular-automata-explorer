import { describe, it, expect } from 'vitest'
import { langtonLambda, rowEntropy, blockEntropy, mirrorRule, complementRule, canonicalRule, eca } from '../../src/utils/ca03/metrics'
const code = (r: any) => r.table.reduce((s: number, v: number, i: number) => s + v * 2 ** i, 0)
describe('caMetrics', () => {
  it('lambda totalistic [0,1,1,0] = 3/4', () => {
    expect(langtonLambda({ k: 2, n: 3, D: 1, mode: 'totalistic', table: [0, 1, 1, 0] } as any)).toBeCloseTo(0.75)
  })
  it('lambda ECA 110 = 5/8', () => { expect(langtonLambda(eca(110))).toBeCloseTo(5 / 8) })
  it('orbits', () => {
    expect(code(mirrorRule(eca(110)))).toBe(124)
    expect(code(complementRule(eca(110)))).toBe(137)
    expect(code(mirrorRule(eca(30)))).toBe(86)
    expect(code(complementRule(eca(30)))).toBe(135)
    expect(code(canonicalRule(eca(193)))).toBe(110)
  })
  it('256 ECA -> 88 classes', () => {
    const s = new Set<number>(); for (let c = 0; c < 256; c++) s.add(code(canonicalRule(eca(c)))); expect(s.size).toBe(88)
  })
  it('entropy', () => {
    expect(rowEntropy(new Uint8Array(16), 2)).toBe(0)
    const alt = Uint8Array.from({ length: 16 }, (_, i) => i % 2)
    expect(rowEntropy(alt, 2)).toBeCloseTo(1)
    expect(blockEntropy(alt, 2, 1)).toBeCloseTo(1)
  })
})
